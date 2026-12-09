/**
 * Turns raw mouse counts into a view direction (spec section 7).
 *
 * Counts are applied as they arrive, per event: no smoothing, no acceleration,
 * no prediction, no rounding, no per-frame batching (spec rule 4).
 */
import { CS2, INPUT } from '../config';
import { pitchDegPerCount, yawDegPerCount } from './math';

export interface AimConversion {
  sensitivity: number;
  /** Degrees per count at sensitivity 1, horizontal. */
  mYaw: number;
}

/**
 * View direction in double-precision degrees.
 * Yaw grows when turning right and is never wrapped, so a turn of several
 * revolutions keeps its sign and size. Pitch is positive looking up.
 */
export class AimState {
  yawDeg = 0;
  pitchDeg = 0;
  private yawPerCount: number;
  private pitchPerCount: number;

  constructor(conversion: AimConversion = { sensitivity: 1, mYaw: CS2.M_YAW_DEFAULT }) {
    this.yawPerCount = yawDegPerCount(conversion.sensitivity, conversion.mYaw);
    this.pitchPerCount = pitchDegPerCount(conversion.sensitivity);
  }

  setConversion(conversion: AimConversion): void {
    this.yawPerCount = yawDegPerCount(conversion.sensitivity, conversion.mYaw);
    this.pitchPerCount = pitchDegPerCount(conversion.sensitivity);
  }

  /** Degrees the view turns for one count, as set by the conversion in use. Read-only: for display and for the development check. */
  get yawDegPerCount(): number {
    return this.yawPerCount;
  }

  get pitchDegPerCount(): number {
    return this.pitchPerCount;
  }

  /** Apply one mouse event. dx > 0 turns right, dy > 0 (mouse pulled back) looks down. */
  apply(dx: number, dy: number): void {
    this.yawDeg += dx * this.yawPerCount;
    const pitch = this.pitchDeg - dy * this.pitchPerCount;
    const limit = INPUT.PITCH_LIMIT_DEG;
    this.pitchDeg = pitch > limit ? limit : pitch < -limit ? -limit : pitch;
  }

  reset(yawDeg = 0, pitchDeg = 0): void {
    this.yawDeg = yawDeg;
    this.pitchDeg = pitchDeg;
  }
}

/** True when a single event is implausibly large. The event is still applied; the trial is flagged. */
export function isJump(dx: number, dy: number): boolean {
  return Math.abs(dx) > INPUT.JUMP_COUNTS || Math.abs(dy) > INPUT.JUMP_COUNTS;
}
