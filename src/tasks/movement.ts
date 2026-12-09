/**
 * When a movement was launched, read from the timestamped mouse reports (spec sections 11 and 12:
 * movement time and reaction time).
 *
 * A hand that waits is not still: tremor and small drifts send counts all the time. So the
 * start of a movement cannot be "the first count after a pause", and a speed threshold low
 * enough to catch the start is crossed by tremor too. The start is found from the far side instead:
 *
 *   1. Every report is projected on the line from the crosshair to the target. The net counts
 *      along that line are summed in a window that slides in 1 ms steps: the speed towards the target.
 *   2. The anchor is the moment the crosshair has covered a quarter of the way to the target.
 *      That moment lies inside the movement, whatever the hand did before.
 *   3. From the anchor the movement is followed back for as long as its speed stays above a
 *      quarter of the fastest it had been by then. On that stretch the speed rises from a quarter
 *      of that peak to three quarters of it; there the hand is far faster than tremor.
 *   4. The straight line through those two points is drawn back to speed zero. That is the launch.
 *
 * Drawing the line back makes the result independent of the thresholds: a movement whose speed
 * rises steadily is dated at the foot of the rise, wherever on the rise the two points lie.
 * Tremor moves the two points by its own speed divided by the hand's acceleration there, which
 * is a few milliseconds for the smallest movements and less for the others.
 */
import { TASKS } from '../config';
import type { AimConversion } from '../core/input';
import { pitchDegPerCount, yawDegPerCount } from '../core/math';
import type { Direction } from './scene';

/** Mouse reports in delivery order; the shape of the recorder's log and of a stored block's reports. */
export interface EventsView {
  t: ArrayLike<number>;
  dx: ArrayLike<number>;
  dy: ArrayLike<number>;
  length: number;
}

/**
 * Version of the rule that finds the start of a movement; stored with every block.
 * 1: the first report of an uninterrupted run that travelled a gate (blocks up to 9 December 2026).
 * 2: the launch, as described above.
 */
export const MOVEMENT_START_RULE = 2;

/** The constants of the rule; the defaults come from the config file. */
export interface LaunchRule {
  /** Width of the sliding window, in 1 ms bins; odd. */
  windowMs: number;
  /** The window is widened, up to `maxWindowMs`, until the lower point is worth this many counts. */
  minCountsAtLow: number;
  maxWindowMs: number;
  /** Share of the way to the target that marks the anchor. */
  anchorFraction: number;
  /** The two points on the rise of the speed, as shares of the movement's peak speed. */
  lowFraction: number;
  highFraction: number;
  /** Tremor level: this quantile of |net counts per window| over the baseline. */
  noiseQuantile: number;
  /** The lower point is never taken below this many times the tremor level. */
  noiseFactor: number;
  /** The baseline is the last `baselineMs` before the target, without the first `baselineGuardMs` after the click on the start point. */
  baselineMs: number;
  baselineGuardMs: number;
}

export const LAUNCH_RULE: LaunchRule = {
  windowMs: TASKS.LAUNCH_WINDOW_MS,
  minCountsAtLow: TASKS.LAUNCH_MIN_COUNTS_AT_LOW,
  maxWindowMs: TASKS.LAUNCH_MAX_WINDOW_MS,
  anchorFraction: TASKS.LAUNCH_ANCHOR_FRACTION,
  lowFraction: TASKS.LAUNCH_LOW_FRACTION,
  highFraction: TASKS.LAUNCH_HIGH_FRACTION,
  noiseQuantile: TASKS.LAUNCH_NOISE_QUANTILE,
  noiseFactor: TASKS.LAUNCH_NOISE_FACTOR,
  baselineMs: TASKS.LAUNCH_BASELINE_MS,
  baselineGuardMs: TASKS.LAUNCH_BASELINE_GUARD_MS,
};

/** The line from where the crosshair was to the target, in mouse counts: dx to the right, dy down. */
export interface CountAxis {
  ux: number;
  uy: number;
  distanceCounts: number;
}

