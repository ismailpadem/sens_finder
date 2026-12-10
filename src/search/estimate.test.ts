import { describe, expect, it } from 'vitest';
import { SEARCH } from '../config';
import { scoreUnits } from '../scoring/scores';
import type { BlockUnits } from '../scoring/units';
import { Rng } from '../tasks/rng';
import { angleFactors, BlockSampler, confidenceOf, estimate, inflationOf, locate, planningTarget, quantile, relativeScoreAt, sensNotes, SUB_SCORE_KEYS, trendsOf, type SessionInput } from './estimate';
import { designOf, fitDesign, shapeAt } from './fit';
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
    // Nothing to widen either: the draws show no scatter.
    expect(result.bootstrap).toMatchObject({ repeats: 200, used: 200, inflation: 1 });
    expect(result.bootstrap!.blockSd).toBeCloseTo(0, 6);
    // Exact blocks: taking any one out leaves the same curve.
    expect(result.influence!.refits).toBe(6);
    expect(result.influence!.peaks).toBe(6);
    expect(result.influence!.target![0]).toBeCloseTo(1.3, 9);
    expect(result.influence!.target![1]).toBeCloseTo(1.3, 9);
    expect(result.influence!.gain![0]).toBeCloseTo(result.gain!.value, 9);
    expect(result.influence!.gain![1]).toBeCloseTo(result.gain!.value, 9);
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

  it('draws a turn with its angle taken out, the spread of the block widened by √(n / (n − 1))', () => {
    // Two turns of each angle; 180° takes twice as long as 90°, 135° one and a half times.
    const times = [1000, 1100, 1500, 1650, 2000, 2200];
    const angles = [90, 90, 135, 135, 180, 180];
    const units: BlockUnits = { ...exactUnits({ flick: 1, tracking: 1, turn: 1 }), turn: times.map((totalMs, i) => ({ totalMs, angleDeg: angles[i]! })) };
    const factors = angleFactors([units])!;
    // Each angle's factor: ln(time) less the block mean, averaged over the angle.
    const logs = times.map(Math.log);
    const mean = logs.reduce((sum, v) => sum + v, 0) / 6;
    expect(factors.get(90)).toBeCloseTo((logs[0]! + logs[1]! - 2 * mean) / 2, 12);
    expect(factors.get(180)).toBeCloseTo((logs[4]! + logs[5]! - 2 * mean) / 2, 12);
    // Drawing the first value of the block for every place gives each place its own angle back.
    const sampler = new BlockSampler(units, factors);
    const out = { flick: null, flickTotal: null, tracking: null, turn: null };
    sampler.sample(() => 0, out);
    const plain0 = logs[0]! - factors.get(90)!;
    const plain = angles.map((angle, i) => logs[i]! - factors.get(angle)!);
    const plainMean = plain.reduce((sum, v) => sum + v, 0) / 6;
    const widened0 = plainMean + Math.sqrt(6 / 5) * (plain0 - plainMean);
    const drawn = angles.map((angle) => Math.exp(widened0 + factors.get(angle)!)).sort((a, b) => a - b);
    expect(out.turn!).toBeCloseTo(1000 / ((drawn[2]! + drawn[3]!) / 2), 9);
    // The same times without the angle structure: the free draw mixes angles, the draw by angle does not.
    const free = new BlockSampler(units);
    const spread = (s: BlockSampler): number => {
      const rng = new Rng(4);
      const values: number[] = [];
      for (let r = 0; r < 2000; r++) {
        const o = { flick: null, flickTotal: null, tracking: null, turn: null as number | null };
        s.sample((n) => Math.floor(rng.next() * n), o);
        values.push(Math.log(o.turn!));
      }
      const m = values.reduce((sum, v) => sum + v, 0) / values.length;
      return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1));
    };
    expect(spread(sampler)).toBeLessThan(spread(free) / 3);
  });

  it('draws turns as they are when asked to, and by angle otherwise', () => {
    const sessions = [noisySession(1), noisySession(2)];
    const now = estimate(sessions);
    expect(estimate(sessions, { turnByAngle: true })).toEqual(now);
    const before = estimate(sessions, { turnByAngle: false });
    // The curve is the same; the draws of the turns are not.
    expect(before.fit).toEqual(now.fit);
    expect(before.gain!.value).toBe(now.gain!.value);
    expect(before.bootstrap!.blockSd).not.toBe(now.bootstrap!.blockSd);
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
    expect(a.bootstrap).toMatchObject({ repeats: SEARCH.BOOTSTRAP_REPEATS, used: SEARCH.BOOTSTRAP_REPEATS });
    expect(a.bootstrap!.inflation).toBeGreaterThanOrEqual(1);
    expect(a.bootstrap).toEqual(b.bootstrap);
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
    expect(checks.subScores.flick).toMatchObject({ kind: 'peak', sens: expect.closeTo(1.3, 6), c: expect.closeTo(-1, 6) });
    expect(checks.subScores.tracking).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.9, 6), c: expect.closeTo(-2, 6) });
    // The wide turn only gets faster with the sensitivity over this range.
    expect(checks.subScores.turn!.kind).toBe('edge-high');
    // What each sub-score alone would gain at its own best point, against the current sensitivity (1).
    expect(checks.subScores.flick!.gain!.value).toBeCloseTo(Math.exp(Math.log(1.3) ** 2) - 1, 6);
    expect(checks.subScores.tracking!.gain!.value).toBeCloseTo(Math.exp(2 * Math.log(0.9) ** 2) - 1, 6);
    expect(checks.subScores.turn!.gain!.value).toBeCloseTo(Math.exp(-0.5 * Math.log(1.82 / 4) ** 2 + 0.5 * Math.log(1 / 4) ** 2) - 1, 6);
    // Units that are all alike leave the bootstrap nothing to vary.
    expect(checks.subScores.flick!.gain!.interval[0]).toBeCloseTo(checks.subScores.flick!.gain!.value, 6);
    // Every block of the fit is a point of the sub-score's own graph, and without noise it lies on its curve.
    expect(checks.subScores.tracking!.points).toHaveLength(6);
    for (const point of checks.subScores.tracking!.points) {
      expect(point).toMatchObject({ sessionId: 'a', session: 0 });
      expect(point.relative).toBeCloseTo(Math.exp(-2 * Math.log(point.sensitivity / 0.9) ** 2 + 2 * Math.log(1 / 0.9) ** 2), 6);
    }
    // The curves themselves are kept only when they are asked for.
    expect(checks.subScores.flick!.curve).toBeNull();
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

