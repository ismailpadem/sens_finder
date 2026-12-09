/**
 * Simulation test of the search (spec section 15, phase 4): a virtual player whose best
 * sensitivity is known plays the protocol SIMULATION.RUNS times, three sessions each, and the
 * app's own scoring, planning, curve fit, bootstrap and verdict are run on what it produces.
 *
 * The expectations are the spec's. Neither the scatter of the player nor a threshold may be
 * changed to make one of them pass; a failure is to be reported.
 *
 * The scenarios of the second part take minutes and only inform the report. They run with
 *   npx vitest run --mode simulation src/search/simulation.test.ts --silent=false
 * and those of the third part (how the trend within a session is shaped, and a third block at
 * the current sensitivity) with --mode trend.
 */
import { describe, expect, it } from 'vitest';
import { SIMULATION } from '../config';
import { Rng } from '../tasks/rng';
import { quantile } from './estimate';
import { DEFAULT_PLAYER, logPerformance, runProtocol, trendProgress, type PlayerModel, type RunOptions, type TrendShape } from './simulate';

const HARDWARE = { dpi: SIMULATION.DPI, mYaw: SIMULATION.M_YAW };
const SESSIONS = 3;
/** Seeds 1000 … 1199: chosen before any result was seen and never changed. */
const FIRST_SEED = 1000;

interface Outcome {
  /** ln(T / optimum) per run: how far the answer was from the truth. */
  errors: number[];
  /** Half of the range that holds the middle 68% of those errors: the "±" of the answer. */
  spread: number;
  verdicts: Record<string, number>;
  /** Runs that reported an interval for the peak, and how many of those held the true peak. */
  reported: number;
  covered: number;
  medianHalfWidth: number;
}

const ascending = (values: number[]): number[] => values.slice().sort((a, b) => a - b);

/** The protocol played `runs` times; one outcome per number of sessions played. */
function simulate(model: (pick: Rng) => PlayerModel, runs: number = SIMULATION.RUNS, firstSeed = FIRST_SEED, options: RunOptions = {}): Outcome[] {
  const outcomes = Array.from({ length: SESSIONS }, () => ({ errors: [] as number[], verdicts: {} as Record<string, number>, reported: 0, covered: 0, halves: [] as number[] }));
  const pick = new Rng(99);
  for (let run = 0; run < runs; run++) {
    const player = model(pick);
    runProtocol(player, SIMULATION.S0, HARDWARE, SESSIONS, firstSeed + run, options).estimates.forEach((result, k) => {
      const outcome = outcomes[k]!;
      outcome.verdicts[result.verdict] = (outcome.verdicts[result.verdict] ?? 0) + 1;
      if (result.target) outcome.errors.push(Math.log(result.target.sens / player.optimum));
      if (result.peak) {
        outcome.reported++;
        outcome.halves.push(result.peak.halfWidth);
        if (result.peak.interval[0] <= player.optimum && player.optimum <= result.peak.interval[1]) outcome.covered++;
      }
    });
  }
  return outcomes.map(({ errors, verdicts, reported, covered, halves }) => {
    const sorted = ascending(errors);
    return { errors, spread: (quantile(sorted, 0.84) - quantile(sorted, 0.16)) / 2, verdicts, reported, covered, medianHalfWidth: quantile(ascending(halves), 0.5) };
  });
}

const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;
const share = (outcome: Outcome, ...verdicts: string[]): number =>
  verdicts.reduce((sum, verdict) => sum + (outcome.verdicts[verdict] ?? 0), 0) / Object.values(outcome.verdicts).reduce((sum, count) => sum + count, 0);

function print(name: string, outcomes: Outcome[]): void {
  console.log(`== ${name}`);
  outcomes.forEach((o, k) => {
    console.log(
      `   ${k + 1} session(s): answer ±${pct(o.spread)} around ${pct(quantile(ascending(o.errors), 0.5))}, interval holds the peak in ${o.covered}/${o.reported} (${pct(o.covered / Math.max(1, o.reported))}), median interval ±${pct(o.medianHalfWidth)}, verdicts ${JSON.stringify(o.verdicts)}`,
    );
  });
}

/** A player whose best sensitivity lies within a quarter (in ln) of the current one, anywhere in that span. */
const nearby = (extra: Partial<PlayerModel> = {}) => (pick: Rng): PlayerModel => ({
  ...DEFAULT_PLAYER,
  optimum: SIMULATION.S0 * Math.exp(pick.uniform(-0.25, 0.25)),
  ...extra,
});
const fixed = (optimum: number, extra: Partial<PlayerModel> = {}) => (): PlayerModel => ({ ...DEFAULT_PLAYER, optimum, ...extra });

