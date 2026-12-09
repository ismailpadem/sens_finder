import { describe, expect, it } from 'vitest';
import { INPUT } from '../config';
import { AimState, isJump } from './input';
import { countsPer360 } from './math';

describe('AimState', () => {
  it('is linear: one event of 900 counts equals 300 events of 3 counts (1e-9)', () => {
    for (const conversion of [
      { sensitivity: 2.0, mYaw: 0.022 },
      { sensitivity: 0.87, mYaw: 0.022 },
      { sensitivity: 1.31, mYaw: 0.0165 },
    ]) {
      const single = new AimState(conversion);
      single.apply(900, 900);

      const split = new AimState(conversion);
      for (let i = 0; i < 300; i++) split.apply(3, 3);

      expect(Math.abs(single.yawDeg - split.yawDeg)).toBeLessThan(1e-9);
      expect(Math.abs(single.pitchDeg - split.pitchDeg)).toBeLessThan(1e-9);
    }
  });

  it('stays linear when the same counts arrive in uneven pieces', () => {
    const conversion = { sensitivity: 1.37, mYaw: 0.022 };
    const single = new AimState(conversion);
    single.apply(5000, -1200);

    const split = new AimState(conversion);
    const pieces = [1, 7, 2, 40, 13, 5, 90, 3, 28, 11];
    let leftX = 5000;
    let leftY = -1200;
    for (let i = 0; leftX > 0 || leftY < 0; i++) {
      const dx = Math.min(leftX, pieces[i % pieces.length]!);
      const dy = -Math.min(-leftY, pieces[(i + 3) % pieces.length]!);
      split.apply(dx, dy);
      leftX -= dx;
      leftY -= dy;
    }

    expect(Math.abs(single.yawDeg - split.yawDeg)).toBeLessThan(1e-9);
    expect(Math.abs(single.pitchDeg - split.pitchDeg)).toBeLessThan(1e-9);
  });

  it('uses yaw += dx × sensitivity × m_yaw', () => {
    const aim = new AimState({ sensitivity: 2.0, mYaw: 0.022 });
    aim.apply(100, 0);
    expect(aim.yawDeg).toBeCloseTo(4.4, 12);
    expect(aim.pitchDeg).toBe(0);
  });

  it('turns right for positive dx and looks down for positive dy', () => {
    const aim = new AimState({ sensitivity: 1, mYaw: 0.022 });
    aim.apply(10, 10);
    expect(aim.yawDeg).toBeGreaterThan(0);
    expect(aim.pitchDeg).toBeLessThan(0);
  });

  it('applies m_yaw to yaw only; pitch always uses 0.022', () => {
    const aim = new AimState({ sensitivity: 1, mYaw: 0.0165 });
    aim.apply(1000, -1000);
    expect(aim.yawDeg).toBeCloseTo(16.5, 12);
    expect(aim.pitchDeg).toBeCloseTo(22, 12);
  });

  it('a full turn of counts is 360° and yaw is not wrapped', () => {
    const conversion = { sensitivity: 2.0, mYaw: 0.022 };
    const aim = new AimState(conversion);
    aim.apply(countsPer360(conversion.sensitivity, conversion.mYaw), 0);
    expect(aim.yawDeg).toBeCloseTo(360, 9);
    aim.apply(countsPer360(conversion.sensitivity, conversion.mYaw), 0);
    expect(aim.yawDeg).toBeCloseTo(720, 9);
  });

  it('does not round fractional input', () => {
    const aim = new AimState({ sensitivity: 1, mYaw: 0.022 });
    aim.apply(0.5, 0);
    expect(aim.yawDeg).toBeCloseTo(0.011, 15);
  });

  it('clamps pitch to ±89° and recovers immediately when the mouse reverses', () => {
    const aim = new AimState({ sensitivity: 1, mYaw: 0.022 });
    aim.apply(0, -100000);
    expect(aim.pitchDeg).toBe(INPUT.PITCH_LIMIT_DEG);
    aim.apply(0, 100);
    expect(aim.pitchDeg).toBeCloseTo(INPUT.PITCH_LIMIT_DEG - 2.2, 12);
    aim.apply(0, 100000);
    expect(aim.pitchDeg).toBe(-INPUT.PITCH_LIMIT_DEG);
  });

  it('setConversion changes the rate without touching the current direction', () => {
    const aim = new AimState({ sensitivity: 1, mYaw: 0.022 });
    aim.apply(100, 0);
    aim.setConversion({ sensitivity: 2, mYaw: 0.022 });
    expect(aim.yawDeg).toBeCloseTo(2.2, 12);
    aim.apply(100, 0);
    expect(aim.yawDeg).toBeCloseTo(6.6, 12);
  });

  it('reset sets the direction', () => {
    const aim = new AimState();
    aim.apply(500, 500);
    aim.reset();
    expect(aim.yawDeg).toBe(0);
    expect(aim.pitchDeg).toBe(0);
    aim.reset(90, -10);
    expect(aim.yawDeg).toBe(90);
    expect(aim.pitchDeg).toBe(-10);
  });
});

describe('isJump', () => {
  it('flags a single event above the threshold on either axis', () => {
    expect(isJump(INPUT.JUMP_COUNTS, 0)).toBe(false);
    expect(isJump(INPUT.JUMP_COUNTS + 1, 0)).toBe(true);
    expect(isJump(0, -(INPUT.JUMP_COUNTS + 1))).toBe(true);
    expect(isJump(-40, 12)).toBe(false);
  });

  it('a flagged jump is still applied, not dropped', () => {
    const aim = new AimState({ sensitivity: 1, mYaw: 0.022 });
    const dx = INPUT.JUMP_COUNTS + 500;
    expect(isJump(dx, 0)).toBe(true);
    aim.apply(dx, 0);
    expect(aim.yawDeg).toBeCloseTo(dx * 0.022, 12);
  });
});