describe('curves for the graphs', () => {
  const SENS = [1, 1.35, 1 / 1.35, 1.82, 1.16, 1];
  const exact = exactSession('a', '2026-12-10', 1, SENS, { peak: 1.3, c: -1, trend: 0.02 });
  /** ln(score) = −ln(sens / 1.3)², relative to the score at the current sensitivity, 1. */
  const truth = (sens: number): number => Math.exp(-(Math.log(sens / 1.3) ** 2) + Math.log(1.3) ** 2);
  const noisy = (): SessionInput => {
    const rng = new Rng(5);
    const player = { ...DEFAULT_PLAYER, optimum: 1.3 };
    return { id: 'n', day: 'd1', s0: 1, blocks: SENS.map((sensitivity, order) => ({ order, sensitivity, units: simulateBlock(player, sensitivity, order, { level: 0, trend: 0 }, rng) })) };
  };

  it('are kept only when asked for', () => {
    expect(estimate([exact], FAST).curve).toBeNull();
    expect(estimate([exact], { ...FAST, curves: true }).curve).not.toBeNull();
    expect(estimate([], { ...FAST, curves: true }).curve).toBeNull();
  });

  it('give the composite over the tested range, relative to the curve at the current sensitivity', () => {
    const result = estimate([exact], { ...FAST, curves: true });
    const curve = result.curve!;
    expect(curve.sens).toHaveLength(SEARCH.CURVE_POINTS);
    expect(curve.sens[0]!).toBeCloseTo(1 / 1.35, 12);
    expect(curve.sens[SEARCH.CURVE_POINTS - 1]!).toBeCloseTo(1.82, 12);
    curve.sens.forEach((sens, i) => {
      expect(curve.fitted[i]!).toBeCloseTo(truth(sens), 9);
      // Units that are all alike: every bootstrap curve is the fitted one.
      expect(curve.low![i]!).toBeCloseTo(curve.fitted[i]!, 9);
      expect(curve.high![i]!).toBeCloseTo(curve.fitted[i]!, 9);
    });
    // The blocks lie on the curve once the level and the trend of their session are taken out.
    for (const point of result.points) expect(point.relative!).toBeCloseTo(truth(point.sensitivity), 9);
    // Both blocks at the current sensitivity read 1, although the session got better in between.
    expect(result.points[0]!.relative!).toBeCloseTo(1, 9);
    expect(result.points[5]!.relative!).toBeCloseTo(1, 9);
    // The same blocks relative to the best point instead: what the tables of the session screen show.
    expect(result.points[0]!.adjusted! / result.points[0]!.relative!).toBeCloseTo(1 / truth(1.3), 9);
  });

  it('have a band that closes at the current sensitivity and opens away from it', () => {
    const result = estimate([noisy()], { repeats: 300, curves: true, checks: true });
    const curve = result.curve!;
    const width = (i: number): number => curve.high![i]! - curve.low![i]!;
    const nearest = (sens: number): number => curve.sens.reduce((best, value, i) => (Math.abs(Math.log(value / sens)) < Math.abs(Math.log(curve.sens[best]! / sens)) ? i : best), 0);
    curve.sens.forEach((_, i) => {
      expect(curve.low![i]!).toBeLessThanOrEqual(curve.fitted[i]! + 0.05);
      expect(curve.high![i]!).toBeGreaterThanOrEqual(curve.fitted[i]! - 0.05);
      expect(width(i)).toBeGreaterThanOrEqual(0);
    });
    // Every curve is 1 at the current sensitivity; the grid has a point within 1.2% of it.
    expect(width(nearest(1))).toBeLessThan(0.01);
    expect(width(SEARCH.CURVE_POINTS - 1)).toBeGreaterThan(5 * width(nearest(1)));
    // The band at the best point and the interval of the gain say the same thing.
    const at = nearest(result.target!.sens);
    expect(curve.low![at]! - 1).toBeCloseTo(result.gain!.interval[0], 1);
    expect(curve.high![at]! - 1).toBeCloseTo(result.gain!.interval[1], 1);
    // Each sub-score has its own curve, band, points and gain.
    for (const key of SUB_SCORE_KEYS) {
      const reading = result.checks!.subScores[key]!;
      expect(reading.curve!.sens).toHaveLength(SEARCH.CURVE_POINTS);
      expect(reading.curve!.low).not.toBeNull();
      expect(reading.points).toHaveLength(6);
      expect(reading.gain!.interval[0]).toBeLessThan(reading.gain!.interval[1]);
    }
  });

  it('do not move the answer: the sub-scores and the curves are read from the same draws', () => {
    const session = noisy();
    const plain = estimate([session], { repeats: 300 });
    const full = estimate([session], { repeats: 300, checks: true, curves: true });
    expect(full.verdict).toBe(plain.verdict);
    expect(full.peak).toEqual(plain.peak);
    expect(full.gain).toEqual(plain.gain);
    expect(full.bootstrap).toEqual(plain.bootstrap);
  });

  it('compare with the sensitivity that is given as the current one', () => {
    const result = estimate([exact], { ...FAST, curves: true, current: 1.16 });
    expect(result.current).toBe(1.16);
    expect(result.points[4]!.relative!).toBeCloseTo(1, 9);
    expect(result.gain!.value).toBeCloseTo(Math.exp(Math.log(1.3 / 1.16) ** 2) - 1, 9);
  });
});

