import { describe, expect, it } from 'vitest';
import { Rng } from '../tasks/rng';
import { designOf, fitCurve, fittedAt, orderCentre, shapeOf, trendAt, trendHalves, withoutTrend, type FitPoint, type SessionTrend } from './fit';

const LN = Math.log;
/** The sensitivities of a first session around 1 as it was until 10 December 2026: S0, ×1.35, ÷1.35, ×1.16, ÷1.16, S0. */
const SIX = [1, 1.35, 1 / 1.35, 1.16, 1 / 1.16, 1];
/** The same with S0 in the middle too: the session of today. */
const SEVEN = [1, 1.35, 1 / 1.35, 1, 1.16, 1 / 1.16, 1];

const STRAIGHT_SIX: SessionTrend = { terms: 1, centre: 2.5 };
const CURVED_SEVEN: SessionTrend = { terms: 2, centre: 3 };
const sixBlocks = (): SessionTrend => STRAIGHT_SIX;
const sevenBlocks = (): SessionTrend => CURVED_SEVEN;

/** y = a + d × u + q × u² + c × (x − ln peak)², u = order − centre: written out from a known peak and curvature. */
function session(
  session: number,
  sens: number[],
  a: number,
  d: number,
  peak: number,
  c: number,
  noise: (i: number) => number = () => 0,
  q = 0,
  centre = orderCentre(sens.length),
): FitPoint[] {
  return sens.map((s, order) => {
    const x = LN(s);
    const u = order - centre;
    return { session, order, x, y: a + d * u + q * u * u + c * (x - LN(peak)) ** 2 + noise(order) };
  });
}

