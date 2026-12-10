/**
 * From scored blocks to an answer (spec section 13): the fitted curve, how sure its peak is,
 * and what to do about it.
 *
 * The uncertainty comes from a bootstrap: the trials of every block are drawn again with
 * replacement, the blocks scored again and the curve fitted again, SEARCH.BOOTSTRAP_REPEATS
 * times. What the bootstrap sees is the scatter of the trials within a block. What it cannot
 * see is anything that moves a whole block (a bad minute, a changed grip) beyond the trend of
 * the session. The residuals of the fit do see it: when the blocks scatter about the curve more
 * than the draws predict, every bootstrap curve is moved away from the fitted one by λ (spec
 * section 13, since 10 December 2026), for the composite and for each sub-score with its own.
 *
 * A turn is drawn with its angle taken out (spec section 13, since 10 December 2026): a 180° turn
 * takes longer than a 90° one, and drawing the turns of a block without regard to their angle
 * would change the mix of angles from draw to draw and so overstate the scatter of a block.
 */
import { SCORING, SEARCH } from '../config';
import { cmPer360 } from '../core/math';
import { roundTo } from '../core/stats';
import { compositeScores, pick, scoreUnits, type SubScoreName, type SubScores, type TimeBasis } from '../scoring/scores';
import { withoutNoisy, type BlockUnits } from '../scoring/units';
import { Rng } from '../tasks/rng';
import { designOf, fitDesign, orderCentre, shapeAt, shapeOf, trendAt, type CurveFit, type FitDesign, type FitPoint, type SessionTrend } from './fit';

export interface SessionBlockInput {
  /** Position in the session, from 0. */
  order: number;
  sensitivity: number;
  units: BlockUnits;
}

/** One session's blocks that may be scored. Sessions are given oldest first. */
export interface SessionInput {
  id: string;
  /** Local calendar day, 'YYYY-MM-DD': sessions count as independent when their days differ. */
  day: string;
  /** The sensitivity in use when the session was played. */
  s0: number;
  /** How many blocks the session was planned with; SEARCH.BLOCKS_PER_SESSION when left out. */
  plannedBlocks?: number;
  blocks: SessionBlockInput[];
}

/** Where the best point of a fitted curve lies: at its peak, or at an end of what was tested. */
export type TargetKind = 'peak' | 'edge-low' | 'edge-high';

export interface Target {
  kind: TargetKind;
  sens: number;
}

export type Verdict =
  /** Not enough scored blocks for a curve. */
  | 'insufficient'
  /** The current sensitivity is within the best range: no need to change. */
  | 'keep'
  /** A peak was found and it is worth changing to. */
  | 'change'
  /** The curve still rises at the upper (lower) end of what was tested: the range must be extended. */
  | 'extend-up'
  | 'extend-down';

export type Confidence = 'low' | 'medium' | 'high';

export interface EstimatePoint {
  sessionId: string;
  session: number;
  order: number;
  sensitivity: number;
  scores: SubScores;
  /** Composite score within its session, with the movement time and with the total time. */
  composite: number | null;
  compositeTotal: number | null;
  /** Did the block enter the fit? */
  used: boolean;
  /**
   * For the graph, both relative to the curve's best point: the block's composite with the
   * level and the trend of its session taken out, and the curve at the block's sensitivity.
   */
  adjusted: number | null;
  fitted: number | null;
  /** The same adjusted composite, relative to the curve at the current sensitivity instead: what the graph draws. */
  relative: number | null;
}

/**
 * A fitted curve over the tested range, for the graph. Every value is relative to the curve's
 * own value at the current sensitivity: 1 there, 1.04 where the curve predicts 4% more.
 */
export interface CurveBand {
  sens: number[];
  fitted: number[];
  /** SEARCH.INTERVAL of the bootstrap curves at each sensitivity; null when the bootstrap gave too little. */
  low: number[] | null;
  high: number[] | null;
}

/** A block in the graph of one sub-score: its score with the level and trend of its session taken out, relative to that sub-score's curve at the current sensitivity. */
export interface CurvePoint {
  sessionId: string;
  session: number;
  order: number;
  sensitivity: number;
  relative: number;
}

/** One sub-score fitted on its own with the same model. */
export interface SubScoreReading extends Target {
  c: number;
  /** Predicted score of this sub-score at its own best point against the current sensitivity; null without a bootstrap. */
  gain: { value: number; interval: [number, number] } | null;
  /** λ of this sub-score's own fit; null without a bootstrap or with `inflate: false`. */
  inflation: number | null;
  /** For the graphs; null unless the estimate was asked for curves. */
  curve: CurveBand | null;
  points: CurvePoint[];
}

export interface PeakEstimate {
  sens: number;
  /** SEARCH.INTERVAL of the bootstrap peaks, each held within the tested range. */
  interval: [number, number];
  /** Half the interval's width as a fraction of the peak. */
  halfWidth: number;
  /** The interval reaches the end of the tested range: the peak may lie beyond it. */
  atLow: boolean;
  atHigh: boolean;
}

