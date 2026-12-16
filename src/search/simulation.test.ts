/**
 * Simulation test of the search (spec section 15, phase 4): a virtual player whose best
 * sensitivity is known plays the protocol SIMULATION.RUNS times, three sessions each, and the
 * app's own scoring, planning, curve fit, bootstrap and verdict are run on what it produces.
 *
 * The expectations are the spec's. Neither the scatter of the player nor a threshold may be
 * changed to make one of them pass; a failure is to be reported.
 *
 * The flat player's expectation (at least 80% "keep") is checked over 1000 runs, seeds 1000–1999,
 * after one, two and three sessions (decision of 10 December 2026):
 *   npm run simulate:criterion
 * The 200 runs of npm test only guard it: the 82.6% measured after three sessions falls below 80%
 * in 200 runs about one time in seven by chance, so the guard asks for 149 of 200, two standard
 * errors below 80% (below 149 by chance: 0.15%).
 *
 * The scenarios of the second part take minutes and only inform the report. They run with
 *   npx vitest run --mode simulation src/search/simulation.test.ts --silent=false
 * and those of the third part (how the trend within a session is shaped, and a third block at
 * the current sensitivity) with --mode trend-linear, trend-log, trend-saturating and trend-size.
 *
 * The studies of 10 December 2026, each mode a process of its own so that they can run side by side:
 *   mixed-linear, mixed-saturating   a first session of six blocks followed by sessions of seven
 *   widen-off, widen-on              the bootstrap moved apart by the scatter of the blocks around the curve
 *   flat-base, flat-fixed, …         why the flat player is told to change more often after three sessions
 */
import { describe, expect, it } from 'vitest';
import { SEARCH, SIMULATION } from '../config';
import { Rng } from '../tasks/rng';
import { quantile } from './estimate';
import type { Hardware } from './protocol';
import { DEFAULT_PLAYER, logPerformance, runProtocol, trendProgress, type PlayerModel, type RunOptions, type SessionLayout, type TrendShape } from './simulate';

const HARDWARE = { dpi: SIMULATION.DPI, mYaw: SIMULATION.M_YAW };
const SESSIONS = 3;
/** Seeds 1000 … 1199: chosen before any result was seen and never changed. */
const FIRST_SEED = 1000;

/** One answer, for the studies that ask why it came out as it did. */
interface Detail {
  verdict: string;
  /** ln(T / S0), and whether T is an end of the tested range instead of a peak; null without a curve. */
  offset: number | null;
  edge: boolean;
  /** The gain at T against S0 and the lower end of its interval. */
  gain: number | null;
  gainLow: number | null;
  /** ln(highest / lowest sensitivity tested). */
  width: number | null;
  /** The factor of EstimateOptions.inflate, when it was asked for. */
  inflation: number | null;
}

/** What the protocol is played with; the defaults are SIMULATION's. */
interface Setup {
  sessions?: number;
  s0?: number;
  hardware?: Hardware;
}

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
  details: Detail[];
}

const ascending = (values: number[]): number[] => values.slice().sort((a, b) => a - b);

