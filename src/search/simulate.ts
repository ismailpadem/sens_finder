/**
 * A virtual player with a known best sensitivity, and the search protocol run on it
 * (spec section 15, phase 4). The player produces what the scoring works from: the units of
 * a block. Everything after that is the app's own code: scores, the choice of the next
 * sensitivities, the curve, the bootstrap and the verdict.
 */
import { SIMULATION, TASKS } from '../config';
import { compositeScores, scoreUnits } from '../scoring/scores';
import type { BlockUnits } from '../scoring/units';
import { Rng } from '../tasks/rng';
import { estimate, planningTarget, type Estimate, type EstimateOptions, type SessionInput } from './estimate';
import { planClosing, planOpening, type Hardware } from './protocol';

export interface PlayerModel {
  /** The sensitivity at which the player performs best. */
  optimum: number;
  /** ln(performance) = −curvature × ln(sens / optimum)². 0 is a player without a peak. */
  curvature: number;
  /** Multiplies the scatter of the trials. */
  noiseScale: number;
  dayLogSd: number;
  trendLogSd: number;
  blockLogSd: number;
}

export const DEFAULT_PLAYER: Omit<PlayerModel, 'optimum'> = {
  curvature: SIMULATION.CURVATURE,
  noiseScale: 1,
  dayLogSd: SIMULATION.DAY_LOG_SD,
  trendLogSd: SIMULATION.TREND_LOG_SD,
  blockLogSd: SIMULATION.BLOCK_LOG_SD,
};

/** Standard normal, Box–Muller. */
export function gauss(rng: Rng): number {
  return Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
}

/** ln of the player's performance at a sensitivity, relative to the optimum. */
export function logPerformance(model: Pick<PlayerModel, 'optimum' | 'curvature'>, sens: number): number {
  return -model.curvature * Math.log(sens / model.optimum) ** 2;
}

export interface DayForm {
  level: number;
  trend: number;
}

/**
 * One block of the player. Every time (movement, steady tracking error, turn) is divided by the
 * performance, so each sub-score is proportional to it and the composite peaks at the optimum.
 */
export function simulateBlock(model: PlayerModel, sens: number, order: number, day: DayForm, rng: Rng): BlockUnits {
  const performance = Math.exp(logPerformance(model, sens) + day.level + day.trend * order + model.blockLogSd * gauss(rng));
  const scatter = (logSd: number): number => Math.exp(model.noiseScale * logSd * gauss(rng));
  const units: BlockUnits = { flick: [], track: [], turn: [], flagged: { flick: 0, track: 0, turn: 0 } };

  for (const condition of TASKS.FLICK_CONDITIONS) {
    for (let i = 0; i < TASKS.FLICK_TRIALS_PER_CONDITION; i++) {
      const distance = rng.uniform(condition.minDeg, condition.maxDeg);
      const e = Math.max(-4, Math.min(4, SIMULATION.ERROR_MEAN + model.noiseScale * SIMULATION.ERROR_SD * gauss(rng)));
      const fitts = SIMULATION.FITTS_A_MS + SIMULATION.FITTS_B_MS * Math.log2(distance / condition.diameterDeg + 1);
      const moveMs = (fitts * scatter(SIMULATION.MT_LOG_SD)) / performance;
      units.flick.push({
        e,
        reachDeg: Math.max(0, distance + e * condition.diameterDeg),
        diameterDeg: condition.diameterDeg,
        moveMs,
        totalMs: moveMs + Math.max(120, SIMULATION.REACTION_MS[0] + SIMULATION.REACTION_MS[1] * gauss(rng)),
        noisy: false,
      });
    }
  }

  // Nine legs per round; the steady part of a leg is what is left after TASKS.TRACK_SETTLE_MS.
  for (let round = 0; round < TASKS.TRACK_ROUNDS; round++) {
    for (let leg = 0; leg < 9; leg++) {
      const ms = rng.uniform(TASKS.TRACK_LEG_MS[0], TASKS.TRACK_LEG_MS[1]) - TASKS.TRACK_SETTLE_MS;
      units.track.push({ ms, errorDegMs: (ms * SIMULATION.TRACK_ERROR_DEG * scatter(SIMULATION.TRACK_LOG_SD)) / performance });
    }
  }

  for (const base of SIMULATION.TURN_MS) {
    for (let side = 0; side < 2; side++) units.turn.push({ totalMs: (base * scatter(SIMULATION.TURN_LOG_SD)) / performance });
  }
  return units;
}

/**
 * One session of the protocol, played by the virtual player.
 * @param target T from the sessions before; null for the first
 */
export function simulateSession(model: PlayerModel, s0: number, target: number | null, hardware: Hardware, index: number, rng: Rng): SessionInput {
  const day: DayForm = { level: model.dayLogSd * gauss(rng), trend: model.trendLogSd * gauss(rng) };
  const opening = planOpening(s0, target, hardware, rng);
  const blocks = opening.map((sensitivity, order) => ({ order, sensitivity, units: simulateBlock(model, sensitivity, order, day, rng) }));
  const scores = compositeScores(blocks.map((block) => scoreUnits(block.units)));
  const closing = planClosing(s0, target, opening, scores, hardware, rng);
  closing.forEach((sensitivity, i) => {
    const order = opening.length + i;
    blocks.push({ order, sensitivity, units: simulateBlock(model, sensitivity, order, day, rng) });
  });
  return { id: `sim-${index}`, day: `day-${index}`, s0, blocks };
}

export interface ProtocolRun {
  sessions: SessionInput[];
  /** The answer after each session. */
  estimates: Estimate[];
}

/** `count` sessions on different days, each planned from the ones before, and the answer after each. */
export function runProtocol(model: PlayerModel, s0: number, hardware: Hardware, count: number, seed: number, options: EstimateOptions = {}): ProtocolRun {
  const rng = new Rng(seed);
  const sessions: SessionInput[] = [];
  const estimates: Estimate[] = [];
  for (let index = 0; index < count; index++) {
    const target = index === 0 ? null : (planningTarget(sessions)?.sens ?? null);
    sessions.push(simulateSession(model, s0, target, hardware, index, rng));
    estimates.push(estimate(sessions, { ...options, seed: (seed ^ (0x9e3779b9 * (index + 1))) >>> 0 }));
  }
  return { sessions, estimates };
}
