/**
 * Which sensitivities a session tests (spec section 13). Seven blocks: the current sensitivity
 * S0 first, in the middle and last; between the first two of those, two neighbours of the
 * centre, in the reverse order of the profile's last session (drawn in its first session);
 * between the last two, two values that are chosen once the first three blocks have been
 * played, in random order.
 *
 * S0 is played three times so that the trend within a session (getting used to the task, or
 * tired) can be told from the effect of the sensitivity, and so can the way that trend bends.
 *
 * In the first session the centre is S0. Later it is T, the estimate from all sessions so far:
 * the peak of the curve, or the better end of the tested range when the curve has no peak there,
 * which moves the candidates towards that end.
 */
import { SEARCH } from '../config';
import { cmPer360 } from '../core/math';
import { roundTo } from '../core/stats';
import type { Rng } from '../tasks/rng';

export interface Hardware {
  dpi: number;
  mYaw: number;
}

/** Lowest and highest sensitivity a candidate may have: SEARCH.CM_RANGE at this DPI. */
export function sensLimits(hardware: Hardware): [number, number] {
  // cm/360 falls as the sensitivity rises; cmPer360(dpi, 1, mYaw) is the cm/360 of sens 1.
  const atOne = cmPer360(hardware.dpi, 1, hardware.mYaw);
  return [atOne / SEARCH.CM_RANGE[1], atOne / SEARCH.CM_RANGE[0]];
}

const tooClose = (a: number, b: number): boolean => Math.abs(a / b - 1) < SEARCH.MIN_SEPARATION;

/**
 * A candidate made fit for a session: within the limits, rounded, and not closer than
 * SEARCH.MIN_SEPARATION to any value the session already tests. One that is too close is moved
 * by SEARCH.SHIFT away from that value, or the other way when that leaves the limits.
 */
export function candidate(value: number, taken: readonly number[], limits: readonly [number, number]): number {
  const clamp = (v: number): number => Math.min(limits[1], Math.max(limits[0], v));
  const settle = (v: number): number => roundTo(clamp(v), SEARCH.SENS_DECIMALS);
  let result = settle(value);
  for (let tries = 0; tries < 12; tries++) {
    const near = taken.find((other) => tooClose(result, other));
    if (near === undefined) return result;
    const moved = (result >= near ? [result * (1 + SEARCH.SHIFT), result / (1 + SEARCH.SHIFT)] : [result / (1 + SEARCH.SHIFT), result * (1 + SEARCH.SHIFT)]).map(settle);
    const free = moved.find((v) => !taken.some((other) => tooClose(v, other)));
    if (free !== undefined) return free;
    // Neither way is free yet: go on in the first direction that is not stopped by a limit.
    result = moved.find((v) => v !== result) ?? result;
  }
  return result;
}

/**
 * The two neighbours of the centre that a session opens with: the centre ÷ SEARCH.STEP and
 * × SEARCH.STEP, in that order.
 * @param target T from the sessions so far; null in the first session
 */
export function neighbours(s0: number, target: number | null, hardware: Hardware): [number, number] {
  const limits = sensLimits(hardware);
  const centre = target ?? s0;
  const up = candidate(centre * SEARCH.STEP, [s0], limits);
  const down = candidate(centre / SEARCH.STEP, [s0, up], limits);
  return [down, up];
}

/** Which neighbour a session's opening pair played first: the lower one ('down') or the higher one ('up'). */
export type OpeningOrder = 'down' | 'up';

/** The order of an opening pair from the sensitivities of blocks 2 and 3. */
export const openingOrder = (second: number, third: number): OpeningOrder => (second < third ? 'down' : 'up');

/**
 * Blocks 1 to 3: S0, then the two neighbours of the centre. Their order is the reverse of the
 * opening of the profile's last session, and drawn at random when there is none (decision:
 * 11 December 2026). In the first three sessions the lower neighbour had come first each time,
 * and the higher one, played right after it, scored low every time: whether for its
 * sensitivity or for its place cannot be told apart then.
 * @param target T from the sessions so far; null in the first session
 * @param after  the order of the last session's opening pair; null when there is none
 */
export function planOpening(s0: number, target: number | null, hardware: Hardware, rng: Rng, after: OpeningOrder | null = null): number[] {
  const [down, up] = neighbours(s0, target, hardware);
  // The draw is made either way, so that what the generator gives after it does not depend on the rule.
  const drawn = rng.shuffle([up, down]);
  if (after === null) return [s0, ...drawn];
  const [low, high] = [Math.min(down, up), Math.max(down, up)];
  return after === 'down' ? [s0, high, low] : [s0, low, high];
}

/**
 * Blocks 4 to 7: S0, the two values chosen from how the first three blocks went, and S0 again.
 *
 * First session: around the best of the three (the table of spec section 13).
 * Later sessions: T, and the geometric mean of T and whichever of its two neighbours scored better.
 * The two chosen values are played in random order.
 *
 * @param opening the sensitivities of blocks 1 to 3, as planOpening gave them
 * @param scores  their composite scores; null for a block that could not be scored
 * @param rng     decides which of the two new values is played first
 */
export function planClosing(
  s0: number,
  target: number | null,
  opening: readonly number[],
  scores: ReadonlyArray<number | null>,
  hardware: Hardware,
  rng: Rng,
): number[] {
  const limits = sensLimits(hardware);
  const value = (i: number): number => scores[i] ?? Number.NEGATIVE_INFINITY;
  const taken = [...opening];
  const add = (wanted: number): number => {
    const made = candidate(wanted, taken, limits);
    taken.push(made);
    return made;
  };
  // The two values are made in a fixed order, so that the order of play does not change which
  // of them gives way when they come too close to each other.
  const closing = (first: number, second: number): number[] => {
    const pair = [add(first), add(second)];
    return [s0, ...rng.shuffle(pair), s0];
  };
  if (target === null) {
    // Ties, and a session whose first blocks could not be scored, stay with S0.
    let best = 0;
    for (const i of [1, 2]) if (value(i) > value(best)) best = i;
    if (best === 0) return closing(s0 * SEARCH.FINE_STEP, s0 / SEARCH.FINE_STEP);
    return opening[best]! > s0 ? closing(s0 * SEARCH.FAR_STEP, s0 * SEARCH.FINE_STEP) : closing(s0 / SEARCH.FAR_STEP, s0 / SEARCH.FINE_STEP);
  }
  const better = value(2) > value(1) ? opening[2]! : opening[1]!;
  return closing(target, Math.sqrt(target * better));
}
