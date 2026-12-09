import { describe, expect, it } from 'vitest';
import { SEARCH } from '../config';
import { scoreUnits } from '../scoring/scores';
import type { BlockUnits } from '../scoring/units';
import { Rng } from '../tasks/rng';
import { BlockSampler, confidenceOf, estimate, locate, planningTarget, quantile, relativeScoreAt, sensNotes, type SessionInput } from './estimate';
import { DEFAULT_PLAYER, simulateBlock } from './simulate';
import { exactBlock, exactSession, exactUnits, firstSession, performanceAt } from './testData';

const FAST = { repeats: 200 };

describe('the answer from exact blocks', () => {
  it('finds the peak and recommends it, rounded to two decimals, when it is worth the change', () => {
    // The best sensitivity is 30% above the current one and the curve is steep: 7% to gain.
    const truth = { peak: 1.3, c: -1 };
    const sens = [1, 1.35, 1 / 1.35, 1.82, 1.16, 1];
    const result = estimate([exactSession('a', '2026-12-10', 1, sens, truth)], FAST);
    expect(result.verdict).toBe('change');
    expect(result.target).toEqual({ kind: 'peak', sens: expect.closeTo(1.3, 9) });
    expect(result.recommended).toBe(1.3);
    expect(result.fit!.c).toBeCloseTo(-1, 9);
    expect(result.tested![0]).toBeCloseTo(1 / 1.35, 12);
    expect(result.tested![1]).toBeCloseTo(1.82, 12);
    // Predicted gain: the score at 1.30 against the score at 1.
    expect(result.gain!.value).toBeCloseTo(Math.exp(Math.log(1.3) ** 2) - 1, 9);
    // Units that are all alike leave the bootstrap nothing to vary.
    expect(result.gain!.interval[0]).toBeCloseTo(result.gain!.value, 9);
    expect(result.peak!.interval[0]).toBeCloseTo(1.3, 9);
    expect(result.peak!.interval[1]).toBeCloseTo(1.3, 9);
    expect(result.bootstrap).toEqual({ repeats: 200, used: 200 });
  });

  it('gives the best range: where the curve stays above 97% of its peak, within what was tested', () => {
    const result = estimate([exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], { peak: 1.3, c: -1 })], FAST);
    const reach = Math.sqrt(Math.log(0.97) / -1);
    expect(result.bestRange![0]).toBeCloseTo(1.3 * Math.exp(-reach), 9);
    expect(result.bestRange![1]).toBeCloseTo(1.3 * Math.exp(reach), 9);
    expect(relativeScoreAt(result, result.bestRange![0])!).toBeCloseTo(0.97, 6);
    expect(relativeScoreAt(result, 1.3)!).toBeCloseTo(1, 12);
    // A flat curve would stay above 97% far beyond the tested range; the range ends where the testing did.
    const flat = estimate([exactSession('a', 'd1', 1, firstSession(1), { peak: 1.05, c: -0.05 })], FAST);
    expect(flat.bestRange![0]).toBeCloseTo(1 / 1.35, 9);
    expect(flat.bestRange![1]).toBeCloseTo(1.35, 9);
  });

  it('says keep when the gain is below 3%, although a peak was found', () => {
    // 8% above the current sensitivity on a curve that loses 4% at ×1.35: 0.3% to gain.
    const result = estimate([exactSession('a', 'd1', 1, firstSession(1), { peak: 1.08, c: -0.45 })], FAST);
    expect(result.verdict).toBe('keep');
    expect(result.recommended).toBeNull();
    expect(result.target!.kind).toBe('peak');
    expect(result.peak!.sens).toBeCloseTo(1.08, 9);
    expect(result.gain!.value).toBeLessThan(SEARCH.MIN_GAIN);
    expect(result.gain!.value).toBeGreaterThan(0);
  });

  it('compares with the sensitivity in use now, which may differ from the session S0', () => {
    const session = exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], { peak: 1.3, c: -1 });
    expect(estimate([session], { ...FAST, current: 1.3 }).verdict).toBe('keep');
    expect(estimate([session], { ...FAST, current: 1.3 }).gain!.value).toBeCloseTo(0, 9);
  });

  it('asks to extend the range upwards when the curve still rises at its upper end', () => {
    const result = estimate([exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], { peak: 3, c: -0.6 })], FAST);
    expect(result.verdict).toBe('extend-up');
    expect(result.target).toEqual({ kind: 'edge-high', sens: expect.closeTo(1.82, 9) });
    expect(result.recommended).toBeNull();
    expect(result.peak).toBeNull();
    expect(result.bestRange).toBeNull();
    expect(result.confidence).toBeNull();
    expect(result.gain!.value).toBeGreaterThan(0.2);
  });

  it('asks to extend downwards when it rises towards the lower end, and when it has no peak at all', () => {
    const down = estimate([exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1 / 1.82, 1 / 1.16, 1], { peak: 0.3, c: -0.6 })], FAST);
    expect(down.verdict).toBe('extend-down');
    expect(down.target).toEqual({ kind: 'edge-low', sens: expect.closeTo(1 / 1.82, 9) });
    // A curve that opens upwards (c > 0) with its lowest point above the middle: the lower end is the better one.
    const bowl = estimate([exactSession('a', 'd1', 1, firstSession(1), { peak: 1.2, c: 0.8 })], FAST);
    expect(bowl.fit!.c).toBeCloseTo(0.8, 9);
    expect(bowl.fit!.peakX).toBeNull();
    expect(bowl.verdict).toBe('extend-down');
    expect(bowl.target!.kind).toBe('edge-low');
  });

  it('takes the trend of a session out before it reads the shape', () => {
    // Getting 3% better with every block, and no dependence on the sensitivity at all.
    const warmingUp = estimate([exactSession('a', 'd1', 1, firstSession(1), { peak: 1, c: 0, trend: 0.03 })], FAST);
    expect(warmingUp.verdict).toBe('keep');
    expect(warmingUp.fit!.sessions[0]!.d).toBeCloseTo(0.03, 9);
    expect(Math.abs(warmingUp.fit!.c)).toBeLessThan(1e-9);
    for (const point of warmingUp.points) expect(point.adjusted!).toBeCloseTo(point.fitted!, 9);
  });

  it('joins sessions played on different days at different levels', () => {
    const truth = { peak: 1.3, c: -1 };
    const sessions = [
      exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], { ...truth, level: 0.2 }),
      exactSession('b', 'd2', 1, [1, 1.755, 0.963, 1.3, 1.51, 1], { ...truth, level: -0.1, trend: -0.01 }),
      exactSession('c', 'd3', 1, [1, 0.963, 1.755, 1.3, 1.117, 1], { ...truth, level: 0, trend: 0.02 }),
    ];
    const result = estimate(sessions, FAST);
    expect(result.sessions).toBe(3);
    expect(result.days).toBe(3);
    expect(result.target!.sens).toBeCloseTo(1.3, 9);
    expect(result.fit!.parameters).toBe(8);
    expect(result.points).toHaveLength(18);
    expect(result.points.every((point) => point.used)).toBe(true);
    // With the levels and trends taken out, every block lies on the one curve.
    for (const point of result.points) expect(point.adjusted!).toBeCloseTo(point.fitted!, 9);
    expect(planningTarget(sessions)).toEqual(result.target);
  });
});

