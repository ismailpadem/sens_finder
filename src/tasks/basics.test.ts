import { describe, expect, it } from 'vitest';
import { SCENE, TASKS } from '../config';
import { offsetDirection, rayHitsTarget, separationDeg, shotError } from './geometry';
import { findMovementStart, movementGateCounts, type EventsView } from './movement';
import { Rng, streamFor } from './rng';
import { shotDirection, shotOrder, type PendingShot } from './shot';

const log = (rows: Array<[number, number, number]>): EventsView => ({
  t: rows.map((r) => r[0]),
  dx: rows.map((r) => r[1]),
  dy: rows.map((r) => r[2]),
  length: rows.length,
});

describe('seeded random numbers', () => {
  it('gives the same sequence for the same seed and another one for another seed', () => {
    const a = new Rng(12345);
    const b = new Rng(12345);
    const c = new Rng(12346);
    const seqA = Array.from({ length: 20 }, () => a.next());
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(seqA);
    expect(Array.from({ length: 20 }, () => c.next())).not.toEqual(seqA);
  });

  it('stays in range and covers it evenly', () => {
    const rng = new Rng(7);
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = rng.uniform(300, 700);
      expect(v).toBeGreaterThanOrEqual(300);
      expect(v).toBeLessThan(700);
      sum += v;
    }
    // The mean of 20 000 draws has a standard error of 0.8.
    expect(Math.abs(sum / 20000 - 500)).toBeLessThan(4);
  });

  it('shuffles without losing or repeating an item', () => {
    const items = Array.from({ length: 36 }, (_, i) => i);
    const shuffled = new Rng(99).shuffle(items.slice());
    expect(shuffled).not.toEqual(items);
    expect(shuffled.slice().sort((x, y) => x - y)).toEqual(items);
  });

  it('gives every task its own stream', () => {
    const flick = streamFor(1, 'flick');
    const turn = streamFor(1, 'turn');
    expect(flick.next()).not.toBe(turn.next());
    expect(streamFor(1, 'flick').next()).toBe(streamFor(1, 'flick').next());
  });
});

