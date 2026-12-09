import { describe, expect, it } from 'vitest';
import {
  cmPer360,
  countsPer360,
  edpi,
  horizontalFovDeg,
  pitchDegPerCount,
  scopedSpeedFactor,
  scopedYawDegPerCount,
  sensitivityAtDpi,
  sensitivityFromCmPer360,
  sensitivityFromEdpi,
  verticalFovDeg,
  yawDegPerCount,
  zoomRatioForZeroMonitorDistance,
} from './math';

/** Round the way the spec table is written, so the test compares the printed value exactly. */
function roundTo(value: number, decimals: number): number {
  const k = 10 ** decimals;
  return Math.round(value * k) / k;
}

describe('spec section 6 verification table (m_yaw = 0.022)', () => {
  it('400 DPI, sens 2.0', () => {
    expect(edpi(400, 2.0)).toBe(800);
    expect(roundTo(cmPer360(400, 2.0), 2)).toBe(51.95);
    expect(roundTo(countsPer360(2.0), 1)).toBe(8181.8);
  });

  it('800 DPI, sens 1.0', () => {
    expect(roundTo(cmPer360(800, 1.0), 2)).toBe(51.95);
    expect(roundTo(countsPer360(1.0), 1)).toBe(16363.6);
  });

  it('400 DPI, sens 3.09', () => {
    expect(roundTo(cmPer360(400, 3.09), 2)).toBe(33.63);
  });

  it('800 DPI, sens 1.5', () => {
    expect(roundTo(cmPer360(800, 1.5), 2)).toBe(34.64);
  });

  it('eDPI 704 and 960', () => {
    expect(roundTo(cmPer360(704, 1), 2)).toBe(59.04);
    expect(roundTo(cmPer360(960, 1), 2)).toBe(43.3);
    // The same eDPI reached through a different DPI gives the same distance.
    expect(cmPer360(400, 1.76)).toBeCloseTo(cmPer360(704, 1), 9);
    expect(cmPer360(400, 2.4)).toBeCloseTo(cmPer360(960, 1), 9);
  });

  it('horizontal FOV at 4:3, 16:10, 16:9', () => {
    expect(roundTo(horizontalFovDeg(4 / 3), 2)).toBe(90);
    expect(roundTo(horizontalFovDeg(16 / 10), 2)).toBe(100.39);
    expect(roundTo(horizontalFovDeg(16 / 9), 2)).toBe(106.26);
  });

  it('scope FOV 40°, ratio 1.0 turns at 0.4444 of the unscoped speed', () => {
    expect(roundTo(scopedSpeedFactor(1.0, 40), 4)).toBe(0.4444);
    expect(scopedYawDegPerCount(2.0, 0.022, 1.0, 40)).toBeCloseTo(yawDegPerCount(2.0, 0.022) * (40 / 90), 12);
  });

  it('scope FOV 40°: zoom ratio for 0% monitor distance', () => {
    expect(roundTo(zoomRatioForZeroMonitorDistance(40), 6)).toBe(0.818933);
  });
});

describe('degrees per count', () => {
  it('yaw uses sensitivity × m_yaw and nothing else', () => {
    expect(yawDegPerCount(2.0)).toBeCloseTo(0.044, 15);
    expect(yawDegPerCount(2.0, 0.0165)).toBeCloseTo(0.033, 15);
  });

  it('pitch ignores m_yaw: m_pitch is fixed at 0.022', () => {
    expect(pitchDegPerCount(2.0)).toBeCloseTo(0.044, 15);
  });

  it('counts for 360° times degrees per count is exactly one turn', () => {
    for (const [sens, mYaw] of [[2.0, 0.022], [0.87, 0.022], [1.31, 0.0165]] as const) {
      expect(countsPer360(sens, mYaw) * yawDegPerCount(sens, mYaw)).toBeCloseTo(360, 9);
    }
  });

  it('a lower m_yaw needs proportionally more counts', () => {
    expect(countsPer360(1.0, 0.0165) / countsPer360(1.0, 0.022)).toBeCloseTo(0.022 / 0.0165, 12);
  });
});

describe('field of view', () => {
  it('vertical FOV is 73.74° and matches the horizontal formula at aspect 1', () => {
    expect(roundTo(verticalFovDeg(), 2)).toBe(73.74);
    expect(horizontalFovDeg(1)).toBeCloseTo(verticalFovDeg(), 12);
  });
});

describe('inverse conversions', () => {
  it('sensitivityFromCmPer360 inverts cmPer360', () => {
    for (const [dpi, sens, mYaw] of [[400, 2.0, 0.022], [1600, 0.55, 0.022], [800, 1.2, 0.0165]] as const) {
      expect(sensitivityFromCmPer360(dpi, cmPer360(dpi, sens, mYaw), mYaw)).toBeCloseTo(sens, 12);
    }
  });

  it('sensitivityFromEdpi inverts edpi', () => {
    expect(sensitivityFromEdpi(1600, 800)).toBe(0.5);
    expect(sensitivityFromEdpi(400, edpi(400, 2.31))).toBeCloseTo(2.31, 12);
  });

  it('sensitivityAtDpi keeps eDPI and cm/360 unchanged', () => {
    const at1600 = sensitivityAtDpi(2.0, 400, 1600);
    expect(at1600).toBe(0.5);
    expect(cmPer360(1600, at1600)).toBeCloseTo(cmPer360(400, 2.0), 12);
  });
});

describe('invalid input', () => {
  it('rejects zero, negative and non-finite values instead of returning Infinity or NaN', () => {
    expect(() => countsPer360(0)).toThrow(RangeError);
    expect(() => countsPer360(1, -0.022)).toThrow(RangeError);
    expect(() => cmPer360(0, 1)).toThrow(RangeError);
    expect(() => cmPer360(Number.NaN, 1)).toThrow(RangeError);
    expect(() => sensitivityFromCmPer360(800, 0)).toThrow(RangeError);
    expect(() => horizontalFovDeg(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