export interface Estimate {
  verdict: Verdict;
  /** Sessions that entered the fit, and the distinct days they were played on. */
  sessions: number;
  days: number;
  /** The sensitivity the answer is compared with. */
  current: number;
  points: EstimatePoint[];
  fit: CurveFit | null;
  /** Lowest and highest sensitivity among the fitted blocks. */
  tested: [number, number] | null;
  /** T of the spec: the peak, or the better end of the tested range. The next session is planned around it. */
  target: Target | null;
  /** The peak rounded to SEARCH.RECOMMEND_DECIMALS; only with the verdict 'change'. */
  recommended: number | null;
  peak: PeakEstimate | null;
  /** Where the curve stays above SEARCH.BEST_RANGE_FRACTION of its peak, within the tested range. */
  bestRange: [number, number] | null;
  /** Predicted score at the target against the current sensitivity: 0.04 is 4% more. */
  gain: { value: number; interval: [number, number] } | null;
  confidence: Confidence | null;
  /**
   * `inflation` is λ, by which the bootstrap curves were moved apart; absent when `inflate: false`
   * was asked for. `blockSd` is what the draws predict of a block's scatter: the root of the mean,
   * over the fitted blocks, of the variance of ln(composite) across the draws (σ of λ).
   */
  bootstrap: { repeats: number; used: number; inflation?: number; blockSd: number } | null;
  /** How much the answer rests on a single block; null without an answer. */
  influence: Influence | null;
  /** The composite's curve with its band, for the graph; null when it was not asked for. */
  curve: CurveBand | null;
  /** Other ways to read the same blocks; null when they were not asked for. */
  checks: EstimateChecks | null;
}

export interface EstimateChecks {
  /** The fit with the flick score timed from the target's appearance instead of from the launch. */
  totalTime: Target | null;
  totalTimeAgrees: boolean | null;
  /** The fit without the flick trials whose launch is uncertain, and their share of all flick trials. */
  withoutNoisy: Target | null;
  withoutNoisyAgrees: boolean | null;
  noisyShare: number | null;
  /** Each sub-score fitted on its own. */
  subScores: Record<SubScoreKey, SubScoreReading | null>;
}

/** The fit without one block. */
export interface InfluenceRefit {
  session: number;
  order: number;
  sensitivity: number;
  /** T of the refit and its gain against the current sensitivity; null when it found no curve. */
  target: Target | null;
  gain: number | null;
  /** The design with the trend terms of the full fit could not be built, so the trend rule decided again. */
  ruled: boolean;
}

/**
 * Every block of the fit taken out in turn, the composite of its session computed again from the
 * blocks left and the curve fitted again, each session with the trend terms of the full fit
 * (spec section 14). No bootstrap.
 */
export interface Influence {
  /** One refit per block of the fit. */
  refits: number;
  /** Refits in which the design with the trend terms of the full fit could not be built. */
  ruled: number;
  /** Lowest and highest T over the refits that found one, and how many of them found a peak within their tested range. */
  target: [number, number] | null;
  peaks: number;
  /** Lowest and highest gain, each refit at its own T against the current sensitivity, from its fitted curve. */
  gain: [number, number] | null;
  /** The block whose removal moves the gain furthest from the answer's; its refit's T and gain, null when the refit found none. */
  strongest: InfluenceRefit | null;
  /** Every refit, in the order of the blocks of the fit. */
  blocks: InfluenceRefit[];
}

export type SubScoreKey = 'flick' | 'flickTotal' | 'tracking' | 'turn';
export const SUB_SCORE_KEYS: readonly SubScoreKey[] = ['flick', 'flickTotal', 'tracking', 'turn'];

export interface EstimateOptions {
  /** The sensitivity in use now; the last session's S0 when left out. */
  current?: number;
  repeats?: number;
  seed?: number;
  /** Also fit with the total time, without unsteady trials, and each sub-score alone. */
  checks?: boolean;
  /** Also keep the curves with their bands for the graphs: the composite's, and with `checks` each sub-score's. */
  curves?: boolean;
  /** Weights of the sub-scores in the composite; SCORING.WEIGHTS when left out. */
  weights?: Weights;
  /** Which sessions are fitted with a curved trend; SEARCH.TREND_RULE when left out. The other rules are for the simulation. */
  trend?: TrendRule;
  /**
   * Every bootstrap curve is moved away from the fitted one by λ, which the residuals of the fit
   * give, so that scatter of whole blocks, which the bootstrap cannot see, widens the intervals
   * (true when left out). `false` is for the simulation: the bootstrap as it was until 10 December 2026.
   */
  inflate?: boolean;
  /**
   * Turns are drawn with their angle taken out (true when left out, see angleFactors). `false`
   * draws them without regard to their angle, as until 10 December 2026: for comparisons only.
   */
  turnByAngle?: boolean;
}

/**
 * ln of the factor of each turn angle in one session: over the session's blocks, a turn's
 * ln(time) less the mean of its block, averaged per angle. null when the session has no turns.
 */
export function angleFactors(blocks: ReadonlyArray<Pick<BlockUnits, 'turn'>>): Map<number, number> | null {
  const sums = new Map<number, number>();
  const counts = new Map<number, number>();
  for (const block of blocks) {
    if (block.turn.length < 2) continue;
    const logs = block.turn.map((unit) => Math.log(unit.totalMs));
    const mean = logs.reduce((sum, v) => sum + v, 0) / logs.length;
    block.turn.forEach((unit, i) => {
      sums.set(unit.angleDeg, (sums.get(unit.angleDeg) ?? 0) + logs[i]! - mean);
      counts.set(unit.angleDeg, (counts.get(unit.angleDeg) ?? 0) + 1);
    });
  }
  if (counts.size === 0) return null;
  return new Map([...sums].map(([angle, sum]) => [angle, sum / counts.get(angle)!]));
}