describe('blocks that cannot be scored', () => {
  it('too few of them: no curve, no verdict', () => {
    const session = exactSession('a', 'd1', 1, firstSession(1).slice(0, 3), { peak: 1.1, c: -1 });
    const result = estimate([session], FAST);
    expect(result.verdict).toBe('insufficient');
    expect(result.fit).toBeNull();
    expect(result.target).toBeNull();
    expect(result.points).toHaveLength(3);
    expect(result.points[0]!.composite).not.toBeNull();
    expect(planningTarget([session])).toBeNull();
    expect(estimate([], FAST).verdict).toBe('insufficient');
  });

  it('a block without enough flick trials is left out; the others are fitted', () => {
    const truth = { peak: 1.3, c: -1 };
    const session = exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], truth);
    const thin: BlockUnits = { ...exactBlock(truth, 1.16, 4).units, flick: exactBlock(truth, 1.16, 4).units.flick.slice(0, 10) };
    const blocks = session.blocks.map((block, i) => (i === 4 ? { ...block, units: thin } : block));
    const result = estimate([{ ...session, blocks }], FAST);
    expect(result.points[4]!.used).toBe(false);
    expect(result.points[4]!.composite).toBeNull();
    expect(result.points[4]!.scores.tracking).not.toBeNull();
    expect(result.fit!.points).toBe(5);
    expect(result.target!.sens).toBeCloseTo(1.3, 9);
  });

  it('a session with fewer than three scored blocks does not enter the fit or the count of sessions', () => {
    const truth = { peak: 1.3, c: -1 };
    const full = exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], truth);
    const stub = exactSession('b', 'd2', 1, [1, 1.5], truth);
    const result = estimate([full, stub], FAST);
    expect(result.sessions).toBe(1);
    expect(result.days).toBe(1);
    expect(result.points.filter((point) => point.used)).toHaveLength(6);
    expect(result.points.filter((point) => point.sessionId === 'b').every((point) => !point.used && point.adjusted === null)).toBe(true);
  });
});

