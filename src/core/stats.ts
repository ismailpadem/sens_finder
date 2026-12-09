/** Small numeric helpers shared by the measurement code. Pure functions. */

const ascending = (a: number, b: number): number => a - b;

export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

export function sorted(values: readonly number[]): number[] {
  return values.slice().sort(ascending);
}

/** Quantile of an already sorted array, nearest-rank. p in [0, 1]. */
export function quantileSorted(sortedValues: readonly number[], p: number): number | null {
  const n = sortedValues.length;
  if (n === 0) return null;
  const index = Math.min(n - 1, Math.max(0, Math.round(p * (n - 1))));
  return sortedValues[index] ?? null;
}

/** The middle value; with an even number of values, the mean of the two in the middle. */
export function median(values: readonly number[]): number | null {
  const s = sorted(values);
  const n = s.length;
  if (n === 0) return null;
  return n % 2 === 1 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
}

/** (max - min) / mean, or null when it is undefined. */
export function spreadFraction(values: readonly number[]): number | null {
  const m = mean(values);
  if (m === null || m === 0) return null;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return (hi - lo) / Math.abs(m);
}

export function roundTo(value: number, decimals: number): number {
  const k = 10 ** decimals;
  return Math.round(value * k) / k;
}

const GRID_STEPS_MS = [16, 8, 4, 2, 1, 0.5, 0.25, 0.2, 0.125, 0.1, 0.05, 0.02, 0.01, 0.005, 0.001];

/**
 * The largest grid step (ms) that at least 98% of the values sit on: the resolution of a clock.
 * Returns 0 when the values are finer than 1 µs, null when there are too few to tell.
 */
export function estimateGridMs(values: readonly number[]): number | null {
  if (values.length < 20) return null;
  for (const step of GRID_STEPS_MS) {
    let onGrid = 0;
    for (const v of values) {
      const r = v / step;
      if (Math.abs(r - Math.round(r)) < 0.02) onGrid++;
    }
    if (onGrid / values.length >= 0.98) return step;
  }
  return 0;
}

/** Smallest step of performance.now(), measured by spinning for a short time. */
export function measureClockStepMs(now: () => number, budgetMs = 60, maxChanges = 400): number | null {
  const seen: number[] = [];
  let previous = now();
  const start = previous;
  while (seen.length < maxChanges) {
    const t = now();
    if (t !== previous) {
      seen.push(t - previous);
      previous = t;
    }
    if (t - start > budgetMs) break;
  }
  if (seen.length === 0) return null;
  let smallest = Number.POSITIVE_INFINITY;
  for (const d of seen) if (d < smallest) smallest = d;
  return roundTo(smallest, 5);
}
