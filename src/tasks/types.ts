/**
 * What a block stores (spec section 12). Everything measured is kept raw: the timestamped mouse
 * reports of the whole block, and for every trial what was shown, when, and where the shot went.
 * Scores are not stored; they are computed from these records and can be recomputed at any time.
 */
import type { FrameStats } from '../core/frames';
import type { TimestampVerdict } from '../core/timestamps';
import type { InputCounters } from '../input/inputCore';
import type { Launch } from './movement';
import type { Direction } from './scene';
import type { ShotRecord, ShotResolution } from './shot';

/** Why a trial does not count. It is kept in the record and repeated at the end of its task. */
export type DiscardReason =
  /** The movement was launched less than TASKS.MIN_REACTION_MS after the target appeared: a guess. */
  | 'early-start'
  /** A shot without a movement towards the target. */
  | 'no-movement'
  | 'timeout';

/** Why a trial is suspicious. It still counts; the scoring decides what to do with it. */
export type TrialFlag =
  /** A single mouse report above INPUT.JUMP_COUNTS. */
  | 'jump'
  /** Resolved at event time, but reports around the shot arrived out of order. */
  | 'event-order'
  /** A frame longer than FRAMES.LATE_FACTOR × the block's median frame during the trial. */
  | 'late-frame';

/** A flick trial: warm-up (A) and scored (B) trials have the same shape. */
export interface FlickTrialRecord {
  /** Position in the task's plan. A repeated trial keeps the index of the trial it repeats. */
  planIndex: number;
  /** 0 for the first try, 1 for its first repeat, … */
  attempt: number;
  conditionId: string;
  /** 1: target to the right, −1: to the left. */
  side: 1 | -1;
  /** Planned distance from the crosshair to the target centre, and the slope of that line from horizontal. */
  distanceDeg: number;
  slopeDeg: number;
  diameterDeg: number;
  /** Planned wait between the click on the start point and the target. */
  foreperiodMs: number;
  /** Where the crosshair was when the target appeared. */
  origin: Direction;
  target: Direction;
  /** Timestamp of the click on the start point. */
  armT: number;
  /** Frame time at which the target was first drawn. */
  onsetT: number;
  /** When the movement was launched; null when none was found. */
  movementStartT: number | null;
  /** How the launch was found. Absent in blocks recorded with movement-start rule 1. */
  launch?: Launch | null;
  /** movementStartT − onsetT. Recorded, never scored. */
  reactionMs: number | null;
  /** Shot time − movementStartT: the movement time (MT). */
  movementMs: number | null;
  /** null when the trial timed out. */
  shot: ShotRecord | null;
  discarded: DiscardReason | null;
  /** Longest frame between the target's appearance and the frame that resolved the shot. */
  maxFrameMs: number;
  flags: TrialFlag[];
  /** This trial's reports in the block's event log: [eventStart, eventEnd), from the click on the start point on. */
  eventStart: number;
  eventEnd: number;
}

/** One point of a tracking target's path: velocity is linear between two knots. */
export interface TrackKnot {
  /** Time since the round began. */
  tMs: number;
  velocityDegPerS: number;
  /** Offset from the round's centre at this time; positive is to the right. */
  offsetDeg: number;
}

/** One sample per frame of a tracking round: what was drawn and where the crosshair was. */
export interface TrackSamples {
  t: Float64Array;
  targetYawDeg: Float64Array;
  aimYawDeg: Float64Array;
  aimPitchDeg: Float64Array;
}

export interface TrackRoundRecord {
  round: number;
  diameterDeg: number;
  /** Where the target was when the round began. It moves along the horizon from there. */
  centre: Direction;
  /** Frame times of the first and of the last frame of the round. */
  startT: number;
  endT: number;
  /** Measurement starts here: startT + TASKS.TRACK_UNSCORED_MS. */
  scoredFromT: number;
  /** The path itself, not only its seed, so the record does not depend on the generator. */
  knots: TrackKnot[];
  samples: TrackSamples;
  /** Measured time, and over it: time-weighted mean angle to the target centre, and share of time on the target. */
  scoredMs: number;
  meanErrorDeg: number | null;
  onTargetFraction: number | null;
  maxFrameMs: number;
  flags: TrialFlag[];
  eventStart: number;
  eventEnd: number;
}

export interface TurnTrialRecord {
  planIndex: number;
  attempt: number;
  /** How far to the side the target appeared, and on which side (1 right, −1 left). */
  angleDeg: number;
  side: 1 | -1;
  diameterDeg: number;
  foreperiodMs: number;
  origin: Direction;
  target: Direction;
  armT: number;
  /** Frame time at which the arrow and the target were first drawn. */
  onsetT: number;
  movementStartT: number | null;
  launch?: Launch | null;
  reactionMs: number | null;
  /** Every shot of the trial; a miss does not end it. */
  shots: ShotRecord[];
  misses: number;
  /** Timestamp of the shot that hit; null when the trial timed out. */
  hitT: number | null;
  /** hitT − movementStartT. */
  turnMs: number | null;
  discarded: DiscardReason | null;
  maxFrameMs: number;
  flags: TrialFlag[];
  eventStart: number;
  eventEnd: number;
}

/** Every mouse report of a block in delivery order, sub-events included. */
export interface StoredEvents {
  t: Float64Array;
  /** Raw counts. 16-bit integers when every value fits; otherwise exactly as delivered. */
  dx: Int16Array | Float64Array;
  dy: Int16Array | Float64Array;
}

export type BlockStatus =
  | 'completed'
  /** The pointer lock or fullscreen was lost; what had been recorded is kept. */
  | 'aborted'
  /** The timestamp check of the warm-up did not pass: no scored trial was started. */
  | 'timestamp-failed';

export type BlockPhase = 'warmup' | 'flick' | 'tracking' | 'turn' | 'done';

/** What one run of a block produced, on the browser's own time line. */
export interface BlockResult {
  status: BlockStatus;
  /** The task that was running, or about to run, when the block ended. */
  phase: BlockPhase;
  seed: number;
  sensitivity: number;
  mYaw: number;
  shotResolution: ShotResolution;
  /** Rule that found the start of each movement (MOVEMENT_START_RULE). Absent in blocks recorded with rule 1. */
  movementStartRule?: number;
  /** Rule 1 only: net travel, in counts, that counted as the start of a movement. */
  moveGateCounts?: number;
  /** Frame times of the first and the last frame of the block. */
  startedT: number;
  endedT: number;
  /** null when the check was not asked for, or the block ended before the warm-up did. */
  timestampCheck: TimestampVerdict | null;
  warmupExtensions: number;
  /** Frame pacing over the frames of the tasks; instruction cards are left out. */
  frames: FrameStats | null;
  /** Event integrity over the whole block. */
  input: InputCounters;
  warmup: FlickTrialRecord[];
  flick: FlickTrialRecord[];
  tracking: TrackRoundRecord[];
  turns: TurnTrialRecord[];
  events: StoredEvents;
}
