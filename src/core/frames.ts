/** Frame pacing statistics (spec sections 8, 12, 16). Pure functions. */
import { FRAMES } from '../config';
import { mean, quantileSorted, roundTo, sorted } from './stats';

export interface FrameStats {
  frames: number;
  medianMs: number;
  meanMs: number;
  /** Refresh rate implied by the median frame interval. */
  hz: number;
  p99Ms: number;
  maxMs: number;
  /** Frames longer than FRAMES.LATE_FACTOR × median. */
  lateFrames: number;
  lateFraction: number;
  /** True when the share of late frames is within FRAMES.MAX_LATE_FRACTION. */
  onTime: boolean;
}

export function frameStats(deltasMs: readonly number[]): FrameStats | null {
  if (deltasMs.length < 10) return null;
  const s = sorted(deltasMs);
  const med = quantileSorted(s, 0.5)!;
  if (med <= 0) return null;
  const limit = med * FRAMES.LATE_FACTOR;
  let late = 0;
  for (const d of deltasMs) if (d > limit) late++;
  const lateFraction = late / deltasMs.length;
  return {
    frames: deltasMs.length,
    medianMs: roundTo(med, 4),
    meanMs: roundTo(mean(deltasMs)!, 4),
    hz: roundTo(1000 / med, 2),
    p99Ms: roundTo(quantileSorted(s, 0.99)!, 3),
    maxMs: roundTo(s[s.length - 1]!, 3),
    lateFrames: late,
    lateFraction: roundTo(lateFraction, 5),
    onTime: lateFraction <= FRAMES.MAX_LATE_FRACTION,
  };
}