describe('curve fit: a session of six blocks with a straight trend', () => {
  it('recovers the peak, the curvature, the level and the trend of an exact session', () => {
    const fit = fitCurve(session(0, SIX, 0.1, 0.02, 1.12, -0.8), sixBlocks)!;
    expect(Math.exp(fit.peakX!)).toBeCloseTo(1.12, 9);
    expect(fit.c).toBeCloseTo(-0.8, 9);
    expect(fit.sessions[0]!.d).toBeCloseTo(0.02, 9);
    expect(fit.sessions[0]!.q).toBeUndefined();
    expect(fit.sessions[0]!.centre).toBe(2.5);
    expect(fit.points).toBe(6);
    expect(fit.parameters).toBe(4);
    expect(fit.residualSd!).toBeLessThan(1e-9);
    expect(fit.residualSquares).toBeLessThan(1e-18);
    // The level is the fitted value in the middle of the session at the mean x.
    expect(fittedAt(fit, 0, 2.5, fit.x0)!).toBeCloseTo(fit.sessions[0]!.a, 12);
    for (const p of session(0, SIX, 0.1, 0.02, 1.12, -0.8)) expect(fittedAt(fit, 0, p.order, p.x)!).toBeCloseTo(p.y, 9);
  });

  it('tells a trend within the session from the shape, because the first and the last block share a sensitivity', () => {
    // A strong trend and no shape at all: nothing may be read into b and c.
    const fit = fitCurve(session(0, SIX, 0, 0.05, 1, 0), sixBlocks)!;
    expect(fit.sessions[0]!.d).toBeCloseTo(0.05, 9);
    expect(fit.b).toBeCloseTo(0, 9);
    expect(fit.c).toBeCloseTo(0, 9);
    expect(withoutTrend(fit, 0, 5, 0.05 * 2.5)!).toBeCloseTo(0, 9);
  });

  it('gives every session its own level and trend and all of them one shape', () => {
    const points = [
      ...session(0, SIX, 0.3, 0.03, 1.2, -0.6),
      ...session(1, [1, 1.62, 0.889, 1.2, 1.394, 1], -0.2, -0.01, 1.2, -0.6),
      ...session(2, [1, 1.62, 0.889, 1.2, 1.394, 1], 0.05, 0, 1.2, -0.6),
    ];
    const fit = fitCurve(points, sixBlocks)!;
    expect(fit.parameters).toBe(8);
    expect(Math.exp(fit.peakX!)).toBeCloseTo(1.2, 9);
    expect(fit.c).toBeCloseTo(-0.6, 9);
    expect(fit.sessions.map((s) => s.d)).toEqual([expect.closeTo(0.03, 9), expect.closeTo(-0.01, 9), expect.closeTo(0, 9)]);
    // Levels differ by what was put in: 0.3 − (−0.2).
    const level = (s: number): number => fittedAt(fit, s, 2.5, Math.log(1.2))!;
    expect(level(0) - level(1)).toBeCloseTo(0.5, 9);
  });

  it('has no peak when the curve opens upwards or is a straight line', () => {
    expect(fitCurve(session(0, SIX, 0, 0, 1, 0.5), sixBlocks)!.peakX).toBeNull();
    const line = SIX.map((s, order) => ({ session: 0, order, x: LN(s), y: 0.4 * LN(s) }));
    const fit = fitCurve(line, sixBlocks)!;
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
      const fit = fitCurve(session(0, SIX, 0, 0.01, 1.1, -0.5, () => 0.04 * gauss()), sixBlocks)!;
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
    expect(fitCurve(session(0, SIX, 0, 0, 1, -0.5).slice(0, 5), sixBlocks)).not.toBeNull();
    // Three blocks cannot carry four parameters.
    expect(fitCurve(session(0, SIX, 0, 0, 1, -0.5).slice(0, 3), sixBlocks)).toBeNull();
    // Two sensitivities only: b and c cannot be told apart.
    expect(fitCurve(session(0, [1, 1.35, 1, 1.35, 1, 1.35], 0, 0, 1, -0.5), sixBlocks)).toBeNull();
  });

  it('leaves out a session with fewer than three blocks, and still fits the others', () => {
    const points = [...session(0, SIX, 0, 0, 1.1, -0.5), ...session(1, [1, 1.5], 0.3, 0, 1.1, -0.5)];
    const fit = fitCurve(points, sixBlocks)!;
    expect(fit.sessions).toHaveLength(1);
    expect(fit.points).toBe(6);
    expect(Math.exp(fit.peakX!)).toBeCloseTo(1.1, 9);
    expect(fittedAt(fit, 1, 0, 0)).toBeNull();
  });

  it('solves the same design again for other scores', () => {
    const points = [...session(0, SIX, 0.3, 0.03, 1.2, -0.6), ...session(1, [1, 1.62, 0.889, 1.2, 1.394, 1], -0.2, -0.01, 1.2, -0.6)];
    const design = designOf(points, sixBlocks)!;
    const fit = fitCurve(points, sixBlocks)!;
    const shape = shapeOf(design, design.used.map((i) => points[i]!.y));
    expect(shape.b).toBeCloseTo(fit.b, 12);
    expect(shape.c).toBeCloseTo(fit.c, 12);
    const other = points.map((p, i) => ({ ...p, y: p.y + 0.01 * Math.sin(i) }));
    const again = shapeOf(design, design.used.map((i) => other[i]!.y));
    const direct = fitCurve(other, sixBlocks)!;
    expect(again.b).toBeCloseTo(direct.b, 12);
    expect(again.c).toBeCloseTo(direct.c, 12);
  });

  it('gives the same curve wherever the block order is centred', () => {
    const points = session(0, SIX, 0.1, 0.02, 1.12, -0.8, (i) => 0.01 * Math.sin(3 * i));
    const around = (centre: number) => fitCurve(points, () => ({ terms: 1, centre }))!;
    expect(around(3).b).toBeCloseTo(around(2.5).b, 12);
    expect(around(3).c).toBeCloseTo(around(2.5).c, 12);
    expect(around(3).sessions[0]!.d).toBeCloseTo(around(2.5).sessions[0]!.d, 12);
    // Only the level is read at another block.
    expect(around(3).sessions[0]!.a - around(2.5).sessions[0]!.a).toBeCloseTo(0.5 * around(3).sessions[0]!.d, 12);
  });
});

