import { describe, expect, it } from 'vitest';
import { CALIBRATION } from '../config';
import {
  classifyDpi,
  dpiFromStroke,
  mouseRotationDeg,
  netCounts,
  sensFor360,
  summarizeAccel,
  summarizeDpi,
  summarizeTurns,
  turnResidualDeg,
  yawLossFraction,
} from './calibration';
import { countsPer360, yawDegPerCount } from './math';

describe('DPI from a stroke', () => {
  it('uses the net displacement, not dx alone (phase 0, Chrome, repeat 1)', () => {
    expect(netCounts(-5990, 512)).toBeCloseTo(6011.84, 2);
    expect(dpiFromStroke(-5990, 512, 10)).toBeCloseTo(1527.0, 1);
    // dx alone would have given 1521.5.
    expect((5990 / 10) * 2.54).toBeCloseTo(1521.5, 1);
  });

  it('is the same for any rotation of the mouse and either direction', () => {
    const straight = dpiFromStroke(8000, 0, 20);
    for (const deg of [-20, -5, 5, 20]) {
      const rad = (deg * Math.PI) / 180;
      expect(dpiFromStroke(8000 * Math.cos(rad), 8000 * Math.sin(rad), 20)).toBeCloseTo(straight, 9);
      expect(dpiFromStroke(-8000 * Math.cos(rad), 8000 * Math.sin(rad), 20)).toBeCloseTo(straight, 9);
    }
  });

  it('scales with the entered distance', () => {
    expect(dpiFromStroke(18897.6, 0, 30)).toBeCloseTo(1600, 1);
    expect(() => dpiFromStroke(100, 0, 0)).toThrow(RangeError);
  });
});

describe('mouse rotation', () => {
  it('is zero for a straight stroke in either direction', () => {
    expect(mouseRotationDeg(5000, 0)).toBe(0);
    expect(mouseRotationDeg(-5000, 0)).toBe(0);
  });

  it('gives one sign for one rotation, whichever way the stroke goes', () => {
    // A mouse turned 5° clockwise reports a rightward stroke with negative dy, a leftward one with positive dy.
    const rad = (5 * Math.PI) / 180;
    expect(mouseRotationDeg(1000 * Math.cos(rad), -1000 * Math.sin(rad))).toBeCloseTo(5, 9);
    expect(mouseRotationDeg(-1000 * Math.cos(rad), 1000 * Math.sin(rad))).toBeCloseTo(5, 9);
    expect(mouseRotationDeg(1000 * Math.cos(rad), 1000 * Math.sin(rad))).toBeCloseTo(-5, 9);
  });

  it('matches phase 0: about 4.9° in Chrome repeat 1', () => {
    expect(Math.abs(mouseRotationDeg(-5990, 512))).toBeCloseTo(4.89, 2);
  });

  it('loses 1% of the horizontal counts at about 8°', () => {
    expect(yawLossFraction(8)).toBeCloseTo(0.0097, 4);
    expect(yawLossFraction(0)).toBe(0);
  });
});

describe('classifyDpi', () => {
  it('accepts ±7%', () => {
    expect(classifyDpi(1536.6, 1600).code).toBe('normal');
    expect(classifyDpi(1600 * 1.069, 1600).code).toBe('normal');
    expect(classifyDpi(1600 * 0.931, 1600).code).toBe('normal');
    expect(classifyDpi(1600 * 1.071, 1600).code).not.toBe('normal');
  });

  it('recognises scaling factors (phase 0: non-raw lock at pointer speed 8/20)', () => {
    const v = classifyDpi(1181.7, 1600);
    expect(v.code).toBe('unit-error');
    if (v.code === 'unit-error') expect(v.factor).toBe(0.75);
    const doubled = classifyDpi(3180, 1600);
    expect(doubled.code).toBe('unit-error');
    if (doubled.code === 'unit-error') expect(doubled.factor).toBe(2);
  });

  it('reports a plain mismatch otherwise, and no reference without a declared DPI', () => {
    expect(classifyDpi(1600 * 1.12, 1600).code).toBe('mismatch');
    expect(classifyDpi(1500, null).code).toBe('no-reference');
  });
});

describe('summarizeDpi', () => {
  const strokes = [
    { dx: 18150, dy: 120, durationMs: 900 },
    { dx: -18170, dy: -90, durationMs: 950 },
    { dx: 18140, dy: 100, durationMs: 870 },
    { dx: -18165, dy: -110, durationMs: 910 },
    { dx: 18155, dy: 95, durationMs: 880 },
  ];

  it('averages repeats in both directions', () => {
    const s = summarizeDpi(strokes, 30, 1600);
    expect(s.strokes).toHaveLength(5);
    expect(s.meanAbsDx).toBeCloseTo(18156, 0);
    expect(s.meanDpi).toBeCloseTo((18156 / 30) * 2.54, 0);
    expect(s.spread).toBeLessThan(0.005);
    expect(s.verdict.code).toBe('normal');
    expect(s.warnings).toEqual([]);
    expect(s.strokes[0]!.speedCmPerSec).toBeCloseTo(30 / 0.9, 6);
  });

  it('warns when repeats disagree by more than the limit', () => {
    const noisy = [...strokes.slice(0, 4), { dx: 18150 * (1 + CALIBRATION.MAX_REPEAT_SPREAD * 1.5), dy: 0, durationMs: 900 }];
    expect(summarizeDpi(noisy, 30, 1600).warnings).toContain('spread');
  });

  it('warns when the mouse is rotated more than the limit', () => {
    const rad = ((CALIBRATION.TILT_WARN_DEG + 2) * Math.PI) / 180;
    const tilted = strokes.map((s) => ({ ...s, dx: 18150 * Math.cos(rad), dy: -18150 * Math.sin(rad) }));
    const s = summarizeDpi(tilted, 30, 1600);
    expect(s.warnings).toContain('tilt');
    expect(s.meanRotationDeg).toBeCloseTo(CALIBRATION.TILT_WARN_DEG + 2, 6);
    // DPI is unaffected by the rotation; the horizontal counts are not.
    expect(s.meanDpi).toBeCloseTo((18150 / 30) * 2.54, 6);
    expect(s.meanAbsDx).toBeLessThan(18150 * 0.99);
  });
});

