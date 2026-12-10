import { describe, expect, it } from 'vitest';
import type { Influence } from '../search/estimate';
import { influenceText, inflationText, inflationValue, trendText } from './format';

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

describe('one block taken out at a time, as text', () => {
  const influence: Influence = {
    refits: 13,
    ruled: 0,
    target: [0.3446, 0.3723],
    peaks: 13,
    gain: [0.0149, 0.0581],
    strongest: { session: 0, order: 2, sensitivity: 0.608, target: { kind: 'peak', sens: 0.3496 }, gain: 0.0581, ruled: false },
    blocks: [],
  };

  it('gives the range of the peak and of the gain, and the block the answer rests on most', () => {
    expect(influenceText(influence)).toBe(
      'Tek blok çıkarılınca (her blok sırayla çıkarılıp eğri yeniden uydurulur, oturumların eğilim terimleri tam uydurmadaki gibi kalır; 13 kez): tepe 0.345–0.372, kazanç +%1.5 … +%5.8. ' +
        'En çok etkileyen blok: oturum 1, blok 3 (sens 0.608); o çıkınca tepe 0.35, kazanç +%5.8.',
    );
  });

  it('says in how many refits the trend rule decided again, because the design of the full fit could not be built', () => {
    expect(influenceText({ ...influence, ruled: 2 })).toContain('13 kez; 2 uydurmada bu tasarım kurulamadığı için eğilim kuralı yeniden uygulandı): tepe 0.345–0.372');
  });

  it('says how many of the fits found a peak when not all did, and names a best end as one', () => {
    const mixed = influenceText({ ...influence, refits: 6, peaks: 4, target: [0.26, 0.4088], strongest: { ...influence.strongest!, target: { kind: 'edge-low', sens: 0.26 } } })!;
    expect(mixed).toContain(': tepe ya da en iyi uç 0.26–0.409 (tepe bulunan uydurma: 4 / 6), kazanç');
    expect(mixed).toContain('o çıkınca en iyi uç 0.26, kazanç +%5.8.');
    expect(influenceText({ ...influence, peaks: 0 })).toContain(': en iyi uç 0.345–0.372, kazanç');
  });

  it('says when the curve cannot be fitted without the block, and says nothing without two fits', () => {
    expect(influenceText({ ...influence, strongest: { ...influence.strongest!, target: null, gain: null } })).toContain('o çıkınca eğri kurulamıyor.');
    expect(influenceText({ ...influence, refits: 1 })).toBeNull();
    expect(influenceText({ ...influence, target: null })).toBeNull();
  });
});
