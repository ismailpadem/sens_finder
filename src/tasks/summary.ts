/**
 * What a block looked like: validity (spec section 12) and plain descriptive numbers for the
 * practice-block screen. No score is computed here; scoring belongs to the next phase and
 * works from the raw records.
 */
import { TASKS } from '../config';
import { median } from '../core/stats';
import type { BlockResult, FlickTrialRecord } from './types';

export type SuspectReason =
  /** The timestamp check of the warm-up did not pass. */
  | 'timestamp-check'
  /** The pointer lock or fullscreen was lost during the block. */
  | 'lock-lost'
  /** More than FRAMES.MAX_LATE_FRACTION of the frames were late. */
  | 'late-frames'
  /** Flick hit rate below TASKS.MIN_HIT_RATE. */
  | 'low-hit-rate'
  /** Trials are missing: too many had to be discarded. */
  | 'incomplete';

export interface BlockValidity {
  suspect: boolean;
  reasons: SuspectReason[];
  /** Every scored flick trial hit: the block is valid, and the user can afford to be faster. */
  canGoFaster: boolean;
}

export interface FlickGroupSummary {
  /** Trials that count: discarded ones are left out. */
  trials: number;
  hits: number;
  hitRate: number | null;
  medianMovementMs: number | null;
  medianReactionMs: number | null;
}

export interface FlickConditionSummary extends FlickGroupSummary {
  conditionId: string;
  label: string;
  diameterDeg: number;
  minDeg: number;
  maxDeg: number;
}

export interface BlockSummary {
  warmup: FlickGroupSummary & { discarded: number };
  flick: FlickGroupSummary & { planned: number; discarded: number; conditions: FlickConditionSummary[] };
  tracking: {
    planned: number;
    rounds: Array<{ round: number; meanErrorDeg: number | null; onTargetFraction: number | null }>;
    /** Over all rounds, weighted by measured time. */
    meanErrorDeg: number | null;
    onTargetFraction: number | null;
  };
  turns: {
    planned: number;
    trials: number;
    discarded: number;
    misses: number;
    medianTurnMs: number | null;
    byAngle: Array<{ angleDeg: number; trials: number; medianTurnMs: number | null }>;
  };
}

const notNull = (value: number | null): value is number => value !== null;

function flickGroup(trials: readonly FlickTrialRecord[]): FlickGroupSummary {
  const counted = trials.filter((t) => t.discarded === null);
  const hits = counted.filter((t) => t.shot?.hit === true).length;
  return {
    trials: counted.length,
    hits,
    hitRate: counted.length > 0 ? hits / counted.length : null,
    medianMovementMs: median(counted.map((t) => t.movementMs).filter(notNull)),
    medianReactionMs: median(counted.map((t) => t.reactionMs).filter(notNull)),
  };
}

const discardedCount = (trials: ReadonlyArray<{ discarded: unknown }>): number => trials.filter((t) => t.discarded !== null).length;

export const PLANNED = {
  flick: TASKS.FLICK_CONDITIONS.length * TASKS.FLICK_TRIALS_PER_CONDITION,
  tracking: TASKS.TRACK_ROUNDS,
  turns: TASKS.TURN_ANGLES_DEG.length * 2,
} as const;

export function summarizeBlock(block: Pick<BlockResult, 'warmup' | 'flick' | 'tracking' | 'turns'>): BlockSummary {
  let scoredMs = 0;
  let errorSum = 0;
  let onTargetMs = 0;
  for (const round of block.tracking) {
    if (round.meanErrorDeg === null || round.onTargetFraction === null) continue;
    scoredMs += round.scoredMs;
    errorSum += round.meanErrorDeg * round.scoredMs;
    onTargetMs += round.onTargetFraction * round.scoredMs;
  }
  const turns = block.turns.filter((t) => t.discarded === null);
  const turnTimes = (list: typeof turns): number[] => list.map((t) => t.turnMs).filter(notNull);
  return {
    warmup: { ...flickGroup(block.warmup), discarded: discardedCount(block.warmup) },
    flick: {
      ...flickGroup(block.flick),
      planned: PLANNED.flick,
      discarded: discardedCount(block.flick),
      conditions: TASKS.FLICK_CONDITIONS.map((c) => ({
        conditionId: c.id,
        label: c.label,
        diameterDeg: c.diameterDeg,
        minDeg: c.minDeg,
        maxDeg: c.maxDeg,
        ...flickGroup(block.flick.filter((t) => t.conditionId === c.id)),
      })),
    },
    tracking: {
      planned: PLANNED.tracking,
      rounds: block.tracking.map((r) => ({ round: r.round, meanErrorDeg: r.meanErrorDeg, onTargetFraction: r.onTargetFraction })),
      meanErrorDeg: scoredMs > 0 ? errorSum / scoredMs : null,
      onTargetFraction: scoredMs > 0 ? onTargetMs / scoredMs : null,
    },
    turns: {
      planned: PLANNED.turns,
      trials: turns.length,
      discarded: discardedCount(block.turns),
      misses: turns.reduce((sum, t) => sum + t.misses, 0),
      medianTurnMs: median(turnTimes(turns)),
      byAngle: TASKS.TURN_ANGLES_DEG.map((angleDeg) => {
        const list = turns.filter((t) => t.angleDeg === angleDeg);
        return { angleDeg, trials: list.length, medianTurnMs: median(turnTimes(list)) };
      }),
    },
  };
}

/** Is this block fit to be scored (spec section 12)? Without raw input a block does not start at all. */
export function blockValidity(block: Pick<BlockResult, 'status' | 'frames' | 'warmup' | 'flick' | 'tracking' | 'turns'>): BlockValidity {
  const summary = summarizeBlock(block);
  const reasons: SuspectReason[] = [];
  if (block.status === 'timestamp-failed') reasons.push('timestamp-check');
  if (block.status === 'aborted') reasons.push('lock-lost');
  if (block.frames && !block.frames.onTime) reasons.push('late-frames');
  const { hitRate } = summary.flick;
  if (hitRate !== null && hitRate < TASKS.MIN_HIT_RATE) reasons.push('low-hit-rate');
  const complete =
    summary.flick.trials >= PLANNED.flick && block.tracking.length >= PLANNED.tracking && summary.turns.trials >= PLANNED.turns;
  if (block.status === 'completed' && !complete) reasons.push('incomplete');
  return {
    suspect: reasons.length > 0,
    reasons,
    canGoFaster: block.status === 'completed' && summary.flick.trials >= PLANNED.flick && hitRate === 1,
  };
}
