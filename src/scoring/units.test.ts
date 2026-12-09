import { describe, expect, it } from 'vitest';
import { SCORING, TASKS } from '../config';
import { summarizeBlock } from '../tasks/summary';
import { playBlock } from '../tasks/testSim';
import type { BlockResult, FlickTrialRecord, TrialFlag } from '../tasks/types';
import { steadyErrorDeg } from './scores';
import { unitsOf, withoutNoisy } from './units';

let played: BlockResult | null = null;
/** One simulated block, played once. */
function base(): BlockResult {
  if (!played) {
    const { step, sim } = playBlock({ missEvery: 5 });
    played = step.result(sim.core)!;
  }
  return played;
}

const withFlick = (change: (trial: FlickTrialRecord, index: number) => FlickTrialRecord): BlockResult => ({ ...base(), flick: base().flick.map(change) });
const flagged = <T extends { flags: TrialFlag[]; maxFrameMs: number }>(trial: T, flag: TrialFlag, maxFrameMs = trial.maxFrameMs): T => ({
  ...trial,
  flags: [...trial.flags, flag],
  maxFrameMs,
});

describe('the units of a block', () => {
  it('are one per flick trial, one per leg of steady tracking, one per wide turn', () => {
    const units = unitsOf(base());
    expect(units.flick).toHaveLength(36);
    expect(units.turn).toHaveLength(6);
    // Nine legs in the scored part of each of the three rounds. The reversal that opens the scored
    // part crosses zero up to 75 ms either side of its start, so a sliver of the leg before it may be measured too.
    expect(units.track.length).toBeGreaterThanOrEqual(27);
    expect(units.track.length).toBeLessThanOrEqual(30);
    expect(units.track.filter((unit) => unit.ms > 100)).toHaveLength(27);
    expect(units.flagged).toEqual({ flick: 0, track: 0, turn: 0 });
  });

  it('carry the shot error in target diameters, the angle covered and both times', () => {
    const block = base();
    const units = unitsOf(block);
    block.flick.forEach((trial, i) => {
      const unit = units.flick[i]!;
      expect(unit.e).toBeCloseTo(trial.shot!.error.alongDeg / trial.diameterDeg, 12);
      expect(unit.reachDeg).toBeCloseTo(trial.distanceDeg + trial.shot!.error.alongDeg, 12);
      expect(unit.diameterDeg).toBe(trial.diameterDeg);
      expect(unit.moveMs).toBe(trial.movementMs);
      expect(unit.totalMs).toBe(trial.shot!.t - trial.onsetT);
      expect(unit.totalMs).toBeCloseTo(trial.reactionMs! + trial.movementMs!, 9);
    });
  });

  it('limit the shot error to four target diameters either way', () => {
    const far = (sign: number) =>
      withFlick((trial, i) => (i === 0 ? { ...trial, shot: { ...trial.shot!, error: { ...trial.shot!.error, alongDeg: sign * 10 * trial.diameterDeg } } } : trial));
    expect(unitsOf(far(1)).flick[0]!.e).toBe(SCORING.ERROR_CLAMP);
    expect(unitsOf(far(-1)).flick[0]!.e).toBe(-SCORING.ERROR_CLAMP);
  });

  it('time a wide turn from the target to the hit, not from the launch', () => {
    const block = base();
    const units = unitsOf(block);
    block.turns.forEach((trial, i) => {
      expect(units.turn[i]!.totalMs).toBe(trial.hitT! - trial.onsetT);
      expect(units.turn[i]!.totalMs).toBeGreaterThan(trial.turnMs!);
    });
  });

  it('take the tracking error from steady following only', () => {
    const block = base();
    const units = unitsOf(block);
    const summary = summarizeBlock(block);
    const ms = units.track.reduce((sum, unit) => sum + unit.ms, 0);
    const scoredMs = block.tracking.reduce((sum, round) => sum + round.scoredMs, 0);
    expect(ms / scoredMs).toBeCloseTo(summary.tracking.steadyTimeShare!, 9);
    // Nine legs of 0.6–1.6 s in 10 s: about a third of the time is the first 400 ms after a reversal.
    expect(ms / scoredMs).toBeGreaterThan(0.55);
    expect(ms / scoredMs).toBeLessThan(0.75);
    expect(steadyErrorDeg(units.track)!).toBeCloseTo(summary.tracking.steadyErrorDeg!, 9);
    for (const unit of units.track) expect(unit.ms).toBeLessThanOrEqual(TASKS.TRACK_LEG_MS[1] - TASKS.TRACK_SETTLE_MS + 20);
  });
});