describe('confidence', () => {
  it('is low with one session or a wide interval, high only with three days and a narrow one', () => {
    expect(confidenceOf(0.01, 1, 1)).toBe('low');
    expect(confidenceOf(0.16, 5, 5)).toBe('low');
    expect(confidenceOf(0.01, 2, 2)).toBe('medium');
    expect(confidenceOf(0.1, 4, 4)).toBe('medium');
    // Three sessions on one day are not three independent days.
    expect(confidenceOf(0.05, 3, 1)).toBe('medium');
    expect(confidenceOf(0.05, 3, 2)).toBe('medium');
    expect(confidenceOf(0.079, 3, 3)).toBe('high');
    expect(confidenceOf(0.08, 3, 3)).toBe('medium');
  });

  it('goes with a peak', () => {
    const truth = { peak: 1.3, c: -1 };
    const one = exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], truth);
    expect(estimate([one], FAST).confidence).toBe('low');
    const three = [one, { ...one, id: 'b', day: 'd2' }, { ...one, id: 'c', day: 'd3' }];
    expect(estimate(three, FAST).confidence).toBe('high');
    expect(estimate(three.map((s) => ({ ...s, day: 'd1' })), FAST).confidence).toBe('medium');
  });
});

describe('bootstrap', () => {
  const player = { ...DEFAULT_PLAYER, optimum: 1.25 };
  /** A noisy session of the virtual player around s0 = 1. */
  function noisySession(seed: number, sens = [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], model = player): SessionInput {
    const rng = new Rng(seed);
    return { id: `n${seed}`, day: `d${seed}`, s0: 1, blocks: sens.map((value, order) => ({ order, sensitivity: value, units: simulateBlock(model, value, order, { level: 0, trend: 0 }, rng) })) };
  }

  it('scores a draw exactly as the scoring functions score the drawn units', () => {
    const units = simulateBlock(player, 1, 0, { level: 0, trend: 0 }, new Rng(3));
    const sampler = new BlockSampler(units);
    const rng = new Rng(11);
    const drawn: number[] = [];
    const out = { flick: null, flickTotal: null, tracking: null, turn: null };
    sampler.sample((n) => {
      const index = Math.floor(rng.next() * n);
      drawn.push(index);
      return index;
    }, out);
    const flick = drawn.slice(0, 36).map((i) => units.flick[i]!);
    const track = drawn.slice(36, 36 + units.track.length).map((i) => units.track[i]!);
    const turn = drawn.slice(36 + units.track.length).map((i) => units.turn[i]!);
    const expected = scoreUnits({ ...units, flick, track, turn });
    expect(out.flick!).toBeCloseTo(expected.flick!, 12);
    expect(out.flickTotal!).toBeCloseTo(expected.flickTotal!, 12);
    expect(out.tracking!).toBeCloseTo(expected.tracking!, 12);
    expect(out.turn!).toBeCloseTo(expected.turn!, 12);
    // Drawing every unit once in order is the block itself.
    let next = 0;
    const counts = [36, units.track.length, units.turn.length];
    let task = 0;
    sampler.sample(() => {
      if (next === counts[task]) {
        next = 0;
        task++;
      }
      return next++;
    }, out);
    const whole = scoreUnits(units);
    expect(out.flick!).toBeCloseTo(whole.flick!, 12);
    expect(out.tracking!).toBeCloseTo(whole.tracking!, 12);
    expect(out.turn!).toBeCloseTo(whole.turn!, 12);
  });

  it('gives a block with too few trials no score, as the scoring does', () => {
    const units = exactUnits({ flick: 1, tracking: 1, turn: 1 });
    const out = { flick: 1 as number | null, flickTotal: 1 as number | null, tracking: 1 as number | null, turn: 1 as number | null };
    new BlockSampler({ ...units, flick: units.flick.slice(0, 5), track: units.track.slice(0, 2), turn: units.turn.slice(0, 2) }).sample(() => 0, out);
    expect(out).toEqual({ flick: null, flickTotal: null, tracking: null, turn: null });
    new BlockSampler({ ...units, flick: [], track: [], turn: [] }).sample(() => 0, out);
    expect(out).toEqual({ flick: null, flickTotal: null, tracking: null, turn: null });
  });

  it('is the same every time for the same blocks, and gives an interval around the peak', () => {
    const sessions = [noisySession(1), noisySession(2), noisySession(3)];
    const a = estimate(sessions);
    const b = estimate(sessions);
    expect(a.bootstrap).toEqual({ repeats: SEARCH.BOOTSTRAP_REPEATS, used: SEARCH.BOOTSTRAP_REPEATS });
    expect(a.peak).toEqual(b.peak);
    expect(a.gain).toEqual(b.gain);
    expect(a.target!.kind).toBe('peak');
    expect(a.peak!.interval[0]).toBeLessThan(a.peak!.sens);
    expect(a.peak!.interval[1]).toBeGreaterThan(a.peak!.sens);
    expect(a.peak!.halfWidth).toBeCloseTo((a.peak!.interval[1] - a.peak!.interval[0]) / (2 * a.peak!.sens), 12);
    expect(a.gain!.interval[0]).toBeLessThan(a.gain!.value);
    expect(a.gain!.interval[1]).toBeGreaterThan(a.gain!.value);
    // Another seed moves the ends of the interval a little, not the answer.
    const c = estimate(sessions, { seed: 5 });
    expect(c.target).toEqual(a.target);
    expect(Math.abs(c.peak!.interval[0] - a.peak!.interval[0])).toBeLessThan(0.05);
  });

  it('is not moved by a session that does not enter the fit', () => {
    // A second session that was left after two blocks: too few for the curve.
    const full = noisySession(1);
    const stub: SessionInput = { ...noisySession(2), id: 'stub', blocks: noisySession(2).blocks.slice(0, 2) };
    const alone = estimate([full]);
    const after = estimate([full, stub]);
    expect(after.sessions).toBe(1);
    expect(after.points).toHaveLength(8);
    expect(alone.gain!.interval[0]).toBeLessThan(alone.gain!.interval[1]);
    expect(after.gain).toEqual(alone.gain);
    expect(after.peak).toEqual(alone.peak);
    // Wherever it stands among the sessions.
    const before = estimate([stub, full]);
    expect(before.gain).toEqual(alone.gain);
    expect(before.peak).toEqual(alone.peak);
  });

  it('says keep when the interval of the gain includes zero, however large the gain looks', () => {
    // A player without any peak: whatever the curve shows is scatter.
    let kept = 0;
    let looked = 0;
    for (let seed = 20; seed < 60; seed++) {
      const result = estimate([noisySession(seed, firstSession(1), { ...player, curvature: 0 })], FAST);
      if (result.gain!.interval[0] <= 0) {
        expect(result.verdict).toBe('keep');
        if (result.gain!.value >= SEARCH.MIN_GAIN) looked++;
        kept++;
      }
    }
    expect(kept).toBeGreaterThan(25);
    // Among them are answers whose gain alone would have passed the 3% rule.
    expect(looked).toBeGreaterThan(0);
  });

  it('holds the bootstrap peaks within the tested range and says so when the interval ends there', () => {
    // The optimum sits at the upper end of what was tested.
    const sessions = [noisySession(4, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], { ...player, optimum: 1.75 })];
    const result = estimate(sessions);
    if (result.peak) {
      expect(result.peak.interval[1]).toBeLessThanOrEqual(1.82 + 1e-9);
      expect(result.peak.atHigh).toBe(result.peak.interval[1] >= 1.82 - 1e-6);
    } else {
      expect(result.target!.kind).toBe('edge-high');
    }
  });
});

