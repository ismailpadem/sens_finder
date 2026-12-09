import { describe, expect, it } from 'vitest';
import { TASKS } from '../config';
import { median } from '../core/stats';
import { blockValidity, PLANNED, summarizeBlock } from './summary';
import { playBlock } from './testSim';
import { reversalShare } from './trackingError';
import type { BlockResult, DiscardReason, FlickTrialRecord, TurnTrialRecord } from './types';

let played: BlockResult | null = null;
/** One simulated block, played once; the tests add discarded attempts to copies of it. */
function base(): BlockResult {
  if (!played) {
    const { step, sim } = playBlock();
    played = step.result(sim.core)!;
  }
  return played;
}

const thrown = <T extends FlickTrialRecord | TurnTrialRecord>(trial: T, reason: DiscardReason): T => ({ ...trial, discarded: reason });

/** The block with `count` discarded flick attempts and `turns` discarded wide turns added to the complete set. */
function withDiscards(flick: DiscardReason[], turns: DiscardReason[] = [], warmup: DiscardReason[] = []): BlockResult {
  const block = base();
  return {
    ...block,
    warmup: [...block.warmup, ...warmup.map((reason) => thrown(block.warmup[0]!, reason))],
    flick: [...block.flick, ...flick.map((reason, i) => thrown(block.flick[i % block.flick.length]!, reason))],
    turns: [...block.turns, ...turns.map((reason) => thrown(block.turns[0]!, reason))],
  };
}

describe('discarded trials', () => {
  it('are counted by reason, per task and over the scored tasks', () => {
    const summary = summarizeBlock(withDiscards(['early-start', 'early-start', 'timeout'], ['no-movement'], ['early-start']));
    expect(summary.flick.discarded).toBe(3);
    expect(summary.flick.discardedBy).toEqual({ 'early-start': 2, 'no-movement': 0, timeout: 1 });
    expect(summary.turns.discarded).toBe(1);
    expect(summary.turns.discardedBy).toEqual({ 'early-start': 0, 'no-movement': 1, timeout: 0 });
    expect(summary.warmup.discarded).toBe(1);
    expect(summary.warmup.discardedBy).toEqual({ 'early-start': 1, 'no-movement': 0, timeout: 0 });
    // The warm-up is not scored and does not count towards the block's limit.
    expect(summary.discards).toEqual({
      planned: PLANNED.flick + PLANNED.turns,
      discarded: 4,
      fraction: 4 / 42,
      by: { 'early-start': 2, 'no-movement': 1, timeout: 1 },
    });
  });

  it('do not enter any number of the block', () => {
    const clean = summarizeBlock(base());
    const summary = summarizeBlock(withDiscards(['early-start', 'timeout', 'no-movement'], ['early-start']));
    expect(summary.flick.trials).toBe(clean.flick.trials);
    expect(summary.flick.hits).toBe(clean.flick.hits);
    expect(summary.flick.hitRate).toBe(clean.flick.hitRate);
    expect(summary.flick.medianMovementMs).toBe(clean.flick.medianMovementMs);
    expect(summary.flick.medianReactionMs).toBe(clean.flick.medianReactionMs);
    expect(summary.flick.minReactionMs).toBe(clean.flick.minReactionMs);
    expect(summary.flick.conditions).toEqual(clean.flick.conditions);
    expect(summary.turns.trials).toBe(clean.turns.trials);
    expect(summary.turns.medianTurnMs).toBe(clean.turns.medianTurnMs);
  });

  it('make the block suspicious once they pass 15% of the planned scored trials', () => {
    expect(PLANNED.flick + PLANNED.turns).toBe(42);
    expect(TASKS.MAX_DISCARD_FRACTION).toBe(0.15);
    expect(summarizeBlock(base()).discards.discarded).toBe(0);
    expect(blockValidity(base()).reasons).toEqual([]);
    // 6 of 42 is 14.3%: within the limit. 7 of 42 is 16.7%: over it.
    const six = withDiscards(['early-start', 'early-start', 'early-start', 'early-start', 'timeout'], ['early-start']);
    expect(blockValidity(six)).toEqual({ suspect: false, reasons: [], canGoFaster: true });
    const seven = withDiscards(['early-start', 'early-start', 'early-start', 'early-start', 'timeout', 'timeout'], ['early-start']);
    expect(blockValidity(seven).reasons).toEqual(['too-many-discards']);
    expect(blockValidity(seven).suspect).toBe(true);
    // Discards of the warm-up alone never do.
    const warm = withDiscards([], [], Array<DiscardReason>(10).fill('early-start'));
    expect(blockValidity(warm).suspect).toBe(false);
  });

  it('would have marked the block of 9 December: 16 of 42', () => {
    const block = withDiscards(Array<DiscardReason>(13).fill('early-start'), Array<DiscardReason>(3).fill('early-start'));
    const summary = summarizeBlock(block);
    expect(summary.discards.discarded).toBe(16);
    expect(summary.discards.fraction).toBeCloseTo(0.381, 3);
    expect(blockValidity(block).reasons).toEqual(['too-many-discards']);
  });
});