/**
 * Which sessions carry a curvature of their trend in the fit.
 *  - 'own': a session with SEARCH.CURVED_TREND_S0_BLOCKS scored blocks at its own S0.
 *  - 'pooled' (what the app uses): those, and once there is one of them, also every session with
 *    SEARCH.POOLED_TREND_S0_BLOCKS scored blocks at its S0.
 *  - 'straight': none.
 * When the blocks cannot carry the model that results, every session is fitted with a straight trend.
 */
export type TrendRule = 'straight' | 'own' | 'pooled';

export type Weights = Readonly<Record<SubScoreName, number>>;

/**
 * Draws the trials of one block again and scores the draw; equal to scoring the drawn units with
 * the functions of the scoring module.
 *
 * With the angle factors of its session, a turn is drawn with its angle taken out: each turn of
 * the block is divided by the factor of its angle, the spread of these about their mean widened by
 * √(n / (n − 1)) (a bootstrap of n values otherwise sees too little), and each of the block's n
 * places is filled with one of them drawn freely, times the factor of that place's own angle.
 * Without the factors the turns are drawn as they are.
 */
export class BlockSampler {
  private readonly e: Float64Array;
  private readonly reach: Float64Array;
  private readonly diameter: Float64Array;
  private readonly moveMs: Float64Array;
  private readonly totalMs: Float64Array;
  private readonly trackError: Float64Array;
  private readonly trackMs: Float64Array;
  private readonly turnMs: Float64Array;
  /** With the angle taken out: ln(time) less the factor of its angle, widened about the mean; and ln of the factor of each place. */
  private readonly turnPlain: Float64Array | null = null;
  private readonly turnFactor: Float64Array | null = null;
  private readonly picks: Int32Array;
  private readonly scratch: Float64Array;

  constructor(units: BlockUnits, angles: ReadonlyMap<number, number> | null = null) {
    this.e = Float64Array.from(units.flick, (u) => u.e);
    this.reach = Float64Array.from(units.flick, (u) => u.reachDeg);
    this.diameter = Float64Array.from(units.flick, (u) => u.diameterDeg);
    this.moveMs = Float64Array.from(units.flick, (u) => u.moveMs);
    this.totalMs = Float64Array.from(units.flick, (u) => u.totalMs);
    this.trackError = Float64Array.from(units.track, (u) => u.errorDegMs);
    this.trackMs = Float64Array.from(units.track, (u) => u.ms);
    this.turnMs = Float64Array.from(units.turn, (u) => u.totalMs);
    const factors = angles ? units.turn.map((u) => angles.get(u.angleDeg)) : [];
    const n = units.turn.length;
    if (angles && n > 1 && factors.every((f) => f !== undefined)) {
      const plain = units.turn.map((u, i) => Math.log(u.totalMs) - factors[i]!);
      const mean = plain.reduce((sum, v) => sum + v, 0) / n;
      const widen = Math.sqrt(n / (n - 1));
      this.turnPlain = Float64Array.from(plain, (v) => mean + widen * (v - mean));
      this.turnFactor = Float64Array.from(factors as number[]);
    }
    this.picks = new Int32Array(this.e.length);
    this.scratch = new Float64Array(this.turnMs.length);
  }

  /**
   * @param draw an index below n, uniformly; called once per unit, flick first, then tracking, then turns
   * @param out  receives the sub-scores of the draw
   */
  sample(draw: (n: number) => number, out: SubScores): void {
    const flick = this.e.length;
    out.flick = null;
    out.flickTotal = null;
    if (flick > 0) {
      let squares = 0;
      for (let i = 0; i < flick; i++) {
        const j = draw(flick);
        this.picks[i] = j;
        squares += this.e[j]! * this.e[j]!;
      }
      if (flick >= SCORING.MIN_FLICK_TRIALS) {
        const width = SCORING.EFFECTIVE_WIDTH_FACTOR * Math.max(SCORING.MIN_SPREAD, Math.sqrt(squares / flick));
        let bits = 0;
        let move = 0;
        let total = 0;
        for (let i = 0; i < flick; i++) {
          const j = this.picks[i]!;
          bits += Math.log2(this.reach[j]! / (width * this.diameter[j]!) + 1);
          move += this.moveMs[j]!;
          total += this.totalMs[j]!;
        }
        out.flick = move > 0 ? (bits / move) * 1000 : null;
        out.flickTotal = total > 0 ? (bits / total) * 1000 : null;
      }
    }

    const legs = this.trackMs.length;
    let error = 0;
    let ms = 0;
    for (let i = 0; i < legs; i++) {
      const j = draw(legs);
      error += this.trackError[j]!;
      ms += this.trackMs[j]!;
    }
    out.tracking = ms >= SCORING.MIN_TRACK_MS && error > 0 ? ms / error : null;

    const turns = this.turnMs.length;
    out.turn = null;
    if (turns > 0) {
      const sorted = this.scratch;
      for (let i = 0; i < turns; i++) {
        const j = draw(turns);
        const value = this.turnFactor ? Math.exp(this.turnPlain![j]! + this.turnFactor[i]!) : this.turnMs[j]!;
        let k = i;
        while (k > 0 && sorted[k - 1]! > value) {
          sorted[k] = sorted[k - 1]!;
          k--;
        }
        sorted[k] = value;
      }
      if (turns >= SCORING.MIN_TURNS) {
        const median = turns % 2 === 1 ? sorted[(turns - 1) / 2]! : (sorted[turns / 2 - 1]! + sorted[turns / 2]!) / 2;
        out.turn = median > 0 ? 1000 / median : null;
      }
    }
  }
}

