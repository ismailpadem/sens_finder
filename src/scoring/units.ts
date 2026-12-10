/**
 * What a block's score is computed from (spec section 12): for every task the measurements of
 * the trials that count, reduced to the numbers the score needs. Scores are functions of these
 * units alone, so they can be recomputed, and resampled for the bootstrap, at any time.
 *
 * Left out: discarded trials; trials flagged for a jump in the mouse data or for reports that
 * arrived out of order; trials flagged for a late frame when that frame was longer than
 * SCORING.LATE_FRAME_EXCLUDE_FACTOR median frames.
 */
import { SCORING, TASKS } from '../config';
import type { BlockValidity, SuspectReason } from '../tasks/summary';
import { scoredFrames } from '../tasks/trackingError';
import type { BlockResult, TrialFlag } from '../tasks/types';

export interface FlickUnit {
  /** Shot error along the movement axis in target diameters, limited to ±SCORING.ERROR_CLAMP. */
  e: number;
  /** The angle actually covered along the movement axis. */
  reachDeg: number;
  diameterDeg: number;
  /** From the launch to the shot, and from the target's appearance to the shot. */
  moveMs: number;
  totalMs: number;
  /** The hand was still moving when the target appeared: the launch is less certain. */
  noisy: boolean;
}

/** The steady part of one leg of a tracking round: summed error × time, and the time. */
export interface TrackUnit {
  errorDegMs: number;
  ms: number;
}

export interface TurnUnit {
  /** From the target's appearance to the hit. */
  totalMs: number;
  /** How far the target was turned away (TASKS.TURN_ANGLES_DEG): the bootstrap draws a turn with its angle taken out. */
  angleDeg: number;
}

export interface BlockUnits {
  flick: FlickUnit[];
  track: TrackUnit[];
  turn: TurnUnit[];
  /** Trials that count for the block but were left out of the score for a flag, per task. */
  flagged: { flick: number; track: number; turn: number };
}

export type ScorableBlock = Pick<BlockResult, 'flick' | 'tracking' | 'turns' | 'frames'>;

function leftOut(trial: { flags: TrialFlag[]; maxFrameMs: number }, medianFrameMs: number | null): boolean {
  if (trial.flags.includes('jump') || trial.flags.includes('event-order')) return true;
  return trial.flags.includes('late-frame') && medianFrameMs !== null && trial.maxFrameMs > SCORING.LATE_FRAME_EXCLUDE_FACTOR * medianFrameMs;
}

export function unitsOf(block: ScorableBlock): BlockUnits {
  const medianFrameMs = block.frames?.medianMs ?? null;
  const units: BlockUnits = { flick: [], track: [], turn: [], flagged: { flick: 0, track: 0, turn: 0 } };

  for (const trial of block.flick) {
    if (trial.discarded !== null || trial.shot === null || trial.movementMs === null) continue;
    if (leftOut(trial, medianFrameMs)) {
      units.flagged.flick++;
      continue;
    }
    const along = trial.shot.error.alongDeg;
    const e = along / trial.diameterDeg;
    units.flick.push({
      e: Math.max(-SCORING.ERROR_CLAMP, Math.min(SCORING.ERROR_CLAMP, e)),
      reachDeg: Math.max(0, trial.distanceDeg + along),
      diameterDeg: trial.diameterDeg,
      moveMs: trial.movementMs,
      totalMs: trial.shot.t - trial.onsetT,
      noisy: trial.launch?.noisy === true,
    });
  }

  for (const round of block.tracking) {
    if (leftOut(round, medianFrameMs)) {
      units.flagged.track++;
      continue;
    }
    const legs = new Map<number, TrackUnit>();
    for (const frame of scoredFrames(round)) {
      if (frame.sinceReversalMs < TASKS.TRACK_SETTLE_MS) continue;
      let leg = legs.get(frame.leg);
      if (!leg) legs.set(frame.leg, (leg = { errorDegMs: 0, ms: 0 }));
      leg.errorDegMs += frame.errorDeg * frame.weightMs;
      leg.ms += frame.weightMs;
    }
    units.track.push(...legs.values());
  }

  for (const trial of block.turns) {
    if (trial.discarded !== null || trial.hitT === null) continue;
    if (leftOut(trial, medianFrameMs)) {
      units.flagged.turn++;
      continue;
    }
    units.turn.push({ totalMs: trial.hitT - trial.onsetT, angleDeg: trial.angleDeg });
  }
  return units;
}

/**
 * May the block be scored at all? Not when it was not measured properly (SCORING.UNSCORED_REASONS).
 * A low hit rate or many discarded trials leave it scorable: at a bad sensitivity they are the finding.
 */
export function isScorable(validity: Pick<BlockValidity, 'reasons'>): boolean {
  const unscored: readonly SuspectReason[] = SCORING.UNSCORED_REASONS;
  return !validity.reasons.some((reason) => unscored.includes(reason));
}

/** The same units without the flick trials whose launch is uncertain. */
export function withoutNoisy(units: BlockUnits): BlockUnits {
  return { ...units, flick: units.flick.filter((unit) => !unit.noisy) };
}
