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
import { chooseClosing, openingOrder, openingPair, orderAffected, planClosing, planOpening, type Hardware, type OpeningOrder } from './protocol';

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
  const last = SIMULATION.TREND_REFERENCE_ORDER;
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

  SIMULATION.TURN_MS.forEach((base, angle) => {
    for (let side = 0; side < 2; side++) units.turn.push({ totalMs: (base * scatter(SIMULATION.TURN_LOG_SD)) / performance, angleDeg: TASKS.TURN_ANGLES_DEG[angle]! });
  });
  return units;
}

/**
 * The blocks of a session. 'seven' is the protocol of spec section 13 since 16 December 2026: S0,
 * a neighbour, S0, the other neighbour, two chosen values, S0. 'seven-adjacent' is the protocol
 * from 10 to 16 December: S0, both neighbours, S0, two chosen values, S0. 'six' is the protocol
 * until 10 December, without the S0 in the middle; 'six-middle-s0' plays that S0 in place of the
 * second chosen value. All but the first are for the simulation only.
 */
export type SessionLayout = 'seven' | 'seven-adjacent' | 'six' | 'six-middle-s0';

const LAYOUT_BLOCKS: Record<SessionLayout, number> = {
  seven: SEARCH.BLOCKS_PER_SESSION,
  'seven-adjacent': SEARCH.BLOCKS_PER_SESSION,
  six: SEARCH.LEGACY_BLOCKS_PER_SESSION,
  'six-middle-s0': SEARCH.LEGACY_BLOCKS_PER_SESSION,
};

/** Where a session of this layout plays its two neighbours, positions from 0. */
export const neighbourOrdersOf = (layout: SessionLayout): readonly [number, number] =>
  layout === 'seven' ? [SEARCH.NEIGHBOUR_ORDERS[0], SEARCH.NEIGHBOUR_ORDERS[1]] : [SEARCH.LEGACY_NEIGHBOUR_ORDERS[0], SEARCH.LEGACY_NEIGHBOUR_ORDERS[1]];

/**
 * One session of the protocol, played by the virtual player.
 * @param target T from the sessions before; null for the first
 * @param after  the order of the opening pair of the session before, which this one reverses; null: drawn
 */
export function simulateSession(
  model: PlayerModel,
  s0: number,
  target: number | null,
  hardware: Hardware,
  index: number,
  rng: Rng,
  layout: SessionLayout = 'seven',
  planningTrend = 0,
  after: OpeningOrder | null = null,
): SessionInput {
  const day: DayForm = { level: model.dayLogSd * gauss(rng), trend: model.trendLogMean + model.trendLogSd * gauss(rng) };
  const opening = layout === 'seven' ? planOpening(s0, target, hardware, rng, after) : [s0, ...openingPair(s0, target, hardware, rng, after)];
  const blocks = opening.map((sensitivity, order) => ({ order, sensitivity, units: simulateBlock(model, sensitivity, order, day, rng) }));
  // The opening is compared to choose the closing values. `planningTrend` takes an assumed trend
  // per block out before the comparison (0: compared as scored, the protocol now).
  const scores = compositeScores(blocks.map((block) => scoreUnits(block.units))).map((score, order) => (score === null ? null : score * Math.exp(-planningTrend * order)));
  let closing: number[];
  if (layout === 'seven') closing = planClosing(s0, target, opening, scores, hardware, rng);
  else {
    // The layouts until 16 December 2026: S0 and the two neighbours right after it, compared as three blocks.
    const [first, second] = chooseClosing(s0, target, [opening[1]!, opening[2]!], { s0: scores[0] ?? null, neighbours: [scores[1] ?? null, scores[2] ?? null] }, opening, hardware, rng);
    closing = layout === 'seven-adjacent' ? [s0, first, second, s0] : layout === 'six' ? [first, second, s0] : [s0, first, s0];
  }
  closing.forEach((sensitivity, i) => {
    const order = opening.length + i;
    blocks.push({ order, sensitivity, units: simulateBlock(model, sensitivity, order, day, rng) });
  });
  return { id: `sim-${index}`, day: `day-${index}`, s0, plannedBlocks: LAYOUT_BLOCKS[layout], blocks };
}

/** A simulated session holds every block played; this is what the estimate gets of it, as in the app (SEARCH.ORDER_AFFECTED). */
export function withoutOrderAffected(session: SessionInput): SessionInput {
  const affected = orderAffected(session.s0, session.blocks);
  return affected.length === 0 ? session : { ...session, blocks: session.blocks.filter((block) => !affected.includes(block.order)) };
}

export interface ProtocolRun {
  sessions: SessionInput[];
  /** The answer after each session. */
  estimates: Estimate[];
}

export interface RunOptions {
  /** Options of the estimate after every session. */
  estimate?: EstimateOptions;
  /** The layout of every session, or of the session with a given index (from 0). */
  layout?: SessionLayout | ((index: number) => SessionLayout);
  /**
   * The first session is left out of the calculation once a second one has been played: it
   * still serves to plan the second, and enters neither a later plan nor any answer.
   */
  dropFirst?: boolean;
  /** Trend per block (log units) taken out of the first three blocks before they are compared; see simulateSession. */
  planningTrend?: number;
  /**
   * Every session is planned like the first one, around S0, whatever the sessions before it said.
   * For the simulation only: it shows what following the estimate adds to the answer.
   */
  fixedPlan?: boolean;
  /**
   * The next session is planned around the mirror image of T on the other side of S0 (S0² / T):
   * as far from S0 as the estimate says, in the direction it did not point to. For the simulation
   * only: it tells following the estimate apart from merely testing further away from S0.
   */
  mirrorPlan?: boolean;
}

/** `count` sessions on different days, each planned from the ones before, and the answer after each. */
export function runProtocol(model: PlayerModel, s0: number, hardware: Hardware, count: number, seed: number, options: RunOptions = {}): ProtocolRun {
  const rng = new Rng(seed);
  const sessions: SessionInput[] = [];
  const estimates: Estimate[] = [];
  const layoutOf = (index: number): SessionLayout | undefined => (typeof options.layout === 'function' ? options.layout(index) : options.layout);
  for (let index = 0; index < count; index++) {
    const known = (options.dropFirst && index >= 2 ? sessions.slice(1) : sessions).map(withoutOrderAffected);
    const followed = index === 0 || options.fixedPlan ? null : (planningTarget(known, options.estimate)?.sens ?? null);
    const target = followed !== null && options.mirrorPlan ? (s0 * s0) / followed : followed;
    // The opening pair is played in the reverse order of the session before, as in the app.
    const before = sessions[index - 1];
    const where = index > 0 ? neighbourOrdersOf(layoutOf(index - 1) ?? 'seven') : null;
    const neighbourAt = (session: SessionInput, order: number): number => session.blocks.find((block) => block.order === order)!.sensitivity;
    const after = before && where ? openingOrder(neighbourAt(before, where[0]), neighbourAt(before, where[1])) : null;
    sessions.push(simulateSession(model, s0, target, hardware, index, rng, layoutOf(index), options.planningTrend, after));
    const counted = (options.dropFirst && index >= 1 ? sessions.slice(1) : sessions).map(withoutOrderAffected);
    estimates.push(estimate(counted, { ...options.estimate, seed: (seed ^ (0x9e3779b9 * (index + 1))) >>> 0 }));
  }
  return { sessions, estimates };
}
