/** How numbers are written on the screens. Decimal point, as in the game console; the percent sign before the number, as in Turkish. */

const missing = (value: number | null | undefined): value is null | undefined => value === null || value === undefined || !Number.isFinite(value);

/** A share as a percentage: 0.8 → "%80". */
export const pct = (fraction: number | null | undefined, decimals = 0): string => (missing(fraction) ? '—' : `%${(fraction * 100).toFixed(decimals)}`);

/** A change as a signed percentage: 0.013 → "+%1.3". */
export const signedPct = (fraction: number | null | undefined, decimals = 1): string =>
  missing(fraction) ? '—' : `${fraction >= 0 ? '+' : '−'}%${Math.abs(fraction * 100).toFixed(decimals)}`;

export const ms = (value: number | null | undefined): string => (missing(value) ? '—' : `${value.toFixed(0)} ms`);

/** A sensitivity with at most three decimals and no trailing zeros: 0.45, 0.333. */
export const sensText = (value: number): string => String(Math.round(value * 1000) / 1000);

export const localTime = (iso: string): string => new Date(iso).toLocaleString('tr-TR');

export const localDate = (iso: string): string => new Date(iso).toLocaleDateString('tr-TR');

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