describe('other readings of the same blocks', () => {
  const sens = [1, 1.35, 1 / 1.35, 1.82, 1.16, 1];

  it('are computed only when asked for', () => {
    const session = exactSession('a', 'd1', 1, sens, { peak: 1.3, c: -1 });
    expect(estimate([session], FAST).checks).toBeNull();
    const checks = estimate([session], { ...FAST, checks: true }).checks!;
    expect(checks.totalTime!.kind).toBe('peak');
    expect(checks.noisyShare).toBe(0);
    expect(checks.withoutNoisy!.sens).toBeCloseTo(1.3, 9);
    expect(checks.withoutNoisyAgrees).toBe(true);
    for (const name of ['flick', 'tracking', 'turn'] as const) expect(checks.subScores[name]!.sens).toBeCloseTo(1.3, 6);
  });

  it('warn when the total time puts the peak elsewhere than the movement time does', () => {
    // The movement gets quicker up to 1.3; the time before the launch grows steeply with the sensitivity.
    const blocks = sens.map((value, order) => {
      const p = performanceAt({ peak: 1.3, c: -1 }, value, order);
      return { order, sensitivity: value, units: exactUnits({ flick: p, tracking: p, turn: p, reactionMs: 150 * value ** 2 }) };
    });
    const checks = estimate([{ id: 'a', day: 'd1', s0: 1, blocks }], { ...FAST, checks: true }).checks!;
    expect(checks.subScores.flick!.sens).toBeCloseTo(1.3, 6);
    expect(checks.subScores.flickTotal!.sens).toBeLessThan(1.1);
    expect(checks.totalTime!.sens).toBeLessThan(1.3 / (1 + SEARCH.PEAK_AGREEMENT));
    expect(checks.totalTimeAgrees).toBe(false);
  });

  it('agree when the two times tell the same story', () => {
    const checks = estimate([exactSession('a', 'd1', 1, sens, { peak: 1.3, c: -1 })], { ...FAST, checks: true }).checks!;
    expect(checks.totalTimeAgrees).toBe(true);
  });

  it('show what the trials with an uncertain launch change', () => {
    // At the two highest sensitivities a third of the trials are unsteady, and those are the slow ones.
    const blocks = sens.map((value, order) => {
      const units = exactUnits({ flick: 1, tracking: 1, turn: 1 });
      const flick = units.flick.map((unit, i) => (value > 1.3 && i % 3 === 0 ? { ...unit, noisy: true, moveMs: unit.moveMs * 2.5 } : unit));
      return { order, sensitivity: value, units: { ...units, flick } };
    });
    const result = estimate([{ id: 'a', day: 'd1', s0: 1, blocks }], { ...FAST, checks: true });
    const checks = result.checks!;
    expect(checks.noisyShare).toBeCloseTo((2 * 12) / (6 * 36), 12);
    // With them the high sensitivities look worse; without them nothing depends on the sensitivity.
    expect(result.target!.sens).toBeLessThan(1.1);
    expect(checks.withoutNoisy).not.toBeNull();
    expect(checks.withoutNoisyAgrees).not.toBeNull();
  });

  it('fit every sub-score on its own', () => {
    const blocks = sens.map((value, order) => ({
      order,
      sensitivity: value,
      units: exactUnits({
        flick: performanceAt({ peak: 1.3, c: -1 }, value, order),
        tracking: performanceAt({ peak: 0.9, c: -2 }, value, order),
        turn: performanceAt({ peak: 4, c: -0.5 }, value, order),
      }),
    }));
    const checks = estimate([{ id: 'a', day: 'd1', s0: 1, blocks }], { ...FAST, checks: true }).checks!;
    expect(checks.subScores.flick).toEqual({ kind: 'peak', sens: expect.closeTo(1.3, 6), c: expect.closeTo(-1, 6) });
    expect(checks.subScores.tracking).toEqual({ kind: 'peak', sens: expect.closeTo(0.9, 6), c: expect.closeTo(-2, 6) });
    // The wide turn only gets faster with the sensitivity over this range.
    expect(checks.subScores.turn!.kind).toBe('edge-high');
  });
});