/** Yaw and pitch differences are taken as plane coordinates, as everywhere in the scoring (spec section 12). */
export function axisToTarget(origin: Direction, target: Direction, conversion: AimConversion): CountAxis {
  const cx = (target.yawDeg - origin.yawDeg) / yawDegPerCount(conversion.sensitivity, conversion.mYaw);
  // dy > 0 looks down, as in AimState.apply.
  const cy = -(target.pitchDeg - origin.pitchDeg) / pitchDegPerCount(conversion.sensitivity);
  const distanceCounts = Math.hypot(cx, cy);
  if (!(distanceCounts > 0)) return { ux: 1, uy: 0, distanceCounts: 0 };
  return { ux: cx / distanceCounts, uy: cy / distanceCounts, distanceCounts };
}

export interface LaunchQuery extends CountAxis {
  /** Reports [from, to) of the log are looked at: from the click on the start point on. */
  from: number;
  to: number;
  /** Timestamp of the click on the start point: nothing before it is looked at. */
  armT: number;
  /** The target appeared. */
  onsetT: number;
  /** The shot (or the hit): nothing after it is looked at. */
  endT: number;
}

export interface Launch {
  /** When the movement was launched, on the time line of the reports. */
  t: number;
  /** The moment a quarter of the way was covered. */
  anchorT: number;
  /** Where the line through the two points reaches speed zero, before it is held against the first count. */
  footT: number;
  /** The two points on the rise: when the speed towards the target passed `lowSpeed` and `highSpeed`. */
  lowT: number;
  highT: number;
  /** Speeds are in counts per ms, towards the target. */
  lowSpeed: number;
  highSpeed: number;
  /** The fastest the hand had moved towards the target by the time of the anchor. */
  peak: number;
  /** Tremor level of this trial during the wait before the target. */
  noise: number;
  /** Width of the window the speeds were read through; wider than the rule's for slow movements. */
  windowMs: number;
  /** True when tremor was so strong that the lower point had to be raised above its share of the peak. */
  noisy: boolean;
  /** True when the movement reaches back to the click on the start point: the hand never rested. */
  sinceArm: boolean;
}

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.floor(q * values.length))]!;
}

/**
 * The launch of the movement that carried the crosshair to the target, or null when the
 * crosshair never covered a quarter of the way (a shot without a movement towards the target).
 */