describe('angles and the hit test', () => {
  it('measures the true angle between two directions', () => {
    expect(separationDeg({ yawDeg: 0, pitchDeg: 0 }, { yawDeg: 30, pitchDeg: 0 })).toBeCloseTo(30, 10);
    expect(separationDeg({ yawDeg: 10, pitchDeg: 0 }, { yawDeg: 10, pitchDeg: 5 })).toBeCloseTo(5, 10);
    // Yaw is not wrapped: 350° to the right is 10° to the left.
    expect(separationDeg({ yawDeg: 0, pitchDeg: 0 }, { yawDeg: 350, pitchDeg: 0 })).toBeCloseTo(10, 9);
    expect(separationDeg({ yawDeg: 0, pitchDeg: 0 }, { yawDeg: 180, pitchDeg: 0 })).toBeCloseTo(180, 9);
    // Small angles keep their digits.
    expect(separationDeg({ yawDeg: 0, pitchDeg: 0 }, { yawDeg: 0.001, pitchDeg: 0 })).toBeCloseTo(0.001, 12);
  });

  it('hits exactly when the line of sight passes within half the angular diameter', () => {
    const target = { yawDeg: 12, pitchDeg: 2 };
    for (const diameter of [0.57, 1.15, 2.29, 4.59]) {
      const radius = diameter / 2;
      expect(rayHitsTarget({ yawDeg: 12, pitchDeg: 2 + radius * 0.999 }, target, diameter)).toBe(true);
      expect(rayHitsTarget({ yawDeg: 12, pitchDeg: 2 + radius * 1.001 }, target, diameter)).toBe(false);
      expect(rayHitsTarget({ yawDeg: 12, pitchDeg: 2 - radius * 0.999 }, target, diameter)).toBe(true);
    }
    // A target behind the camera is not hit by the line through it.
    expect(rayHitsTarget({ yawDeg: 192, pitchDeg: -2 }, target, 4.59)).toBe(false);
  });

  it('agrees with the angle to the centre over many random shots', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 2000; i++) {
      const target = { yawDeg: rng.uniform(-200, 200), pitchDeg: rng.uniform(-10, 10) };
      const aim = { yawDeg: target.yawDeg + rng.uniform(-3, 3), pitchDeg: target.pitchDeg + rng.uniform(-3, 3) };
      const diameter = 2.29;
      const sep = separationDeg(aim, target);
      if (Math.abs(sep - diameter / 2) < 1e-6) continue;
      expect(rayHitsTarget(aim, target, diameter)).toBe(sep < diameter / 2);
    }
  });

  it('uses the sphere the stage draws: distance 1000, radius from the angular diameter', () => {
    // A head about 10 units across at 1000 units is 0.57°.
    const radius = SCENE.TARGET_DISTANCE * Math.sin(((0.57 / 2) * Math.PI) / 180);
    expect(radius * 2).toBeCloseTo(9.95, 1);
  });

  it('splits the shot error along and across the movement axis', () => {
    const origin = { yawDeg: 0, pitchDeg: 0 };
    const right = { yawDeg: 10, pitchDeg: 0 };
    // 1° past the target and 0.5° above it.
    expect(shotError(origin, right, { yawDeg: 11, pitchDeg: 0.5 })).toEqual({ alongDeg: 1, acrossDeg: 0.5, totalDeg: Math.hypot(1, 0.5) });
    // Stopping short is negative, whichever way the movement went.
    expect(shotError(origin, right, { yawDeg: 9, pitchDeg: 0 }).alongDeg).toBeCloseTo(-1, 12);
    const left = { yawDeg: -10, pitchDeg: 0 };
    expect(shotError(origin, left, { yawDeg: -9, pitchDeg: 0 }).alongDeg).toBeCloseTo(-1, 12);
    expect(shotError(origin, left, { yawDeg: -11.5, pitchDeg: 0 }).alongDeg).toBeCloseTo(1.5, 12);
    // A sloped axis.
    const sloped = offsetDirection(origin, 10, 15, 1);
    const past = offsetDirection(origin, 12, 15, 1);
    const error = shotError(origin, sloped, past);
    expect(error.alongDeg).toBeCloseTo(2, 10);
    expect(error.acrossDeg).toBeCloseTo(0, 10);
  });

  it('places a target at a planar distance and slope from the origin', () => {
    const t = offsetDirection({ yawDeg: 100, pitchDeg: 1 }, 20, -15, -1);
    expect(Math.hypot(t.yawDeg - 100, t.pitchDeg - 1)).toBeCloseTo(20, 10);
    expect(t.yawDeg).toBeLessThan(100);
    expect(t.pitchDeg).toBeLessThan(1);
    expect(Math.abs(t.pitchDeg - 1)).toBeCloseTo(20 * Math.sin((15 * Math.PI) / 180), 10);
  });
});

describe('start of a movement', () => {
  it('gives the gate as hand travel, the same at every sensitivity', () => {
    // 0.1 mm at 1600 DPI is 6.3 counts; at 400 DPI it would be 1.6, so the floor of 2 counts applies.
    expect(movementGateCounts(1600)).toBeCloseTo(6.299, 3);
    expect(movementGateCounts(400)).toBe(TASKS.MOVE_START_MIN_COUNTS);
  });

  it('starts at the first report of the run that reaches the gate', () => {
    const events = log([
      [100, 1, 0],
      [101, 2, 0],
      [102, 3, 0],
      [103, 4, 0],
    ]);
    expect(findMovementStart(events, 0, 4, 0, 6)).toEqual({ index: 0, t: 100 });
  });

  it('does not take tremor for a movement', () => {
    const events = log([
      [100, 1, 0], // a lone count
      [160, -1, 0], // another one, much later
      [300, 2, 1], // the movement
      [301, 3, 1],
      [302, 4, 2],
    ]);
    expect(findMovementStart(events, 0, 5, 0, 6)).toEqual({ index: 2, t: 300 });
  });

  it('judges a run by its net travel: back-and-forth jitter never reaches the gate', () => {
    const rows: Array<[number, number, number]> = [];
    for (let i = 0; i < 40; i++) rows.push([100 + i, i % 2 === 0 ? 2 : -2, 0]);
    expect(findMovementStart(log(rows), 0, rows.length, 0, 6)).toBeNull();
  });

  it('ignores reports before the given time and reports without movement', () => {
    const events = log([
      [50, 9, 0],
      [51, 9, 0],
      [200, 0, 0], // a button change
      [240, 5, 0],
      [241, 5, 0],
    ]);
    expect(findMovementStart(events, 0, 5, 100, 6)).toEqual({ index: 3, t: 240 });
    expect(findMovementStart(events, 0, 5, 0, 6)).toEqual({ index: 0, t: 50 });
  });

  it('splits runs at a pause of the idle gap', () => {
    const gap = TASKS.MOVE_IDLE_GAP_MS;
    const events = log([
      [100, 3, 0],
      [100 + gap, 3, 0], // exactly the gap: a new run
      [101 + gap, 3, 0],
    ]);
    expect(findMovementStart(events, 0, 3, 0, 6)).toEqual({ index: 1, t: 100 + gap });
  });
});