describe('the trend of a session: straight or curved', () => {
  /** A session of seven blocks as it is played since 10 December 2026: S0 first, in the middle and last. */
  const SEVEN = (s0: number): number[] => [s0, s0 * 1.35, s0 / 1.35, s0, s0 * 1.16, s0 / 1.16, s0];
  /** ln(performance) = trend(order) + c × ln(sens / peak)². */
  const shaped = (id: string, s0: number, sens: readonly number[], trend: (order: number) => number, peak: number, c: number, plannedBlocks?: number): SessionInput => ({
    id,
    day: id,
    s0,
    ...(plannedBlocks === undefined ? {} : { plannedBlocks }),
    blocks: sens.map((value, order) => {
      const p = Math.exp(trend(order) + c * Math.log(value / peak) ** 2);
      return { order, sensitivity: value, units: exactUnits({ flick: p, tracking: p, turn: p }) };
    }),
  });
  const bent = (order: number): number => 0.03 * (order - 3) - 0.004 * (order - 3) ** 2;
  const values = (sessions: readonly SessionInput[]): number[][] => sessions.map((session) => session.blocks.map(() => 1));

  it('is curved for a session with three scored blocks at its S0, and straight otherwise', () => {
    const seven = shaped('seven', 1, SEVEN(1), bent, 1.1, -0.5);
    const six = shaped('six', 1, firstSession(1), () => 0, 1.1, -0.5, 6);
    expect(trendsOf([seven], values([seven]), 'own')).toEqual([{ terms: 2, centre: 3 }]);
    expect(trendsOf([six], values([six]), 'own')).toEqual([{ terms: 1, centre: 2.5 }]);
    expect(trendsOf([six, seven], values([six, seven]), 'own')).toEqual([
      { terms: 1, centre: 2.5 },
      { terms: 2, centre: 3 },
    ]);
    expect(trendsOf([six, seven], values([six, seven]), 'straight').map((trend) => trend.terms)).toEqual([1, 1]);
    // A block without a score does not count: with the middle S0 lost, two are left.
    const lost = values([seven]);
    lost[0]![3] = Number.NaN;
    expect(trendsOf([seven], [[1, 1, 1, null, 1, 1, 1]], 'own')[0]!.terms).toBe(1);
    expect(lost[0]).toHaveLength(7);
  });

  it('with the pooled rule gives a session with two blocks at S0 a curved trend once another session has three', () => {
    const seven = shaped('seven', 1, SEVEN(1), bent, 1.1, -0.5);
    const six = shaped('six', 1, firstSession(1), () => 0, 1.1, -0.5, 6);
    expect(trendsOf([six], values([six]), 'pooled')[0]!.terms).toBe(1);
    expect(trendsOf([six, six], values([six, six]), 'pooled').map((trend) => trend.terms)).toEqual([1, 1]);
    expect(trendsOf([six, seven], values([six, seven]), 'pooled').map((trend) => trend.terms)).toEqual([2, 2]);
    // One block at S0 tells nothing about a trend: such a session stays straight.
    const stub: SessionInput = { ...seven, id: 'stub', blocks: seven.blocks.slice(0, 3) };
    expect(trendsOf([stub, seven], values([stub, seven]), 'pooled').map((trend) => trend.terms)).toEqual([1, 2]);
  });

  it('recovers the peak of a session whose trend bends, and the bend itself', () => {
    const result = estimate([shaped('a', 1, SEVEN(1), bent, 1.1, -0.5)], FAST);
    expect(result.fit!.parameters).toBe(5);
    expect(result.fit!.points).toBe(7);
    expect(result.target).toEqual({ kind: 'peak', sens: expect.closeTo(1.1, 9) });
    expect(result.fit!.c).toBeCloseTo(-0.5, 9);
    expect(result.fit!.sessions[0]).toMatchObject({ d: expect.closeTo(0.03, 9), q: expect.closeTo(-0.004, 9), centre: 3 });
    // The points of the graph lie on the curve: level and trend are taken out of them, the bend included.
    for (const point of result.points) expect(point.adjusted!).toBeCloseTo(point.fitted!, 9);
    // With a straight trend in the fit the same blocks give another peak.
    const straight = estimate([shaped('a', 1, SEVEN(1), bent, 1.1, -0.5)], { ...FAST, trend: 'straight' });
    expect(straight.fit!.parameters).toBe(4);
    expect(Math.abs(straight.target!.sens - 1.1)).toBeGreaterThan(0.005);
  });

  it('falls back to a straight trend when the blocks cannot carry the curvature', () => {
    // A session that lost its middle block at S0 has two of them left: its trend is straight, around the same middle.
    const whole = shaped('a', 1, SEVEN(1), (order) => 0.02 * (order - 3), 1.1, -0.5);
    const lost: SessionInput = { ...whole, blocks: whole.blocks.filter((block) => block.order !== 3) };
    const result = estimate([lost], FAST);
    expect(result.fit!.parameters).toBe(4);
    expect(result.fit!.sessions[0]).toMatchObject({ centre: 3, d: expect.closeTo(0.02, 9) });
    expect(result.fit!.sessions[0]!.q).toBeUndefined();
    expect(result.target!.sens).toBeCloseTo(1.1, 9);
    // With the pooled rule a session of six blocks that lost two of them is asked for a curved trend as well. Next to a
    // session that kept only its three blocks at S0 that makes eight parameters for seven blocks: both are read with a
    // straight trend, and the two neighbours of the older session are enough for the shape again.
    const kept = (session: SessionInput, orders: readonly number[]): SessionInput => ({ ...session, blocks: session.blocks.filter((block) => orders.includes(block.order)) });
    const pair = [kept(shaped('old', 1.2, firstSession(1.2), () => 0, 1.1, -0.5, 6), [0, 1, 2, 5]), kept(shaped('new', 1, SEVEN(1), () => 0, 1.1, -0.5), [0, 3, 6])];
    expect(trendsOf(pair, [[1, 1, 1, 1], [1, 1, 1]], 'pooled').map((trend) => trend.terms)).toEqual([2, 2]);
    const both = estimate(pair, FAST);
    expect(both.fit!.points).toBe(7);
    expect(both.fit!.parameters).toBe(6);
    expect(both.fit!.sessions.every((entry) => entry.q === undefined)).toBe(true);
    expect(both.fit!.peakX!).toBeCloseTo(Math.log(1.1), 9);
    // Two sensitivities cannot tell b from c: no curve either way.
    expect(estimate([kept(whole, [0, 1, 3, 6])], FAST).verdict).toBe('insufficient');
  });

  it('leaves a session of six blocks as it was, alone and next to a session of seven', () => {
    const six = shaped('six', 1, firstSession(1), (order) => 0.02 * order, 1.1, -0.5, 6);
    const alone = estimate([six], FAST);
    expect(alone.fit!.parameters).toBe(4);
    expect(alone.fit!.sessions[0]).toMatchObject({ centre: 2.5, d: expect.closeTo(0.02, 9) });
    expect(alone.fit!.sessions[0]!.q).toBeUndefined();
    expect(alone.target!.sens).toBeCloseTo(1.1, 9);
    // Next to a session with three blocks at S0 the app gives the older one a curved trend as well
    // (SEARCH.TREND_RULE, decided on 10 December 2026); its straight trend is found again with no bend.
    const seven = shaped('seven', 1, SEVEN(1), bent, 1.1, -0.5);
    const both = estimate([six, seven], FAST);
    expect(both.fit!.parameters).toBe(3 + 3 + 2);
    expect(both.fit!.sessions[0]).toMatchObject({ centre: 2.5, d: expect.closeTo(0.02, 9), q: expect.closeTo(0, 9) });
    expect(both.fit!.sessions[1]).toMatchObject({ centre: 3, d: expect.closeTo(0.03, 9), q: expect.closeTo(-0.004, 9) });
    expect(both.target!.sens).toBeCloseTo(1.1, 9);
    expect(both.fit).toEqual(estimate([six, seven], { ...FAST, trend: 'pooled' }).fit);
    // The rule it replaced, kept for the simulation: the older session with a straight trend.
    const own = estimate([six, seven], { ...FAST, trend: 'own' });
    expect(own.fit!.parameters).toBe(2 + 3 + 2);
    expect(own.fit!.sessions.map((entry) => entry.q === undefined)).toEqual([true, false]);
    expect(own.target!.sens).toBeCloseTo(1.1, 9);
    // The plan of the next session is read with the same rule.
    expect(planningTarget([six, shaped('seven', 1, SEVEN(1), bent, 1.1, -0.5)])!.sens).toBeCloseTo(1.1, 9);
  });
});

