/**
 * Timestamp check: the second start condition (spec rule 3, section 7).
 *
 * Two criteria, both independent of the mouse polling rate:
 *
 *  - Distinctness. Among main events that carry two or more sub-events, how many have
 *    one and the same timestamp on all of them? A browser that stamps sub-events with
 *    the frame time, or with a coarse system clock, stacks them like that. A fast mouse
 *    whose reports are sometimes processed back to back does not: a few neighbours may
 *    share a timestamp, but never the whole frame. A slow mouse (polling rate at or below
 *    the frame rate) never delivers two sub-events per frame, so the criterion is skipped.
 *
 *  - Freshness. The newest sub-event of a main event cannot be older than about one frame
 *    when its handler runs. A coarse or stale clock shows up as a larger lag at any
 *    polling rate.
 */
import { TIMESTAMP_CHECK } from '../config';
import { median, roundTo } from './stats';

export interface TimestampVerdict {
  /** False until enough movement has been seen; pass is then false as well. */
  sufficient: boolean;
  moveEvents: number;
  distinct: {
    /** False when too few main events carried two or more sub-events. */
    applicable: boolean;
    multiEvents: number;
    stackedEvents: number;
    stackedFraction: number | null;
    limit: number;
    pass: boolean;
  };
  fresh: {
    medianLagMs: number | null;
    limitMs: number;
    pass: boolean;
  };
  pass: boolean;
}

const MAX_LAG_SAMPLES = 20000;

export class TimestampCheck {
  private moveEvents = 0;
  private multiEvents = 0;
  private stackedEvents = 0;
  private lags: number[] = [];

  /**
   * @param mainTimestamp timestamp of the main pointermove event
   * @param handlerNow    performance.now() when its handler ran
   * @param subTimestamps timestamps of its sub-events, in delivery order
   */
  addMove(mainTimestamp: number, handlerNow: number, subTimestamps: ArrayLike<number>): void {
    this.moveEvents++;
    if (this.lags.length < MAX_LAG_SAMPLES) this.lags.push(handlerNow - mainTimestamp);
    const n = subTimestamps.length;
    if (n >= 2) {
      this.multiEvents++;
      const first = subTimestamps[0];
      let allSame = true;
      for (let i = 1; i < n; i++) {
        if (subTimestamps[i] !== first) {
          allSame = false;
          break;
        }
      }
      if (allSame) this.stackedEvents++;
    }
  }

  /** @param medianFrameMs median frame interval measured over the same period */
  evaluate(medianFrameMs: number): TimestampVerdict {
    const sufficient = this.moveEvents >= TIMESTAMP_CHECK.MIN_MOVE_EVENTS && medianFrameMs > 0;

    const applicable = this.multiEvents >= TIMESTAMP_CHECK.MIN_MULTI_EVENTS;
    const stackedFraction = this.multiEvents > 0 ? this.stackedEvents / this.multiEvents : null;
    const distinctPass = !applicable || (stackedFraction ?? 0) <= TIMESTAMP_CHECK.MAX_STACKED_FRACTION;

    const medianLag = median(this.lags);
    const limitMs = medianFrameMs * TIMESTAMP_CHECK.MAX_LAG_FRAMES;
    const freshPass = medianLag !== null && medianLag <= limitMs;

    return {
      sufficient,
      moveEvents: this.moveEvents,
      distinct: {
        applicable,
        multiEvents: this.multiEvents,
        stackedEvents: this.stackedEvents,
        stackedFraction: stackedFraction === null ? null : roundTo(stackedFraction, 4),
        limit: TIMESTAMP_CHECK.MAX_STACKED_FRACTION,
        pass: distinctPass,
      },
      fresh: {
        medianLagMs: medianLag === null ? null : roundTo(medianLag, 3),
        limitMs: roundTo(limitMs, 3),
        pass: freshPass,
      },
      pass: sufficient && distinctPass && freshPass,
    };
  }
}