describe('the virtual player', () => {
  it('gets better within a session by what the first real session showed: 9.4% from the first block to the sixth', () => {
    expect(Math.exp(5 * DEFAULT_PLAYER.trendLogMean)).toBeCloseTo(1.094, 2);
    expect(DEFAULT_PLAYER.trendShape).toBe('linear');
    // Every shape starts at nothing and has come equally far at the sixth block.
    for (const shape of ['linear', 'log', 'saturating'] as const) {
      expect(trendProgress(shape, 0)).toBe(0);
      expect(trendProgress(shape, 5)).toBeCloseTo(5, 12);
    }
    // The curved ones are ahead of the straight one in between: 39% and 63% of the way after one block.
    expect(trendProgress('log', 1) / 5).toBeCloseTo(0.387, 3);
    expect(trendProgress('saturating', 1) / 5).toBeCloseTo(0.636, 3);
    expect(trendProgress('saturating', 6)).toBeLessThan(5.03);
  });

  it('performs best at its optimum and loses 4% at a sensitivity 35% away', () => {
    const player = { ...DEFAULT_PLAYER, optimum: 1.25 };
    expect(logPerformance(player, 1.25)).toBeCloseTo(0, 12);
    expect(Math.exp(logPerformance(player, 1.25 * 1.35))).toBeCloseTo(0.96, 2);
    expect(Math.exp(logPerformance(player, 1.25 / 1.35))).toBeCloseTo(0.96, 2);
    expect(Math.exp(logPerformance(player, 1.25 * 1.82))).toBeCloseTo(0.85, 2);
  });
});

describe('simulation: a player with a peak near the current sensitivity', () => {
  const outcomes = simulate(nearby());
  print('peak within ±25% of S0', outcomes);
  const [one, , three] = outcomes as [Outcome, Outcome, Outcome];

  it('is noisy enough: the answer of a single session varies by about ±10–15%', () => {
    expect(one.spread).toBeGreaterThanOrEqual(0.1);
    expect(one.spread).toBeLessThanOrEqual(0.15);
  });

  it('narrows with more sessions: three are at least 20% tighter than one', () => {
    expect(three.spread).toBeLessThanOrEqual(0.8 * one.spread);
    // The reported intervals narrow too.
    expect(three.medianHalfWidth).toBeLessThanOrEqual(0.8 * one.medianHalfWidth);
  });

  it('reports 80% intervals that hold the true peak in 65–90% of the runs', () => {
    for (const outcome of outcomes) {
      const coverage = outcome.covered / outcome.reported;
      expect(coverage).toBeGreaterThanOrEqual(0.65);
      expect(coverage).toBeLessThanOrEqual(0.9);
      // Nearly every run finds a peak to report.
      expect(outcome.reported).toBeGreaterThan(0.9 * SIMULATION.RUNS);
    }
  });

  it('is not biased: the middle answer is the truth', () => {
    for (const outcome of outcomes) expect(Math.abs(quantile(ascending(outcome.errors), 0.5))).toBeLessThan(0.03);
  });
});

describe('simulation: a player without a peak', () => {
  const outcomes = simulate(fixed(SIMULATION.S0, { curvature: 0 }));
  print('flat player', outcomes);

  it('is told to keep the current sensitivity in at least 80% of the runs, after one session and after three', () => {
    expect(share(outcomes[0]!, 'keep')).toBeGreaterThanOrEqual(0.8);
    expect(share(outcomes[2]!, 'keep')).toBeGreaterThanOrEqual(0.8);
  });
});

describe('simulation: a player whose peak lies far outside the tested range', () => {
  // The first session tests up to S0 × 1.82 and down to S0 ÷ 1.82.
  const up = simulate(fixed(SIMULATION.S0 * 3));
  const down = simulate(fixed(SIMULATION.S0 / 3));
  print('peak at S0 × 3', up);
  print('peak at S0 ÷ 3', down);

  it('is told to extend the range, towards the side the peak is on', () => {
    expect(share(up[0]!, 'extend-up')).toBeGreaterThanOrEqual(0.8);
    expect(share(down[0]!, 'extend-down')).toBeGreaterThanOrEqual(0.8);
    // Never the wrong way, and never "keep".
    expect(share(up[0]!, 'extend-down', 'keep')).toBe(0);
    expect(share(down[0]!, 'extend-up', 'keep')).toBe(0);
  });

  it('is followed there: the later sessions test beyond the first one', () => {
    // Every answer after the first session is at least as far out as the first session's end.
    const firstEnd = Math.log(1.82);
    for (const error of up[1]!.errors) expect(error + Math.log(3)).toBeGreaterThanOrEqual(firstEnd - 0.35);
    expect(quantile(ascending(up[2]!.errors), 0.5)).toBeGreaterThan(quantile(ascending(up[0]!.errors), 0.5));
  });
});