describe('360° check', () => {
  it('sensFor360 makes the stop-to-stop counts one full turn', () => {
    const sens = sensFor360(18154, 0.022);
    expect(sens).toBe(0.9014);
    expect(18154 * yawDegPerCount(sens, 0.022)).toBeCloseTo(360, 1);
    expect(countsPer360(sens, 0.022)).toBeCloseTo(18154, -1);
  });

  it('follows m_yaw', () => {
    expect(sensFor360(18154, 0.0165)).toBeCloseTo((0.9014 * 0.022) / 0.0165, 3);
    expect(() => sensFor360(0, 0.022)).toThrow(RangeError);
  });

  it('rounding to four decimals costs far less than the tolerance', () => {
    for (const counts of [3000, 7500, 18154, 42000]) {
      const sens = sensFor360(counts, 0.022);
      expect(Math.abs(counts * sens * 0.022 - 360)).toBeLessThan(0.2);
    }
  });

  it('turnResidualDeg is signed and works for both turn directions', () => {
    expect(turnResidualDeg(360)).toBe(0);
    expect(turnResidualDeg(-360)).toBe(0);
    expect(turnResidualDeg(363)).toBe(3);
    expect(turnResidualDeg(-355)).toBe(-5);
  });

  it('passes within 3% of a turn and fails beyond it', () => {
    const ok = summarizeTurns(0.9014, [361.2, -359.1, 360.4]);
    expect(ok.pass).toBe(true);
    expect(ok.toleranceDeg).toBeCloseTo(10.8, 9);
    expect(ok.maxAbsResidualDeg).toBeCloseTo(1.2, 9);
    const bad = summarizeTurns(0.9014, [361, 372, 360]);
    expect(bad.pass).toBe(false);
    expect(bad.maxAbsFraction).toBeCloseTo(12 / 360, 9);
  });
});

describe('acceleration check', () => {
  const stroke = (counts: number, ms: number) => ({ dx: counts, dy: 0, durationMs: ms });

  it('is quiet when slow and fast strokes report the same counts', () => {
    const s = summarizeAccel(
      [stroke(18150, 3200), stroke(18160, 3500), stroke(18140, 3000)],
      [stroke(18170, 600), stroke(18150, 550), stroke(18130, 650)],
    );
    expect(s.accelerationSuspected).toBe(false);
    expect(s.speedsTooClose).toBe(false);
    expect(Math.abs(s.difference)).toBeLessThan(0.005);
    expect(s.speedRatio).toBeGreaterThan(5);
  });

  it('flags a count difference above 3%', () => {
    const s = summarizeAccel([stroke(18000, 3000)], [stroke(19000, 500)]);
    expect(s.accelerationSuspected).toBe(true);
    expect(s.difference).toBeGreaterThan(0.03);
  });

  it('says so when the fast strokes were not clearly faster', () => {
    const s = summarizeAccel([stroke(18000, 1500)], [stroke(18000, 1000)]);
    expect(s.speedsTooClose).toBe(true);
  });

  it('looks at the scatter inside each speed before it compares the means', () => {
    const s = summarizeAccel(
      [stroke(18150, 3200), stroke(18160, 3500), stroke(18140, 3000)],
      [stroke(18170, 600), stroke(18150, 550), stroke(18130, 650)],
    );
    expect(s.slowSpread).toBeCloseTo(20 / 18150, 6);
    expect(s.fastSpread).toBeCloseTo(40 / 18150, 6);
    expect(s.inconclusive).toBe(false);
  });

  it('gives no verdict when the strokes of one speed do not repeat', () => {
    // The calibration of 9 December 2026: the fast strokes were 8308, 8934 and 12456 counts.
    // Their mean is 2.5% above the slow mean, inside the 3% limit, by coincidence.
    const s = summarizeAccel(
      [
        { dx: 9577, dy: 92, durationMs: 2532 },
        { dx: -9590, dy: -229, durationMs: 1649.13 },
        { dx: 9796, dy: 0, durationMs: 2813.965 },
      ],
      [
        { dx: -8281, dy: 674, durationMs: 406.08 },
        { dx: 8795, dy: 1571, durationMs: 306.21 },
        { dx: -12429, dy: 827, durationMs: 376.14 },
      ],
    );
    expect(s.difference).toBeCloseTo(0.025, 3);
    expect(s.slowSpread).toBeCloseTo(0.023, 3);
    expect(s.fastSpread).toBeCloseTo(0.419, 3);
    expect(s.inconclusive).toBe(true);
    expect(s.accelerationSuspected).toBe(false);
    expect(s.speedsTooClose).toBe(false);
  });

  it('does not call a large difference acceleration when the strokes scatter even more', () => {
    const s = summarizeAccel([stroke(18000, 3000), stroke(18100, 3000)], [stroke(17000, 500), stroke(22000, 500)]);
    expect(Math.abs(s.difference)).toBeGreaterThan(0.03);
    expect(s.inconclusive).toBe(true);
    expect(s.accelerationSuspected).toBe(false);
  });
});
