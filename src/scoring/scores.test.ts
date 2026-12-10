import { describe, expect, it } from 'vitest';
import { SCORING } from '../config';
import { compositeScores, flickSpread, flickThroughput, scoreUnits, steadyErrorDeg, trackingScore, turnScore, type SubScores } from './scores';
import type { FlickUnit, TrackUnit, TurnUnit } from './units';

const flick = (over: Partial<FlickUnit> = {}): FlickUnit => ({ e: 0.25, reachDeg: 8, diameterDeg: 1, moveMs: 500, totalMs: 750, noisy: false, ...over });
const many = (count: number, make: (i: number) => FlickUnit): FlickUnit[] => Array.from({ length: count }, (_, i) => make(i));

describe('flick throughput', () => {
  it('follows the formula of the spec', () => {
    // S_n = 0.25, We = 4.133 × 0.25 × 1° = 1.03325°, IDe = log2(8 / 1.03325 + 1), TP = IDe / 0.5 s.
    const units = many(36, () => flick());
    expect(flickSpread(units)).toBeCloseTo(0.25, 12);
    const bits = Math.log2(8 / (4.133 * 0.25) + 1);
    expect(bits).toBeCloseTo(3.128, 3);
    expect(flickThroughput(units, 'move')!).toBeCloseTo(bits / 0.5, 9);
    expect(flickThroughput(units, 'total')!).toBeCloseTo(bits / 0.75, 9);
  });

  it('divides the mean of the bits by the mean of the times, not trial by trial', () => {
    const units = [...many(18, () => flick({ reachDeg: 2, moveMs: 300 })), ...many(18, () => flick({ reachDeg: 20, moveMs: 700 }))];
    const we = 4.133 * 0.25;
    const bits = (Math.log2(2 / we + 1) + Math.log2(20 / we + 1)) / 2;
    expect(flickThroughput(units, 'move')!).toBeCloseTo(bits / 0.5, 9);
  });

  it('falls when the shots take longer and when they scatter more', () => {
    const base = flickThroughput(many(36, () => flick()), 'move')!;
    expect(flickThroughput(many(36, () => flick({ moveMs: 600 })), 'move')!).toBeLessThan(base);
    expect(flickThroughput(many(36, (i) => flick({ e: i % 2 === 0 ? 0.5 : -0.5 })), 'move')!).toBeLessThan(base);
  });

  it('counts a constant overshoot as error: the spread is taken about the target centre', () => {
    const constant = many(36, () => flick({ e: 0.5 }));
    const scattered = many(36, (i) => flick({ e: i % 2 === 0 ? 0.5 : -0.5 }));
    expect(flickSpread(constant)).toBeCloseTo(0.5, 12);
    expect(flickThroughput(constant, 'move')!).toBeCloseTo(flickThroughput(scattered, 'move')!, 12);
  });

  it('uses the target of each trial for its effective width', () => {
    const small = flickThroughput(many(36, () => flick({ diameterDeg: 0.57 })), 'move')!;
    const large = flickThroughput(many(36, () => flick({ diameterDeg: 2.29 })), 'move')!;
    // The same error in diameters is a smaller angle on the small target: more bits.
    expect(small).toBeGreaterThan(large);
  });

  it('stays finite when every shot is dead centre', () => {
    const units = many(36, () => flick({ e: 0 }));
    expect(flickSpread(units)).toBe(SCORING.MIN_SPREAD);
    expect(Number.isFinite(flickThroughput(units, 'move')!)).toBe(true);
  });

  it('needs enough trials', () => {
    expect(flickThroughput(many(SCORING.MIN_FLICK_TRIALS - 1, () => flick()), 'move')).toBeNull();
    expect(flickThroughput(many(SCORING.MIN_FLICK_TRIALS, () => flick()), 'move')).not.toBeNull();
    expect(flickSpread([])).toBeNull();
  });
});

