/**
 * Every tunable constant lives in this file (spec rule 6).
 * Values are CS2 facts or spec decisions; change them here and nowhere else.
 */

/** Counter-Strike 2 engine constants (spec section 6). */
export const CS2 = {
  /** Default degrees per count at sensitivity 1, horizontal. Asked at setup; some players use 0.0165. */
  M_YAW_DEFAULT: 0.022,
  /** Degrees per count at sensitivity 1, vertical. Fixed in CS2. */
  M_PITCH: 0.022,
  /** tan(vertical FOV / 2). CS2's vertical FOV is 2·atan(0.75) = 73.74° at every aspect ratio. */
  TAN_HALF_VERTICAL_FOV: 0.75,
  /** Horizontal FOV at 4:3; scoped sensitivity is defined relative to it. */
  HIP_FOV_DEG: 90,
  ZOOM_SENSITIVITY_RATIO_DEFAULT: 1.0,
} as const;

export const UNITS = {
  CM_PER_INCH: 2.54,
} as const;

/** Mouse input handling (spec section 7). */
export const INPUT = {
  /** Pitch is clamped to ± this many degrees. */
  PITCH_LIMIT_DEG: 89,
  /** A single event larger than this many counts marks the trial as suspicious. It is never dropped. */
  JUMP_COUNTS: 3000,
} as const;
