/**
 * A virtual player with a known best sensitivity, and the search protocol run on it
 * (spec section 15, phase 4). The player produces what the scoring works from: the units of
 * a block. Everything after that is the app's own code: scores, the choice of the next
 * sensitivities, the curve, the bootstrap and the verdict.
 */
import { SEARCH, SIMULATION, TASKS } from '../config';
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
  /** The trend within a session per block: its mean, how much it differs between sessions, and how it is spread over the blocks. */
  trendLogMean: number;
  trendLogSd: number;
  trendShape: TrendShape;
  blockLogSd: number;
}

/**
 * How a session's trend is spread over its blocks. The curve fit assumes a straight line; the
 * other two are what learning often looks like: quick at first, then levelling off.
 */
export type TrendShape = 'linear' | 'log' | 'saturating';

export const DEFAULT_PLAYER: Omit<PlayerModel, 'optimum'> = {
  curvature: SIMULATION.CURVATURE,
  noiseScale: 1,
  dayLogSd: SIMULATION.DAY_LOG_SD,
  trendLogMean: SIMULATION.TREND_LOG_MEAN,
  trendLogSd: SIMULATION.TREND_LOG_SD,
  trendShape: 'linear',
  blockLogSd: SIMULATION.BLOCK_LOG_SD,
};

/**
 * How far the trend has come at a block, counted in blocks of a straight trend. Every shape
 * starts at 0 and has come as far as the straight one at the sixth block (order 5), so the same
 * `trend` gives the same difference between the first and the sixth block whatever the shape.
 */
export function trendProgress(shape: TrendShape, order: number): number {
  const last = SEARCH.BLOCKS_PER_SESSION - 1;
  if (shape === 'log') return (last * Math.log(1 + order)) / Math.log(1 + last);
  if (shape === 'saturating') {
    const tau = SIMULATION.TREND_SATURATION_BLOCKS;
    return (last * (1 - Math.exp(-order / tau))) / (1 - Math.exp(-last / tau));
  }
  return order;
}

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
  const performance = Math.exp(logPerformance(model, sens) + day.level + day.trend * trendProgress(model.trendShape, order) + model.blockLogSd * gauss(rng));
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
 * The blocks of a session. 'standard' is the protocol of spec section 13. The other two are
 * tried in the simulation only: they play the current sensitivity a third time in the middle,
 * as a seventh block ('middle-s0') or in place of the fifth block ('middle-s0-six').
 */
export type SessionLayout = 'standard' | 'middle-s0' | 'middle-s0-six';

/**
 * One session of the protocol, played by the virtual player.
 * @param target T from the sessions before; null for the first
 */
export function simulateSession(
  model: PlayerModel,
  s0: number,
  target: number | null,
  hardware: Hardware,
  index: number,
  rng: Rng,
  layout: SessionLayout = 'standard',
  planningTrend = 0,
): SessionInput {
  const day: DayForm = { level: model.dayLogSd * gauss(rng), trend: model.trendLogMean + model.trendLogSd * gauss(rng) };
  const opening = planOpening(s0, target, hardware, rng);
  const blocks = opening.map((sensitivity, order) => ({ order, sensitivity, units: simulateBlock(model, sensitivity, order, day, rng) }));
  // The first three blocks are compared to choose the next two. The current sensitivity is always
  // played first, so a trend within the session favours the other two; `planningTrend` takes an
  // assumed trend per block out before the comparison (0: compared as scored, the protocol now).
  const scores = compositeScores(blocks.map((block) => scoreUnits(block.units))).map((score, order) => (score === null ? null : score * Math.exp(-planningTrend * order)));
  const planned = planClosing(s0, target, opening, scores, hardware, rng);
  const closing = layout === 'middle-s0' ? [s0, ...planned] : layout === 'middle-s0-six' ? [s0, planned[0]!, s0] : planned;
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

export interface RunOptions {
  /** Options of the estimate after every session. */
  estimate?: EstimateOptions;
  layout?: SessionLayout;
  /** Trend per block (log units) taken out of the first three blocks before they are compared; see simulateSession. */
  planningTrend?: number;
}

/** `count` sessions on different days, each planned from the ones before, and the answer after each. */
export function runProtocol(model: PlayerModel, s0: number, hardware: Hardware, count: number, seed: number, options: RunOptions = {}): ProtocolRun {
  const rng = new Rng(seed);
  const sessions: SessionInput[] = [];
  const estimates: Estimate[] = [];
  for (let index = 0; index < count; index++) {
    const target = index === 0 ? null : (planningTarget(sessions, options.estimate)?.sens ?? null);
    sessions.push(simulateSession(model, s0, target, hardware, index, rng, options.layout, options.planningTrend));
    estimates.push(estimate(sessions, { ...options.estimate, seed: (seed ^ (0x9e3779b9 * (index + 1))) >>> 0 }));
  }
  return { sessions, estimates };
}