describe('tracking score', () => {
  const leg = (errorDeg: number, ms: number): TrackUnit => ({ errorDegMs: errorDeg * ms, ms });

  it('is one over the time-weighted mean error', () => {
    const units = [leg(1, 6000), leg(3, 2000)];
    expect(steadyErrorDeg(units)!).toBeCloseTo(1.5, 12);
    expect(trackingScore(units)!).toBeCloseTo(1 / 1.5, 12);
  });

  it('needs enough measured time', () => {
    expect(trackingScore([leg(1, SCORING.MIN_TRACK_MS - 1)])).toBeNull();
    expect(trackingScore([leg(1, SCORING.MIN_TRACK_MS)])).toBe(1);
    expect(trackingScore([])).toBeNull();
  });
});

describe('wide-turn score', () => {
  const turns = (...totals: number[]): TurnUnit[] => totals.map((totalMs) => ({ totalMs, angleDeg: 90 }));

  it('is one over the median time in seconds', () => {
    expect(turnScore(turns(900, 1000, 1100, 1300, 5000, 800))!).toBeCloseTo(1 / 1.05, 12);
    // One very slow turn does not move the median.
    expect(turnScore(turns(900, 1000, 1100, 1300, 9000, 800))!).toBeCloseTo(1 / 1.05, 12);
  });

  it('needs enough turns', () => {
    expect(turnScore(turns(900, 1000))).toBeNull();
    expect(turnScore(turns(900, 1000, 1100))).toBeCloseTo(1, 12);
  });
});

describe('composite score', () => {
  const scores = (flickValue: number | null, tracking: number | null = 0.5, turn: number | null = 1, flickTotal: number | null = flickValue): SubScores => ({
    flick: flickValue,
    flickTotal,
    tracking,
    turn,
  });

  it('is 1 for every block of a session whose blocks are alike', () => {
    for (const value of compositeScores([scores(5), scores(5), scores(5)])) expect(value!).toBeCloseTo(1, 12);
  });

  it('divides each sub-score by its session mean and adds them with the weights 0.70 / 0.20 / 0.10', () => {
    expect(SCORING.WEIGHTS).toEqual({ flick: 0.7, tracking: 0.2, turn: 0.1 });
    // Flick 4 and 6 around a mean of 5; tracking 0.4 and 0.6 the other way round; turn equal.
    const [a, b] = compositeScores([scores(4, 0.6), scores(6, 0.4)]);
    expect(a!).toBeCloseTo(0.7 * 0.8 + 0.2 * 1.2 + 0.1, 12);
    expect(b!).toBeCloseTo(0.7 * 1.2 + 0.2 * 0.8 + 0.1, 12);
    expect((a! + b!) / 2).toBeCloseTo(1, 12);
  });

  it('can be computed with other weights and with the total time', () => {
    const blocks = [scores(4, 0.6, 1, 2), scores(6, 0.4, 1, 2)];
    const [a] = compositeScores(blocks, 'move', { flick: 0, tracking: 1, turn: 0 });
    expect(a!).toBeCloseTo(1.2, 12);
    // With the total time the two flick scores are equal: only tracking differs.
    const [c] = compositeScores(blocks, 'total');
    expect(c!).toBeCloseTo(0.7 + 0.2 * 1.2 + 0.1, 12);
  });

  it('gives no composite to a block that lacks a sub-score, and leaves it out of the means', () => {
    const [a, b, c] = compositeScores([scores(4), scores(null), scores(6)]);
    expect(b).toBeNull();
    expect(a!).toBeCloseTo(0.7 * 0.8 + 0.3, 12);
    expect(c!).toBeCloseTo(0.7 * 1.2 + 0.3, 12);
    expect(compositeScores([scores(null), scores(null)])).toEqual([null, null]);
  });
});

describe('the scores of a block', () => {
  it('are computed from its units', () => {
    const result = scoreUnits({
      flick: many(36, () => flick()),
      track: [{ errorDegMs: 12000, ms: 8000 }],
      turn: [
        { totalMs: 1000, angleDeg: 90 },
        { totalMs: 1200, angleDeg: 135 },
        { totalMs: 1400, angleDeg: 180 },
      ],
      flagged: { flick: 0, track: 0, turn: 0 },
    });
    expect(result.flick!).toBeGreaterThan(result.flickTotal!);
    expect(result.tracking!).toBeCloseTo(1 / 1.5, 12);
    expect(result.turn!).toBeCloseTo(1 / 1.2, 12);
  });
});