describe.runIf(import.meta.env.MODE === 'simulation')('simulation: for the report', () => {
  it('other players and other seeds', () => {
    print('peak within ±25% of S0, no block-level scatter', simulate(nearby({ blockLogSd: 0 })));
    print('peak within ±25% of S0, flatter curve (0.30)', simulate(nearby({ curvature: 0.3 })));
    print('peak within ±25% of S0, steeper curve (0.70)', simulate(nearby({ curvature: 0.7 })));
    print('peak at S0 × 1.6', simulate(fixed(SIMULATION.S0 * 1.6)));
    print('peak at S0 ÷ 1.6', simulate(fixed(SIMULATION.S0 / 1.6)));
    print('peak at S0 × 2.2, just outside the first session', simulate(fixed(SIMULATION.S0 * 2.2)));
    print('peak at S0 ÷ 2.2, just outside the first session', simulate(fixed(SIMULATION.S0 / 2.2)));
    for (const offset of [5000, 10000, 15000, 20000]) {
      print(`flat player, seeds from ${FIRST_SEED + offset}`, simulate(fixed(SIMULATION.S0, { curvature: 0 }), SIMULATION.RUNS, FIRST_SEED + offset));
    }
    for (const offset of [0, 5000, 10000]) {
      print(`flat player without block-level scatter, seeds from ${FIRST_SEED + offset}`, simulate(fixed(SIMULATION.S0, { curvature: 0, blockLogSd: 0 }), SIMULATION.RUNS, FIRST_SEED + offset));
    }
  }, 3600000);
});

/** `--mode trend-linear`, `trend-log`, `trend-saturating`: one shape per run, so that the three can run side by side. */
const studyShape = (['linear', 'log', 'saturating'] as const).find((shape) => import.meta.env.MODE === `trend-${shape}`) ?? null;

describe.runIf(studyShape !== null)('simulation: the shape of the trend and a third block at S0', () => {
  const trendShape: TrendShape = studyShape ?? 'linear';
  const variants: Array<[string, RunOptions]> = [
    ['six blocks (the protocol now)', {}],
    ['six blocks, first three compared with the trend taken out', { planningTrend: SIMULATION.TREND_LOG_MEAN }],
    ['seven blocks, S0 in the middle too', { layout: 'middle-s0' }],
    ['seven blocks, S0 in the middle too, curved trend in the fit', { layout: 'middle-s0', estimate: { trendTerms: 2 } }],
    ['seven blocks, S0 in the middle too, curved trend in the fit, trend taken out in planning', { layout: 'middle-s0', estimate: { trendTerms: 2 }, planningTrend: SIMULATION.TREND_LOG_MEAN }],
    ['six blocks, S0 in place of the fifth block', { layout: 'middle-s0-six' }],
  ];

  it('compares them for a flat player, a player with a nearby peak and peaks 60% away', () => {
    for (const [name, options] of variants) {
      const label = `trend ${trendShape} | ${name}`;
      print(`${label} | flat player, 1000 runs`, simulate(fixed(SIMULATION.S0, { curvature: 0, trendShape }), 1000, FIRST_SEED, options));
      print(`${label} | peak within ±25% of S0`, simulate(nearby({ trendShape }), SIMULATION.RUNS, FIRST_SEED, options));
      print(`${label} | peak at S0 × 1.6`, simulate(fixed(SIMULATION.S0 * 1.6, { trendShape }), SIMULATION.RUNS, FIRST_SEED, options));
      print(`${label} | peak at S0 ÷ 1.6`, simulate(fixed(SIMULATION.S0 / 1.6, { trendShape }), SIMULATION.RUNS, FIRST_SEED, options));
    }
  }, 7200000);
});

describe.runIf(import.meta.env.MODE === 'trend-size')('simulation: the size of a straight trend', () => {
  it('moves the answer only through the choice of the fourth and fifth block', () => {
    for (const trendLogMean of [0, SIMULATION.TREND_LOG_MEAN, 2 * SIMULATION.TREND_LOG_MEAN]) {
      print(`straight trend of ${pct(trendLogMean)} per block | flat player, 1000 runs`, simulate(fixed(SIMULATION.S0, { curvature: 0, trendLogMean }), 1000));
      print(`straight trend of ${pct(trendLogMean)} per block, taken out in planning | flat player, 1000 runs`, simulate(fixed(SIMULATION.S0, { curvature: 0, trendLogMean }), 1000, FIRST_SEED, { planningTrend: trendLogMean }));
    }
  }, 7200000);
});
