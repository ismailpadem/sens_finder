import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { newRun, summarizeRun, type VerificationMatch, type VerificationRun } from '../session/verification';
import { estimate } from '../search/estimate';
import { exactSession } from '../search/testData';
import { conclusionText, proposedSides, SummaryTable } from './VerifyScreen';

const FAST = { repeats: 60 };
const TESTED = [0.45, 0.608, 0.333, 0.26, 0.388, 0.45];

const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const match = (kills: number, deaths: number, hsPercent: number | null = null): VerificationMatch => ({ kills, deaths, hsPercent });
/** Matches in the order A-B-B-A; fewer than four leave the rest empty. */
function run(...matches: VerificationMatch[]): VerificationRun {
  const made = newRun('r1', '2026-12-12T18:00:00.000Z', 0.45, 0.36);
  return { ...made, matches: made.matches.map((empty, i) => matches[i] ?? empty) };
}

describe('what the verification form proposes', () => {
  it('is the current sensitivity against the recommendation', () => {
    const result = estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 0.3, c: -1 })], FAST);
    expect(proposedSides(result, 2)).toEqual({ a: 0.45, b: 0.3, why: 'B, sonuç ekranındaki öneridir.' });
  });

  it('is the peak of the curve when nothing is recommended, and says that there is no need', () => {
    const result = estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 0.43, c: -0.45 })], FAST);
    expect(result.verdict).toBe('keep');
    const sides = proposedSides(result, 2);
    expect(sides).toMatchObject({ a: 0.45, b: 0.43 });
    expect(sides.why).toContain('Sonuç “değiştirmene gerek yok” diyor; B olarak eğrinin tepesi yazıldı.');
  });

  it('leaves B to the user without a peak, and falls back to the sensitivity of the profile without sessions', () => {
    const up = estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 3, c: -0.6 })], FAST);
    expect(proposedSides(up, 2)).toEqual({ a: 0.45, b: null, why: 'Henüz bir öneri ya da tepe yok; B’yi kendin yaz.' });
    expect(proposedSides(null, 2)).toMatchObject({ a: 2, b: null });
  });
});

describe('what the entered matches allow to be said', () => {
  it('is nothing before the first match, and nothing while the sides are uneven', () => {
    expect(conclusionText(summarizeRun(run()))).toBe('Henüz maç girilmedi.');
    expect(conclusionText(summarizeRun(run(match(20, 20))))).toBe('Karşılaştırma için iki sens’ten de aynı sayıda maç girilmeli (A-B-B-A sırasıyla).');
    expect(conclusionText(summarizeRun(run(match(20, 20), match(22, 18), match(25, 17))))).toBe('Karşılaştırma için iki sens’ten de aynı sayıda maç girilmeli (A-B-B-A sırasıyla).');
  });

  it('needs kills and deaths on both sides', () => {
    expect(conclusionText(summarizeRun(run(match(20, 0), match(22, 18))))).toBe('K/D karşılaştırması için iki tarafta da en az bir öldürme ve bir ölüm gerekir.');
    expect(conclusionText(summarizeRun(run(match(0, 12), match(22, 18))))).toBe('K/D karşılaştırması için iki tarafta da en az bir öldürme ve bir ölüm gerekir.');
  });

  it('is no difference when the interval holds zero, which four ordinary matches give', () => {
    // A: 40 / 40 = 1.00; B: 44 / 38 = 1.16.
    const summary = summarizeRun(run(match(20, 20), match(22, 19), match(22, 19), match(20, 20)));
    expect(summary.complete).toBe(true);
    expect(summary.kd!.value).toBeCloseTo(44 / 38 - 1, 12);
    expect(summary.kd!.interval[0]).toBeLessThan(0);
    const text = conclusionText(summary);
    expect(text).toBe('B’nin K/D’si A’ya göre +%15.8; aralığı sıfırı içeriyor: bu maçlardan hangi sens’in daha iyi olduğu çıkarılamaz.');
  });

  it('is a difference beyond the chance in the counts when the interval does not hold zero, with a caution', () => {
    // A: 40 / 60; B: 60 / 40.
    const summary = summarizeRun(run(match(20, 30), match(30, 20), match(30, 20), match(20, 30)));
    expect(summary.kd!.value).toBeCloseTo(1.25, 12);
    expect(summary.kd!.interval[0]).toBeGreaterThan(0);
    const text = conclusionText(summary);
    expect(text).toContain('B’nin K/D’si A’ya göre +%125.0; aralığı sıfırı içermiyor, yani fark sayıların kendi şansından büyük.');
    expect(text).toContain('Yine de birkaç maç küçük bir örnektir');
    expect(text).not.toContain('Dört maçın hepsi girilmedi');
    // The same the other way round.
    const worse = summarizeRun(run(match(30, 20), match(20, 30), match(20, 30), match(30, 20)));
    expect(conclusionText(worse)).toContain('B’nin K/D’si A’ya göre −%55.6; aralığı sıfırı içermiyor');
  });

  it('says that the order is not balanced yet with two matches of four', () => {
    const text = conclusionText(summarizeRun(run(match(20, 20), match(22, 19))));
    expect(text).toContain('aralığı sıfırı içeriyor');
    expect(text).toContain(' Dört maçın hepsi girilmedi; sıra etkisi (ısınma, yorulma) henüz dengelenmedi.');
  });
});

describe('the two sensitivities side by side', () => {
  it('are shown with their sums, K/D, kills per match and headshot share', () => {
    const summary = summarizeRun(run(match(20, 20, 40), match(22, 19, 50), match(22, 19, 50), match(20, 20, 60)));
    const html = renderToStaticMarkup(<SummaryTable summary={summary} />);
    expect(html).toContain('data-verify-summary');
    expect(html).toContain('data-verify-kd');
    const text = plain(html);
    expect(text).toContain('A · sens 0.45 B · sens 0.36 B, A’ya göre (%80 aralık)');
    expect(text).toContain('Girilen maç 2 2');
    expect(text).toMatch(/Öldürme 40 44 \+%10\.0 \(−%\d+\.\d … \+%\d+\.\d\)/);
    expect(text).toContain('Ölüm 40 38');
    expect(text).toMatch(/K\/D 1\.00 1\.16 \+%15\.8 \(−%\d+\.\d … \+%\d+\.\d\)/);
    expect(text).toContain('Maç başına öldürme 20.0 22.0');
    // Weighted by the kills: A (20 × 40 + 20 × 60) / 40 = 50%; B 50%.
    expect(text).toMatch(/HS% %50\.0 %50\.0 \+0\.0 puan \(−\d+\.\d puan … \+\d+\.\d puan\)/);
  });

  it('leave out what cannot be computed', () => {
    const html = renderToStaticMarkup(<SummaryTable summary={summarizeRun(run(match(20, 0), match(22, 18, 45)))} />);
    const text = plain(html);
    expect(text).toContain('Girilen maç 1 1');
    expect(text).toMatch(/K\/D — 1\.22 —/);
    expect(text).toMatch(/HS% — %45\.0 —/);
    const empty = plain(renderToStaticMarkup(<SummaryTable summary={summarizeRun(run())} />));
    expect(empty).toContain('Girilen maç 0 0');
    expect(empty).toMatch(/Öldürme 0 0 —/);
    expect(empty).toMatch(/Maç başına öldürme — —/);
  });
});
