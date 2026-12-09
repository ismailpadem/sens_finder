/**
 * From scored blocks to an answer (spec section 13): the fitted curve, how sure its peak is,
 * and what to do about it.
 *
 * The uncertainty comes from a bootstrap: the trials of every block are drawn again with
 * replacement, the blocks scored again and the curve fitted again, SEARCH.BOOTSTRAP_REPEATS
 * times. What the bootstrap sees is the scatter of the trials within a block. What it cannot
 * see is anything that moves a whole block (a bad minute, a changed grip) beyond the linear
 * trend of the session; the interval is too narrow by that much.
 */
import { SCORING, SEARCH } from '../config';
import { cmPer360 } from '../core/math';
import { roundTo } from '../core/stats';
import { compositeScores, pick, scoreUnits, type SubScores, type TimeBasis } from '../scoring/scores';
import { withoutNoisy, type BlockUnits } from '../scoring/units';
import { Rng } from '../tasks/rng';
import { designOf, fitCurve, shapeAt, shapeOf, type CurveFit, type FitDesign, type FitPoint } from './fit';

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
  bootstrap: { repeats: number; used: number } | null;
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
  subScores: Record<'flick' | 'flickTotal' | 'tracking' | 'turn', (Target & { c: number }) | null>;
}

export interface EstimateOptions {
  /** The sensitivity in use now; the last session's S0 when left out. */
  current?: number;
  repeats?: number;
  seed?: number;
  /** Also fit with the total time, without unsteady trials, and each sub-score alone. */
  checks?: boolean;
}

/** Draws the trials of one block again and scores the draw; equal to scoring the drawn units with the functions of the scoring module. */
export class BlockSampler {
  private readonly e: Float64Array;
  private readonly reach: Float64Array;
  private readonly diameter: Float64Array;
  private readonly moveMs: Float64Array;
  private readonly totalMs: Float64Array;
  private readonly trackError: Float64Array;
  private readonly trackMs: Float64Array;
  private readonly turnMs: Float64Array;
  private readonly picks: Int32Array;
  private readonly scratch: Float64Array;

