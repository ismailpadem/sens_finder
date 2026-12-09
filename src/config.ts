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

/**
 * Timestamp check, the second start condition (spec rule 3, section 7).
 * Both criteria are independent of the mouse polling rate. Thresholds are experimental.
 * Phase 0 at 1000 Hz / 240 Hz: Chrome 0% stacked, 0.68 ms lag; Firefox >= 79% stacked, 9.1 ms lag.
 */
export const TIMESTAMP_CHECK = {
  /** Distinctness: at most this share of multi-sub-event main events may carry one timestamp for all their sub-events. */
  MAX_STACKED_FRACTION: 0.1,
  /** Distinctness is skipped below this many multi-sub-event main events (polling rate <= frame rate). */
  MIN_MULTI_EVENTS: 30,
  /** Freshness: median (handler time - event timestamp) may be at most this many median frame intervals. */
  MAX_LAG_FRAMES: 1.0,
  /** The check needs at least this many movement events before it gives a verdict. */
  MIN_MOVE_EVENTS: 200,
} as const;

/** Frame pacing (spec sections 8, 12, 16). */
export const FRAMES = {
  /** A frame is late when it takes longer than this many median frame intervals. */
  LATE_FACTOR: 1.5,
  /** A run is suspicious when more than this share of its frames is late. */
  MAX_LATE_FRACTION: 0.02,
  /** The diagnostics panel warns below this refresh rate. */
  MIN_REFRESH_HZ: 120,
} as const;

/** Scene and camera (spec section 8). World units follow CS2: a head is about 10 units across. */
export const SCENE = {
  /** Targets and the calibration marker sit on a sphere of this radius around the camera. */
  TARGET_DISTANCE: 1000,
  EYE_HEIGHT: 64,
  NEAR_PLANE: 1,
  FAR_PLANE: 12000,
  /** Radius of the ground disc and of the horizon ring. */
  HORIZON_RADIUS: 5000,
  /** Floor grid: line spacing and how far it reaches. */
  GRID_STEP: 250,
  GRID_RADIUS: 3000,
  /** Orientation posts stand on a circle of this radius, one every POST_STEP_DEG degrees. */
  POST_RADIUS: 1500,
  POST_STEP_DEG: 30,
  POST_WIDTH: 24,
  POST_HEIGHT: 220,
  /** Angular diameter of the calibration marker, in degrees. */
  MARKER_DIAMETER_DEG: 1.15,
  /** Width of the thin vertical line through the marker, in world units. */
  MARKER_POLE_WIDTH: 3,
  COLORS: {
    sky: 0x1b2026,
    ground: 0x111418,
    grid: 0x2f3843,
    horizon: 0x4a5664,
    post: 0x394350,
    marker: 0xff9f1a,
  },
} as const;

/** Display modes (spec section 8). */
export const DISPLAY = {
  /** Internal rendering resolutions offered for the 4:3 modes. */
  INTERNAL_RESOLUTIONS: [
    [1024, 768],
    [1280, 960],
    [1440, 1080],
  ],
  DEFAULT_INTERNAL_RESOLUTION: [1280, 960],
  /** Crosshair sizes are given in pixels at this frame height and scale with the rendered height. */
  CROSSHAIR_REFERENCE_HEIGHT: 1080,
} as const;

/**
 * Calibration and diagnostics screen (spec section 9).
 * The motion test and the click test are required and done freehand. The stop-to-stop
 * steps (DPI, 360°, acceleration) are optional and never block anything.
 */