describe('trials left out of the score', () => {
  it('discarded trials: they stay in the record and never become units', () => {
    const block = base();
    const more: BlockResult = {
      ...block,
      flick: [...block.flick, { ...block.flick[0]!, discarded: 'early-start' }, { ...block.flick[1]!, discarded: 'timeout', shot: null }],
      turns: [...block.turns, { ...block.turns[0]!, discarded: 'no-movement' }],
    };
    const units = unitsOf(more);
    expect(units.flick).toHaveLength(36);
    expect(units.turn).toHaveLength(6);
    expect(units.flagged).toEqual({ flick: 0, track: 0, turn: 0 });
  });

  it('trials flagged for a jump or for reports out of order', () => {
    const block = base();
    const marked: BlockResult = {
      ...block,
      flick: block.flick.map((trial, i) => (i === 0 ? flagged(trial, 'jump') : i === 1 ? flagged(trial, 'event-order') : trial)),
      tracking: block.tracking.map((round, i) => (i === 2 ? flagged(round, 'jump') : round)),
      turns: block.turns.map((trial, i) => (i === 0 ? flagged(trial, 'event-order') : trial)),
    };
    const units = unitsOf(marked);
    expect(units.flick).toHaveLength(34);
    expect(units.track.filter((unit) => unit.ms > 100)).toHaveLength(18);
    expect(units.turn).toHaveLength(5);
    expect(units.flagged).toEqual({ flick: 2, track: 1, turn: 1 });
  });

  it('a late frame only when it was longer than three median frames', () => {
    const block = base();
    const medianMs = block.frames!.medianMs;
    expect(SCORING.LATE_FRAME_EXCLUDE_FACTOR).toBe(3);
    const late = (factor: number): BlockResult => ({
      ...block,
      flick: block.flick.map((trial, i) => (i === 0 ? flagged(trial, 'late-frame', medianMs * factor) : trial)),
    });
    // A dropped frame lasts about two medians: flagged, but scored.
    expect(unitsOf(late(2.1)).flick).toHaveLength(36);
    expect(unitsOf(late(3.1)).flick).toHaveLength(35);
    expect(unitsOf(late(3.1)).flagged.flick).toBe(1);
    // A long frame without the flag is not judged here: the flag is the block's decision.
    const unflagged: BlockResult = { ...block, flick: block.flick.map((trial, i) => (i === 0 ? { ...trial, maxFrameMs: medianMs * 10 } : trial)) };
    expect(unitsOf(unflagged).flick).toHaveLength(36);
  });
});

describe('trials with an uncertain launch', () => {
  it('are scored, and can be taken out to see what they change', () => {
    const noisyBlock = withFlick((trial, i) => (i < 4 ? { ...trial, launch: { ...trial.launch!, noisy: true } } : trial));
    const units = unitsOf(noisyBlock);
    expect(units.flick).toHaveLength(36);
    expect(units.flick.filter((unit) => unit.noisy)).toHaveLength(4);
    const clean = withoutNoisy(units);
    expect(clean.flick).toHaveLength(32);
    expect(clean.track).toBe(units.track);
    expect(clean.turn).toBe(units.turn);
  });
});