export function findLaunch(log: EventsView, query: LaunchQuery, rule: LaunchRule = LAUNCH_RULE): Launch | null {
  const { ux, uy, armT, onsetT, endT } = query;
  const bins = Math.floor(endT - armT) + 1;
  if (!(bins > 0) || !(query.distanceCounts > 0)) return null;
  const from = Math.max(0, query.from);
  const to = Math.min(query.to, log.length);

  // Net counts towards the target per 1 ms bin, as a running sum; and the anchor on the way.
  const sums = new Float64Array(bins + 1);
  const need = rule.anchorFraction * query.distanceCounts;
  let progress = 0;
  let anchorT = Number.NaN;
  for (let i = from; i < to; i++) {
    const t = log.t[i]!;
    if (t < armT || t > endT) continue;
    const along = log.dx[i]! * ux + log.dy[i]! * uy;
    if (along === 0) continue;
    sums[Math.floor(t - armT) + 1]! += along;
    if (t >= onsetT && Number.isNaN(anchorT)) {
      progress += along;
      if (progress >= need) anchorT = t;
    }
  }
  if (Number.isNaN(anchorT)) return null;
  for (let k = 0; k < bins; k++) sums[k + 1]! += sums[k]!;

  const lastBin = bins - 1;
  const onsetBin = Math.min(lastBin, Math.max(0, Math.floor(onsetT - armT)));
  const anchorBin = Math.min(lastBin, Math.max(0, Math.floor(anchorT - armT)));

  /** The movement that passed the anchor, seen through a window of 2 × half + 1 bins. */
  const measure = (half: number) => {
    /** Net counts towards the target in the window centred on bin k; 0 outside the trial. */
    const net = (k: number): number => (k < 0 || k >= bins ? 0 : sums[Math.min(bins, k + half + 1)]! - sums[Math.max(0, k - half)]!);
    // Followed back from the anchor while the speed stays above the lower share of the largest
    // speed seen so far. The peak is the fastest the hand had moved by the time of the anchor:
    // what it does afterwards (a correction, a second swipe) has no say in when it was launched.
    let peak = net(anchorBin);
    let lo = anchorBin;
    while (lo > 0 && net(lo - 1) >= rule.lowFraction * Math.max(peak, net(lo - 1))) {
      lo--;
      if (net(lo) > peak) peak = net(lo);
    }
    return { half, net, peak, lo };
  };

  // Slow movements send few counts per window, and a speed read from two or three counts is
  // coarse. The window is widened until the lower point is worth enough counts.
  let seen = measure(Math.floor(rule.windowMs / 2));
  if (!(seen.peak > 0)) return null;
  const atLow = rule.lowFraction * seen.peak;
  if (atLow < rule.minCountsAtLow) {
    const wanted = Math.ceil(((2 * seen.half + 1) * rule.minCountsAtLow) / atLow);
    const half = Math.min(Math.floor(rule.maxWindowMs / 2), Math.floor(wanted / 2));
    if (half > seen.half) seen = measure(half);
    if (!(seen.peak > 0)) return null;
  }
  const { half, net, peak, lo } = seen;
  const width = 2 * half + 1;

  // Tremor level of this trial, from the wait before the target.
  const baselineFrom = Math.max(Math.min(rule.baselineGuardMs, onsetBin), onsetBin - rule.baselineMs);
  const baseline: number[] = [];
  for (let k = baselineFrom; k < onsetBin; k++) baseline.push(Math.abs(net(k)));
  const noise = quantile(baseline, rule.noiseQuantile);

  const high = rule.highFraction * peak;
  let low = rule.lowFraction * peak;
  let noisy = false;
  if (rule.noiseFactor * noise > low) {
    // Tremor reaches the lower point: take the point higher up the rise, but leave room below the upper one.
    noisy = true;
    low = Math.min(rule.noiseFactor * noise, 0.8 * high);
  }

  // The first time the movement reaches the upper level, and the last time before that it was below the lower one.
  let kHigh = lo;
  while (kHigh < anchorBin && net(kHigh) < high) kHigh++;
  let kLow = kHigh;
  while (kLow > 0 && net(kLow - 1) >= low) kLow--;
  /** Time at which the speed passes `level` between the centres of bins k − 1 and k. */
  const crossing = (k: number, level: number): number => {
    const before = net(k - 1);
    const after = net(k);
    const part = after > before ? Math.min(1, Math.max(0, (level - before) / (after - before))) : 1;
    return armT + k - 0.5 + part;
  };
  // Within half a window of the click the window is cut off and the speed cannot be read.
  const sinceArm = kLow <= half;
  const lowT = sinceArm ? armT : crossing(kLow, low);
  const highT = Math.max(lowT, kHigh === 0 ? armT : crossing(kHigh, high));

  // The line through the two points, drawn back to speed zero.
  const footT = Math.max(armT, lowT - ((highT - lowT) * low) / (high - low));

  // A rise steeper than the window can show (a movement that starts at full speed, or one that
  // came in a single report) is smeared over the window: the two points then lie about half a
  // window apart, and the line ends up to a window before the first count. Such a launch is
  // dated at its first count towards the target.
  const abrupt = highT - lowT <= 0.75 * width;
  let first = Number.NaN;
  if (abrupt && !sinceArm) {
    for (let i = from; i < to; i++) {
      const t = log.t[i]!;
      if (t < footT - half || t < armT || t > endT) continue;
      if (log.dx[i]! * ux + log.dy[i]! * uy > 0) {
        first = t;
        break;
      }
    }
  }
  return {
    t: Number.isNaN(first) ? footT : Math.max(footT, Math.min(first, highT + half + 1)),
    anchorT,
    footT,
    lowT,
    highT,
    lowSpeed: low / width,
    highSpeed: high / width,
    peak: peak / width,
    noise: noise / width,
    windowMs: width,
    noisy,
    sinceArm,
  };
}