export const CALIBRATION = {
  /** Motion test (raw input, timestamps, frame pacing): length counted from the first movement. */
  MOTION_TEST_MS: 8000,
  /** Gaps between reports longer than this count as the mouse standing still when the report rate is estimated. */
  MOTION_IDLE_GAP_MS: 25,

  /** Stop-to-stop DPI test. */
  DPI_REPEATS: 5,
  /** A stroke shorter than this many counts is a stray click and is ignored. */
  MIN_STROKE_COUNTS: 200,
  /** Measured DPI within this fraction of the declared DPI is normal. */
  DPI_TOLERANCE: 0.07,
  /** A measured/declared ratio this close to one of the listed factors points at a unit or scaling error. */
  DPI_SUSPECT_FACTORS: [0.5, 2 / 3, 0.75, 0.8, 1.25, 4 / 3, 1.5, 1.75, 2, 2.5, 3],
  DPI_SUSPECT_TOLERANCE: 0.04,
  /** Repeats that differ by more than this fraction ask for a re-measurement. */
  MAX_REPEAT_SPREAD: 0.015,
  /** Mouse rotation above this angle is flagged: at 8° about 1% of the horizontal counts is lost. */
  TILT_WARN_DEG: 8,

  /** 360° check between the same two stops. */
  TURN_REPEATS: 3,
  /** The crosshair must return to the start within this fraction of a full turn. */
  TURN_TOLERANCE: 0.03,
  /** Decimals of the sensitivity typed into the CS2 console. The app uses the same rounded value. */
  SENS360_DECIMALS: 4,

  /** Acceleration check: strokes per speed, and the count difference that triggers the warning. */
  ACCEL_REPEATS_PER_SPEED: 3,
  ACCEL_MAX_DIFF: 0.03,
  /**
   * Strokes of one speed may differ by at most this fraction, (max − min) / mean. Above it the
   * means are not compared and the result is "inconclusive": a difference of ACCEL_MAX_DIFF
   * cannot be told from scatter that is larger than itself.
   */
  ACCEL_MAX_GROUP_SPREAD: 0.03,
  /** The fast strokes should be at least this many times faster than the slow ones for the check to mean much. */
  ACCEL_MIN_SPEED_RATIO: 3,

  /** Click-while-moving test (event order). */
  CLICK_TEST_CLICKS: 30,
  /** A click counts as "while moving" when there is movement within this window on both sides of it. */
  CLICK_MOVING_WINDOW_MS: 20,
  /** The test needs at least this many clicks made while moving. */
  CLICK_MIN_MOVING: 20,
  /** After the last click the test keeps listening this long for movements that arrive late. */
  CLICK_POST_ROLL_MS: 250,
} as const;

/** Entering fullscreen with a raw pointer lock. */
export const IMMERSIVE = {
  /** If lock and fullscreen have not both arrived after this long, the stage asks for another click. */
  ACQUIRE_TIMEOUT_MS: 3000,
  /** The on-stage text is refreshed this often; it is not part of the measurement. */
  HUD_INTERVAL_MS: 100,
} as const;

/** Setup screen (spec section 10). */
export const SETUP = {
  /** Without a current sensitivity the search starts from this eDPI. */
  DEFAULT_EDPI: 800,
  DPI_RANGE: [50, 64000],
  SENSITIVITY_RANGE: [0.01, 30],
  M_YAW_RANGE: [0.001, 0.1],
  ZOOM_RATIO_RANGE: [0.01, 5],
  MOUSEPAD_CM_RANGE: [10, 200],
  STOP_DISTANCE_CM_RANGE: [5, 150],
  /** Crosshair sizes in pixels at DISPLAY.CROSSHAIR_REFERENCE_HEIGHT. */
  CROSSHAIR_LENGTH_RANGE: [0, 60],
  CROSSHAIR_GAP_RANGE: [0, 40],
  CROSSHAIR_THICKNESS_RANGE: [1, 12],
  CROSSHAIR_DEFAULT: {
    length: 7,
    gap: 3,
    thickness: 2,
    color: '#00ff7f',
    dot: false,
  },
} as const;

/** Local storage (IndexedDB). */
export const STORAGE = {
  DB_NAME: 'sens-bulucu',
  DB_VERSION: 1,
} as const;
