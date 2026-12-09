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
    /** Test targets when no crosshair colour is known; see TARGET_COLORS. */
    target: 0xff6a1f,
    /** The start point of a trial, and the same point once its click was accepted. */
    start: 0x4fb7ff,
    startArmed: 0xd5dbe3,
    /** A target for a moment after the shot. */
    hit: 0x52e08a,
    miss: 0x6f7884,
    arrow: 0xe6e9ee,
  },
  /**
   * Test targets are bright against the dark scene and unlike the start point (blue) and the
   * hit and miss colours (green, grey). The first colour is used unless the crosshair's colour
   * is closer to it than the distance below (CIE76); then the one furthest from the crosshair is.
   */
  TARGET_COLORS: [0xff6a1f, 0xff4fc8, 0xffd21f],
  TARGET_COLOR_MIN_DISTANCE: 120,
  /** Direction arrow of the wide-turn task: length and height above the crosshair, as fractions of the frame height. */
  ARROW_LENGTH_FRACTION: 0.1,
  ARROW_OFFSET_FRACTION: 0.16,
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

/**
 * Test tasks (spec section 11). One block is A warm-up, B flick, C tracking, D wide turn,
 * all at one sensitivity. Nothing here asks for a stop, a ruler or a fixed distance: the
 * tasks are done freehand.
 */
export const TASKS = {
  /** A. Warm-up: unscored flick trials. */
  WARMUP_TRIALS: 10,
  /** When the timestamp check lacks data after the warm-up, this many trials are added, at most this many times. */
  WARMUP_EXTENSION_TRIALS: 5,
  WARMUP_MAX_EXTENSIONS: 4,

  /** B. Flick: trials per condition, half of them to the right and half to the left. */
  FLICK_TRIALS_PER_CONDITION: 6,
  /**
   * Distance from the crosshair to the target centre, and the target's angular diameter.
   * 0.57°, 1.15° and 2.29° are a head about 10 units across seen from 1000, 500 and 250 units.
   */
  FLICK_CONDITIONS: [
    { id: 'micro-small', label: 'Mikro, küçük', minDeg: 1, maxDeg: 2.5, diameterDeg: 0.57 },
    { id: 'micro-medium', label: 'Mikro, orta', minDeg: 2, maxDeg: 4, diameterDeg: 1.15 },
    { id: 'short-small', label: 'Kısa, küçük', minDeg: 5, maxDeg: 12, diameterDeg: 0.57 },
    { id: 'short-medium', label: 'Kısa, orta', minDeg: 5, maxDeg: 12, diameterDeg: 1.15 },
    { id: 'mid-medium', label: 'Orta, orta', minDeg: 15, maxDeg: 30, diameterDeg: 1.15 },
    { id: 'mid-large', label: 'Orta, büyük', minDeg: 15, maxDeg: 30, diameterDeg: 2.29 },
  ],
  /** The direction to a flick target deviates from horizontal by at most this angle. */
  FLICK_MAX_SLOPE_DEG: 15,
  /** Wait between the click on the start point and the target, drawn uniformly from this range. */
  FOREPERIOD_MS: [300, 700],
  /** A reaction faster than this is a guess: the trial is discarded and repeated at the end. */
  MIN_REACTION_MS: 100,
  START_POINT_DIAMETER_DEG: 1.15,
  /** A flick target not shot within this time is withdrawn and the trial repeated at the end. */
  FLICK_TIMEOUT_MS: 4000,
  /** Discarded trials are repeated at most this many times per task; a task cannot go on forever. */
  MAX_REPEATS: 12,
  /** How long a target stays on screen in its hit or miss colour after the shot. */
  FEEDBACK_MS: 150,

  /**
   * Start of a movement, the "launch" (src/tasks/movement.ts). A waiting hand sends counts all
   * the time, so the start is searched backwards from a moment that surely lies inside the movement.
   * Net counts towards the target are summed in a window of this width that slides in 1 ms steps.
   */
  LAUNCH_WINDOW_MS: 11,
  /**
   * A slow movement sends few counts per window. The window is widened, up to the maximum,
   * until the lower of the two points below is worth at least this many counts.
   */
  LAUNCH_MIN_COUNTS_AT_LOW: 6,
  LAUNCH_MAX_WINDOW_MS: 41,
  /** The anchor: the crosshair has covered this share of the way to the target. */
  LAUNCH_ANCHOR_FRACTION: 0.25,
  /**
   * Two points on the rise of the speed, as shares of the movement's peak speed. The line
   * through them, drawn back to speed zero, gives the launch.
   */
  LAUNCH_LOW_FRACTION: 0.25,
  LAUNCH_HIGH_FRACTION: 0.75,
  /**
   * Tremor level of a trial: this quantile of the absolute net counts per window during the
   * baseline. When the factor times that level lies above the lower point, the lower point is raised to it.
   */
  LAUNCH_NOISE_QUANTILE: 0.9,
  LAUNCH_NOISE_FACTOR: 1.5,
  /** The baseline is the last part of the wait before the target, without the time right after the click on the start point. */
  LAUNCH_BASELINE_MS: 200,
  LAUNCH_BASELINE_GUARD_MS: 100,
  /** A block in which more than this share of the planned scored trials was discarded is marked suspicious. */
  MAX_DISCARD_FRACTION: 0.15,

  /** C. Tracking. */
  TRACK_ROUNDS: 3,
  TRACK_ROUND_MS: 12000,
  /** The first part of each round is not measured. */
  TRACK_UNSCORED_MS: 2000,
  TRACK_DIAMETER_DEG: 2.29,
  /** Angular speed between reversals: a player running at 215–250 units/s seen from 500–1000 units. */
  TRACK_SPEED_DEG_PER_S: [12, 27],
  /** Time between two reversals. */
  TRACK_LEG_MS: [400, 1200],
  /** At a reversal the speed goes linearly from the old to the new value over this time. */
  TRACK_TURN_MS: 150,
  /** A leg that would carry the target further than this from where the round began is cut short. */
  TRACK_MAX_OFFSET_DEG: 40,

  /** D. Wide turn: each angle once to the right and once to the left. */
  TURN_ANGLES_DEG: [90, 135, 180],
  TURN_DIAMETER_DEG: 4.59,
  /** A turn not finished within this time is withdrawn and repeated at the end. */
  TURN_TIMEOUT_MS: 10000,
  /** The direction arrow disappears once the target is this close to the crosshair. */
  TURN_ARROW_HIDE_DEG: 30,

  /** An instruction card accepts the click that starts the task only after it has been up this long. */
  INTRO_MIN_MS: 700,

  /** A block with a lower flick hit rate is marked suspicious (spec section 12). */
  MIN_HIT_RATE: 0.6,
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
  /** 1: profiles. 2: blocks and their mouse events. */
  DB_VERSION: 2,
} as const;
