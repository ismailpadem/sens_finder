/**
 * The curve of the sensitivity search (spec section 13):
 *
 *   y = a_s + d_s × block order + b × x + c × x²        x = ln(sens), y = ln(score)
 *
 * a and d belong to one session: its level on that day, and its trend from block to block
 * (getting used to the task, or getting tired), which the first and the last block of a
 * session, played at the same sensitivity, make measurable. b and c are shared by all sessions:
 * they are the shape that is looked for. The peak lies at x* = −b / (2c), and only when c < 0.
 *
 * Least squares. x is centred on the mean of the points and the order on the middle of a
 * session, which changes nothing in the fit and keeps the numbers well conditioned.
 *
 * A curved trend (a third term per session, q_s × order²) can be asked for. The app does not
 * use it: it is there for the simulation, which tries a session with a third block at S0.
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

export interface CurveFit {
  /** The curve is written around this x: y = … + b × (x − x0) + c × (x − x0)². */
  x0: number;
  b: number;
  c: number;
  /** q is the curvature of the trend; present only in a fit that was asked for a curved trend. */
  sessions: Array<{ session: number; a: number; d: number; q?: number }>;
  /** x of the peak; null when the curve has none (c ≥ 0). */
  peakX: number | null;
  points: number;
  parameters: number;
  /** Root mean square of the residuals over the degrees of freedom left; null when none are left. */
  residualSd: number | null;
}

const ORDER_CENTRE = (SEARCH.BLOCKS_PER_SESSION - 1) / 2;

/**
 * Everything of a fit that depends on where the points lie but not on their scores. The same
 * blocks are fitted a thousand times in the bootstrap, each time with other scores.
 */
export interface FitDesign {
  x0: number;
  sessions: number[];
  /** The points that enter the fit, as indices into the list the design was made from. */
  used: number[];
  /** Coefficients = solver × y: one row per parameter (a and d of every session, and q with a curved trend; then b, then c). */
  solver: Float64Array[];
  /** The design matrix, one row per used point. */
  rows: Float64Array[];
}

/** How the trend of a session is modelled: a straight line over the block order, or a line and a curvature. */
export type TrendTerms = 1 | 2;

/** null when the points cannot carry the model: too few of them, or sensitivities that do not tell b and c apart. */
export function designOf(points: ReadonlyArray<Omit<FitPoint, 'y'>>, trendTerms: TrendTerms = 1): FitDesign | null {
  const counts = new Map<number, number>();
  for (const p of points) counts.set(p.session, (counts.get(p.session) ?? 0) + 1);
  const used: number[] = [];
  points.forEach((p, i) => {
    if (counts.get(p.session)! >= SEARCH.MIN_BLOCKS_PER_SESSION) used.push(i);
  });
  const sessions = [...new Set(used.map((i) => points[i]!.session))].sort((a, b) => a - b);
  const n = used.length;
  const perSession = 1 + trendTerms;
  const k = perSession * sessions.length + 2;
  if (sessions.length === 0 || n < k) return null;
  let x0 = 0;
  for (const i of used) x0 += points[i]!.x;
  x0 /= n;

  const rows = used.map((i) => {
    const p = points[i]!;
    const row = new Float64Array(k);
    const s = sessions.indexOf(p.session);
    row[perSession * s] = 1;
    row[perSession * s + 1] = p.order - ORDER_CENTRE;
    if (trendTerms === 2) row[perSession * s + 2] = (p.order - ORDER_CENTRE) ** 2;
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
  return { x0, sessions, used, solver, rows };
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

export function fitCurve(points: readonly FitPoint[], trendTerms: TrendTerms = 1): CurveFit | null {
  const design = designOf(points, trendTerms);
  if (!design) return null;
  const y = design.used.map((i) => points[i]!.y);
  const k = design.solver.length;
  const n = y.length;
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
    sessions: design.sessions.map((session, s) => {
      const at = (1 + trendTerms) * s;
      return trendTerms === 2
        ? { session, a: coefficients[at]!, d: coefficients[at + 1]!, q: coefficients[at + 2]! }
        : { session, a: coefficients[at]!, d: coefficients[at + 1]! };
    }),
    peakX: c < 0 ? design.x0 - b / (2 * c) : null,
    points: n,
    parameters: k,
    residualSd: n > k ? Math.sqrt(squares / (n - k)) : null,
  };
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

/** The trend of a session at a block order, relative to the middle of a session. */
export function trendAt(own: { d: number; q?: number }, order: number): number {
  const u = order - ORDER_CENTRE;
  return own.d * u + (own.q ?? 0) * u * u;
}

/** The trend of a session taken out of a score: what the block would have scored in the middle of its session. */
export function withoutTrend(fit: CurveFit, session: number, order: number, y: number): number | null {
  const own = fit.sessions.find((s) => s.session === session);
  if (!own) return null;
  return y - trendAt(own, order);
}