describe('shot resolution', () => {
  const conversion = { sensitivity: 2, mYaw: 0.022 };
  const shot = (over: Partial<PendingShot> = {}): PendingShot => ({ t: 500, now: 500.4, logIndex: 3, aim: { yawDeg: 10, pitchDeg: 1 }, ...over });

  it('finds nothing out of order when every older movement came before the click', () => {
    const events = log([
      [497, 5, 0],
      [498, 5, 0],
      [499, 5, 0],
      [501, 5, 0],
      [502, 5, 0],
    ]);
    const order = shotOrder(events, shot());
    expect(order).toEqual({ lateEvents: 0, lateDx: 0, lateDy: 0, earlyEvents: 0, earlyDx: 0, earlyDy: 0 });
    expect(shotDirection(shot(), order, conversion, 'timestamp')).toEqual(shotDirection(shot(), order, conversion, 'event'));
  });

  it('counts movements delivered after the click but stamped before it, and adds them when resolving by timestamp', () => {
    const events = log([
      [497, 5, 0],
      [498, 5, 0],
      [499, 5, 0],
      [499.5, 8, -4], // late: older than the click, delivered after it
      [499.8, 2, 0], // late
      [501, 5, 0],
    ]);
    const order = shotOrder(events, shot());
    expect(order.lateEvents).toBe(2);
    expect(order.lateDx).toBe(10);
    expect(order.lateDy).toBe(-4);
    const byEvent = shotDirection(shot(), order, conversion, 'event');
    const byStamp = shotDirection(shot(), order, conversion, 'timestamp');
    expect(byEvent).toEqual({ yawDeg: 10, pitchDeg: 1 });
    expect(byStamp.yawDeg).toBeCloseTo(10 + 10 * 2 * 0.022, 12);
    // dy < 0 is the mouse pushed forward: the view goes up.
    expect(byStamp.pitchDeg).toBeCloseTo(1 + 4 * 2 * 0.022, 12);
  });

  it('takes out movements delivered before the click but stamped after it', () => {
    const events = log([
      [498, 5, 0],
      [499, 5, 0],
      [500.3, 6, 3], // early: newer than the click, delivered before it
      [501, 5, 0],
    ]);
    const order = shotOrder(events, shot());
    expect(order.earlyEvents).toBe(1);
    const byStamp = shotDirection(shot(), order, conversion, 'timestamp');
    expect(byStamp.yawDeg).toBeCloseTo(10 - 6 * 2 * 0.022, 12);
    expect(byStamp.pitchDeg).toBeCloseTo(1 + 3 * 2 * 0.022, 12);
  });

  it('leaves a movement with the very timestamp of the click where it was delivered', () => {
    const events = log([
      [499, 5, 0],
      [500, 5, 0],
      [500, 5, 0],
      [500, 7, 0],
    ]);
    const order = shotOrder(events, shot());
    expect(order.lateEvents).toBe(0);
    expect(order.earlyEvents).toBe(0);
  });
});
