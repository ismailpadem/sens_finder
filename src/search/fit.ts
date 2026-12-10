/**
 * The curve of the sensitivity search (spec section 13):
 *
 *   y = a_s + d_s × u + [q_s × u²] + b × x + c × x²      x = ln(sens), y = ln(score),
 *                                                        u = block order − middle of the session
 *
 * a, d and q belong to one session: its level on that day, and its trend from block to block
 * (getting used to the task, or getting tired). Blocks played at the same sensitivity make the
 * trend measurable: two of them give its slope d, three also how it bends (q). Whether a
 * session carries q is decided by the caller. b and c are shared by all sessions: they are the
 * shape that is looked for. The peak lies at x* = −b / (2c), and only when c < 0.
 *
 * Least squares. x is centred on the mean of the points and the order on the middle of the
 * session as it was planned, which changes nothing in the curve and keeps the numbers well
 * conditioned. With the order centred there, d is also the mean trend per block from the
 * first block of the session to its last.
 */
import { SEARCH } from '../config';

export interface FitPoint {
  /** Any number that tells the sessions apart. */
  session: number;
  /** Position of the block in its session, from 0. */
  order: number;
  x: number;
  y: number;
}

/** How the trend of a session is modelled: a straight line over the block order, or a line and a curvature. */
export type TrendTerms = 1 | 2;

export interface SessionTrend {
  terms: TrendTerms;
  /** The block order the trend is written around: the middle of the session as it was planned. */
  centre: number;
}

/** The middle of a session of `blocks` blocks, as a block order. */
export const orderCentre = (blocks: number): number => (blocks - 1) / 2;

const STRAIGHT: SessionTrend = { terms: 1, centre: orderCentre(SEARCH.BLOCKS_PER_SESSION) };

export interface SessionFit {
  session: number;
  a: number;
  d: number;
  /** The curvature of the trend; present only in a session that was fitted with one. */
  q?: number;
  centre: number;
}

export interface CurveFit {
  /** The curve is written around this x: y = … + b × (x − x0) + c × (x − x0)². */
  x0: number;
  b: number;
  c: number;
  sessions: SessionFit[];
  /** x of the peak; null when the curve has none (c ≥ 0). */
  peakX: number | null;
  points: number;
  parameters: number;
  /** Sum of the squared residuals. */
  residualSquares: number;
  /** Root mean square of the residuals over the degrees of freedom left; null when none are left. */
  residualSd: number | null;
}

/**
 * Everything of a fit that depends on where the points lie but not on their scores. The same
 * blocks are fitted a thousand times in the bootstrap, each time with other scores.
 */
export interface FitDesign {
  x0: number;
  sessions: number[];
  /** The trend of each of those sessions, and the column its parameters start at. */
  trends: SessionTrend[];
  offsets: number[];
  /** The points that enter the fit, as indices into the list the design was made from. */
  used: number[];
  /** Coefficients = solver × y: one row per parameter (a, d and with a curved trend q of every session; then b, then c). */
  solver: Float64Array[];
  /** The design matrix, one row per used point. */
  rows: Float64Array[];
}

/**
 * null when the points cannot carry the model: too few of them, or sensitivities that do not tell b and c apart.
 * @param trendOf the trend of a session; a straight line around the middle of a session of today's length when left out
 */
export function designOf(points: ReadonlyArray<Omit<FitPoint, 'y'>>, trendOf: (session: number) => SessionTrend = () => STRAIGHT): FitDesign | null {
  const counts = new Map<number, number>();
  for (const p of points) counts.set(p.session, (counts.get(p.session) ?? 0) + 1);
  const used: number[] = [];
  points.forEach((p, i) => {
    if (counts.get(p.session)! >= SEARCH.MIN_BLOCKS_PER_SESSION) used.push(i);
  });
  const sessions = [...new Set(used.map((i) => points[i]!.session))].sort((a, b) => a - b);
  const trends = sessions.map((session) => trendOf(session));
  const offsets: number[] = [];
  let k = 0;
  for (const trend of trends) {
    offsets.push(k);
    k += 1 + trend.terms;
  }
  k += 2;
  const n = used.length;
  if (sessions.length === 0 || n < k) return null;
  let x0 = 0;
  for (const i of used) x0 += points[i]!.x;
  x0 /= n;

  const rows = used.map((i) => {
    const p = points[i]!;
    const row = new Float64Array(k);
    const s = sessions.indexOf(p.session);
    const at = offsets[s]!;
    const u = p.order - trends[s]!.centre;
    row[at] = 1;
    row[at + 1] = u;
    if (trends[s]!.terms === 2) row[at + 2] = u * u;
    row[k - 2] = p.x - x0;
    row[k - 1] = (p.x - x0) ** 2;
    return row;
  });

  // Columns are brought to unit length, so that one tolerance serves for every pivot.
  const scale = new Float64Array(k);
  for (let j = 0; j < k; j++) {
    let sum = 0;
    for (const row of rows) sum += row[j]! * row[j]!;
    if (!(sum > 0)) return null;
    scale[j] = Math.sqrt(sum);
  }
  // Normal equations (XᵀX) P = Xᵀ, solved for all right-hand sides at once by Gauss–Jordan elimination.
  const m = Array.from({ length: k }, () => new Float64Array(k + n));
  for (let r = 0; r < n; r++) {
    const row = rows[r]!;
    for (let i = 0; i < k; i++) {
      const xi = row[i]! / scale[i]!;
      if (xi === 0) continue;
      m[i]![k + r] = xi;
      for (let j = 0; j < k; j++) m[i]![j]! += xi * (row[j]! / scale[j]!);
    }
  }
  for (let col = 0; col < k; col++) {
    let pivot = col;
    for (let r = col + 1; r < k; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < 1e-9) return null;
    if (pivot !== col) [m[pivot], m[col]] = [m[col]!, m[pivot]!];
    const lead = m[col]![col]!;
    for (let j = col; j < k + n; j++) m[col]![j]! /= lead;
    for (let r = 0; r < k; r++) {
      if (r === col) continue;
      const factor = m[r]![col]!;
      if (factor === 0) continue;
      for (let j = col; j < k + n; j++) m[r]![j]! -= factor * m[col]![j]!;
    }
  }
  const solver = m.map((row, i) => row.slice(k).map((value) => value / scale[i]!));
  return { x0, sessions, trends, offsets, used, solver, rows };
}

