/**
 * Mouse event handling without any DOM dependency (spec section 7).
 *
 * The camera is driven by the main pointermove event. Its coalesced sub-events are
 * recorded with their own timestamps for time resolution, but only when they add up
 * to the main event; otherwise the main event alone is recorded.
 * Nothing is filtered, scaled or rounded (spec rule 4).
 */
import { AimState, isJump } from '../core/input';

/** The fields read from a PointerEvent. */
export interface PointerLike {
  timeStamp: number;
  movementX: number;
  movementY: number;
}

/** Timestamped mouse reports in delivery order. Grows by doubling; nothing is ever dropped. */
export class EventLog {
  t: Float64Array;
  dx: Float64Array;
  dy: Float64Array;
  length = 0;

  constructor(capacity = 1 << 17) {
    this.t = new Float64Array(capacity);
    this.dx = new Float64Array(capacity);
    this.dy = new Float64Array(capacity);
  }

  push(t: number, dx: number, dy: number): void {
    if (this.length === this.t.length) this.grow();
    const i = this.length++;
    this.t[i] = t;
    this.dx[i] = dx;
    this.dy[i] = dy;
  }

  clear(): void {
    this.length = 0;
  }

  private grow(): void {
    const capacity = this.t.length * 2;
    const grown = (old: Float64Array): Float64Array => {
      const next = new Float64Array(capacity);
      next.set(old);
      return next;
    };
    this.t = grown(this.t);
    this.dx = grown(this.dx);
    this.dy = grown(this.dy);
  }
}

/** What happened with one main pointermove event. The same object is reused for every event. */
export interface MoveInfo {
  /** Timestamp of the main event. */
  t: number;
  /** performance.now() when the handler ran. */
  now: number;
  /** Counts of the main event: what the camera was turned by. */
  dx: number;
  dy: number;
  /** Sub-events the browser delivered with this event. */
  subCount: number;
  /** True when those sub-events add up to the main event. */
  subsMatch: boolean;
  /** Range of this event's entries in the log: [logStart, logEnd). */
  logStart: number;
  logEnd: number;
  jump: boolean;
}

export interface InputCounters {
  mainEvents: number;
  subEvents: number;
  /** Main events whose sub-events did not add up to it. */
  mismatches: number;
  /** Main events delivered without any sub-event. */
  withoutSubs: number;
  jumps: number;
  nonInteger: number;
  sumDx: number;
  sumDy: number;
}

function zeroCounters(): InputCounters {
  return { mainEvents: 0, subEvents: 0, mismatches: 0, withoutSubs: 0, jumps: 0, nonInteger: 0, sumDx: 0, sumDy: 0 };
}

export class InputCore {
  readonly aim = new AimState();
  readonly log = new EventLog();
  /** When false, events are still counted and logged but the view does not turn. */
  applyToAim = true;
  counters: InputCounters = zeroCounters();

  private scratchT = new Float64Array(256);
  private scratchX = new Float64Array(256);
  private scratchY = new Float64Array(256);
  private scratchCount = 0;
  private readonly info: MoveInfo = {
    t: 0,
    now: 0,
    dx: 0,
    dy: 0,
    subCount: 0,
    subsMatch: false,
    logStart: 0,
    logEnd: 0,
    jump: false,
  };

  /** Forget everything recorded so far. The view direction and conversion are left alone. */
  reset(): void {
    this.log.clear();
    this.counters = zeroCounters();
    this.scratchCount = 0;
  }

  /**
   * @param main the pointermove event
   * @param subs its coalesced events, in delivery order (may be empty)
   * @param now  performance.now() taken at the top of the handler
   */
  processMove(main: PointerLike, subs: ArrayLike<PointerLike>, now: number): MoveInfo {
    const dx = main.movementX;
    const dy = main.movementY;
    // The view turns first, by exactly what the main event reported.
    if (this.applyToAim) this.aim.apply(dx, dy);

    const n = subs.length;
    if (n > this.scratchT.length) this.growScratch(n);
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < n; i++) {
      const s = subs[i]!;
      this.scratchT[i] = s.timeStamp;
      this.scratchX[i] = s.movementX;
      this.scratchY[i] = s.movementY;
      sumX += s.movementX;
      sumY += s.movementY;
    }
    this.scratchCount = n;
    const subsMatch = n > 0 && sumX === dx && sumY === dy;

    const log = this.log;
    const logStart = log.length;
    if (subsMatch) {
      for (let i = 0; i < n; i++) log.push(this.scratchT[i]!, this.scratchX[i]!, this.scratchY[i]!);
    } else {
      log.push(main.timeStamp, dx, dy);
    }

    const c = this.counters;
    c.mainEvents++;
    c.subEvents += n;
    if (n === 0) c.withoutSubs++;
    else if (!subsMatch) c.mismatches++;
    const jump = isJump(dx, dy);
    if (jump) c.jumps++;
    if (!Number.isInteger(dx) || !Number.isInteger(dy)) c.nonInteger++;
    c.sumDx += dx;
    c.sumDy += dy;

    const info = this.info;
    info.t = main.timeStamp;
    info.now = now;
    info.dx = dx;
    info.dy = dy;
    info.subCount = n;
    info.subsMatch = subsMatch;
    info.logStart = logStart;
    info.logEnd = log.length;
    info.jump = jump;
    return info;
  }

  /** Timestamps of the sub-events of the event processed last, as the browser gave them. */
  lastSubTimestamps(): Float64Array {
    return this.scratchT.subarray(0, this.scratchCount);
  }

  private growScratch(n: number): void {
    let capacity = this.scratchT.length;
    while (capacity < n) capacity *= 2;
    this.scratchT = new Float64Array(capacity);
    this.scratchX = new Float64Array(capacity);
    this.scratchY = new Float64Array(capacity);
  }
}
