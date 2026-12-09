/**
 * Diagnostic measurements of the flick task (spec section 12). They do not enter the score;
 * they describe how a sensitivity went wrong: the first move carried too far or stopped
 * short, and the shot needed corrections.
 *
 * Both are read from the raw mouse reports between the launch and the shot. The thresholds
 * are experimental and sit in the config file.
 */
import { SCORING } from '../config';
import type { AimConversion } from '../core/input';
import { pitchDegPerCount, yawDegPerCount } from '../core/math';
import { mean, median } from '../core/stats';
import type { EventsView } from '../tasks/movement';
import type { BlockResult, FlickTrialRecord } from '../tasks/types';

export interface FlickDiagnostic {
  /**
   * Where the first move ended, relative to the target centre and divided by the distance:
   * positive went past the target, negative stopped short. The first move ends when the angular
   * speed first falls below SCORING.FIRST_MOVE_END_FRACTION of the peak it had reached.
   */
  firstMoveError: number;
  /** True when the speed never fell that far before the shot: the shot ended the first move. */
  endedByShot: boolean;
  /** Peaks of the angular speed between the launch and the shot; the first is the move itself. */
  peaks: number;
  /** peaks − 1. */
  corrections: number;
}

/** null for a trial that does not count or has no launch. */
export function flickDiagnostic(trial: FlickTrialRecord, events: EventsView, conversion: AimConversion): FlickDiagnostic | null {
  if (trial.discarded !== null || trial.shot === null || trial.movementStartT === null) return null;
  const startT = trial.movementStartT;
  const endT = trial.shot.t;
  const bins = Math.floor(endT - startT) + 1;
  const axisX = trial.target.yawDeg - trial.origin.yawDeg;
  const axisY = trial.target.pitchDeg - trial.origin.pitchDeg;
  const distance = Math.hypot(axisX, axisY);
  if (!(bins >= 2) || !(distance > 0)) return null;
  const ux = axisX / distance;
  const uy = axisY / distance;
  const yawPerCount = yawDegPerCount(conversion.sensitivity, conversion.mYaw);
  const pitchPerCount = pitchDegPerCount(conversion.sensitivity);

  // Running sums of the movement per 1 ms bin: yaw, pitch, and the part along the way to the target.
  const sumX = new Float64Array(bins + 1);
  const sumY = new Float64Array(bins + 1);
  const to = Math.min(trial.eventEnd, events.length);
  for (let i = Math.max(0, trial.eventStart); i < to; i++) {
    const t = events.t[i]!;
    if (t < startT || t > endT) continue;
    const k = Math.floor(t - startT) + 1;
    sumX[k]! += events.dx[i]! * yawPerCount;
    // dy > 0 looks down.
    sumY[k]! -= events.dy[i]! * pitchPerCount;
  }
  for (let k = 0; k < bins; k++) {
    sumX[k + 1]! += sumX[k]!;
    sumY[k + 1]! += sumY[k]!;
  }
  const half = Math.floor(SCORING.SPEED_WINDOW_MS / 2);
  /** Angular speed in °/s around bin k: the net movement in the window, which is cut off at the launch and at the shot. */
  const speed = (k: number): number => {
    const lo = Math.max(0, k - half);
    const hi = Math.min(bins, k + half + 1);
    return (Math.hypot(sumX[hi]! - sumX[lo]!, sumY[hi]! - sumY[lo]!) / (hi - lo)) * 1000;
  };
  /** How far the crosshair had come along the way to the target by the end of bin k. */
  const along = (k: number): number => sumX[k + 1]! * ux + sumY[k + 1]! * uy;
  const alongAtShot = along(bins - 1);
  const errorAtShot = trial.shot.error.alongDeg;

  // The first move: its peak is the fastest the hand has been so far. Its end is looked for once
  // a quarter of the way is covered, so that a twitch at the start is not taken for the move.
  let peak = 0;
  let top = 0;
  let endBin = -1;
  for (let k = 0; k < bins; k++) {
    const v = speed(k);
    if (v > top) top = v;
    if (endBin >= 0) continue;
    if (v > peak) peak = v;
    else if (along(k) >= 0.25 * distance && v < SCORING.FIRST_MOVE_END_FRACTION * peak) endBin = k;
  }
  const endedByShot = endBin < 0;
  const errorAtEnd = endedByShot ? errorAtShot : errorAtShot - (alongAtShot - along(endBin));

  // Peaks of the speed. A peak ends when the speed has fallen to a share of it; the next one
  // begins when the speed has risen clear of the valley in between.
  const floor = Math.max(
    SCORING.PEAK_MIN_FRACTION * top,
    SCORING.PEAK_MIN_DEG_PER_S,
    ((SCORING.PEAK_MIN_COUNTS * Math.min(yawPerCount, pitchPerCount)) / SCORING.SPEED_WINDOW_MS) * 1000,
  );
  let peaks = 0;
  let inPeak = false;
  let height = 0;
  let valley = 0;
  for (let k = 0; k < bins; k++) {
    const v = speed(k);
    if (inPeak) {
      if (v > height) height = v;
      else if (v < SCORING.PEAK_DIP_FRACTION * height) {
        peaks++;
        inPeak = false;
        valley = v;
      }
    } else if (v < valley) valley = v;
    else if (v >= floor && v * SCORING.PEAK_DIP_FRACTION >= valley) {
      inPeak = true;
      height = v;
    }
  }
  if (inPeak) peaks++;
  return { firstMoveError: errorAtEnd / distance, endedByShot, peaks, corrections: Math.max(0, peaks - 1) };
}

export interface BlockDiagnostics {
  trials: number;
  /** Median over the trials; positive: the first move tends to carry past the target. */
  firstMoveError: number | null;
  /** Share of the trials whose first move ended past the target centre. */
  overshootShare: number | null;
  /** Mean number of corrections per trial. */
  corrections: number | null;
}

export function blockDiagnostics(block: Pick<BlockResult, 'flick' | 'sensitivity' | 'mYaw'>, events: EventsView): BlockDiagnostics {
  const conversion = { sensitivity: block.sensitivity, mYaw: block.mYaw };
  const rows = block.flick.map((trial) => flickDiagnostic(trial, events, conversion)).filter((row): row is FlickDiagnostic => row !== null);
  return {
    trials: rows.length,
    firstMoveError: median(rows.map((row) => row.firstMoveError)),
    overshootShare: rows.length > 0 ? rows.filter((row) => row.firstMoveError > 0).length / rows.length : null,
    corrections: mean(rows.map((row) => row.corrections)),
  };
}