/** Value at the share p of an ascending list, between neighbours in proportion. */
export function quantile(sortedValues: ArrayLike<number>, p: number): number {
  const n = sortedValues.length;
  if (n === 0) return Number.NaN;
  const h = Math.min(n - 1, Math.max(0, (n - 1) * p));
  const low = Math.floor(h);
  const high = Math.min(n - 1, low + 1);
  return sortedValues[low]! + (sortedValues[high]! - sortedValues[low]!) * (h - low);
}

/** The best point of a curve within [xMin, xMax]. A peak counts only strictly inside. */
export function locate(shape: { b: number; c: number }, x0: number, xMin: number, xMax: number): { kind: TargetKind; x: number } {
  if (shape.c < 0) {
    const peak = x0 - shape.b / (2 * shape.c);
    if (peak > xMin && peak < xMax) return { kind: 'peak', x: peak };
    return peak <= xMin ? { kind: 'edge-low', x: xMin } : { kind: 'edge-high', x: xMax };
  }
  return shapeAt(shape, x0, xMax) > shapeAt(shape, x0, xMin) ? { kind: 'edge-high', x: xMax } : { kind: 'edge-low', x: xMin };
}

/** Spec section 13: low with one session or a wide interval; high only with three sessions on different days and a narrow one. */
export function confidenceOf(halfWidth: number, sessions: number, days: number): Confidence {
  if (sessions <= 1 || halfWidth > SEARCH.WIDE_INTERVAL) return 'low';
  if (sessions >= SEARCH.HIGH_CONFIDENCE_DAYS && days >= SEARCH.HIGH_CONFIDENCE_DAYS && halfWidth < SEARCH.NARROW_INTERVAL) return 'high';
  return 'medium';
}

interface Reading {
  fitPoints: FitPoint[];
  /** For every fit point: [index of the session, index of the block in it]. */
  origin: Array<[number, number]>;
  design: FitDesign | null;
  fit: CurveFit | null;
  xMin: number;
  xMax: number;
  target: { kind: TargetKind; x: number } | null;
}

const usable = (value: number | null): value is number => value !== null && value > 0;

/** How the trend of each session is fitted for one value per block (see TrendRule). */
export function trendsOf(sessions: readonly SessionInput[], values: ReadonlyArray<ReadonlyArray<number | null>>, rule: TrendRule): SessionTrend[] {
  const atS0 = sessions.map((session, s) => session.blocks.filter((block, i) => usable(values[s]![i]!) && Math.abs(Math.log(block.sensitivity / session.s0)) < 1e-9).length);
  const anchored = atS0.some((count) => count >= SEARCH.CURVED_TREND_S0_BLOCKS);
  return sessions.map((session, s) => {
    const curved = rule !== 'straight' && (atS0[s]! >= SEARCH.CURVED_TREND_S0_BLOCKS || (rule === 'pooled' && anchored && atS0[s]! >= SEARCH.POOLED_TREND_S0_BLOCKS));
    return { terms: curved ? 2 : 1, centre: orderCentre(session.plannedBlocks ?? SEARCH.BLOCKS_PER_SESSION) };
  });
}

/**
 * Fits the curve to one value per block: `values[s][i]` for block i of session s, null when the block has none.
 * @param held the trend of each session, kept as it was in another fit; the rule decides only when that design cannot be built
 */
function read(
  sessions: readonly SessionInput[],
  values: ReadonlyArray<ReadonlyArray<number | null>>,
  rule: TrendRule = SEARCH.TREND_RULE,
  held?: ReadonlyMap<number, SessionTrend>,
): Reading & { ruled: boolean } {
  const fitPoints: FitPoint[] = [];
  const origin: Array<[number, number]> = [];
  sessions.forEach((session, s) => {
    session.blocks.forEach((block, i) => {
      const value = values[s]![i]!;
      if (!usable(value)) return;
      fitPoints.push({ session: s, order: block.order, x: Math.log(block.sensitivity), y: Math.log(value) });
      origin.push([s, i]);
    });
  });
  const trends = trendsOf(sessions, values, rule);
  let design = held ? designOf(fitPoints, (s) => held.get(s) ?? trends[s]!) : null;
  const ruled = held !== undefined && !design;
  if (!design) design = designOf(fitPoints, (s) => trends[s]!);
  // A session that lost blocks may not be able to carry the curvature of its trend: then every trend is straight.
  if (!design && trends.some((trend) => trend.terms === 2)) design = designOf(fitPoints, (s) => ({ ...trends[s]!, terms: 1 }));
  const fit = design
    ? fitDesign(
        design,
        design.used.map((i) => fitPoints[i]!.y),
      )
    : null;
  if (!design || !fit) return { fitPoints, origin, design: null, fit: null, xMin: Number.NaN, xMax: Number.NaN, target: null, ruled };
  let xMin = Number.POSITIVE_INFINITY;
  let xMax = Number.NEGATIVE_INFINITY;
  for (const i of design.used) {
    xMin = Math.min(xMin, fitPoints[i]!.x);
    xMax = Math.max(xMax, fitPoints[i]!.x);
  }
  return { fitPoints, origin, design, fit, xMin, xMax, target: locate(fit, fit.x0, xMin, xMax), ruled };
}

const asTarget = (reading: Reading): Target | null => (reading.target ? { kind: reading.target.kind, sens: Math.exp(reading.target.x) } : null);

