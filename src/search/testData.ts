/**
 * For the unit tests only: blocks whose units are all alike, so that their scores are exact
 * and the bootstrap has nothing to scatter. Performance is set per sub-score.
 */
import { TASKS } from '../config';
import type { BlockUnits } from '../scoring/units';
import type { SessionBlockInput, SessionInput } from './estimate';

export interface Performance {
  flick: number;
  tracking: number;
  turn: number;
  /** Time between the target and the launch; part of the total time only. */
  reactionMs?: number;
}

/** A block that scores in proportion to `performance` on every sub-score. */
export function exactUnits(performance: Performance): BlockUnits {
  const moveMs = 500 / performance.flick;
  return {
    flick: Array.from({ length: 36 }, (_, i) => ({
      e: i % 2 === 0 ? 0.25 : -0.25,
      reachDeg: 8,
      diameterDeg: 1,
      moveMs,
      totalMs: moveMs + (performance.reactionMs ?? 240),
      noisy: false,
    })),
    track: Array.from({ length: 27 }, () => ({ ms: 600, errorDegMs: (600 * 1.5) / performance.tracking })),
    turn: Array.from({ length: 6 }, (_, i) => ({ totalMs: 1500 / performance.turn, angleDeg: TASKS.TURN_ANGLES_DEG[Math.floor(i / 2)]! })),
    flagged: { flick: 0, track: 0, turn: 0 },
  };
}

/** ln(performance) = level + trend × order + c × ln(sens / peak)²; every sub-score alike. */
export interface Truth {
  peak: number;
  c: number;
  level?: number;
  trend?: number;
}

export function performanceAt(truth: Truth, sens: number, order: number): number {
  return Math.exp((truth.level ?? 0) + (truth.trend ?? 0) * order + truth.c * Math.log(sens / truth.peak) ** 2);
}

export function exactBlock(truth: Truth, sens: number, order: number): SessionBlockInput {
  const p = performanceAt(truth, sens, order);
  return { order, sensitivity: sens, units: exactUnits({ flick: p, tracking: p, turn: p }) };
}

/** The sensitivities of a first session around s0 when s0 scored best of the first three. */
export const firstSession = (s0: number): number[] => [s0, s0 * 1.35, s0 / 1.35, s0 * 1.16, s0 / 1.16, s0];

export function exactSession(id: string, day: string, s0: number, sens: readonly number[], truth: Truth): SessionInput {
  return { id, day, s0, blocks: sens.map((value, order) => exactBlock(truth, value, order)) };
}
