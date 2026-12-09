import { describe, expect, it } from 'vitest';
import { INPUT } from '../config';
import { EventLog, InputCore, type PointerLike } from './inputCore';

const ev = (timeStamp: number, movementX: number, movementY: number): PointerLike => ({ timeStamp, movementX, movementY });

describe('EventLog', () => {
  it('keeps every entry when it grows', () => {
    const log = new EventLog(4);
    for (let i = 0; i < 1000; i++) log.push(i * 0.5, i, -i);
    expect(log.length).toBe(1000);
    expect(log.t[999]).toBe(499.5);
    expect(log.dx[500]).toBe(500);
    expect(log.dy[1]).toBe(-1);
    log.clear();
    expect(log.length).toBe(0);
  });
});

describe('InputCore.processMove', () => {
  it('turns the view by the main event and logs the sub-events when they add up', () => {
    const core = new InputCore();
    core.aim.setConversion({ sensitivity: 2, mYaw: 0.022 });
    const m = core.processMove(ev(104, 10, -4), [ev(101, 3, -1), ev(102, 3, -1), ev(103, 2, -1), ev(104, 2, -1)], 104.6);
    expect(core.aim.yawDeg).toBeCloseTo(10 * 2 * 0.022, 12);
    expect(core.aim.pitchDeg).toBeCloseTo(4 * 2 * 0.022, 12);
    expect(m.subsMatch).toBe(true);
    expect([m.logStart, m.logEnd]).toEqual([0, 4]);
    expect(Array.from(core.log.t.subarray(0, 4))).toEqual([101, 102, 103, 104]);
    expect(Array.from(core.log.dx.subarray(0, 4))).toEqual([3, 3, 2, 2]);
    expect(Array.from(core.lastSubTimestamps())).toEqual([101, 102, 103, 104]);
    expect(core.counters).toMatchObject({ mainEvents: 1, subEvents: 4, mismatches: 0, withoutSubs: 0, sumDx: 10, sumDy: -4 });
  });

  it('falls back to the main event when the sub-events do not add up', () => {
    const core = new InputCore();
    const m = core.processMove(ev(50, 10, 0), [ev(48, 3, 0), ev(49, 3, 0)], 50.2);
    expect(m.subsMatch).toBe(false);
    expect(core.log.length).toBe(1);
    expect([core.log.t[0], core.log.dx[0], core.log.dy[0]]).toEqual([50, 10, 0]);
    expect(core.counters.mismatches).toBe(1);
    // The view still follows the main event.
    expect(core.aim.yawDeg).toBeCloseTo(10 * 0.022, 12);
    // The raw sub timestamps stay available for the timestamp check.
    expect(Array.from(core.lastSubTimestamps())).toEqual([48, 49]);
  });

  it('logs the main event when the browser delivers no sub-events', () => {
    const core = new InputCore();
    const m = core.processMove(ev(7, 5, 5), [], 7.1);
    expect(m.subCount).toBe(0);
    expect(core.log.length).toBe(1);
    expect(core.counters.withoutSubs).toBe(1);
    expect(core.counters.mismatches).toBe(0);
    expect(core.lastSubTimestamps()).toHaveLength(0);
  });

  it('applies events one by one without rounding: 900 counts at once equals 300 events of 3', () => {
    const once = new InputCore();
    const many = new InputCore();
    for (const core of [once, many]) core.aim.setConversion({ sensitivity: 1.37, mYaw: 0.022 });
    once.processMove(ev(1, 900, 0), [ev(1, 900, 0)], 1);
    for (let i = 0; i < 300; i++) many.processMove(ev(i, 3, 0), [ev(i, 3, 0)], i);
    expect(Math.abs(once.aim.yawDeg - many.aim.yawDeg)).toBeLessThan(1e-9);
    expect(many.log.length).toBe(300);
  });

  it('flags a jump but still applies and logs it', () => {
    const core = new InputCore();
    const big = INPUT.JUMP_COUNTS + 1;
    const m = core.processMove(ev(1, big, 0), [ev(1, big, 0)], 1);
    expect(m.jump).toBe(true);
    expect(core.counters.jumps).toBe(1);
    expect(core.aim.yawDeg).toBeCloseTo(big * 0.022, 9);
    expect(core.log.dx[0]).toBe(big);
  });

  it('counts non-integer movement, which raw counts never are', () => {
    const core = new InputCore();
    core.processMove(ev(1, 2.25, 0), [ev(1, 2.25, 0)], 1);
    expect(core.counters.nonInteger).toBe(1);
  });

  it('can record without turning the view', () => {
    const core = new InputCore();
    core.applyToAim = false;
    core.processMove(ev(1, 100, 50), [ev(1, 100, 50)], 1);
    expect(core.aim.yawDeg).toBe(0);
    expect(core.aim.pitchDeg).toBe(0);
    expect(core.counters.sumDx).toBe(100);
    expect(core.log.length).toBe(1);
  });

  it('handles more sub-events than the scratch buffer holds', () => {
    const core = new InputCore();
    const subs = Array.from({ length: 700 }, (_, i) => ev(i, 1, 0));
    const m = core.processMove(ev(699, 700, 0), subs, 700);
    expect(m.subsMatch).toBe(true);
    expect(core.log.length).toBe(700);
    expect(core.lastSubTimestamps()).toHaveLength(700);
  });

  it('reset clears the record but keeps the view and conversion', () => {
    const core = new InputCore();
    core.processMove(ev(1, 100, 0), [ev(1, 100, 0)], 1);
    core.reset();
    expect(core.log.length).toBe(0);
    expect(core.counters.mainEvents).toBe(0);
    expect(core.aim.yawDeg).toBeCloseTo(2.2, 12);
  });
});