const agree = (a: Target | null, b: Target | null): boolean | null =>
  a && b ? Math.abs(Math.log(a.sens / b.sens)) <= Math.log(1 + SEARCH.PEAK_AGREEMENT) : null;

/**
 * T of the spec from the blocks played so far, without the bootstrap: what the next session
 * is planned around. null when there is not enough for a curve yet.
 */
export function planningTarget(sessions: readonly SessionInput[], options: Pick<EstimateOptions, 'weights' | 'trend'> = {}): Target | null {
  const scores = sessions.map((session) => session.blocks.map((block) => scoreUnits(block.units)));
  return asTarget(read(sessions, scores.map((list) => compositeScores(list, 'move', options.weights)), options.trend));
}

/** A bootstrap with fewer usable repeats than this reports no interval. */
const MIN_BOOTSTRAP = 20;

/** SEARCH.CURVE_POINTS values of x, evenly spaced from xMin to xMax. */
function gridOf(xMin: number, xMax: number): number[] {
  const steps = SEARCH.CURVE_POINTS - 1;
  return Array.from({ length: SEARCH.CURVE_POINTS }, (_, i) => xMin + ((xMax - xMin) * i) / steps);
}

/** Collects the bootstrap curves over a grid of x, each relative to its own value at xRef. */
class BandCollector {
  private readonly columns: Float64Array[];
  private count = 0;

  constructor(
    private readonly grid: readonly number[],
    private readonly x0: number,
    private readonly xRef: number,
    repeats: number,
  ) {
    this.columns = grid.map(() => new Float64Array(repeats));
  }

  add(shape: { b: number; c: number }): void {
    const ref = shapeAt(shape, this.x0, this.xRef);
    for (let g = 0; g < this.grid.length; g++) this.columns[g]![this.count] = shapeAt(shape, this.x0, this.grid[g]!) - ref;
    this.count++;
  }

  band(fit: { b: number; c: number }): CurveBand {
    const ref = shapeAt(fit, this.x0, this.xRef);
    const tail = (1 - SEARCH.INTERVAL) / 2;
    const sorted = this.count >= MIN_BOOTSTRAP ? this.columns.map((column) => column.slice(0, this.count).sort()) : null;
    return {
      sens: this.grid.map((x) => Math.exp(x)),
      fitted: this.grid.map((x) => Math.exp(shapeAt(fit, this.x0, x) - ref)),
      low: sorted ? sorted.map((column) => Math.exp(quantile(column, tail))) : null,
      high: sorted ? sorted.map((column) => Math.exp(quantile(column, 1 - tail))) : null,
    };
  }
}

/**
 * λ of spec section 13: sqrt(max(1, (RSS / σ² + K) / (df + K))), K = SEARCH.INFLATION_PRIOR.
 * 1 when the draws show no scatter (σ² = 0).
 */
export function inflationOf(residualSquares: number, freedom: number, variance: number): number {
  if (!(variance > 0)) return 1;
  const k = SEARCH.INFLATION_PRIOR;
  return Math.sqrt(Math.max(1, (residualSquares / variance + k) / (freedom + k)));
}

/**
 * The bootstrap curves of one fit, kept until the scatter of the draws is known. λ² is
 * max(1, (RSS / σ² + K) / (df + K)): RSS / df is what the curve leaves over, σ² the mean over the
 * fitted blocks of what the draws see of a block's scatter, and K (SEARCH.INFLATION_PRIOR) holds
 * λ near 1 while there are few degrees of freedom. Each curve is then moved away from the fitted
 * one by λ; the model is linear in y, so this is the same as moving every drawn ln(score) away
 * from the observed one by λ.
 */
class Draws {
  readonly shapes: Array<{ b: number; c: number }> = [];
  private readonly sums: Float64Array;
  private readonly squares: Float64Array;

  constructor(rows: number) {
    this.sums = new Float64Array(rows);
    this.squares = new Float64Array(rows);
  }

  add(shape: { b: number; c: number }, y: Float64Array): void {
    this.shapes.push(shape);
    for (let row = 0; row < y.length; row++) {
      this.sums[row]! += y[row]!;
      this.squares[row]! += y[row]! * y[row]!;
    }
  }

  /** σ² of λ: the mean over the fitted blocks of the variance of their ln(score) across the draws; 0 with fewer than two draws. */
  variance(): number {
    const draws = this.shapes.length;
    if (draws < 2 || this.sums.length === 0) return 0;
    let variance = 0;
    for (let row = 0; row < this.sums.length; row++) variance += (this.squares[row]! - (this.sums[row]! * this.sums[row]!) / draws) / (draws - 1);
    return variance / this.sums.length;
  }

  /** λ for this fit; 1 when the draws show no scatter. */
  inflation(fit: CurveFit): number {
    return inflationOf(fit.residualSquares, fit.points - fit.parameters, this.variance());
  }

  /** The curves moved apart by `factor`; the very curves of the draws when it is 1. */
  widened(fit: { b: number; c: number }, factor: number): Array<{ b: number; c: number }> {
    if (factor === 1) return this.shapes;
    return this.shapes.map((shape) => ({ b: fit.b + factor * (shape.b - fit.b), c: fit.c + factor * (shape.c - fit.c) }));
  }
}

/** A sub-score read on its own, and what its bootstrap collects. */
interface SubRead {
  key: SubScoreKey;
  reading: Reading;
  value: (scores: SubScores) => number | null;
  y: Float64Array;
  draws: Draws;
}

