/**
 * What a block looked like: validity (spec section 12) and plain descriptive numbers for the
 * practice-block screen. No score is computed here; scoring belongs to the next phase and
 * works from the raw records.
 */
import { TASKS } from '../config';
import { median } from '../core/stats';
import { reversalShare } from './trackingError';
import type { BlockResult, DiscardReason, FlickTrialRecord } from './types';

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
  | 'incomplete'
  /** More than TASKS.MAX_DISCARD_FRACTION of the planned scored trials were discarded. */
  | 'too-many-discards';

/** Discarded trials by reason. */
export type DiscardCounts = Record<DiscardReason, number>;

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
  /** Shortest reaction time among the trials that count. */
  minReactionMs: number | null;
  /**
   * Trials that count although the hand was still moving when the target appeared: their launch
   * was found above a raised tremor level and is less certain. They are scored; their share is shown.
   */
  noisy: number;
  noisyFraction: number | null;
}

export interface FlickConditionSummary extends FlickGroupSummary {
  conditionId: string;
  label: string;
  diameterDeg: number;
  minDeg: number;
  maxDeg: number;
}

export interface BlockSummary {
  warmup: FlickGroupSummary & { discarded: number; discardedBy: DiscardCounts };
  flick: FlickGroupSummary & { planned: number; discarded: number; discardedBy: DiscardCounts; conditions: FlickConditionSummary[] };
  tracking: {
    planned: number;
    /** `steadyErrorDeg`: mean error once TASKS.TRACK_SETTLE_MS have passed since the last reversal. */
    rounds: Array<{ round: number; meanErrorDeg: number | null; onTargetFraction: number | null; steadyErrorDeg: number | null }>;
    /** Over all rounds, weighted by measured time. The whole scored part: for information. */
    meanErrorDeg: number | null;
    onTargetFraction: number | null;
    /** What the tracking score is computed from: the error of steady following. */
    steadyErrorDeg: number | null;
    /** Share of the scored time that counts as steady, and share of the summed error that falls outside it. */
    steadyTimeShare: number | null;
    reversalErrorShare: number | null;
  };
  turns: {
    planned: number;
    trials: number;
    discarded: number;
    discardedBy: DiscardCounts;
    misses: number;
    /** From the target's appearance to the hit: what the turn score is computed from. */
    medianTotalMs: number | null;
    /** From the launch to the hit, and from the target to the launch: for information. */
    medianTurnMs: number | null;
    medianLaunchMs: number | null;
    byAngle: Array<{ angleDeg: number; trials: number; medianTotalMs: number | null; medianTurnMs: number | null }>;
  };
  /** Over the scored tasks (flick and wide turn): discarded trials against planned ones. */
  discards: { planned: number; discarded: number; fraction: number; by: DiscardCounts };
}

const notNull = (value: number | null): value is number => value !== null;

function flickGroup(trials: readonly FlickTrialRecord[]): FlickGroupSummary {
  const counted = trials.filter((t) => t.discarded === null);
  const hits = counted.filter((t) => t.shot?.hit === true).length;
  const reactions = counted.map((t) => t.reactionMs).filter(notNull);
  const noisy = counted.filter((t) => t.launch?.noisy === true).length;
  return {
    trials: counted.length,
    hits,
    hitRate: counted.length > 0 ? hits / counted.length : null,
    medianMovementMs: median(counted.map((t) => t.movementMs).filter(notNull)),
    medianReactionMs: median(reactions),
    minReactionMs: reactions.length > 0 ? Math.min(...reactions) : null,
    noisy,
    noisyFraction: counted.length > 0 ? noisy / counted.length : null,
  };
}

type Discardable = ReadonlyArray<{ discarded: DiscardReason | null }>;

const discardedCount = (trials: Discardable): number => trials.filter((t) => t.discarded !== null).length;

function discardedBy(...lists: Discardable[]): DiscardCounts {
  const counts: DiscardCounts = { 'early-start': 0, 'no-movement': 0, timeout: 0 };
  for (const list of lists) for (const t of list) if (t.discarded !== null) counts[t.discarded]++;
  return counts;
}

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
  const totalTimes = (list: typeof turns): number[] => list.map((t) => (t.hitT === null ? null : t.hitT - t.onsetT)).filter(notNull);
  const steady = reversalShare(block.tracking, TASKS.TRACK_SETTLE_MS);
  const scoredPlanned = PLANNED.flick + PLANNED.turns;
  const scoredDiscarded = discardedCount(block.flick) + discardedCount(block.turns);
  return {
    warmup: { ...flickGroup(block.warmup), discarded: discardedCount(block.warmup), discardedBy: discardedBy(block.warmup) },
    flick: {
      ...flickGroup(block.flick),
      planned: PLANNED.flick,
      discarded: discardedCount(block.flick),
      discardedBy: discardedBy(block.flick),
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
      rounds: block.tracking.map((r) => ({
        round: r.round,
        meanErrorDeg: r.meanErrorDeg,
        onTargetFraction: r.onTargetFraction,
        steadyErrorDeg: reversalShare([r], TASKS.TRACK_SETTLE_MS).meanErrorOutsideDeg,
      })),
      meanErrorDeg: scoredMs > 0 ? errorSum / scoredMs : null,
      onTargetFraction: scoredMs > 0 ? onTargetMs / scoredMs : null,
      steadyErrorDeg: steady.meanErrorOutsideDeg,
      steadyTimeShare: steady.timeShare === null ? null : 1 - steady.timeShare,
      reversalErrorShare: steady.errorShare,
    },
    turns: {
      planned: PLANNED.turns,
      trials: turns.length,
      discarded: discardedCount(block.turns),
      discardedBy: discardedBy(block.turns),
      misses: turns.reduce((sum, t) => sum + t.misses, 0),
      medianTotalMs: median(totalTimes(turns)),
      medianTurnMs: median(turnTimes(turns)),
      medianLaunchMs: median(turns.map((t) => t.reactionMs).filter(notNull)),
      byAngle: TASKS.TURN_ANGLES_DEG.map((angleDeg) => {
        const list = turns.filter((t) => t.angleDeg === angleDeg);
        return { angleDeg, trials: list.length, medianTotalMs: median(totalTimes(list)), medianTurnMs: median(turnTimes(list)) };
      }),
    },
    discards: {
      planned: scoredPlanned,
      discarded: scoredDiscarded,
      fraction: scoredDiscarded / scoredPlanned,
      by: discardedBy(block.flick, block.turns),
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
  // Discarded trials are repeated, but a block that needed many repeats was not played as planned.
  if (summary.discards.fraction > TASKS.MAX_DISCARD_FRACTION) reasons.push('too-many-discards');
  return {
    suspect: reasons.length > 0,
    reasons,
    canGoFaster: block.status === 'completed' && summary.flick.trials >= PLANNED.flick && hitRate === 1,
  };
}
