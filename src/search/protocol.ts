/**
 * Which sensitivities a session tests (spec section 13). Seven blocks: S0, a neighbour of the
 * centre, S0, the other neighbour, two values chosen once those four blocks have been played (in
 * random order), and S0 (since 16 December 2026). The neighbours are played in the reverse order
 * of the profile's last session (drawn in its first session), never right after each other.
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

/** The order of an opening pair from the sensitivities of its two neighbours, in the order they were played. */
export const openingOrder = (first: number, second: number): OpeningOrder => (first < second ? 'down' : 'up');

/**
 * The two neighbours of the centre in the order a session plays them: the reverse of the
 * profile's last session, and drawn at random when there is none (decision: 11 December 2026).
 * @param target T from the sessions so far; null in the first session
 * @param after  the order of the last session's opening pair; null when there is none
 */
export function openingPair(s0: number, target: number | null, hardware: Hardware, rng: Rng, after: OpeningOrder | null = null): [number, number] {
  const [down, up] = neighbours(s0, target, hardware);
  // The draw is made either way, so that what the generator gives after it does not depend on the rule.
  const drawn = rng.shuffle([up, down]);
  if (after === null) return [drawn[0]!, drawn[1]!];
  const [low, high] = [Math.min(down, up), Math.max(down, up)];
  return after === 'down' ? [high, low] : [low, high];
}

/** A block as played: its position in the session, from 0, and its sensitivity. */
export interface PlayedBlock {
  order: number;
  sensitivity: number;
}

/**
 * The positions of the blocks of a session that the order of play is taken to have spoiled
 * (SEARCH.ORDER_AFFECTED, decision of 16 December 2026): the third block when it is above S0 and
 * the second below it. Looks at every block played, scored or not, and never at a score. Since
 * S0 is played between the neighbours (SEARCH.NEIGHBOUR_ORDERS) the third block is S0, and only a
 * session played before that can have such a block.
 */
export function orderAffected(s0: number, played: readonly PlayedBlock[]): number[] {
  const { after, block } = SEARCH.ORDER_AFFECTED;
  const before = played.find((entry) => entry.order === after);
  const affected = played.find((entry) => entry.order === block);
  return before && affected && before.sensitivity < s0 && affected.sensitivity > s0 ? [block] : [];
}

/**
 * Blocks 1 to 4: S0, a neighbour, S0, the other neighbour (SEARCH.NEIGHBOUR_ORDERS, decision of
 * 16 December 2026). Until then the neighbours came right after S0 and after each other, and in
 * the first three real sessions the higher one, played right after the lower one, scored low
 * every time; S0 between them keeps them apart whatever their order.
 */
export function planOpening(s0: number, target: number | null, hardware: Hardware, rng: Rng, after: OpeningOrder | null = null): number[] {
  const [first, second] = openingPair(s0, target, hardware, rng, after);
  const opening = [s0, s0, s0, s0];
  opening[SEARCH.NEIGHBOUR_ORDERS[0]] = first;
  opening[SEARCH.NEIGHBOUR_ORDERS[1]] = second;
  return opening;
}

/** How the opening went, for the choice of the closing values: S0, and each neighbour in the order played. null: not scored. */
export interface OpeningScores {
  s0: number | null;
  neighbours: readonly [number | null, number | null];
}

/**
 * The two values chosen from how the opening went, in the order they are played.
 *
 * First session: around the best of S0 and its two neighbours (the table of spec section 13).
 * Later sessions: T, and the geometric mean of T and whichever of its two neighbours scored better.
 * The two chosen values are played in random order.
 *
 * @param pair   the two neighbours in the order they were played
 * @param taken  every value the session already tests
 * @param rng    decides which of the two new values is played first
 */
export function chooseClosing(
  s0: number,
  target: number | null,
  pair: readonly [number, number],
  scores: OpeningScores,
  taken: readonly number[],
  hardware: Hardware,
  rng: Rng,
): [number, number] {
  const limits = sensLimits(hardware);
  const values = [scores.s0, ...scores.neighbours];
  const value = (i: number): number => values[i] ?? Number.NEGATIVE_INFINITY;
  const opening = [s0, ...pair];
  const used = [...taken];
  const add = (wanted: number): number => {
    const made = candidate(wanted, used, limits);
    used.push(made);
    return made;
  };
  // The two values are made in a fixed order, so that the order of play does not change which
  // of them gives way when they come too close to each other.
  const closing = (first: number, second: number): [number, number] => {
    const shuffled = rng.shuffle([add(first), add(second)]);
    return [shuffled[0]!, shuffled[1]!];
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

/**
 * Blocks 5 to 7: the two values chosen from how the first four blocks went, and S0 again. S0
 * counts with the geometric mean of the scores of its two blocks (or the one that was scored).
 *
 * @param opening the sensitivities of blocks 1 to 4, as planOpening gave them
 * @param scores  their composite scores; null for a block that could not be scored
 */
export function planClosing(
  s0: number,
  target: number | null,
  opening: readonly number[],
  scores: ReadonlyArray<number | null>,
  hardware: Hardware,
  rng: Rng,
): number[] {
  const [first, second] = SEARCH.NEIGHBOUR_ORDERS;
  const atS0 = opening.map((sens, i) => (sens === s0 ? (scores[i] ?? null) : null)).filter((score): score is number => score !== null && score > 0);
  const s0Score = atS0.length > 0 ? Math.exp(atS0.reduce((sum, score) => sum + Math.log(score), 0) / atS0.length) : null;
  const pair = chooseClosing(s0, target, [opening[first]!, opening[second]!], { s0: s0Score, neighbours: [scores[first] ?? null, scores[second] ?? null] }, opening, hardware, rng);
  return [...pair, s0];
}
