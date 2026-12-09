import { describe, expect, it } from 'vitest';
import { TIMESTAMP_CHECK } from '../config';
import { TimestampCheck, type TimestampVerdict } from './timestamps';

type Stamp = (trueTimeMs: number, frameTimeMs: number, indexInFrame: number) => number;

/** Timestamps the way Chrome gave them in phase 0: one per report, on a 5 µs grid. */
const perReport: Stamp = (t) => Math.round(t / 0.005) * 0.005;
/** A coarse system clock, as Firefox showed in phase 0: 15.625 ms steps. */
const coarseClock: Stamp = (t) => Math.floor(t / 15.625) * 15.625;
/** A browser that stamps every sub-event with the frame time. */
const frameStamped: Stamp = (_t, frame) => frame;
/**
 * A very fast mouse whose reports are handled in batches every 0.5 ms: neighbours inside
 * a batch land on the same 5 µs grid cell, but a whole frame never shares one timestamp.
 */
const batched: Stamp = (t) => {
  const batchStart = Math.floor(t / 0.5) * 0.5;
  const indexInBatch = Math.round((t - batchStart) / 0.125);
  return Math.round((batchStart + 0.5 + indexInBatch * 0.002) / 0.005) * 0.005;
};

function simulate(pollingHz: number, frameHz: number, stamp: Stamp, seconds = 4, overheadMs = 0.2): TimestampVerdict {
  const check = new TimestampCheck();
  const interval = (1000 / pollingHz) * 1.0003; // slightly off so reports drift against frames
  const frameMs = 1000 / frameHz;
  let k = 0;
  const phase = 0.37;
  for (let frame = 1; frame * frameMs <= seconds * 1000; frame++) {
    const frameTime = frame * frameMs;
    const subs: number[] = [];
    while (phase + k * interval <= frameTime) {
      subs.push(stamp(phase + k * interval, frameTime, subs.length));
      k++;
    }
    if (subs.length > 0) check.addMove(subs[subs.length - 1]!, frameTime + overheadMs, subs);
  }
  return check.evaluate(frameMs);
}

describe('timestamp check: healthy browser passes at every polling rate', () => {
  for (const [pollingHz, frameHz] of [
    [125, 240],
    [500, 240],
    [1000, 240],
    [4000, 240],
    [8000, 240],
    [1000, 144],
    [1000, 360],
    [125, 60],
  ] as const) {
    it(`${pollingHz} Hz mouse on a ${frameHz} Hz display`, () => {
      const v = simulate(pollingHz, frameHz, perReport);
      expect(v.sufficient).toBe(true);
      expect(v.distinct.pass).toBe(true);
      expect(v.fresh.pass).toBe(true);
      expect(v.pass).toBe(true);
    });
  }

  it('a 125 Hz mouse never has two sub-events per frame, so distinctness is skipped, not failed', () => {
    const v = simulate(125, 240, perReport);
    expect(v.distinct.applicable).toBe(false);
    expect(v.distinct.multiEvents).toBeLessThan(TIMESTAMP_CHECK.MIN_MULTI_EVENTS);
    expect(v.pass).toBe(true);
  });

  it('an 8000 Hz mouse with reports handled in batches shares some timestamps but still passes', () => {
    const v = simulate(8000, 240, batched);
    expect(v.distinct.applicable).toBe(true);
    expect(v.distinct.stackedFraction).toBe(0);
    expect(v.pass).toBe(true);
  });
});

describe('timestamp check: a coarse clock fails at every polling rate', () => {
  for (const pollingHz of [125, 1000, 8000]) {
    it(`${pollingHz} Hz mouse, 15.6 ms clock`, () => {
      const v = simulate(pollingHz, 240, coarseClock);
      expect(v.fresh.pass).toBe(false);
      expect(v.pass).toBe(false);
    });
  }

  it('at 1000 Hz both criteria fail, as measured for Firefox in phase 0', () => {
    const v = simulate(1000, 240, coarseClock);
    expect(v.distinct.applicable).toBe(true);
    expect(v.distinct.stackedFraction!).toBeGreaterThan(0.5);
    expect(v.distinct.pass).toBe(false);
    expect(v.fresh.medianLagMs!).toBeGreaterThan(v.fresh.limitMs);
  });
});

describe('timestamp check: frame-stamped sub-events', () => {
  it('fail distinctness when the mouse is faster than the display', () => {
    const v = simulate(1000, 240, frameStamped);
    expect(v.distinct.stackedFraction).toBe(1);
    expect(v.distinct.pass).toBe(false);
    expect(v.fresh.pass).toBe(true);
    expect(v.pass).toBe(false);
  });
});

describe('timestamp check: phase 0 measurements', () => {
  it('Chrome: 0 of 2393 stacked, 0.675 ms lag at 4.17 ms frames passes', () => {
    const check = new TimestampCheck();
    for (let i = 0; i < 2393; i++) check.addMove(1000 + i * 4.17, 1000 + i * 4.17 + 0.675, [1, 2, 3, 4].map((s) => 996 + i * 4.17 + s));
    expect(check.evaluate(4.17).pass).toBe(true);
  });

  it('Firefox: 1881 of 2386 stacked, 9.1 ms lag fails both', () => {
    const check = new TimestampCheck();
    for (let i = 0; i < 2386; i++) {
      const t = 1000 + i * 4.16;
      check.addMove(t, t + 9.1, i < 1881 ? [t, t, t, t] : [t - 15, t]);
    }
    const v = check.evaluate(4.16);
    expect(v.distinct.stackedFraction).toBeCloseTo(1881 / 2386, 3);
    expect(v.distinct.pass).toBe(false);
    expect(v.fresh.pass).toBe(false);
  });
});

describe('timestamp check: not enough data', () => {
  it('gives no pass before the minimum number of movement events', () => {
    const check = new TimestampCheck();
    for (let i = 0; i < TIMESTAMP_CHECK.MIN_MOVE_EVENTS - 1; i++) check.addMove(i * 4, i * 4 + 0.5, [i * 4 - 1, i * 4]);
    const v = check.evaluate(4.17);
    expect(v.sufficient).toBe(false);
    expect(v.pass).toBe(false);
  });

  it('handles the empty case', () => {
    const v = new TimestampCheck().evaluate(4.17);
    expect(v.sufficient).toBe(false);
    expect(v.fresh.medianLagMs).toBeNull();
    expect(v.distinct.stackedFraction).toBeNull();
    expect(v.pass).toBe(false);
  });
});