  constructor(units: BlockUnits) {
    this.e = Float64Array.from(units.flick, (u) => u.e);
    this.reach = Float64Array.from(units.flick, (u) => u.reachDeg);
    this.diameter = Float64Array.from(units.flick, (u) => u.diameterDeg);
    this.moveMs = Float64Array.from(units.flick, (u) => u.moveMs);
    this.totalMs = Float64Array.from(units.flick, (u) => u.totalMs);
    this.trackError = Float64Array.from(units.track, (u) => u.errorDegMs);
    this.trackMs = Float64Array.from(units.track, (u) => u.ms);
    this.turnMs = Float64Array.from(units.turn, (u) => u.totalMs);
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
        const value = this.turnMs[draw(turns)]!;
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

/** Fits the curve to one value per block: `values[s][i]` for block i of session s, null when the block has none. */
function read(sessions: readonly SessionInput[], values: ReadonlyArray<ReadonlyArray<number | null>>): Reading {
  const fitPoints: FitPoint[] = [];
  const origin: Array<[number, number]> = [];
  sessions.forEach((session, s) => {
    session.blocks.forEach((block, i) => {
      const value = values[s]![i]!;
      if (value === null || !(value > 0)) return;
      fitPoints.push({ session: s, order: block.order, x: Math.log(block.sensitivity), y: Math.log(value) });
      origin.push([s, i]);
    });
  });
  const design = designOf(fitPoints);
  const fit = design ? fitCurve(fitPoints) : null;
  if (!design || !fit) return { fitPoints, origin, design: null, fit: null, xMin: Number.NaN, xMax: Number.NaN, target: null };
  let xMin = Number.POSITIVE_INFINITY;
  let xMax = Number.NEGATIVE_INFINITY;
  for (const i of design.used) {
    xMin = Math.min(xMin, fitPoints[i]!.x);
    xMax = Math.max(xMax, fitPoints[i]!.x);
  }
  return { fitPoints, origin, design, fit, xMin, xMax, target: locate(fit, fit.x0, xMin, xMax) };
}

const asTarget = (reading: Reading): Target | null => (reading.target ? { kind: reading.target.kind, sens: Math.exp(reading.target.x) } : null);

const agree = (a: Target | null, b: Target | null): boolean | null =>
  a && b ? Math.abs(Math.log(a.sens / b.sens)) <= Math.log(1 + SEARCH.PEAK_AGREEMENT) : null;

/**
 * T of the spec from the blocks played so far, without the bootstrap: what the next session
 * is planned around. null when there is not enough for a curve yet.
 */
export function planningTarget(sessions: readonly SessionInput[]): Target | null {
  const scores = sessions.map((session) => session.blocks.map((block) => scoreUnits(block.units)));
  return asTarget(read(sessions, scores.map((list) => compositeScores(list, 'move'))));
}

export function estimate(sessions: readonly SessionInput[], options: EstimateOptions = {}): Estimate {
  const repeats = options.repeats ?? SEARCH.BOOTSTRAP_REPEATS;
  const current = options.current ?? sessions[sessions.length - 1]?.s0 ?? Number.NaN;
  const scores = sessions.map((session) => session.blocks.map((block) => scoreUnits(block.units)));
  const composites = scores.map((list) => compositeScores(list, 'move'));
  const compositesTotal = scores.map((list) => compositeScores(list, 'total'));
  const main = read(sessions, composites);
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
      return {
        sessionId: session.id,
        session: s,
        order: block.order,
        sensitivity: block.sensitivity,
        scores: scores[s]![i]!,
        composite,
        compositeTotal: compositesTotal[s]![i]!,
        used,
        adjusted:
          fit && own && used && composite !== null
            ? Math.exp(Math.log(composite) - own.a - own.d * (block.order - (SEARCH.BLOCKS_PER_SESSION - 1) / 2) - best)
            : null,
        fitted: fit ? Math.exp(shapeAt(fit, fit.x0, x) - best) : null,
      };
    }),
  );

  const checks = options.checks ? checksOf(sessions, scores, compositesTotal, asTarget(main)) : null;
  const usedSessions = fit ? fit.sessions.map((entry) => sessions[entry.session]!) : [];
  const base = {
    sessions: usedSessions.length,
    days: new Set(usedSessions.map((session) => session.day)).size,
    current,
    points,
    checks,
  };
  if (!fit || !design || !main.target) {
    return { ...base, verdict: 'insufficient', fit: null, tested: null, target: null, recommended: null, peak: null, bestRange: null, gain: null, confidence: null, bootstrap: null };
  }

  const { xMin, xMax } = main;
  const xCurrent = Math.log(current);
  const gainOf = (shape: { b: number; c: number }): number => Math.exp(shapeAt(shape, fit.x0, xTarget) - shapeAt(shape, fit.x0, xCurrent)) - 1;

  // Bootstrap: the trials of every block are drawn again, and everything after them is done again.
  const rng = new Rng(options.seed ?? SEARCH.BOOTSTRAP_SEED);
  const draw = (n: number): number => Math.floor(rng.next() * n);
  const samplers = sessions.map((session) => session.blocks.map((block) => new BlockSampler(block.units)));
  const drawn = sessions.map((session) => session.blocks.map((): SubScores => ({ flick: null, flickTotal: null, tracking: null, turn: null })));
  const y = new Float64Array(design.used.length);
  // Only the sessions of the fit are drawn again. A session that is left out (too few scored
  // blocks) would use up random numbers and so move the interval of the others: the same
  // fitted data must give the same interval.
  const fitted = new Set(design.sessions);
  const peaks: number[] = [];
  const gains: number[] = [];
  for (let r = 0; r < repeats; r++) {
    const again = sessions.map((_, s) => {
      if (!fitted.has(s)) return null;
      samplers[s]!.forEach((sampler, i) => sampler.sample(draw, drawn[s]![i]!));
      return compositeScores(drawn[s]!, 'move');
    });
    let complete = true;
    design.used.forEach((index, row) => {
      const [s, i] = main.origin[index]!;
      const value = again[s]![i]!;
      if (value === null || !(value > 0)) complete = false;
      else y[row] = Math.log(value);
    });
    if (!complete) continue;
    const shape = shapeOf(design, y);
    peaks.push(locate(shape, fit.x0, xMin, xMax).x);
    gains.push(gainOf(shape));
  }
  peaks.sort((a, b) => a - b);
  gains.sort((a, b) => a - b);
  const tail = (1 - SEARCH.INTERVAL) / 2;
  const enough = peaks.length >= 20;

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
    bootstrap: { repeats, used: peaks.length },
  };
}

function checksOf(
  sessions: readonly SessionInput[],
  scores: SubScores[][],
  compositesTotal: Array<Array<number | null>>,
  main: Target | null,
): EstimateChecks {
  const totalTime = asTarget(read(sessions, compositesTotal));
  const cleanScores = sessions.map((session) => session.blocks.map((block) => scoreUnits(withoutNoisy(block.units))));
  const clean = asTarget(read(sessions, cleanScores.map((list) => compositeScores(list, 'move'))));
  let flick = 0;
  let noisy = 0;
  for (const session of sessions) {
    for (const block of session.blocks) {
      flick += block.units.flick.length;
      noisy += block.units.flick.filter((unit) => unit.noisy).length;
    }
  }
  const alone = (name: 'flick' | 'tracking' | 'turn', basis: TimeBasis): (Target & { c: number }) | null => {
    const reading = read(sessions, scores.map((list) => list.map((entry) => pick(entry, name, basis))));
    const target = asTarget(reading);
    return target && reading.fit ? { ...target, c: reading.fit.c } : null;
  };
  return {
    totalTime,
    totalTimeAgrees: agree(main, totalTime),
    withoutNoisy: clean,
    withoutNoisyAgrees: agree(main, clean),
    noisyShare: flick > 0 ? noisy / flick : null,
    subScores: { flick: alone('flick', 'move'), flickTotal: alone('flick', 'total'), tracking: alone('tracking', 'move'), turn: alone('turn', 'move') },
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