describe('the bootstrap widened by the residuals of the fit (λ)', () => {
  const hardware = { ...DEFAULT_PLAYER, optimum: 1.1 };
  const noisy = (seed: number): SessionInput => {
    const rng = new Rng(seed);
    const sens = [1, 1.35, 1 / 1.35, 1, 1.16, 1 / 1.16, 1];
    return { id: `n${seed}`, day: `n${seed}`, s0: 1, blocks: sens.map((value, order) => ({ order, sensitivity: value, units: simulateBlock(hardware, value, order, { level: 0, trend: 0.018 }, rng) })) };
  };
  const bare = { ...FAST, inflate: false };

  it('follows λ² = max(1, (RSS / σ² + 4) / (df + 4))', () => {
    expect(SEARCH.INFLATION_PRIOR).toBe(4);
    // The blocks scatter about the curve as the draws predict: RSS = df × σ², nothing to widen.
    expect(inflationOf(2 * 0.001, 2, 0.001)).toBe(1);
    // Six times what one block's scatter would leave over two degrees of freedom: (6 + 4) / (2 + 4).
    expect(inflationOf(0.006, 2, 0.001)).toBeCloseTo(Math.sqrt(10 / 6), 12);
    // Less than predicted never narrows.
    expect(inflationOf(0.0001, 2, 0.001)).toBe(1);
    // No degrees of freedom: the residuals are zero and say nothing.
    expect(inflationOf(0, 0, 0.001)).toBe(1);
    // Draws without scatter.
    expect(inflationOf(0.01, 3, 0)).toBe(1);
    // With many degrees of freedom λ² comes close to RSS / (df × σ²).
    expect(inflationOf(1000 * 4 * 0.001, 1000, 0.001)).toBeCloseTo(Math.sqrt(4004 / 1004), 12);
  });

  it('is on unless switched off, and says by how much the bootstrap curves were moved apart', () => {
    const session = noisy(5);
    const plain = estimate([session], bare);
    expect(plain.bootstrap).toEqual({ repeats: 200, used: 200, blockSd: plain.bootstrap!.blockSd });
    expect(plain.bootstrap!.blockSd).toBeGreaterThan(0);
    const wide = estimate([session], FAST);
    expect(wide.bootstrap!.inflation).toBeGreaterThanOrEqual(1);
    expect(estimate([session], { ...FAST, inflate: true })).toEqual(wide);
    // The curve itself is the same; only what the bootstrap says about it changes.
    expect(wide.fit).toEqual(plain.fit);
    expect(wide.target).toEqual(plain.target);
    expect(wide.gain!.value).toBe(plain.gain!.value);
  });

  it('never narrows an interval, and widens it when λ is above one', () => {
    let widened = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const session = noisy(seed);
      const plain = estimate([session], bare);
      const wide = estimate([session], FAST);
      const factor = wide.bootstrap!.inflation!;
      const width = (result: typeof plain): number => result.gain!.interval[1] - result.gain!.interval[0];
      if (factor === 1) {
        expect(wide.gain!.interval).toEqual(plain.gain!.interval);
        expect(wide.peak).toEqual(plain.peak);
      } else {
        widened++;
        expect(width(wide)).toBeGreaterThan(width(plain));
      }
    }
    expect(widened).toBeGreaterThan(0);
  });

  it('leaves blocks without any scatter alone', () => {
    const exact = exactSession('a', 'd1', 1, [1, 1.35, 1 / 1.35, 1.82, 1.16, 1], { peak: 1.3, c: -1 });
    const wide = estimate([exact], FAST);
    expect(wide.bootstrap).toMatchObject({ repeats: 200, used: 200, inflation: 1 });
    expect(wide.bootstrap!.blockSd).toBeCloseTo(0, 6);
    expect(wide.peak!.interval[0]).toBeCloseTo(1.3, 9);
  });

  it('widens each sub-score by its own residuals, and the band of every graph with it', () => {
    let differ = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const session = noisy(seed);
      const plain = estimate([session], { ...bare, checks: true, curves: true });
      const wide = estimate([session], { ...FAST, checks: true, curves: true });
      for (const key of SUB_SCORE_KEYS) {
        const own = wide.checks!.subScores[key]!;
        const before = plain.checks!.subScores[key]!;
        expect(before.inflation).toBeNull();
        expect(own.inflation!).toBeGreaterThanOrEqual(1);
        expect(own.gain!.value).toBe(before.gain!.value);
        expect(own.gain!.interval[1] - own.gain!.interval[0]).toBeGreaterThanOrEqual(before.gain!.interval[1] - before.gain!.interval[0] - 1e-12);
        if (Math.abs(own.inflation! - wide.bootstrap!.inflation!) > 1e-9) differ++;
      }
      // The composite's band grows with its λ.
      const spread = (result: typeof plain): number => result.curve!.high!.reduce((sum, high, g) => sum + high - result.curve!.low![g]!, 0);
      if (wide.bootstrap!.inflation! > 1) expect(spread(wide)).toBeGreaterThan(spread(plain));
      else expect(wide.curve).toEqual(plain.curve);
    }
    // Each sub-score has residuals of its own: its λ is not the composite's.
    expect(differ).toBeGreaterThan(0);
  });
});