describe('reaction times of a block', () => {
  it('reports the shortest one among the trials that count', () => {
    const block = base();
    const reactions = block.flick.map((t) => t.reactionMs).filter((v): v is number => v !== null);
    const summary = summarizeBlock(block);
    expect(summary.flick.minReactionMs).toBe(Math.min(...reactions));
    expect(summary.flick.minReactionMs!).toBeGreaterThanOrEqual(TASKS.MIN_REACTION_MS);
    expect(summarizeBlock({ ...block, flick: [] }).flick.minReactionMs).toBeNull();
  });
});

describe('the figures the tracking and turn scores are computed from', () => {
  it('separates steady following from the time just after a reversal', () => {
    const block = base();
    const { tracking } = summarizeBlock(block);
    const share = reversalShare(block.tracking, TASKS.TRACK_SETTLE_MS);
    expect(tracking.steadyErrorDeg).toBe(share.meanErrorOutsideDeg);
    expect(tracking.steadyTimeShare!).toBeCloseTo(share.outsideMs / (share.insideMs + share.outsideMs), 12);
    expect(tracking.reversalErrorShare).toBe(share.errorShare);
    // With legs of 0.6 to 1.6 s, well over a third of the scored time is steady following.
    expect(tracking.steadyTimeShare!).toBeGreaterThan(0.35);
    expect(tracking.steadyTimeShare!).toBeLessThan(0.9);
    // The whole scored part is the two parts together, weighted by their time.
    const whole = (share.meanErrorOutsideDeg! * share.outsideMs + share.meanErrorInsideDeg! * share.insideMs) / (share.insideMs + share.outsideMs);
    expect(tracking.meanErrorDeg!).toBeCloseTo(whole, 9);
    expect(tracking.rounds).toHaveLength(TASKS.TRACK_ROUNDS);
    for (const round of tracking.rounds) expect(round.steadyErrorDeg!).toBeGreaterThan(0);
    expect(summarizeBlock({ ...block, tracking: [] }).tracking.steadyErrorDeg).toBeNull();
  });

  it('times a wide turn from the appearance of the target: the time before the launch is part of it', () => {
    const block = base();
    const { turns } = summarizeBlock(block);
    for (const trial of block.turns) expect(trial.hitT! - trial.onsetT).toBeCloseTo(trial.reactionMs! + trial.turnMs!, 6);
    expect(turns.medianTotalMs).toBe(median(block.turns.map((trial) => trial.hitT! - trial.onsetT)));
    expect(turns.medianLaunchMs).toBe(median(block.turns.map((trial) => trial.reactionMs!)));
    expect(turns.medianLaunchMs!).toBeGreaterThanOrEqual(TASKS.MIN_REACTION_MS);
    expect(turns.medianTotalMs!).toBeGreaterThan(turns.medianTurnMs!);
    expect(turns.byAngle.map((angle) => angle.angleDeg)).toEqual([90, 135, 180]);
    expect(turns.byAngle[2]!.medianTotalMs!).toBeGreaterThan(turns.byAngle[0]!.medianTotalMs!);
    // A turn that was discarded, or never hit, has no total time.
    const open = { ...block.turns[0]!, hitT: null, turnMs: null };
    expect(summarizeBlock({ ...block, turns: [open] }).turns.medianTotalMs).toBeNull();
  });
});
