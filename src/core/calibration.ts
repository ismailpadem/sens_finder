/** Calibration math (spec section 9). Pure functions. */
import { CALIBRATION, UNITS } from '../config';
import { mean, roundTo, spreadFraction } from './stats';

const DEG_PER_RAD = 180 / Math.PI;

/** One stop-to-stop stroke: the net counts reported while the button was held. */
export interface Stroke {
  dx: number;
  dy: number;
  durationMs: number;
}

/** Length of the net displacement in counts. Independent of how the mouse is rotated. */
export function netCounts(dx: number, dy: number): number {
  return Math.hypot(dx, dy);
}

/** DPI from the net displacement, not from dx alone (spec 9.2). */
export function dpiFromStroke(dx: number, dy: number, distanceCm: number): number {
  if (!(distanceCm > 0)) throw new RangeError(`distanceCm must be positive, got ${distanceCm}`);
  return netCounts(dx, dy) / (distanceCm / UNITS.CM_PER_INCH);
}

/**
 * How far the mouse is rotated against its direction of travel, in degrees.
 * Positive is clockwise seen from above. The sign is the same for strokes to the
 * right and to the left, so repeats in both directions can be averaged.
 */
export function mouseRotationDeg(dx: number, dy: number): number {
  if (dx === 0 && dy === 0) return 0;
  const along = Math.abs(dx);
  const across = dx < 0 ? -dy : dy;
  // A clockwise-rotated mouse reports a rightward stroke with negative dy.
  const deg = -Math.atan2(across, along) * DEG_PER_RAD;
  return deg === 0 ? 0 : deg;
}

/** Share of the horizontal counts lost to a rotation of this many degrees: 1 − cos. */
export function yawLossFraction(rotationDeg: number): number {
  return 1 - Math.cos(rotationDeg / DEG_PER_RAD);
}

export type DpiVerdict =
  | { code: 'normal'; deviation: number }
  | { code: 'unit-error'; deviation: number; factor: number }
  | { code: 'mismatch'; deviation: number }
  | { code: 'no-reference' };

/** Compare measured with declared DPI (spec 9.2). */
export function classifyDpi(measuredDpi: number, declaredDpi: number | null): DpiVerdict {
  if (declaredDpi === null || !(declaredDpi > 0)) return { code: 'no-reference' };
  const ratio = measuredDpi / declaredDpi;
  const deviation = ratio - 1;
  if (Math.abs(deviation) <= CALIBRATION.DPI_TOLERANCE) return { code: 'normal', deviation };
  let best: { factor: number; error: number } | null = null;
  for (const factor of CALIBRATION.DPI_SUSPECT_FACTORS) {
    const error = Math.abs(ratio / factor - 1);
    if (error <= CALIBRATION.DPI_SUSPECT_TOLERANCE && (best === null || error < best.error)) {
      best = { factor, error };
    }
  }
  return best ? { code: 'unit-error', deviation, factor: best.factor } : { code: 'mismatch', deviation };
}

export interface StrokeResult extends Stroke {
  net: number;
  dpi: number;
  rotationDeg: number;
  speedCmPerSec: number | null;
}

export interface DpiSummary {
  distanceCm: number;
  declaredDpi: number | null;
  strokes: StrokeResult[];
  meanDpi: number;
  /** Mean of |Σdx|: the horizontal counts between the stops, the basis of the 360° check. */
  meanAbsDx: number;
  meanNet: number;
  meanRotationDeg: number;
  maxAbsRotationDeg: number;
  /** (max − min) / mean of the per-stroke DPI values. */
  spread: number;
  verdict: DpiVerdict;
  warnings: Array<'spread' | 'tilt'>;
}

export function describeStroke(stroke: Stroke, distanceCm: number): StrokeResult {
  return {
    ...stroke,
    net: netCounts(stroke.dx, stroke.dy),
    dpi: dpiFromStroke(stroke.dx, stroke.dy, distanceCm),
    rotationDeg: mouseRotationDeg(stroke.dx, stroke.dy),
    speedCmPerSec: stroke.durationMs > 0 ? distanceCm / (stroke.durationMs / 1000) : null,
  };
}

export function summarizeDpi(strokes: readonly Stroke[], distanceCm: number, declaredDpi: number | null): DpiSummary {
  if (strokes.length === 0) throw new RangeError('summarizeDpi needs at least one stroke');
  const results = strokes.map((s) => describeStroke(s, distanceCm));
  const dpis = results.map((r) => r.dpi);
  const meanDpi = mean(dpis)!;
  const rotations = results.map((r) => r.rotationDeg);
  const maxAbsRotationDeg = Math.max(...rotations.map((r) => Math.abs(r)));
  const spread = spreadFraction(dpis) ?? 0;
  const warnings: DpiSummary['warnings'] = [];
  if (spread > CALIBRATION.MAX_REPEAT_SPREAD) warnings.push('spread');
  if (maxAbsRotationDeg > CALIBRATION.TILT_WARN_DEG) warnings.push('tilt');
  return {
    distanceCm,
    declaredDpi,
    strokes: results,
    meanDpi,
    meanAbsDx: mean(results.map((r) => Math.abs(r.dx)))!,
    meanNet: mean(results.map((r) => r.net))!,
    meanRotationDeg: mean(rotations)!,
    maxAbsRotationDeg,
    spread,
    verdict: classifyDpi(meanDpi, declaredDpi),
    warnings,
  };
}