describe('curve fit: a session of seven blocks with a curved trend', () => {
  it('fits a straight trend around the middle of a session of seven when nothing else is said', () => {
    const fit = fitCurve(session(0, SEVEN, 0.1, 0.02, 1.12, -0.8))!;
    expect(fit.sessions[0]!.centre).toBe(3);
    expect(fit.sessions[0]!.q).toBeUndefined();
    expect(fit.parameters).toBe(4);
    expect(fit.sessions[0]!.d).toBeCloseTo(0.02, 9);
    expect(fittedAt(fit, 0, 3, fit.x0)!).toBeCloseTo(fit.sessions[0]!.a, 12);
  });

  it('recovers the level, the slope and the curvature of the trend together with the shape', () => {
    const points = session(0, SEVEN, 0.1, 0.02, 1.12, -0.8, undefined, -0.004);
    const fit = fitCurve(points, sevenBlocks)!;
    expect(fit.points).toBe(7);
    expect(fit.parameters).toBe(5);
    expect(Math.exp(fit.peakX!)).toBeCloseTo(1.12, 9);
    expect(fit.c).toBeCloseTo(-0.8, 9);
    expect(fit.sessions[0]!.d).toBeCloseTo(0.02, 9);
    expect(fit.sessions[0]!.q!).toBeCloseTo(-0.004, 9);
    expect(fit.residualSd!).toBeLessThan(1e-9);
    for (const p of points) expect(fittedAt(fit, 0, p.order, p.x)!).toBeCloseTo(p.y, 9);
    expect(trendAt(fit.sessions[0]!, 0)).toBeCloseTo(-3 * 0.02 - 9 * 0.004, 9);
  });

  it('reads less shape into a trend that levels off than a straight trend in the fit does', () => {
    // Quick at first, then flat, and no effect of the sensitivity at all.
    const bent = (order: number): number => 0.08 * (1 - Math.exp(-order));
    const points = SEVEN.map((s, order) => ({ session: 0, order, x: LN(s), y: bent(order) }));
    const straight = fitCurve(points, () => ({ terms: 1, centre: 3 }))!;
    const curved = fitCurve(points, sevenBlocks)!;
    const lift = (fit: { b: number; c: number; x0: number }, s: number): number => fit.b * (LN(s) - fit.x0) + fit.c * (LN(s) - fit.x0) ** 2;
    // What the fit claims a change from S0 to ×1.35 is worth.
    const claim = (fit: { b: number; c: number; x0: number }): number => Math.abs(lift(fit, 1.35) - lift(fit, 1));
    expect(claim(straight)).toBeGreaterThan(0.025);
    // A parabola follows such a trend only in part: about three fifths of the claim is left.
    expect(claim(curved)).toBeLessThan(0.7 * claim(straight));
    expect(claim(curved)).toBeGreaterThan(0.5 * claim(straight));
  });

  it('mixes sessions: each one has the trend it was given, all share the shape', () => {
    const points = [...session(0, SIX, 0.3, 0.03, 1.2, -0.6), ...session(1, [1, 1.62, 0.889, 1, 1.2, 1.394, 1], -0.2, 0.01, 1.2, -0.6, undefined, -0.003)];
    const trendOf = (s: number): SessionTrend => (s === 0 ? STRAIGHT_SIX : CURVED_SEVEN);
    const fit = fitCurve(points, trendOf)!;
    expect(fit.points).toBe(13);
    expect(fit.parameters).toBe(2 + 3 + 2);
    expect(Math.exp(fit.peakX!)).toBeCloseTo(1.2, 9);
    expect(fit.c).toBeCloseTo(-0.6, 9);
    expect(fit.sessions[0]).toMatchObject({ session: 0, centre: 2.5, d: expect.closeTo(0.03, 9) });
    expect(fit.sessions[0]!.q).toBeUndefined();
    expect(fit.sessions[1]).toMatchObject({ session: 1, centre: 3, d: expect.closeTo(0.01, 9), q: expect.closeTo(-0.003, 9) });
    const design = designOf(points, trendOf)!;
    expect(design.offsets).toEqual([0, 2]);
    expect(design.trends.map((trend) => trend.terms)).toEqual([1, 2]);
    const shape = shapeOf(design, design.used.map((i) => points[i]!.y));
    expect(shape.b).toBeCloseTo(fit.b, 12);
    expect(shape.c).toBeCloseTo(fit.c, 12);
  });

  it('cannot carry a curved trend on too few blocks', () => {
    // S0, two neighbours, S0: four blocks for five parameters.
    expect(fitCurve(session(0, SEVEN, 0, 0, 1, -0.5).slice(0, 4), sevenBlocks)).toBeNull();
    expect(fitCurve(session(0, SEVEN, 0, 0, 1, -0.5).slice(0, 4))).not.toBeNull();
    expect(fitCurve(session(0, SEVEN, 0, 0, 1, -0.5).slice(0, 5), sevenBlocks)).not.toBeNull();
  });

  it('gives the mean trend per block of the two halves of a session', () => {
    expect(trendHalves({ d: 0.02, centre: 3 })).toBeNull();
    // 0.02 on average; 0.032 per block over the first three steps, 0.008 over the last three.
    const [first, second] = trendHalves({ d: 0.02, q: -0.004, centre: 3 })!;
    expect(first).toBeCloseTo(0.032, 12);
    expect(second).toBeCloseTo(0.008, 12);
    const own = { d: 0.02, q: -0.004, centre: 3 };
    expect((trendAt(own, 3) - trendAt(own, 0)) / 3).toBeCloseTo(first, 12);
    expect((trendAt(own, 6) - trendAt(own, 3)) / 3).toBeCloseTo(second, 12);
    // d is the mean from the first block to the last.
    expect((trendAt(own, 6) - trendAt(own, 0)) / 6).toBeCloseTo(0.02, 12);
  });
});
