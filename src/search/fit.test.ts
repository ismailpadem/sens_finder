import { describe, expect, it } from 'vitest';
import { Rng } from '../tasks/rng';
import { designOf, fitCurve, fittedAt, shapeOf, withoutTrend, type FitPoint } from './fit';

const LN = Math.log;
/** The sensitivities of a first session around 1: S0, ×1.35, ÷1.35, ×1.16, ÷1.16, S0. */
const FIRST = [1, 1.35, 1 / 1.35, 1.16, 1 / 1.16, 1];

/** y = a + d × (order − 2.5) + b × (x − ln peak) … written out from a known peak and curvature. */
function session(session: number, sens: number[], a: number, d: number, peak: number, c: number, noise: (i: number) => number = () => 0): FitPoint[] {
  return sens.map((s, order) => {
    const x = LN(s);
    return { session, order, x, y: a + d * (order - 2.5) + c * (x - LN(peak)) ** 2 + noise(order) };
  });
}

describe('curve fit', () => {
  it('recovers the peak, the curvature, the level and the trend of an exact session', () => {
    const fit = fitCurve(session(0, FIRST, 0.1, 0.02, 1.12, -0.8))!;
    expect(Math.exp(fit.peakX!)).toBeCloseTo(1.12, 9);
    expect(fit.c).toBeCloseTo(-0.8, 9);
    expect(fit.sessions[0]!.d).toBeCloseTo(0.02, 9);
    expect(fit.points).toBe(6);
    expect(fit.parameters).toBe(4);
    expect(fit.residualSd!).toBeLessThan(1e-9);
    // The level is the fitted value in the middle of the session at the mean x.
    expect(fittedAt(fit, 0, 2.5, fit.x0)!).toBeCloseTo(fit.sessions[0]!.a, 12);
    for (const p of session(0, FIRST, 0.1, 0.02, 1.12, -0.8)) expect(fittedAt(fit, 0, p.order, p.x)!).toBeCloseTo(p.y, 9);
  });

  it('tells a trend within the session from the shape, because the first and the last block share a sensitivity', () => {
    // A strong trend and no shape at all: nothing may be read into b and c.
    const fit = fitCurve(session(0, FIRST, 0, 0.05, 1, 0))!;
    expect(fit.sessions[0]!.d).toBeCloseTo(0.05, 9);
    expect(fit.b).toBeCloseTo(0, 9);
    expect(fit.c).toBeCloseTo(0, 9);
    expect(withoutTrend(fit, 0, 5, 0.05 * 2.5)!).toBeCloseTo(0, 9);
  });

  it('gives every session its own level and trend and all of them one shape', () => {
    const points = [
      ...session(0, FIRST, 0.3, 0.03, 1.2, -0.6),
      ...session(1, [1, 1.62, 0.889, 1.2, 1.394, 1], -0.2, -0.01, 1.2, -0.6),
      ...session(2, [1, 1.62, 0.889, 1.2, 1.394, 1], 0.05, 0, 1.2, -0.6),
    ];
    const fit = fitCurve(points)!;
    expect(fit.parameters).toBe(8);
    expect(Math.exp(fit.peakX!)).toBeCloseTo(1.2, 9);
    expect(fit.c).toBeCloseTo(-0.6, 9);
    expect(fit.sessions.map((s) => s.d)).toEqual([expect.closeTo(0.03, 9), expect.closeTo(-0.01, 9), expect.closeTo(0, 9)]);
    // Levels differ by what was put in: 0.3 − (−0.2).
    const level = (s: number): number => fittedAt(fit, s, 2.5, Math.log(1.2))!;
    expect(level(0) - level(1)).toBeCloseTo(0.5, 9);
  });

  it('has no peak when the curve opens upwards or is a straight line', () => {
    expect(fitCurve(session(0, FIRST, 0, 0, 1, 0.5))!.peakX).toBeNull();
    const line = FIRST.map((s, order) => ({ session: 0, order, x: LN(s), y: 0.4 * LN(s) }));
    const fit = fitCurve(line)!;
    expect(fit.b).toBeCloseTo(0.4, 9);
    expect(Math.abs(fit.c)).toBeLessThan(1e-9);
  });

  it('is unbiased under noise: the mean of many fits is the truth', () => {
    const rng = new Rng(7);
    const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
    let b = 0;
    let c = 0;
    let d = 0;
    const runs = 4000;
    for (let i = 0; i < runs; i++) {
      const fit = fitCurve(session(0, FIRST, 0, 0.01, 1.1, -0.5, () => 0.04 * gauss()))!;
      // Slope at x0 of the true curve: 2c(x0 − ln peak).
      b += fit.b - 2 * -0.5 * (fit.x0 - LN(1.1));
      c += fit.c;
      d += fit.sessions[0]!.d;
    }
    expect(b / runs).toBeCloseTo(0, 2);
    expect(c / runs).toBeCloseTo(-0.5, 1);
    expect(d / runs).toBeCloseTo(0.01, 3);
  });

  it('needs enough points: three sensitivities and at least as many blocks as parameters', () => {
    expect(fitCurve([])).toBeNull();
    // Five blocks, four parameters: fits.
    expect(fitCurve(session(0, FIRST, 0, 0, 1, -0.5).slice(0, 5))).not.toBeNull();
    // Three blocks cannot carry four parameters.
    expect(fitCurve(session(0, FIRST, 0, 0, 1, -0.5).slice(0, 3))).toBeNull();
    // Two sensitivities only: b and c cannot be told apart.
    expect(fitCurve(session(0, [1, 1.35, 1, 1.35, 1, 1.35], 0, 0, 1, -0.5))).toBeNull();
  });

  it('leaves out a session with fewer than three blocks, and still fits the others', () => {
    const points = [...session(0, FIRST, 0, 0, 1.1, -0.5), ...session(1, [1, 1.5], 0.3, 0, 1.1, -0.5)];
    const fit = fitCurve(points)!;
    expect(fit.sessions).toHaveLength(1);
    expect(fit.points).toBe(6);
    expect(Math.exp(fit.peakX!)).toBeCloseTo(1.1, 9);
    expect(fittedAt(fit, 1, 0, 0)).toBeNull();
  });

  it('solves the same design again for other scores', () => {
    const points = [...session(0, FIRST, 0.3, 0.03, 1.2, -0.6), ...session(1, [1, 1.62, 0.889, 1.2, 1.394, 1], -0.2, -0.01, 1.2, -0.6)];
    const design = designOf(points)!;
    const fit = fitCurve(points)!;
    const shape = shapeOf(design, design.used.map((i) => points[i]!.y));
    expect(shape.b).toBeCloseTo(fit.b, 12);
    expect(shape.c).toBeCloseTo(fit.c, 12);
    const other = points.map((p, i) => ({ ...p, y: p.y + 0.01 * Math.sin(i) }));
    const again = shapeOf(design, design.used.map((i) => other[i]!.y));
    const direct = fitCurve(other)!;
    expect(again.b).toBeCloseTo(direct.b, 12);
    expect(again.c).toBeCloseTo(direct.c, 12);
  });
});