describe('small helpers', () => {
  it('quantile reads between neighbours', () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4, 5], 0.1)).toBeCloseTo(1.4, 12);
    expect(quantile([1, 2], 0.9)).toBeCloseTo(1.9, 12);
    expect(quantile([7], 0.3)).toBe(7);
    expect(Number.isNaN(quantile([], 0.5))).toBe(true);
  });

  it('locate counts a peak only strictly inside the range', () => {
    expect(locate({ b: 0, c: -1 }, 0.1, -0.3, 0.3)).toEqual({ kind: 'peak', x: 0.1 });
    expect(locate({ b: 1, c: -1 }, 0, -0.3, 0.3)).toEqual({ kind: 'edge-high', x: 0.3 });
    expect(locate({ b: -0.6, c: -1 }, 0, -0.3, 0.3)).toEqual({ kind: 'edge-low', x: -0.3 });
    expect(locate({ b: 0.1, c: 1 }, 0, -0.3, 0.3)).toEqual({ kind: 'edge-high', x: 0.3 });
    expect(locate({ b: -0.1, c: 0 }, 0, -0.3, 0.3)).toEqual({ kind: 'edge-low', x: -0.3 });
  });

  it('notes for a sensitivity: the mousepad rule and the range found in research', () => {
    // 0.45 at 1600 DPI is 57.7 cm/360: a half turn takes 28.9 cm, more than 60% of a 40 cm pad.
    const mine = sensNotes(0.45, { dpi: 1600, mYaw: 0.022, mousepadWidthCm: 40 });
    expect(mine.cmPer360).toBeCloseTo(57.73, 2);
    expect(mine.mousepad).toBe(true);
    expect(mine.outsideResearchRange).toBe(false);
    expect(sensNotes(0.45, { dpi: 1600, mYaw: 0.022, mousepadWidthCm: 50 }).mousepad).toBe(false);
    expect(sensNotes(0.3, { dpi: 1600, mYaw: 0.022, mousepadWidthCm: 90 }).outsideResearchRange).toBe(true);
    expect(sensNotes(1.5, { dpi: 1600, mYaw: 0.022, mousepadWidthCm: 40 }).outsideResearchRange).toBe(true);
  });
});
