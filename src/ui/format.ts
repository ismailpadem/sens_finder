/** How numbers are written on the screens. Decimal point, as in the game console; the percent sign before the number, as in Turkish. */
import type { Influence } from '../search/estimate';
import { trendHalves } from '../search/fit';

const missing = (value: number | null | undefined): value is null | undefined => value === null || value === undefined || !Number.isFinite(value);

/** A share as a percentage: 0.8 → "%80". */
export const pct = (fraction: number | null | undefined, decimals = 0): string => (missing(fraction) ? '—' : `%${(fraction * 100).toFixed(decimals)}`);

/** A change as a signed percentage: 0.013 → "+%1.3". */
export const signedPct = (fraction: number | null | undefined, decimals = 1): string =>
  missing(fraction) ? '—' : `${fraction >= 0 ? '+' : '−'}%${Math.abs(fraction * 100).toFixed(decimals)}`;

export const ms = (value: number | null | undefined): string => (missing(value) ? '—' : `${value.toFixed(0)} ms`);

/** A sensitivity with at most three decimals and no trailing zeros: 0.45, 0.333. */
export const sensText = (value: number): string => String(Math.round(value * 1000) / 1000);

/**
 * The trend within a session per block, as the fit found it: the mean from the first block to
 * the last, and for a session fitted with a curved trend also its two halves.
 */
export function trendText(own: { d: number; q?: number; centre: number }): string {
  const mean = signedPct(Math.exp(own.d) - 1);
  const halves = trendHalves(own);
  if (!halves) return mean;
  const [first, second] = halves;
  return `${mean} (ilk yarıda ${signedPct(Math.exp(first) - 1)}, ikinci yarıda ${signedPct(Math.exp(second) - 1)})`;
}

/** λ, by which the bootstrap curves were moved apart (spec section 13), with two decimals: 1.075 → "1.08". */
export const inflationValue = (factor: number | null | undefined): string => (missing(factor) ? '—' : factor.toFixed(2));

/**
 * How much the answer rests on a single block (spec section 14): every block taken out in turn
 * and the curve fitted again, each session with the trend terms of the full fit. null with fewer
 * than two refits or none that found a curve.
 */
export function influenceText(influence: Influence): string | null {
  if (influence.refits < 2 || !influence.target || !influence.gain) return null;
  const where = influence.peaks === influence.refits ? 'tepe' : influence.peaks === 0 ? 'en iyi uç' : 'tepe ya da en iyi uç';
  const peaks = influence.peaks === influence.refits || influence.peaks === 0 ? '' : ` (tepe bulunan uydurma: ${influence.peaks} / ${influence.refits})`;
  const strongest = influence.strongest;
  const tail = strongest
    ? ` En çok etkileyen blok: oturum ${strongest.session + 1}, blok ${strongest.order + 1} (sens ${sensText(strongest.sensitivity)}); o çıkınca ${
        strongest.target && strongest.gain !== null ? `${strongest.target.kind === 'peak' ? 'tepe' : 'en iyi uç'} ${sensText(strongest.target.sens)}, kazanç ${signedPct(strongest.gain)}` : 'eğri kurulamıyor'
      }.`
    : '';
  const ruled = influence.ruled > 0 ? `; ${influence.ruled} uydurmada bu tasarım kurulamadığı için eğilim kuralı yeniden uygulandı` : '';
  return `Tek blok çıkarılınca (her blok sırayla çıkarılıp eğri yeniden uydurulur, oturumların eğilim terimleri tam uydurmadaki gibi kalır; ${influence.refits} kez${ruled}): ${where} ${sensText(influence.target[0])}–${sensText(influence.target[1])}${peaks}, kazanç ${signedPct(
    influence.gain[0],
  )} … ${signedPct(influence.gain[1])}.${tail}`;
}

/** What λ says about the intervals, in one sentence. */
export function inflationText(factor: number): string {
  return factor > 1
    ? `Aralıklar eğrinin artıklarına göre genişletildi (λ = ${inflationValue(factor)}): bloklar eğrinin çevresinde, denemelerin blok içindeki dağılımının öngördüğünden fazla saçılıyor; bootstrap’teki her eğri uydurulan eğriden ${inflationValue(factor)} kat uzaklaştırıldı.`
    : `Aralıklar eğrinin artıklarına göre denetlendi (λ = ${inflationValue(factor)}): bloklar eğrinin çevresinde, denemelerin blok içindeki dağılımının öngördüğünden fazla saçılmıyor; genişletme gerekmedi.`;
}

export const localTime = (iso: string): string => new Date(iso).toLocaleString('tr-TR');

export const localDate = (iso: string): string => new Date(iso).toLocaleDateString('tr-TR');

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