export function estimate(sessions: readonly SessionInput[], options: EstimateOptions = {}): Estimate {
  const repeats = options.repeats ?? SEARCH.BOOTSTRAP_REPEATS;
  const current = options.current ?? sessions[sessions.length - 1]?.s0 ?? Number.NaN;
  const xCurrent = Math.log(current);
  const scores = sessions.map((session) => session.blocks.map((block) => scoreUnits(block.units)));
  const weights = options.weights ?? SCORING.WEIGHTS;
  const rule = options.trend ?? SEARCH.TREND_RULE;
  const composites = scores.map((list) => compositeScores(list, 'move', weights));
  const compositesTotal = scores.map((list) => compositeScores(list, 'total', weights));
  const main = read(sessions, composites, rule);
  const { fit, design } = main;

  const usedOrigins = new Set((design?.used ?? []).map((i) => main.origin[i]!.join(':')));
  const xTarget = main.target
    ? main.target.kind === 'peak'
      ? Math.log(roundTo(Math.exp(main.target.x), SEARCH.RECOMMEND_DECIMALS))
      : main.target.x
    : Number.NaN;
  const points: EstimatePoint[] = sessions.flatMap((session, s) =>
    session.blocks.map((block, i) => {
      const composite = composites[s]![i]!;
      const own = fit?.sessions.find((entry) => entry.session === s);
      const used = usedOrigins.has(`${s}:${i}`);
      const x = Math.log(block.sensitivity);
      const best = fit ? shapeAt(fit, fit.x0, xTarget) : 0;
      // The block's score as it would have been in the middle of an average session.
      const level = fit && own && used && composite !== null ? Math.log(composite) - own.a - trendAt(own, block.order) : null;
      return {
        sessionId: session.id,
        session: s,
        order: block.order,
        sensitivity: block.sensitivity,
        scores: scores[s]![i]!,
        composite,
        compositeTotal: compositesTotal[s]![i]!,
        used,
        adjusted: level !== null ? Math.exp(level - best) : null,
        fitted: fit ? Math.exp(shapeAt(fit, fit.x0, x) - best) : null,
        relative: fit && level !== null ? Math.exp(level - shapeAt(fit, fit.x0, xCurrent)) : null,
      };
    }),
  );

  const others = options.checks ? checksOf(sessions, scores, compositesTotal, asTarget(main), weights, rule, xCurrent) : null;
  const checks = others?.checks ?? null;
  const usedSessions = fit ? fit.sessions.map((entry) => sessions[entry.session]!) : [];
  const base = {
    sessions: usedSessions.length,
    days: new Set(usedSessions.map((session) => session.day)).size,
    current,
    points,
    checks,
  };
  if (!fit || !design || !main.target) {
    return { ...base, verdict: 'insufficient', fit: null, tested: null, target: null, recommended: null, peak: null, bestRange: null, gain: null, confidence: null, bootstrap: null, influence: null, curve: null };
  }

  const { xMin, xMax } = main;
  const gainOf = (shape: { b: number; c: number }): number => Math.exp(shapeAt(shape, fit.x0, xTarget) - shapeAt(shape, fit.x0, xCurrent)) - 1;
  const influence = influenceOf(sessions, scores, main, weights, rule, xCurrent, gainOf(fit));

  // Bootstrap: the trials of every block are drawn again, and everything after them is done again.
  const rng = new Rng(options.seed ?? SEARCH.BOOTSTRAP_SEED);
  const draw = (n: number): number => Math.floor(rng.next() * n);
  const byAngle = options.turnByAngle ?? true;
  const samplers = sessions.map((session) => {
    const angles = byAngle ? angleFactors(session.blocks.map((block) => block.units)) : null;
    return session.blocks.map((block) => new BlockSampler(block.units, angles));
  });
  const drawn = sessions.map((session) => session.blocks.map((): SubScores => ({ flick: null, flickTotal: null, tracking: null, turn: null })));
  const y = new Float64Array(design.used.length);
  // Only the sessions of the fit are drawn again. A session that is left out (too few scored
  // blocks) would use up random numbers and so move the interval of the others: the same
  // fitted data must give the same interval.
  const fitted = new Set(design.sessions);
  const inflate = options.inflate ?? true;
  // The curves of the draws are kept, and widened once the scatter of the draws is known.
  const draws = new Draws(design.used.length);
  // The sub-scores are read from the same draws, so asking for them moves nothing in the answer.
  // One whose own fit holds a session that the composite's fit leaves out is not drawn again.
  const subs: SubRead[] = (others?.subs ?? [])
    .filter(({ reading }) => reading.design !== null && reading.design.sessions.every((s) => fitted.has(s)))
    .map(({ key, reading, value }) => ({
      key,
      reading,
      value,
      y: new Float64Array(reading.design!.used.length),
      draws: new Draws(reading.design!.used.length),
    }));
  for (let r = 0; r < repeats; r++) {
    const again = sessions.map((_, s) => {
      if (!fitted.has(s)) return null;
      samplers[s]!.forEach((sampler, i) => sampler.sample(draw, drawn[s]![i]!));
      return compositeScores(drawn[s]!, 'move', weights);
    });
    for (const sub of subs) {
      const own = sub.reading;
      let whole = true;
      own.design!.used.forEach((index, row) => {
        const [s, i] = own.origin[index]!;
        const value = sub.value(drawn[s]![i]!);
        if (value === null || !(value > 0)) whole = false;
        else sub.y[row] = Math.log(value);
      });
      if (!whole) continue;
      sub.draws.add(shapeOf(own.design!, sub.y), sub.y);
    }
    let complete = true;
    design.used.forEach((index, row) => {
      const [s, i] = main.origin[index]!;
      const value = again[s]![i]!;
      if (value === null || !(value > 0)) complete = false;
      else y[row] = Math.log(value);
    });
    if (!complete) continue;
    draws.add(shapeOf(design, y), y);
  }
  const inflation = inflate ? draws.inflation(fit) : undefined;
  const peaks: number[] = [];
  const gains: number[] = [];
  const band = options.curves ? new BandCollector(gridOf(xMin, xMax), fit.x0, xCurrent, repeats) : null;
  for (const shape of draws.widened(fit, inflation ?? 1)) {
    peaks.push(locate(shape, fit.x0, xMin, xMax).x);
    gains.push(gainOf(shape));
    band?.add(shape);
  }
  peaks.sort((a, b) => a - b);
  gains.sort((a, b) => a - b);
  const tail = (1 - SEARCH.INTERVAL) / 2;
  const enough = peaks.length >= MIN_BOOTSTRAP;

  for (const sub of subs) {
    const entry = checks?.subScores[sub.key];
    const own = sub.reading;
    if (!entry || !own.fit || !own.target) continue;
    const x0 = own.fit.x0;
    const factor = inflate ? sub.draws.inflation(own.fit) : 1;
    const subGains: number[] = [];
    const subBand = options.curves ? new BandCollector(gridOf(own.xMin, own.xMax), x0, xCurrent, repeats) : null;
    for (const shape of sub.draws.widened(own.fit, factor)) {
      subGains.push(Math.exp(shapeAt(shape, x0, own.target.x) - shapeAt(shape, x0, xCurrent)) - 1);
      subBand?.add(shape);
    }
    subGains.sort((a, b) => a - b);
    if (subGains.length >= MIN_BOOTSTRAP) {
      entry.gain = {
        value: Math.exp(shapeAt(own.fit, x0, own.target.x) - shapeAt(own.fit, x0, xCurrent)) - 1,
        interval: [quantile(subGains, tail), quantile(subGains, 1 - tail)],
      };
      entry.inflation = inflate ? factor : null;
    }
    entry.curve = subBand?.band(own.fit) ?? null;
  }

  const target: Target = { kind: main.target.kind, sens: Math.exp(main.target.x) };
  const gain = enough ? { value: gainOf(fit), interval: [quantile(gains, tail), quantile(gains, 1 - tail)] as [number, number] } : null;
  const worth = gain !== null && gain.value >= SEARCH.MIN_GAIN && gain.interval[0] > 0;

  let peak: PeakEstimate | null = null;
  let bestRange: [number, number] | null = null;
  if (target.kind === 'peak' && enough) {
    const low = quantile(peaks, tail);
    const high = quantile(peaks, 1 - tail);
    peak = {
      sens: target.sens,
      interval: [Math.exp(low), Math.exp(high)],
      halfWidth: (Math.exp(high) - Math.exp(low)) / (2 * target.sens),
      atLow: low <= xMin + 1e-9,
      atHigh: high >= xMax - 1e-9,
    };
    const reach = Math.sqrt(Math.log(SEARCH.BEST_RANGE_FRACTION) / fit.c);
    bestRange = [Math.exp(Math.max(xMin, main.target.x - reach)), Math.exp(Math.min(xMax, main.target.x + reach))];
  }

  const verdict: Verdict = !enough ? 'insufficient' : !worth ? 'keep' : target.kind === 'peak' ? 'change' : target.kind === 'edge-high' ? 'extend-up' : 'extend-down';
  return {
    ...base,
    verdict,
    fit,
    tested: [Math.exp(xMin), Math.exp(xMax)],
    target,
    recommended: verdict === 'change' ? roundTo(target.sens, SEARCH.RECOMMEND_DECIMALS) : null,
    peak,
    bestRange,
    gain,
    confidence: peak ? confidenceOf(peak.halfWidth, base.sessions, base.days) : null,
    bootstrap: inflation === undefined ? { repeats, used: peaks.length, blockSd: Math.sqrt(draws.variance()) } : { repeats, used: peaks.length, inflation, blockSd: Math.sqrt(draws.variance()) },
    influence,
    curve: band?.band(fit) ?? null,
  };
}

