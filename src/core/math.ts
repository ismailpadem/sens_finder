/**
 * CS2 sensitivity math (spec section 6). Pure functions, no state.
 *
 * Matching CS2 goes through "counts -> degrees" only. DPI appears solely in the
 * physical-distance conversions (cm/360, eDPI).
 */
import { CS2, UNITS } from '../config';

const DEG_PER_RAD = 180 / Math.PI;
const RAD_PER_DEG = Math.PI / 180;

function requirePositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number, got ${value}`);
  }
}

/** Degrees of yaw per mouse count. */
export function yawDegPerCount(sensitivity: number, mYaw: number = CS2.M_YAW_DEFAULT): number {
  return sensitivity * mYaw;
}

/** Degrees of pitch per mouse count. m_pitch is fixed in CS2. */
export function pitchDegPerCount(sensitivity: number): number {
  return sensitivity * CS2.M_PITCH;
}

/** Mouse counts needed for a full 360° turn. */
export function countsPer360(sensitivity: number, mYaw: number = CS2.M_YAW_DEFAULT): number {
  requirePositive(sensitivity, 'sensitivity');
  requirePositive(mYaw, 'mYaw');
  return 360 / (sensitivity * mYaw);
}

/** Physical mouse travel for a full 360° turn, in centimetres. */
export function cmPer360(dpi: number, sensitivity: number, mYaw: number = CS2.M_YAW_DEFAULT): number {
  requirePositive(dpi, 'dpi');
  return (countsPer360(sensitivity, mYaw) / dpi) * UNITS.CM_PER_INCH;
}

export function edpi(dpi: number, sensitivity: number): number {
  return dpi * sensitivity;
}

/** Sensitivity that gives the requested cm/360 at this DPI. Inverse of cmPer360. */
export function sensitivityFromCmPer360(dpi: number, cm: number, mYaw: number = CS2.M_YAW_DEFAULT): number {
  requirePositive(dpi, 'dpi');
  requirePositive(cm, 'cm');
  requirePositive(mYaw, 'mYaw');
  return (360 * UNITS.CM_PER_INCH) / (dpi * cm * mYaw);
}

/** Sensitivity that gives the requested eDPI at this DPI. Inverse of edpi. */
export function sensitivityFromEdpi(dpi: number, targetEdpi: number): number {
  requirePositive(dpi, 'dpi');
  return targetEdpi / dpi;
}

/** The sensitivity that turns just as fast at another DPI (same eDPI). */
export function sensitivityAtDpi(sensitivity: number, fromDpi: number, toDpi: number): number {
  requirePositive(toDpi, 'toDpi');
  return (sensitivity * fromDpi) / toDpi;
}

/** CS2's vertical field of view in degrees: 73.74°, the same at every aspect ratio. */
export function verticalFovDeg(): number {
  return 2 * Math.atan(CS2.TAN_HALF_VERTICAL_FOV) * DEG_PER_RAD;
}

/** Horizontal field of view in degrees for an aspect ratio given as width / height. */
export function horizontalFovDeg(aspect: number): number {
  requirePositive(aspect, 'aspect');
  return 2 * Math.atan(CS2.TAN_HALF_VERTICAL_FOV * aspect) * DEG_PER_RAD;
}

/** Scoped turn speed as a fraction of the unscoped speed. */
export function scopedSpeedFactor(zoomSensitivityRatio: number, scopeFovDeg: number): number {
  return zoomSensitivityRatio * (scopeFovDeg / CS2.HIP_FOV_DEG);
}

/** Degrees of yaw per mouse count while scoped. */
export function scopedYawDegPerCount(
  sensitivity: number,
  mYaw: number,
  zoomSensitivityRatio: number,
  scopeFovDeg: number,
): number {
  return yawDegPerCount(sensitivity, mYaw) * scopedSpeedFactor(zoomSensitivityRatio, scopeFovDeg);
}

/**
 * The zoom_sensitivity_ratio at which the crosshair moves across the screen at the
 * same speed scoped and unscoped for small movements (0% monitor distance match).
 */
export function zoomRatioForZeroMonitorDistance(scopeFovDeg: number): number {
  requirePositive(scopeFovDeg, 'scopeFovDeg');
  const hip = CS2.HIP_FOV_DEG;
  const tanRatio = Math.tan((scopeFovDeg / 2) * RAD_PER_DEG) / Math.tan((hip / 2) * RAD_PER_DEG);
  return tanRatio * (hip / scopeFovDeg);
}