/** The protocol played `runs` times; one outcome per number of sessions played. */
function simulate(model: (pick: Rng) => PlayerModel, runs: number = SIMULATION.RUNS, firstSeed = FIRST_SEED, options: RunOptions = {}, setup: Setup = {}): Outcome[] {
  const sessions = setup.sessions ?? SESSIONS;
  const s0 = setup.s0 ?? SIMULATION.S0;
  const outcomes = Array.from({ length: sessions }, () => ({
    errors: [] as number[],
    verdicts: {} as Record<string, number>,
    reported: 0,
    covered: 0,
    halves: [] as number[],
    details: [] as Detail[],
  }));
  const pick = new Rng(99);
  for (let run = 0; run < runs; run++) {
    const player = model(pick);
    runProtocol(player, s0, setup.hardware ?? HARDWARE, sessions, firstSeed + run, options).estimates.forEach((result, k) => {
      const outcome = outcomes[k]!;
      outcome.verdicts[result.verdict] = (outcome.verdicts[result.verdict] ?? 0) + 1;
      outcome.details.push({
        verdict: result.verdict,
        offset: result.target ? Math.log(result.target.sens / s0) : null,
        edge: result.target !== null && result.target.kind !== 'peak',
        gain: result.gain?.value ?? null,
        gainLow: result.gain?.interval[0] ?? null,
        width: result.tested ? Math.log(result.tested[1] / result.tested[0]) : null,
        inflation: result.bootstrap?.inflation ?? null,
      });
      if (result.target) outcome.errors.push(Math.log(result.target.sens / player.optimum));
      if (result.peak) {
        outcome.reported++;
        outcome.halves.push(result.peak.halfWidth);
        if (result.peak.interval[0] <= player.optimum && player.optimum <= result.peak.interval[1]) outcome.covered++;
      }
    });
  }
  return outcomes.map(({ errors, verdicts, reported, covered, halves, details }) => {
    const sorted = ascending(errors);
    return { errors, spread: (quantile(sorted, 0.84) - quantile(sorted, 0.16)) / 2, verdicts, reported, covered, medianHalfWidth: quantile(ascending(halves), 0.5), details };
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
const nearby = (extra: Partial<PlayerModel> = {}, s0: number = SIMULATION.S0) => (pick: Rng): PlayerModel => ({
  ...DEFAULT_PLAYER,
  optimum: s0 * Math.exp(pick.uniform(-0.25, 0.25)),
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

  it('plays S0 between the two neighbours, and opens each session in the reverse order of the session before, the first one drawn', () => {
    const firsts = new Set<boolean>();
    for (let seed = 0; seed < 6; seed++) {
      const { sessions } = runProtocol({ ...DEFAULT_PLAYER, optimum: 1.25 }, 1.25, { dpi: 800, mYaw: 0.022 }, 3, seed, { estimate: { repeats: 0 } });
      for (const session of sessions) expect([0, 2, 6].map((order) => session.blocks[order]!.sensitivity)).toEqual([1.25, 1.25, 1.25]);
      const downFirst = sessions.map((session) => session.blocks[1]!.sensitivity < session.blocks[3]!.sensitivity);
      expect(downFirst[1]).toBe(!downFirst[0]);
      expect(downFirst[2]).toBe(downFirst[0]);
      firsts.add(downFirst[0]!);
    }
    expect(firsts.size).toBe(2);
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

/** At least 80% "keep" over 200 runs, less two standard errors (√(0.8 × 0.2 / 200) = 2.8%): 149 runs. */
const FLAT_GUARD = Math.ceil(SIMULATION.RUNS * (0.8 - 2 * Math.sqrt((0.8 * 0.2) / SIMULATION.RUNS)));

describe('simulation: a player without a peak', () => {
  const outcomes = simulate(fixed(SIMULATION.S0, { curvature: 0 }));
  print('flat player', outcomes);

  it(`guard, not the criterion: is told to keep the current sensitivity in at least ${FLAT_GUARD} of ${SIMULATION.RUNS} runs after one, two and three sessions (the criterion, 80% of 1000 runs, is npm run simulate:criterion)`, () => {
    expect(FLAT_GUARD).toBe(149);
    for (const outcome of outcomes) expect(outcome.verdicts.keep ?? 0).toBeGreaterThanOrEqual(FLAT_GUARD);
  });
});

// The runs are made inside the test: the body of a describe is run even when the describe is skipped.
describe.runIf(import.meta.env.MODE === 'criterion')('simulation: the criterion of the flat player', () => {
  it('is told to keep the current sensitivity in at least 80% of 1000 runs (seeds 1000–1999), after one, two and three sessions', () => {
    const outcomes = simulate(fixed(SIMULATION.S0, { curvature: 0 }), 1000, FIRST_SEED);
    print('flat player, the criterion: 1000 runs, seeds 1000–1999', outcomes);
    for (const outcome of outcomes) expect(share(outcome, 'keep')).toBeGreaterThanOrEqual(0.8);
  }, 3600000);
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
    ['six blocks (the protocol until 10 December 2026)', { layout: 'six' }],
    ['six blocks, first three compared with the trend taken out', { layout: 'six', planningTrend: SIMULATION.TREND_LOG_MEAN }],
    ['seven blocks, S0 in the middle too, straight trend in the fit', { estimate: { trend: 'straight' } }],
    ['seven blocks, S0 in the middle too, curved trend in the fit (the protocol now)', {}],
    ['seven blocks, S0 in the middle too, curved trend in the fit, trend taken out in planning', { planningTrend: SIMULATION.TREND_LOG_MEAN }],
    ['six blocks, S0 in place of the fifth block, straight trend in the fit', { layout: 'six-middle-s0', estimate: { trend: 'straight' } }],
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

// --- The studies of 10 December 2026 ----------------------------------------------------------------

/** Runs per scenario in these studies: 2000 where a share of verdicts is compared, 1000 elsewhere. */
const VERDICT_RUNS = 2000;
const STUDY_RUNS = 1000;
const MODE: string = import.meta.env.MODE;

/** The factor the bootstrap was widened by, when it was. */
function printInflation(outcomes: Outcome[]): void {
  outcomes.forEach((o, k) => {
    const factors = ascending(o.details.flatMap((d) => (d.inflation === null ? [] : [d.inflation])));
    if (factors.length === 0) return;
    const mean = factors.reduce((sum, value) => sum + value, 0) / factors.length;
    const above = factors.filter((value) => value > 1).length;
    console.log(`   ${k + 1} session(s): factor above one in ${pct(above / factors.length)}, median ${quantile(factors, 0.5).toFixed(3)}, mean ${mean.toFixed(3)}, 90th percentile ${quantile(factors, 0.9).toFixed(3)}`);
  });
}

/** `--mode mixed-linear`, `mixed-saturating`. */
const mixedShape = (['linear', 'saturating'] as const).find((shape) => MODE === `mixed-${shape}`) ?? null;

describe.runIf(mixedShape !== null)('simulation: a first session of six blocks followed by sessions of seven', () => {
  const trendShape: TrendShape = mixedShape ?? 'linear';
  const layout = (index: number): SessionLayout => (index === 0 ? 'six' : 'seven');
  const choices: Array<[string, RunOptions]> = [
    ['the old session with a straight trend', { layout, estimate: { trend: 'own' } }],
    ['the old session with a curved trend once a session with three blocks at S0 is in the pool (the rule of the app)', { layout, estimate: { trend: 'pooled' } }],
    ['the old session left out of the calculation', { layout, dropFirst: true }],
  ];
  /** The setting of the audit: the hardware and the sensitivity of the first real session. */
  const real: Setup = { sessions: 4, s0: 0.45, hardware: { dpi: 1600, mYaw: SIMULATION.M_YAW } };

  it('compares three ways of reading the old session, after two, three and four sessions in all', () => {
    for (const [name, options] of choices) {
      const label = `mixed, trend ${trendShape}, 1600 DPI and S0 0.45 | ${name}`;
      print(`${label} | flat player, ${VERDICT_RUNS} runs`, simulate(fixed(0.45, { curvature: 0, trendShape }), VERDICT_RUNS, FIRST_SEED, options, real));
      print(`${label} | peak within ±25% of S0, ${STUDY_RUNS} runs`, simulate(nearby({ trendShape }, 0.45), STUDY_RUNS, FIRST_SEED, options, real));
      print(`${label} | peak at S0 × 1.6, ${STUDY_RUNS} runs`, simulate(fixed(0.45 * 1.6, { trendShape }), STUDY_RUNS, FIRST_SEED, options, real));
      print(`${label} | peak at S0 ÷ 1.6, ${STUDY_RUNS} runs`, simulate(fixed(0.45 / 1.6, { trendShape }), STUDY_RUNS, FIRST_SEED, options, real));
    }
    // The same path with the player of the other simulations, to see whether the hardware matters.
    for (const [name, options] of choices) {
      print(
        `mixed, trend ${trendShape}, 800 DPI and S0 1.25 | ${name} | flat player, ${VERDICT_RUNS} runs`,
        simulate(fixed(SIMULATION.S0, { curvature: 0, trendShape }), VERDICT_RUNS, FIRST_SEED, options, { sessions: 4 }),
      );
    }
  }, 14400000);
});

/** `--mode widen-off`, `widen-on`: the same scenarios without and with EstimateOptions.inflate (on in the app since 10 December 2026). */
const widen = MODE === 'widen-on' ? true : MODE === 'widen-off' ? false : null;

describe.runIf(widen !== null)('simulation: the bootstrap moved apart by the scatter of the blocks around the curve', () => {
  const options: RunOptions = { estimate: { inflate: widen === true } };
  const label = widen ? 'widened' : 'not widened';
  const run = (name: string, model: (pick: Rng) => PlayerModel): void => {
    const outcomes = simulate(model, STUDY_RUNS, FIRST_SEED, options);
    print(`${label} | ${name}, ${STUDY_RUNS} runs`, outcomes);
    printInflation(outcomes);
  };

  it('reports the four expectations over 1000 runs', () => {
    run('peak within ±25% of S0', nearby());
    run('flat player', fixed(SIMULATION.S0, { curvature: 0 }));
    run('flat player, block scatter 5%', fixed(SIMULATION.S0, { curvature: 0, blockLogSd: 0.05 }));
    run('flat player, no block scatter', fixed(SIMULATION.S0, { curvature: 0, blockLogSd: 0 }));
    run('peak at S0 × 3', fixed(SIMULATION.S0 * 3));
    run('peak at S0 ÷ 3', fixed(SIMULATION.S0 / 3));
    run('peak at S0 × 1.6', fixed(SIMULATION.S0 * 1.6));
    run('peak at S0 ÷ 1.6', fixed(SIMULATION.S0 / 1.6));
  }, 14400000);

  it('repeats the flat player of the expectations: the same 200 runs', () => {
    print(`${label} | flat player, the ${SIMULATION.RUNS} runs of the expectation`, simulate(fixed(SIMULATION.S0, { curvature: 0 }), SIMULATION.RUNS, FIRST_SEED, options));
  }, 3600000);
});

/** `--mode flat-…`: the flat player under one change each, to see what makes "keep" rarer with more sessions. */
const FLAT_STUDIES: Record<string, { name: string; player?: Partial<PlayerModel>; options?: RunOptions; setup?: Setup }> = {
  'flat-base': { name: 'the protocol as it is' },
  'flat-fixed': { name: 'every session planned like the first, around S0', options: { fixedPlan: true } },
  'flat-noscatter': { name: 'no scatter that moves a whole block', player: { blockLogSd: 0 } },
  'flat-fixed-noscatter': { name: 'every session planned like the first and no block scatter', player: { blockLogSd: 0 }, options: { fixedPlan: true } },
  'flat-mirror': { name: 'every later session planned around the mirror image of T (S0² / T)', options: { mirrorPlan: true } },
  'flat-mirror-noscatter': { name: 'planned around the mirror image of T and no block scatter', player: { blockLogSd: 0 }, options: { mirrorPlan: true } },
  'flat-notrend': { name: 'no trend within a session', player: { trendLogMean: 0, trendLogSd: 0 } },
  'flat-audit': { name: '1600 DPI and S0 0.45, the setting of the audit', setup: { s0: 0.45, hardware: { dpi: 1600, mYaw: SIMULATION.M_YAW } } },
  'flat-five': { name: 'the protocol as it is, five sessions', setup: { sessions: 5 } },
};

/** The widest a first session can test: S0 ÷ 1.35 … S0 × 1.82, and its narrowest: S0 ÷ 1.35 … S0 × 1.35. */
const FIRST_WIDE = Math.log(1.35 * 1.82);
const FIRST_NARROW = Math.log(1.35 * 1.35);

function breakdown(name: string, outcomes: Outcome[]): void {
  console.log(`== ${name}`);
  const median = (values: number[]): number => quantile(ascending(values), 0.5);
  outcomes.forEach((o, k) => {
    const all = o.details;
    const n = all.length;
    const part = (test: (d: Detail) => boolean, of: Detail[] = all): string => (of.length === 0 ? '—' : pct(of.filter(test).length / of.length));
    const moved = all.filter((d) => d.verdict !== 'keep' && d.verdict !== 'insufficient');
    const widths = ascending(all.flatMap((d) => (d.width === null ? [] : [d.width])));
    const times = (width: number): string => `×${Math.exp(width).toFixed(2)}`;
    console.log(
      `   ${k + 1} session(s), ${n} runs: keep ${part((d) => d.verdict === 'keep')}, change ${part((d) => d.verdict === 'change')}, extend-up ${part((d) => d.verdict === 'extend-up')}, extend-down ${part((d) => d.verdict === 'extend-down')}`,
    );
    console.log(
      `      the two rules: gain at least ${pct(SEARCH.MIN_GAIN)} in ${part((d) => d.gain !== null && d.gain >= SEARCH.MIN_GAIN)}, interval of the gain above zero in ${part((d) => d.gainLow !== null && d.gainLow > 0)}, median gain at T ${pct(median(all.flatMap((d) => (d.gain === null ? [] : [d.gain]))))}`,
    );
    console.log(`      tested range, highest over lowest: median ${times(quantile(widths, 0.5))}, 10%–90% ${times(quantile(widths, 0.1))}–${times(quantile(widths, 0.9))}`);
    const groups: Array<[string, (d: Detail) => boolean]> = [
      [`up to ${times(FIRST_NARROW)}`, (d) => d.width !== null && d.width <= FIRST_NARROW + 0.05],
      [`up to ${times(FIRST_WIDE)}`, (d) => d.width !== null && d.width > FIRST_NARROW + 0.05 && d.width <= FIRST_WIDE + 0.05],
      [`wider`, (d) => d.width !== null && d.width > FIRST_WIDE + 0.05],
    ];
    console.log(
      `      keep by tested range: ${groups
        .map(([title, test]) => {
          const of = all.filter(test);
          return `${title}: ${part((d) => d.verdict === 'keep', of)} of ${of.length}`;
        })
        .join('; ')}`,
    );
    const far = Math.log(1.82) + 0.01;
    console.log(
      `      not keep (${moved.length}): T at median ${pct(Math.exp(median(moved.map((d) => Math.abs(d.offset ?? 0)))) - 1)} from S0, beyond S0 × 1.82 or ÷ 1.82 in ${part((d) => Math.abs(d.offset ?? 0) > far, moved)}, above S0 in ${part((d) => (d.offset ?? 0) > 0, moved)}, median gain ${pct(median(moved.map((d) => d.gain ?? 0)))}`,
    );
  });
}

const flatStudy = FLAT_STUDIES[MODE] ?? null;

describe.runIf(flatStudy !== null)('simulation: the flat player and the number of sessions', () => {
  it('breaks the verdicts down', () => {
    const study = flatStudy!;
    const s0 = study.setup?.s0 ?? SIMULATION.S0;
    breakdown(`flat player | ${study.name} | ${VERDICT_RUNS} runs`, simulate(fixed(s0, { curvature: 0, ...study.player }), VERDICT_RUNS, FIRST_SEED, study.options ?? {}, study.setup ?? {}));
  }, 14400000);
});