/** Every block of the main fit taken out in turn (Influence). */
function influenceOf(
  sessions: readonly SessionInput[],
  scores: SubScores[][],
  main: Reading,
  weights: Weights,
  rule: TrendRule,
  xCurrent: number,
  gain: number,
): Influence {
  const targets: number[] = [];
  const gains: number[] = [];
  const blocks: InfluenceRefit[] = [];
  let peaks = 0;
  let strongest: InfluenceRefit | null = null;
  let furthest = -1;
  // Every session keeps the trend terms of the full fit. Taking out a block at S0 must not turn a
  // curved trend straight by the rule: that would move the peak for a reason that is not the block's.
  const design = main.design;
  const held = new Map<number, SessionTrend>(design ? design.sessions.map((s, k) => [s, design.trends[k]!]) : []);
  for (const index of design?.used ?? []) {
    const [s, i] = main.origin[index]!;
    const without = sessions.map((session, k) => (k === s ? { ...session, blocks: session.blocks.filter((_, j) => j !== i) } : session));
    const values = scores.map((list, k) => compositeScores(k === s ? list.filter((_, j) => j !== i) : list, 'move', weights));
    const reading = read(without, values, rule, held);
    let target: Target | null = null;
    let refitGain: number | null = null;
    if (reading.fit && reading.target) {
      const xT = reading.target.kind === 'peak' ? Math.log(roundTo(Math.exp(reading.target.x), SEARCH.RECOMMEND_DECIMALS)) : reading.target.x;
      target = { kind: reading.target.kind, sens: Math.exp(reading.target.x) };
      refitGain = Math.exp(shapeAt(reading.fit, reading.fit.x0, xT) - shapeAt(reading.fit, reading.fit.x0, xCurrent)) - 1;
      targets.push(target.sens);
      gains.push(refitGain);
      if (target.kind === 'peak') peaks++;
    }
    const block = sessions[s]!.blocks[i]!;
    const refit: InfluenceRefit = { session: s, order: block.order, sensitivity: block.sensitivity, target, gain: refitGain, ruled: reading.ruled };
    blocks.push(refit);
    const distance = refitGain === null ? Number.POSITIVE_INFINITY : Math.abs(refitGain - gain);
    if (distance > furthest) {
      furthest = distance;
      strongest = refit;
    }
  }
  const range = (values: number[]): [number, number] | null => (values.length > 0 ? [Math.min(...values), Math.max(...values)] : null);
  return { refits: blocks.length, ruled: blocks.filter((refit) => refit.ruled).length, target: range(targets), peaks, gain: range(gains), strongest, blocks };
}

