import { describe, expect, it } from 'vitest';
import { inflationText, inflationValue, trendText } from './format';

describe('λ as text', () => {
  it('says whether the intervals were widened, with two decimals', () => {
    expect(inflationValue(1.075144)).toBe('1.08');
    expect(inflationValue(null)).toBe('—');
    expect(inflationText(1.075144)).toContain('Aralıklar eğrinin artıklarına göre genişletildi (λ = 1.08)');
    expect(inflationText(1.075144)).toContain('1.08 kat uzaklaştırıldı');
    expect(inflationText(1)).toContain('Aralıklar eğrinin artıklarına göre denetlendi (λ = 1.00)');
    expect(inflationText(1)).toContain('genişletme gerekmedi');
  });
});

describe('the trend of a session as text', () => {
  it('is one number per block for a straight trend', () => {
    expect(trendText({ d: Math.log(1.013), centre: 2.5 })).toBe('+%1.3');
    expect(trendText({ d: Math.log(0.98), centre: 3 })).toBe('−%2.0');
  });

  it('adds the two halves of the session for a curved trend', () => {
    // Blocks 1 → 4 gain 3 × 2.2 % together, blocks 4 → 7 lose 3 × 0.2 %: the mean over the session is 1 % per block.
    const d = 0.01;
    const q = -0.004;
    expect(trendText({ d, q, centre: 3 })).toBe(
      `+%${((Math.exp(d) - 1) * 100).toFixed(1)} (ilk yarıda +%${((Math.exp(d - q * 3) - 1) * 100).toFixed(1)}, ikinci yarıda −%${((1 - Math.exp(d + q * 3)) * 100).toFixed(1)})`,
    );
    expect(trendText({ d, q, centre: 3 })).toBe('+%1.0 (ilk yarıda +%2.2, ikinci yarıda −%0.2)');
  });

  it('keeps the halves when the fitted curvature is zero', () => {
    expect(trendText({ d: 0, q: 0, centre: 3 })).toBe('+%0.0 (ilk yarıda +%0.0, ikinci yarıda +%0.0)');
  });
});
