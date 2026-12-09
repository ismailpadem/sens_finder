/** What each calibration step stores in the profile (spec section 9). Types only. */
import type { AccelSummary, DpiSummary, Stroke, TurnSummary } from '../core/calibration';
import type { ClickAnalysis, ClickOrderSummary } from '../core/clickOrder';
import type { FrameStats } from '../core/frames';
import type { TimestampVerdict } from '../core/timestamps';

/** Step 1: raw input, timestamps, report rate and frame pacing, measured fullscreen with the real scene. */
export interface MotionResult {
  measuredAt: string;
  durationMs: number;
  rawLock: boolean;
  mainEvents: number;
  subEvents: number;
  mainEventsPerSec: number;
  /** Sub-events per second while the mouse was moving: the polling rate. */
  reportRateHz: number | null;
  medianSubIntervalMs: number | null;
  /** Main events whose sub-events did not add up to the main event; only the main event was used for those. */
  subSumMismatches: number;
  eventsWithoutSubs: number;
  jumps: number;
  nonIntegerEvents: number;
  /** Grid the sub-event timestamps sit on, and the smallest step of performance.now(). */
  timestampGridMs: number | null;
  clockStepMs: number | null;
  crossOriginIsolated: boolean;
  timestamps: TimestampVerdict;
  frames: FrameStats | null;
}

/** Step 2: stop-to-stop DPI test. */
export interface DpiRecord {
  measuredAt: string;
  summary: DpiSummary;
  ignoredStrokes: number;
  jumps: number;
}

/** What the user saw when repeating the 360° check in CS2. Typed in by hand. */
export interface Cs2TurnResult {
  recordedAt: string;
  returned: boolean;
  residualDeg: number | null;
  note: string;
}

/** Step 3: 360° check between the same two stops. */
export interface TurnRecord {
  measuredAt: string;
  sens360: number;
  mYaw: number;
  meanAbsDx: number;
  yawsDeg: number[];
  summary: TurnSummary;
  cs2: Cs2TurnResult | null;
}

/** Step 4: acceleration check. */
export interface AccelRecord {
  measuredAt: string;
  slow: Stroke[];
  fast: Stroke[];
  summary: AccelSummary;
}

/** Step 5: click-while-moving event-order test. */
export interface ClickOrderRecord {
  measuredAt: string;
  summary: ClickOrderSummary;
  clicks: ClickAnalysis[];
}

/** The last refusal of a raw pointer lock. Cleared as soon as a raw lock is granted again. */
export interface RawLockFailure {
  at: string;
  detail: string;
}

export interface CalibrationRecord {
  /** Travel between the two stops as measured with a ruler, in cm. */
  stopDistanceCm: number | null;
  rawLockFailure: RawLockFailure | null;
  motion: MotionResult | null;
  dpi: DpiRecord | null;
  turn: TurnRecord | null;
  accel: AccelRecord | null;
  clickOrder: ClickOrderRecord | null;
}

export function emptyCalibration(): CalibrationRecord {
  return { stopDistanceCm: null, rawLockFailure: null, motion: null, dpi: null, turn: null, accel: null, clickOrder: null };
}