function checksOf(
  sessions: readonly SessionInput[],
  scores: SubScores[][],
  compositesTotal: Array<Array<number | null>>,
  main: Target | null,
  weights: Weights,
  rule: TrendRule,
  xCurrent: number,
): { checks: EstimateChecks; subs: Array<Pick<SubRead, 'key' | 'reading' | 'value'>> } {
  const totalTime = asTarget(read(sessions, compositesTotal, rule));
  const cleanScores = sessions.map((session) => session.blocks.map((block) => scoreUnits(withoutNoisy(block.units))));
  const clean = asTarget(read(sessions, cleanScores.map((list) => compositeScores(list, 'move', weights)), rule));
  let flick = 0;
  let noisy = 0;
  for (const session of sessions) {
    for (const block of session.blocks) {
      flick += block.units.flick.length;
      noisy += block.units.flick.filter((unit) => unit.noisy).length;
    }
  }
  const subs: Array<Pick<SubRead, 'key' | 'reading' | 'value'>> = [];
  const alone = (key: SubScoreKey, name: SubScoreName, basis: TimeBasis): SubScoreReading | null => {
    const value = (entry: SubScores): number | null => pick(entry, name, basis);
    const reading = read(sessions, scores.map((list) => list.map(value)), rule);
    const target = asTarget(reading);
    const { fit, design } = reading;
    if (!target || !fit || !design) return null;
    subs.push({ key, reading, value });
    const atCurrent = shapeAt(fit, fit.x0, xCurrent);
    const points: CurvePoint[] = design.used.map((index) => {
      const point = reading.fitPoints[index]!;
      const [s] = reading.origin[index]!;
      const own = fit.sessions.find((entry) => entry.session === s)!;
      return {
        sessionId: sessions[s]!.id,
        session: s,
        order: point.order,
        sensitivity: Math.exp(point.x),
        relative: Math.exp(point.y - own.a - trendAt(own, point.order) - atCurrent),
      };
    });
    return { ...target, c: fit.c, gain: null, inflation: null, curve: null, points };
  };
  return {
    checks: {
      totalTime,
      totalTimeAgrees: agree(main, totalTime),
      withoutNoisy: clean,
      withoutNoisyAgrees: agree(main, clean),
      noisyShare: flick > 0 ? noisy / flick : null,
      subScores: { flick: alone('flick', 'flick', 'move'), flickTotal: alone('flickTotal', 'flick', 'total'), tracking: alone('tracking', 'tracking', 'move'), turn: alone('turn', 'turn', 'move') },
    },
    subs,
  };
}

/** The curve of an estimate at a sensitivity, relative to its best point (1 at the target). */
export function relativeScoreAt(result: Estimate, sens: number): number | null {
  if (!result.fit || !result.target) return null;
  const { fit } = result;
  return Math.exp(shapeAt(fit, fit.x0, Math.log(sens)) - shapeAt(fit, fit.x0, Math.log(result.target.sens)));
}

export interface SensNotes {
  cmPer360: number;
  /** A 180° turn needs more than SEARCH.MOUSEPAD_FRACTION of the mousepad's width. A rough rule, not a barrier. */
  mousepad: boolean;
  /** Outside the range of cm/360 that research found best. */
  outsideResearchRange: boolean;
}

/** Notes that go with a recommended sensitivity (spec section 13). */
export function sensNotes(sens: number, hardware: { dpi: number; mYaw: number; mousepadWidthCm: number }): SensNotes {
  const cm = cmPer360(hardware.dpi, sens, hardware.mYaw);
  return {
    cmPer360: cm,
    mousepad: cm / 2 > SEARCH.MOUSEPAD_FRACTION * hardware.mousepadWidthCm,
    outsideResearchRange: cm < SEARCH.RESEARCH_CM_RANGE[0] || cm > SEARCH.RESEARCH_CM_RANGE[1],
  };
}
