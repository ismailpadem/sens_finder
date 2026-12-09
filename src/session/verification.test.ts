import { describe, expect, it } from 'vitest';
import { VERIFY } from '../config';
import { emptyMatch, matchEntered, newRun, parseCount, parseShare, summarizeRun, type VerificationMatch, type VerificationRun } from './verification';

const AT = '2026-12-12T20:00:00.000Z';
const match = (kills: number | null, deaths: number | null, hsPercent: number | null = null): VerificationMatch => ({ kills, deaths, hsPercent });
const run = (matches: VerificationMatch[]): VerificationRun => ({ ...newRun('r1', AT, 0.45, 0.36), matches });

describe('a verification run', () => {
  it('starts as four empty matches in the order A-B-B-A', () => {
    const fresh = newRun('r1', AT, 0.45, 0.36);
    expect(VERIFY.ORDER).toEqual(['A', 'B', 'B', 'A']);
    expect(fresh).toMatchObject({ id: 'r1', createdAt: AT, updatedAt: AT, sensA: 0.45, sensB: 0.36, note: '' });
    expect(fresh.matches).toEqual([emptyMatch(), emptyMatch(), emptyMatch(), emptyMatch()]);
    const summary = summarizeRun(fresh);
    expect(summary).toMatchObject({ complete: false, balanced: false, kd: null, kills: null, hs: null });
    expect(summary.a).toMatchObject({ side: 'A', sens: 0.45, matches: 0, kills: 0, deaths: 0, kd: null, killsPerMatch: null, hsPercent: null });
  });

  it('adds up the two matches of each sensitivity and puts them side by side', () => {
    // A is played first and last, B in between.
    const summary = summarizeRun(run([match(25, 20, 48), match(28, 19, 50), match(27, 21, 40), match(30, 22, 52)]));
    expect(summary.complete).toBe(true);
    expect(summary.balanced).toBe(true);
    expect(summary.a).toMatchObject({ matches: 2, kills: 55, deaths: 42, killsPerMatch: 27.5 });
    expect(summary.b).toMatchObject({ matches: 2, kills: 55, deaths: 40, killsPerMatch: 27.5 });
    expect(summary.a.kd!).toBeCloseTo(55 / 42, 12);
    expect(summary.b.kd!).toBeCloseTo(55 / 40, 12);
    // The headshot share is weighted by the kills: (25 × 48 + 30 × 52) / 55.
    expect(summary.a.hsPercent!).toBeCloseTo(2760 / 55, 9);
    expect(summary.b.hsPercent!).toBeCloseTo(2480 / 55, 9);

    // K/D of B over K/D of A: 42 / 40 = 1.05.
    expect(summary.kd!.value).toBeCloseTo(0.05, 12);
    const half = VERIFY.INTERVAL_Z * Math.sqrt(1 / 55 + 1 / 55 + 1 / 42 + 1 / 40);
    expect(summary.kd!.interval[0]).toBeCloseTo(1.05 * Math.exp(-half) - 1, 12);
    expect(summary.kd!.interval[1]).toBeCloseTo(1.05 * Math.exp(half) - 1, 12);
    // Four matches say little: the interval runs from about −28% to +53%.
    expect(summary.kd!.interval[0]).toBeLessThan(-0.25);
    expect(summary.kd!.interval[1]).toBeGreaterThan(0.5);

    // The same number of kills: no difference, and the chance in the counts alone is ±22–28%.
    expect(summary.kills!.value).toBeCloseTo(0, 12);
    expect(summary.kills!.interval[0]).toBeCloseTo(Math.exp(-VERIFY.INTERVAL_Z * Math.sqrt(2 / 55)) - 1, 12);
    expect(summary.kills!.interval[1]).toBeCloseTo(Math.exp(VERIFY.INTERVAL_Z * Math.sqrt(2 / 55)) - 1, 12);

    // Headshot share in percentage points, B minus A.
    expect(summary.hs!.value).toBeCloseTo((2480 - 2760) / 55, 9);
    expect(summary.hs!.interval[0]).toBeLessThan(summary.hs!.value);
    expect(summary.hs!.interval[1] - summary.hs!.interval[0]).toBeGreaterThan(20);
  });

  it('compares only when both sensitivities have the same number of matches', () => {
    // A and one B: B has had less time.
    const uneven = summarizeRun(run([match(25, 20), match(28, 19), emptyMatch(), match(30, 22)]));
    expect(uneven).toMatchObject({ complete: false, balanced: false, kd: null, kills: null });
    expect(uneven.a.matches).toBe(2);
    expect(uneven.b.matches).toBe(1);
    // The first two matches: one each.
    const half = summarizeRun(run([match(25, 20), match(28, 19), emptyMatch(), emptyMatch()]));
    expect(half).toMatchObject({ complete: false, balanced: true });
    expect(half.kd!.value).toBeCloseTo(28 / 19 / (25 / 20) - 1, 12);
  });

  it('leaves out what cannot be computed', () => {
    // No deaths on one side: no K/D, but the kills are still compared.
    const flawless = summarizeRun(run([match(25, 0), match(28, 19), match(27, 21), match(30, 0)]));
    expect(flawless.a.kd).toBeNull();
    expect(flawless.kd).toBeNull();
    expect(flawless.kills).not.toBeNull();
    // The headshot share of one match is missing: none for that side, and no difference.
    const partial = summarizeRun(run([match(25, 20, 48), match(28, 19, 50), match(27, 21, 40), match(30, 22)]));
    expect(partial.a.hsPercent).toBeNull();
    expect(partial.b.hsPercent).not.toBeNull();
    expect(partial.hs).toBeNull();
    // A match without a kill has no headshot share to miss.
    expect(summarizeRun(run([match(0, 9), match(28, 19, 50), match(27, 21, 40), match(30, 22, 52)])).a.hsPercent).toBeCloseTo(52, 12);
  });

  it('counts a match once its kills and deaths are in', () => {
    expect(matchEntered(match(10, 12))).toBe(true);
    expect(matchEntered(match(10, null))).toBe(false);
    expect(matchEntered(match(null, 12, 50))).toBe(false);
  });
});

describe('what is typed into the form', () => {
  it('reads whole numbers for kills and deaths', () => {
    expect(parseCount('27')).toBe(27);
    expect(parseCount(' 0 ')).toBe(0);
    expect(parseCount('')).toBeNull();
    expect(parseCount('  ')).toBeNull();
    expect(parseCount('2.5')).toBe('invalid');
    expect(parseCount('-3')).toBe('invalid');
    expect(parseCount('1000')).toBe('invalid');
    expect(parseCount('on')).toBe('invalid');
  });

  it('reads a headshot share from 0 to 100, with a decimal comma or a percent sign', () => {
    expect(parseShare('48')).toBe(48);
    expect(parseShare('48,5')).toBe(48.5);
    expect(parseShare('%52')).toBe(52);
    expect(parseShare('52 %')).toBe(52);
    expect(parseShare('')).toBeNull();
    expect(parseShare('101')).toBe('invalid');
    expect(parseShare('-1')).toBe('invalid');
    expect(parseShare('yarı')).toBe('invalid');
  });
});
