/**
 * Tracking error read from the stored samples of a round (spec section 12). The task itself
 * measures the mean error of the whole scored part; here the samples are split by the time
 * since the target last reversed, because the error right after a reversal measures how fast
 * the user reacts, not how well the hand follows.
 */
import { TASKS } from '../config';
import { separationDeg } from './geometry';
import type { TrackKnot, TrackRoundRecord } from './types';

/** Times since the round began at which the target's velocity changes sign. */
export function reversalTimesMs(knots: readonly TrackKnot[]): number[] {
  const times: number[] = [];
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1]!;
    const b = knots[i]!;
    if (a.velocityDegPerS * b.velocityDegPerS < 0) {
      times.push(a.tMs + ((b.tMs - a.tMs) * a.velocityDegPerS) / (a.velocityDegPerS - b.velocityDegPerS));
    }
  }
  return times;
}

/** One scored frame of a round: how long it stood for, the angle to the target centre, and the time since the last reversal. */
export interface TrackFrame {
  weightMs: number;
  errorDeg: number;
  /** Infinity before the first reversal of the round. */
  sinceReversalMs: number;
  /** Which leg of the path the frame lies in: the number of reversals before it. */
  leg: number;
}

type RoundData = Pick<TrackRoundRecord, 'startT' | 'knots' | 'samples'>;

/**
 * The frames of the scored part of a round, weighted exactly as the task weighted them: a frame
 * stands for the time since the previous frame once that time lies wholly in the scored part.
 */
export function scoredFrames(round: RoundData, unscoredMs: number = TASKS.TRACK_UNSCORED_MS): TrackFrame[] {
  const reversals = reversalTimesMs(round.knots);
  const { t, targetYawDeg, aimYawDeg, aimPitchDeg } = round.samples;
  const frames: TrackFrame[] = [];
  let next = 0;
  let last = Number.NEGATIVE_INFINITY;
  for (let i = 1; i < t.length; i++) {
    const elapsed = t[i]! - round.startT;
    const weightMs = t[i]! - t[i - 1]!;
    while (next < reversals.length && reversals[next]! <= elapsed) last = reversals[next++]!;
    if (!(weightMs > 0) || elapsed - weightMs < unscoredMs) continue;
    frames.push({
      weightMs,
      errorDeg: separationDeg({ yawDeg: aimYawDeg[i]!, pitchDeg: aimPitchDeg[i]! }, { yawDeg: targetYawDeg[i]!, pitchDeg: 0 }),
      sinceReversalMs: elapsed - last,
      leg: next,
    });
  }
  return frames;
}

export interface ReversalShare {
  /** Share of the scored time that lies within the window after a reversal, and share of the summed error collected there. */
  timeShare: number | null;
  errorShare: number | null;
  meanErrorDeg: number | null;
  meanErrorInsideDeg: number | null;
  meanErrorOutsideDeg: number | null;
  insideMs: number;
  outsideMs: number;
}

/** How the error of some rounds splits between the first `windowMs` after each reversal and the rest. */
export function reversalShare(rounds: readonly RoundData[], windowMs: number): ReversalShare {
  let insideMs = 0;
  let outsideMs = 0;
  let insideError = 0;
  let outsideError = 0;
  for (const round of rounds) {
    for (const frame of scoredFrames(round)) {
      if (frame.sinceReversalMs < windowMs) {
        insideMs += frame.weightMs;
        insideError += frame.errorDeg * frame.weightMs;
      } else {
        outsideMs += frame.weightMs;
        outsideError += frame.errorDeg * frame.weightMs;
      }
    }
  }
  const totalMs = insideMs + outsideMs;
  const totalError = insideError + outsideError;
  return {
    timeShare: totalMs > 0 ? insideMs / totalMs : null,
    errorShare: totalError > 0 ? insideError / totalError : null,
    meanErrorDeg: totalMs > 0 ? totalError / totalMs : null,
    meanErrorInsideDeg: insideMs > 0 ? insideError / insideMs : null,
    meanErrorOutsideDeg: outsideMs > 0 ? outsideError / outsideMs : null,
    insideMs,
    outsideMs,
  };
}