/**
 * The sensitivity at which the stop-to-stop movement is exactly one full turn (spec 9.3).
 * Yaw uses dx only, so this takes the horizontal counts, not the net displacement.
 * Rounded to what will be typed into the CS2 console; the app must use the same rounded value.
 */
export function sensFor360(absDx: number, mYaw: number): number {
  if (!(absDx > 0)) throw new RangeError(`absDx must be positive, got ${absDx}`);
  if (!(mYaw > 0)) throw new RangeError(`mYaw must be positive, got ${mYaw}`);
  return roundTo(360 / (absDx * mYaw), CALIBRATION.SENS360_DECIMALS);
}

/** Signed distance of a turn from one full revolution, in degrees. Positive is past 360°. */
export function turnResidualDeg(yawDeg: number): number {
  return Math.abs(yawDeg) - 360;
}

export interface TurnSummary {
  sens360: number;
  residualsDeg: number[];
  meanResidualDeg: number;
  maxAbsResidualDeg: number;
  /** Largest |residual| as a fraction of a full turn. */
  maxAbsFraction: number;
  toleranceDeg: number;
  pass: boolean;
}

export function summarizeTurns(sens360: number, yawsDeg: readonly number[]): TurnSummary {
  if (yawsDeg.length === 0) throw new RangeError('summarizeTurns needs at least one turn');
  const residualsDeg = yawsDeg.map(turnResidualDeg);
  const maxAbsResidualDeg = Math.max(...residualsDeg.map((r) => Math.abs(r)));
  const toleranceDeg = 360 * CALIBRATION.TURN_TOLERANCE;
  return {
    sens360,
    residualsDeg,
    meanResidualDeg: mean(residualsDeg)!,
    maxAbsResidualDeg,
    maxAbsFraction: maxAbsResidualDeg / 360,
    toleranceDeg,
    pass: maxAbsResidualDeg <= toleranceDeg,
  };
}

export interface AccelSummary {
  slowMeanCounts: number;
  fastMeanCounts: number;
  slowMeanMs: number;
  fastMeanMs: number;
  /** (fast − slow) / mean of both. Positive means fast strokes reported more counts. */
  difference: number;
  /** How many times faster the fast strokes were. */
  speedRatio: number;
  /** (max − min) / mean of the counts within each speed. */
  slowSpread: number;
  fastSpread: number;
  /**
   * True when the strokes of one speed scatter more than CALIBRATION.ACCEL_MAX_GROUP_SPREAD.
   * The means are then not comparable and neither of the two verdicts below is given.
   */
  inconclusive: boolean;
  /** True when the count difference exceeds CALIBRATION.ACCEL_MAX_DIFF. */
  accelerationSuspected: boolean;
  /** True when the fast strokes were not clearly faster, so the check says little. */
  speedsTooClose: boolean;
}

export function summarizeAccel(slow: readonly Stroke[], fast: readonly Stroke[]): AccelSummary {
  if (slow.length === 0 || fast.length === 0) throw new RangeError('summarizeAccel needs strokes at both speeds');
  const slowCounts = slow.map((s) => netCounts(s.dx, s.dy));
  const fastCounts = fast.map((s) => netCounts(s.dx, s.dy));
  const slowMeanCounts = mean(slowCounts)!;
  const fastMeanCounts = mean(fastCounts)!;
  // The scatter inside each speed comes first: only repeatable strokes can be compared.
  const slowSpread = spreadFraction(slowCounts) ?? 0;
  const fastSpread = spreadFraction(fastCounts) ?? 0;
  const inconclusive = slowSpread > CALIBRATION.ACCEL_MAX_GROUP_SPREAD || fastSpread > CALIBRATION.ACCEL_MAX_GROUP_SPREAD;
  const slowMeanMs = mean(slow.map((s) => s.durationMs))!;
  const fastMeanMs = mean(fast.map((s) => s.durationMs))!;
  const difference = (fastMeanCounts - slowMeanCounts) / ((fastMeanCounts + slowMeanCounts) / 2);
  const speedRatio = fastMeanMs > 0 ? slowMeanMs / fastMeanMs : Number.POSITIVE_INFINITY;
  return {
    slowMeanCounts,
    fastMeanCounts,
    slowMeanMs,
    fastMeanMs,
    difference,
    speedRatio,
    slowSpread,
    fastSpread,
    inconclusive,
    accelerationSuspected: !inconclusive && Math.abs(difference) > CALIBRATION.ACCEL_MAX_DIFF,
    speedsTooClose: !inconclusive && speedRatio < CALIBRATION.ACCEL_MIN_SPEED_RATIO,
  };
}
