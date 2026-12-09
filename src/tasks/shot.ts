/**
 * Where a shot went (spec section 7).
 *
 * A shot is a pointerdown. Its view direction is the one with every movement up to that
 * moment applied. When the click-while-moving test of the calibration passed, that is simply
 * the direction at the moment the click is handled ('event'). When it did not, the direction is
 * worked out from the timestamps on the next frame ('timestamp'): movements delivered after
 * the click but stamped before it are added, movements delivered before it but stamped after
 * it are taken out.
 *
 * Both ways, the movements that arrived out of order are counted and stored with the shot, so
 * the event order stays under watch in every block.
 */
import { INPUT } from '../config';
import type { AimConversion } from '../core/input';
import { pitchDegPerCount, yawDegPerCount } from '../core/math';
import { rayHitsTarget, separationDeg, shotError, type ShotError } from './geometry';
import type { EventsView } from './movement';
import type { Direction } from './scene';

export type ShotResolution = 'event' | 'timestamp';

/** A click whose result is worked out on the next frame. */
export interface PendingShot {
  /** Timestamp of the pointerdown event. */
  t: number;
  /** performance.now() when its handler ran. */
  now: number;
  /** Number of mouse reports delivered before the click. */
  logIndex: number;
  /** View direction when the handler ran: every movement delivered so far applied. */
  aim: Direction;
}

export interface ShotOrder {
  /** Reports delivered after the click but stamped before it. */
  lateEvents: number;
  lateDx: number;
  lateDy: number;
  /** Reports delivered before the click but stamped after it. */
  earlyEvents: number;
  earlyDx: number;
  earlyDy: number;
}

/** How far back from a click to look for reports stamped after it. */
const SCAN_BACK_EVENTS = 400;
const SCAN_BACK_MS = 100;

/** Counts the reports around a click that were delivered on the wrong side of it. */
export function shotOrder(log: EventsView, shot: { t: number; logIndex: number }): ShotOrder {
  const order: ShotOrder = { lateEvents: 0, lateDx: 0, lateDy: 0, earlyEvents: 0, earlyDx: 0, earlyDy: 0 };
  for (let i = shot.logIndex; i < log.length; i++) {
    if (log.t[i]! < shot.t) {
      order.lateEvents++;
      order.lateDx += log.dx[i]!;
      order.lateDy += log.dy[i]!;
    }
  }
  const stop = Math.max(0, shot.logIndex - SCAN_BACK_EVENTS);
  for (let i = shot.logIndex - 1; i >= stop; i--) {
    const t = log.t[i]!;
    if (t < shot.t - SCAN_BACK_MS) break;
    if (t > shot.t) {
      order.earlyEvents++;
      order.earlyDx += log.dx[i]!;
      order.earlyDy += log.dy[i]!;
    }
  }
  return order;
}

/** The view direction a shot is judged with. */
export function shotDirection(
  shot: PendingShot,
  order: ShotOrder,
  conversion: AimConversion,
  resolution: ShotResolution,
): Direction {
  if (resolution === 'event') return { yawDeg: shot.aim.yawDeg, pitchDeg: shot.aim.pitchDeg };
  const yawPerCount = yawDegPerCount(conversion.sensitivity, conversion.mYaw);
  const pitchPerCount = pitchDegPerCount(conversion.sensitivity);
  const limit = INPUT.PITCH_LIMIT_DEG;
  // dy > 0 looks down, as in AimState.apply.
  const pitch = shot.aim.pitchDeg - (order.lateDy - order.earlyDy) * pitchPerCount;
  return {
    yawDeg: shot.aim.yawDeg + (order.lateDx - order.earlyDx) * yawPerCount,
    pitchDeg: pitch > limit ? limit : pitch < -limit ? -limit : pitch,
  };
}

/** What every task needs to know to judge a shot and to find the start of a movement. */
export interface TaskContext {
  conversion: AimConversion;
  resolution: ShotResolution;
  /** Net travel, in counts, that makes a run of reports a movement. */
  gateCounts: number;
}

/** One shot as it is stored with its trial (spec section 12). */
export interface ShotRecord {
  /** Timestamp of the pointerdown event. */
  t: number;
  /** Handler time minus event timestamp. */
  lagMs: number;
  resolution: ShotResolution;
  /** View direction the shot was judged with. */
  aim: Direction;
  /** View direction when the click was handled; the same as `aim` unless reports arrived out of order. */
  eventAim: Direction;
  /** Reports delivered after the click but stamped before it, and their summed counts. */
  lateEvents: number;
  lateDx: number;
  lateDy: number;
  /** Reports delivered before the click but stamped after it. */
  earlyEvents: number;
  earlyDx: number;
  earlyDy: number;
  /** Error relative to the target centre: signed along the movement axis, across it, and total. */
  error: ShotError;
  /** True angle between the shot and the target centre. */
  separationDeg: number;
  hit: boolean;
}

/**
 * Judge a shot. Called on the first frame after the click, when the reports that belong
 * before it have had a whole frame to arrive.
 * @param origin where the crosshair was when the target appeared
 */
export function resolveShot(
  log: EventsView,
  shot: PendingShot,
  origin: Direction,
  target: Direction,
  diameterDeg: number,
  context: TaskContext,
): ShotRecord {
  const order = shotOrder(log, shot);
  const aim = shotDirection(shot, order, context.conversion, context.resolution);
  return {
    t: shot.t,
    lagMs: shot.now - shot.t,
    resolution: context.resolution,
    aim,
    eventAim: { yawDeg: shot.aim.yawDeg, pitchDeg: shot.aim.pitchDeg },
    ...order,
    error: shotError(origin, target, aim),
    separationDeg: separationDeg(aim, target),
    hit: rayHitsTarget(aim, target, diameterDeg),
  };
}