/** b and c for the scores `y` of the design's points (in the order of `design.used`). */
export function shapeOf(design: FitDesign, y: ArrayLike<number>): { b: number; c: number } {
  const k = design.solver.length;
  const forB = design.solver[k - 2]!;
  const forC = design.solver[k - 1]!;
  let b = 0;
  let c = 0;
  for (let i = 0; i < forB.length; i++) {
    b += forB[i]! * y[i]!;
    c += forC[i]! * y[i]!;
  }
  return { b, c };
}

/** The fit of a design to the scores `y` of its points (in the order of `design.used`). */
export function fitDesign(design: FitDesign, y: ArrayLike<number>): CurveFit {
  const k = design.solver.length;
  const n = design.used.length;
  const coefficients = design.solver.map((row) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += row[i]! * y[i]!;
    return sum;
  });
  let squares = 0;
  for (let i = 0; i < n; i++) {
    let fitted = 0;
    for (let j = 0; j < k; j++) fitted += design.rows[i]![j]! * coefficients[j]!;
    squares += (y[i]! - fitted) ** 2;
  }
  const b = coefficients[k - 2]!;
  const c = coefficients[k - 1]!;
  return {
    x0: design.x0,
    b,
    c,
    sessions: design.sessions.map((session, s): SessionFit => {
      const at = design.offsets[s]!;
      const { terms, centre } = design.trends[s]!;
      return terms === 2
        ? { session, a: coefficients[at]!, d: coefficients[at + 1]!, q: coefficients[at + 2]!, centre }
        : { session, a: coefficients[at]!, d: coefficients[at + 1]!, centre };
    }),
    peakX: c < 0 ? design.x0 - b / (2 * c) : null,
    points: n,
    parameters: k,
    residualSquares: squares,
    residualSd: n > k ? Math.sqrt(squares / (n - k)) : null,
  };
}

export function fitCurve(points: readonly FitPoint[], trendOf?: (session: number) => SessionTrend): CurveFit | null {
  const design = designOf(points, trendOf);
  if (!design) return null;
  return fitDesign(
    design,
    design.used.map((i) => points[i]!.y),
  );
}

/** The shape of the curve at x, without any session's level and trend: b × (x − x0) + c × (x − x0)². */
export function shapeAt(shape: { b: number; c: number }, x0: number, x: number): number {
  const u = x - x0;
  return shape.b * u + shape.c * u * u;
}

/** What the fit predicts for a block of a session: its level and trend, and the shape at x. */
export function fittedAt(fit: CurveFit, session: number, order: number, x: number): number | null {
  const own = fit.sessions.find((s) => s.session === session);
  if (!own) return null;
  return own.a + trendAt(own, order) + shapeAt(fit, fit.x0, x);
}

/** The trend of a session at a block order, relative to the middle of the session. */
export function trendAt(own: Pick<SessionFit, 'd' | 'q' | 'centre'>, order: number): number {
  const u = order - own.centre;
  return own.d * u + (own.q ?? 0) * u * u;
}

/**
 * The mean trend per block over the first and over the second half of a session, for one that
 * was fitted with a curved trend; null for a straight one, whose trend is d throughout.
 */
export function trendHalves(own: Pick<SessionFit, 'd' | 'q' | 'centre'>): [number, number] | null {
  if (own.q === undefined) return null;
  return [own.d - own.q * own.centre, own.d + own.q * own.centre];
}

/** The trend of a session taken out of a score: what the block would have scored in the middle of its session. */
export function withoutTrend(fit: CurveFit, session: number, order: number, y: number): number | null {
  const own = fit.sessions.find((s) => s.session === session);
  if (!own) return null;
  return y - trendAt(own, order);
}