describe('one block taken out at a time', () => {
  it('fits again without each block of the fit, the composite of its session computed from the blocks left', () => {
    const rng = new Rng(4);
    const player = { ...DEFAULT_PLAYER, optimum: 1.1 };
    const sessions: SessionInput[] = [0, 1].map((s) => ({
      id: `s${s}`,
      day: `d${s}`,
      s0: 1,
      blocks: [1, 1.35, 1 / 1.35, 1, 1.16, 1 / 1.16, 1].map((sensitivity, order) => ({ order, sensitivity, units: simulateBlock(player, sensitivity, order, { level: 0, trend: 0 }, rng) })),
    }));
    const result = estimate(sessions, FAST);
    const influence = result.influence!;
    expect(influence.refits).toBe(result.points.filter((point) => point.used).length);
    expect(influence.target![0]).toBeLessThanOrEqual(influence.target![1]);
    expect(influence.gain![0]).toBeLessThanOrEqual(influence.gain![1]);
    expect(influence.strongest).not.toBeNull();
  });

  it('keeps the trend terms of the full fit, and names the block the answer rests on most: the one whose removal moves the gain furthest', () => {
    // A noisy session: one block is far off the curve. Three blocks at S0: a curved trend.
    const rng = new Rng(9);
    const player = { ...DEFAULT_PLAYER, optimum: 1.2 };
    const blocks = [1, 1.35, 1 / 1.35, 1, 1.82, 1.16, 1].map((sensitivity, order) => ({ order, sensitivity, units: simulateBlock(player, sensitivity, order, { level: 0, trend: 0 }, rng) }));
    const session: SessionInput = { id: 'n', day: 'd', s0: 1, blocks };
    const result = estimate([session], FAST);
    const curved = result.fit!.sessions[0]!;
    expect(curved.q).toBeDefined();
    const influence = result.influence!;
    expect(influence.refits).toBe(7);
    expect(influence.ruled).toBe(0);
    // By hand: every block out in turn, the composites of the blocks left, the curved trend of the full fit; the
    // strongest is the one with the largest change of the gain.
    let furthest = -1;
    let order = -1;
    for (let i = 0; i < 7; i++) {
      const left = blocks.filter((_, j) => j !== i);
      const composites = estimate([{ ...session, blocks: left }], { repeats: 0 }).points.map((point) => point.composite!);
      const points = left.map((block) => ({ session: 0, order: block.order, x: Math.log(block.sensitivity) }));
      const design = designOf(points, () => ({ terms: 2, centre: curved.centre }))!;
      const fit = fitDesign(
        design,
        design.used.map((j) => Math.log(composites[j]!)),
      )!;
      const xs = points.map((point) => point.x);
      const found = locate(fit, fit.x0, Math.min(...xs), Math.max(...xs));
      const xT = found.kind === 'peak' ? Math.log(Math.round(Math.exp(found.x) * 100) / 100) : found.x;
      const gain = Math.exp(shapeAt(fit, fit.x0, xT) - shapeAt(fit, fit.x0, 0)) - 1;
      const refit = influence.blocks[i]!;
      expect(refit).toMatchObject({ session: 0, order: i, sensitivity: blocks[i]!.sensitivity, ruled: false });
      expect(refit.target!.kind).toBe(found.kind);
      expect(refit.target!.sens).toBeCloseTo(Math.exp(found.x), 9);
      expect(refit.gain!).toBeCloseTo(gain, 9);
      const distance = Math.abs(gain - result.gain!.value);
      if (distance > furthest) {
        furthest = distance;
        order = i;
      }
    }
    expect(influence.strongest!.order).toBe(order);
    // Without the middle block at S0 the rule alone reads the session with a straight trend, and finds another peak.
    const again = estimate([{ ...session, blocks: blocks.filter((block) => block.order !== 3) }], { repeats: 0 });
    expect(again.fit!.sessions[0]!.q).toBeUndefined();
    expect(Math.abs(Math.log(again.target!.sens / influence.blocks[3]!.target!.sens))).toBeGreaterThan(0.001);
  });

  it('applies the trend rule again only when the design of the full fit cannot be built', () => {
    // Five blocks, three of them at S0: a curved trend, as many parameters as blocks. Without a block four are left
    // for five parameters: the rule reads the session with a straight trend then.
    const session = exactSession('a', 'd1', 1, [1, 1.3, 1, 0.8, 1], { peak: 1.1, c: -1 });
    const result = estimate([session], FAST);
    expect(result.fit!.parameters).toBe(5);
    expect(result.fit!.points).toBe(5);
    const influence = result.influence!;
    expect(influence.refits).toBe(5);
    expect(influence.ruled).toBe(5);
    influence.blocks.forEach((refit, i) => {
      expect(refit.ruled).toBe(true);
      const again = estimate([{ ...session, blocks: session.blocks.filter((_, j) => j !== i) }], { repeats: 0 });
      if (again.target === null) expect(refit.target).toBeNull();
      else expect(refit.target!.sens).toBeCloseTo(again.target.sens, 9);
    });
    // The exact blocks put every refit that finds a curve on the true peak.
    expect(influence.peaks).toBeGreaterThan(0);
    expect(influence.target![0]).toBeCloseTo(1.1, 9);
    expect(influence.target![1]).toBeCloseTo(1.1, 9);
  });

  it('is absent without an answer', () => {
    expect(estimate([], FAST).influence).toBeNull();
  });
});
