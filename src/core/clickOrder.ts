/**
 * Event-order analysis for the click-while-moving test (spec sections 7 and 9.5).
 *
 * Question: when a pointerdown is handled, have all movements with an older
 * timestamp already been delivered? If some arrive later, the view direction read at
 * the click is missing them. The opposite error is checked too: movements delivered
 * before the click but stamped after it would make the direction overshoot.
 */
import { CALIBRATION } from '../config';
import { median, roundTo } from './stats';

/** Sub-events in delivery order. */
export interface MoveLog {
  timestamps: ArrayLike<number>;
  /** |dx| + |dy| of each sub-event. */
  counts: ArrayLike<number>;
}

export interface ClickRecord {
  timestamp: number;
  /** Number of sub-events delivered before this click's handler ran. */
  logIndex: number;
  /** Handler time minus click timestamp. */
  lagMs: number;
}

export interface ClickAnalysis {
  /** Click made while the mouse was moving (movement on both sides within the window). */
  moving: boolean;
  /** Click timestamp minus the timestamp of the last sub-event delivered before it. */
  gapBeforeMs: number | null;
  /** Sub-events delivered after the click but stamped before it. */
  lateEvents: number;
  lateCounts: number;
  maxLateAgeMs: number;
  /** Sub-events delivered before the click but stamped after it. */
  earlyEvents: number;
  earlyCounts: number;
  lagMs: number;
}

export type ClickOrderVerdict = 'pass' | 'fail' | 'insufficient';

export interface ClickOrderSummary {
  clicks: number;
  movingClicks: number;
  clicksWithLate: number;
  clicksWithEarly: number;
  totalLateEvents: number;
  totalLateCounts: number;
  maxLateAgeMs: number;
  totalEarlyEvents: number;
  /** Gap statistics over the clicks made while moving. */
  gapBeforeMedianMs: number | null;
  gapBeforeMaxMs: number | null;
  lagMedianMs: number | null;
  lagMaxMs: number | null;
  verdict: ClickOrderVerdict;
}

/** How far to look around a click for misordered sub-events. */
const SCAN_EVENTS = 400;

export function analyzeClick(log: MoveLog, click: ClickRecord): ClickAnalysis {
  const ts = log.timestamps;
  const n = ts.length;
  const window = CALIBRATION.CLICK_MOVING_WINDOW_MS;
  const t = click.timestamp;

  let gapBeforeMs: number | null = null;
  if (click.logIndex > 0) gapBeforeMs = t - ts[click.logIndex - 1]!;

  let earlyEvents = 0;
  let earlyCounts = 0;
  let movedBefore = false;
  for (let i = click.logIndex - 1; i >= 0 && i >= click.logIndex - SCAN_EVENTS; i--) {
    const age = t - ts[i]!;
    if (age < 0) {
      earlyEvents++;
      earlyCounts += log.counts[i]!;
    }
    if (Math.abs(age) <= window) movedBefore = true;
    if (age > window) break;
  }

  let lateEvents = 0;
  let lateCounts = 0;
  let maxLateAgeMs = 0;
  let movedAfter = false;
  for (let i = click.logIndex; i < n && i < click.logIndex + SCAN_EVENTS; i++) {
    const age = t - ts[i]!;
    if (age > 0) {
      lateEvents++;
      lateCounts += log.counts[i]!;
      if (age > maxLateAgeMs) maxLateAgeMs = age;
    }
    if (Math.abs(age) <= window) movedAfter = true;
    if (-age > window) break;
  }

  return {
    moving: movedBefore && movedAfter,
    gapBeforeMs,
    lateEvents,
    lateCounts,
    maxLateAgeMs,
    earlyEvents,
    earlyCounts,
    lagMs: click.lagMs,
  };
}

export function summarizeClickOrder(log: MoveLog, clicks: readonly ClickRecord[]): ClickOrderSummary {
  const analyses = clicks.map((c) => analyzeClick(log, c));
  const moving = analyses.filter((a) => a.moving);
  const gaps = moving.map((a) => a.gapBeforeMs).filter((g): g is number => g !== null);
  const lags = analyses.map((a) => a.lagMs);
  const clicksWithLate = moving.filter((a) => a.lateEvents > 0).length;
  const clicksWithEarly = moving.filter((a) => a.earlyEvents > 0).length;

  let verdict: ClickOrderVerdict;
  if (clicksWithLate > 0 || clicksWithEarly > 0) verdict = 'fail';
  else if (moving.length < CALIBRATION.CLICK_MIN_MOVING) verdict = 'insufficient';
  else verdict = 'pass';

  const max = (values: number[]): number | null => (values.length ? Math.max(...values) : null);
  const round = (v: number | null): number | null => (v === null ? null : roundTo(v, 3));

  return {
    clicks: clicks.length,
    movingClicks: moving.length,
    clicksWithLate,
    clicksWithEarly,
    totalLateEvents: moving.reduce((s, a) => s + a.lateEvents, 0),
    totalLateCounts: moving.reduce((s, a) => s + a.lateCounts, 0),
    maxLateAgeMs: roundTo(Math.max(0, ...moving.map((a) => a.maxLateAgeMs)), 3),
    totalEarlyEvents: moving.reduce((s, a) => s + a.earlyEvents, 0),
    gapBeforeMedianMs: round(median(gaps)),
    gapBeforeMaxMs: round(max(gaps)),
    lagMedianMs: round(median(lags)),
    lagMaxMs: round(max(lags)),
    verdict,
  };
}
