/**
 * Study for the audit of 10 December 2026, run only on request:
 *   node scripts/run-vitest.mjs run --mode turn-scatter src/scoring/turnScatter.test.ts --silent=false
 *
 * The bootstrap draws the six turns of a block without regard to their angle (two each of 90°,
 * 135° and 180°), and the 36 flick trials without regard to their condition. A draw can then hold
 * three 180° turns and no 90° one, which a real block never does: the bootstrap may see more
 * scatter than a block has. These ways of drawing are compared:
 *  - as the app does: any unit of the block, n times;
 *  - within each angle (condition): each stratum draws from itself;
 *  - with the angle taken out: each turn divided by the factor of its angle (from all blocks of
 *    the session), the n values drawn freely, and each slot of the block given its own angle back;
 *    flick within each condition;
 *  - the turns alone with the angle taken out, flick and tracking as the app draws them;
 *  - the same, the turns' spread about their block mean widened by √(n / (n − 1)), which a
 *    bootstrap of n values otherwise loses.
 * In the virtual player the true scatter of a block is known: blocks played over and over.
 */
import { describe, expect, it } from 'vitest';
import sessionText from '../../faz4/cs2-sens-oturum-20261209-200020-sens0.45.json?raw';
import { SIMULATION, TASKS } from '../config';
import { median } from '../core/stats';
import { inflationOf } from '../search/estimate';
import { fitCurve } from '../search/fit';
import { DEFAULT_PLAYER, simulateBlock } from '../search/simulate';
import { parseSessionExport } from '../storage/sessionExport';
import { Rng } from '../tasks/rng';
import type { BlockRecord } from '../storage/blocks';
import { compositeScores, scoreUnits, type SubScores } from './scores';
import { unitsOf, type BlockUnits, type FlickUnit, type TrackUnit, type TurnUnit } from './units';

/** A block's units with the stratum of each flick trial and each turn. */
interface Labelled {
  flick: FlickUnit[];
  flickStratum: number[];
  track: TrackUnit[];
  turn: TurnUnit[];
  /** Index of the angle in TASKS.TURN_ANGLES_DEG. */
  turnAngle: number[];
}

type Way = 'free' | 'stratified' | 'angle-out' | 'turn-out' | 'turn-out-scaled';

const sd = (values: readonly number[]): number => {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1));
};
const rms = (values: readonly number[]): number => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;

/** Strata of the real blocks: the units of unitsOf, each matched to the trial it came from. */
function labelledOf(record: BlockRecord): Labelled {
  const units = unitsOf(record);
  const conditions = new Map<string, number>();
  const flickStratum: number[] = [];
  let next = 0;
  for (const trial of record.flick) {
    if (trial.discarded !== null || trial.shot === null || trial.movementMs === null) continue;
    const unit = units.flick[next];
    if (!unit || unit.moveMs !== trial.movementMs) continue;
    if (!conditions.has(trial.conditionId)) conditions.set(trial.conditionId, conditions.size);
    flickStratum.push(conditions.get(trial.conditionId)!);
    next++;
  }
  expect(next).toBe(units.flick.length);
  const turnAngle: number[] = [];
  next = 0;
  for (const trial of record.turns) {
    if (trial.discarded !== null || trial.hitT === null) continue;
    const unit = units.turn[next];
    if (!unit || unit.totalMs !== trial.hitT - trial.onsetT) continue;
    turnAngle.push(TASKS.TURN_ANGLES_DEG.indexOf(trial.angleDeg as (typeof TASKS.TURN_ANGLES_DEG)[number]));
    next++;
  }
  expect(next).toBe(units.turn.length);
  expect(turnAngle.every((angle) => angle >= 0)).toBe(true);
  return { flick: units.flick, flickStratum, track: units.track, turn: units.turn, turnAngle };
}

/** A virtual block: its units come in the order of the conditions and the angles (simulateBlock). */
function labelledSim(units: BlockUnits): Labelled {
  return {
    flick: units.flick,
    flickStratum: units.flick.map((_, i) => Math.floor(i / TASKS.FLICK_TRIALS_PER_CONDITION)),
    track: units.track,
    turn: units.turn,
    turnAngle: units.turn.map((_, i) => Math.floor(i / 2)),
  };
}

/** ln of the factor of each angle: the mean over the blocks of ln(time) less its block's mean. */
function angleFactors(blocks: readonly Labelled[]): number[] {
  const sums = TASKS.TURN_ANGLES_DEG.map(() => 0);
  const counts = TASKS.TURN_ANGLES_DEG.map(() => 0);
  for (const block of blocks) {
    const logs = block.turn.map((unit) => Math.log(unit.totalMs));
    const mean = logs.reduce((sum, v) => sum + v, 0) / logs.length;
    logs.forEach((value, i) => {
      sums[block.turnAngle[i]!]! += value - mean;
      counts[block.turnAngle[i]!]!++;
    });
  }
  return sums.map((sum, a) => sum / counts[a]!);
}

/** One draw of a block's sub-scores, the units drawn in the given way. */
function drawBlock(block: Labelled, way: Way, factors: readonly number[], rng: Rng): SubScores {
  const draw = (n: number): number => Math.floor(rng.next() * n);
  const within = <T>(units: readonly T[], strata: readonly number[]): T[] =>
    units.map((_, i) => {
      const same = units.filter((__, j) => strata[j] === strata[i]);
      return same[draw(same.length)]!;
    });
  const freeFlick = way === 'free' || way === 'turn-out' || way === 'turn-out-scaled';
  const flick = freeFlick ? block.flick.map(() => block.flick[draw(block.flick.length)]!) : within(block.flick, block.flickStratum);
  const track = block.track.map(() => block.track[draw(block.track.length)]!);
  let turn: TurnUnit[];
  if (way === 'free') turn = block.turn.map(() => block.turn[draw(block.turn.length)]!);
  else if (way === 'stratified') turn = within(block.turn, block.turnAngle);
  else {
    const plain = block.turn.map((unit, i) => Math.log(unit.totalMs) - factors[block.turnAngle[i]!]!);
    const mean = plain.reduce((sum, v) => sum + v, 0) / plain.length;
    const widen = way === 'turn-out-scaled' ? Math.sqrt(plain.length / (plain.length - 1)) : 1;
    const spread = plain.map((value) => mean + widen * (value - mean));
    turn = block.turn.map((unit, i) => ({ totalMs: Math.exp(spread[draw(spread.length)]! + factors[block.turnAngle[i]!]!), angleDeg: unit.angleDeg }));
  }
  return scoreUnits({ flick, track, turn, flagged: { flick: 0, track: 0, turn: 0 } });
}

/** The 10%–90% half-range of ln(turn) per block over the draws, in sd units of a normal distribution; collected for the print. */
const turnHalf80: number[] = [];

interface Spread {
  flick: number[];
  tracking: number[];
  turn: number[];
  composite: number[];
}

/** Bootstrap sd per block of ln(flick), ln(tracking), ln(turn) and ln(composite within the session). */
function bootstrapSd(session: readonly Labelled[], way: Way, repeats: number, rng: Rng): Spread {
  const factors = angleFactors(session);
  const logs = { flick: session.map(() => [] as number[]), tracking: session.map(() => [] as number[]), turn: session.map(() => [] as number[]), composite: session.map(() => [] as number[]) };
  for (let r = 0; r < repeats; r++) {
    const drawn = session.map((block) => drawBlock(block, way, factors, rng));
    const composite = compositeScores(drawn, 'move');
    drawn.forEach((scores, i) => {
      if (scores.flick !== null) logs.flick[i]!.push(Math.log(scores.flick));
      if (scores.tracking !== null) logs.tracking[i]!.push(Math.log(scores.tracking));
      if (scores.turn !== null) logs.turn[i]!.push(Math.log(scores.turn));
      if (composite[i] !== null) logs.composite[i]!.push(Math.log(composite[i]!));
    });
  }
  // Half the range that holds the middle 80% of the draws, against the sd: an 80% interval reads the former.
  const half80 = (values: number[]): number => {
    const sorted = values.slice().sort((a, b) => a - b);
    const at = (p: number): number => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))]!;
    return (at(0.9) - at(0.1)) / 2 / 1.2816;
  };
  turnHalf80.push(...logs.turn.map(half80));
  return { flick: logs.flick.map(sd), tracking: logs.tracking.map(sd), turn: logs.turn.map(sd), composite: logs.composite.map(sd) };
}

const WAYS: readonly Way[] = ['free', 'stratified', 'angle-out', 'turn-out', 'turn-out-scaled'];
const WAY_NAME: Record<Way, string> = {
  free: 'as the app draws (any unit)',
  stratified: 'within each angle / condition',
  'angle-out': 'turns with the angle taken out, flick within each condition',
  'turn-out': 'turns alone with the angle taken out',
  'turn-out-scaled': 'turns alone with the angle taken out, widened by sqrt(n/(n-1))',
};

describe.runIf(import.meta.env.MODE === 'turn-scatter')('study: the bootstrap of the turns and the angle of each turn', () => {
  it('the first real session', () => {
    const exported = parseSessionExport(sessionText);
    const blocks = exported.blocks.map((block) => labelledOf(block.record));
    // How long each angle takes against the median of its block.
    const ratios = TASKS.TURN_ANGLES_DEG.map(() => [] as number[]);
    for (const block of blocks) {
      const mid = median(block.turn.map((unit) => unit.totalMs))!;
      block.turn.forEach((unit, i) => ratios[block.turnAngle[i]!]!.push(unit.totalMs / mid));
    }
    console.log(
      'real session, turn time against the median of its block:',
      TASKS.TURN_ANGLES_DEG.map((angle, a) => `${angle}° ${(ratios[a]!.reduce((sum, v) => sum + v, 0) / ratios[a]!.length).toFixed(2)}`).join(', '),
      '| factor of each angle from all blocks (geometric, against the block mean):',
      angleFactors(blocks)
        .map((value, a) => `${TASKS.TURN_ANGLES_DEG[a]}° ${Math.exp(value).toFixed(2)}`)
        .join(', '),
    );
    // What is left once the angle is taken out: the scatter of ln(time) about block and angle, per turn.
    const left: number[] = [];
    const factors = angleFactors(blocks);
    for (const block of blocks) {
      const plain = block.turn.map((unit, i) => Math.log(unit.totalMs) - factors[block.turnAngle[i]!]!);
      const mean = plain.reduce((sum, v) => sum + v, 0) / plain.length;
      left.push(...plain.map((value) => value - mean));
    }
    console.log(`real session, scatter of one turn with block and angle taken out: ${pct(Math.sqrt(left.reduce((sum, v) => sum + v * v, 0) / (left.length - blocks.length - 2)))} (n ${left.length})`);
    // The turn reading's own fit (the session alone: a straight trend, 6 points, 4 parameters).
    const turnFit = fitCurve(
      exported.blocks.map((block, index) => ({ session: 0, order: block.record.sessionOrder ?? index, x: Math.log(block.record.sensitivity), y: Math.log(scoreUnits(unitsOf(block.record)).turn!) })),
    )!;
    const freedom = turnFit.points - turnFit.parameters;
    console.log(`real session, turn reading: residual sum of squares ${turnFit.residualSquares.toFixed(5)}, ${freedom} degrees of freedom, residual sd ${pct(turnFit.residualSd!)}`);
    for (const way of WAYS) {
      turnHalf80.length = 0;
      const result = bootstrapSd(blocks, way, 4000, new Rng(11));
      console.log(`real session, ${WAY_NAME[way]}: turn, 10%–90% half-range as an sd ${pct(rms(turnHalf80))}`);
      const variance = result.turn.reduce((sum, v) => sum + v * v, 0) / result.turn.length;
      const lambda = inflationOf(turnFit.residualSquares, freedom, variance);
      console.log(
        `real session, bootstrap sd per block, ${WAY_NAME[way]}: turn ${pct(rms(result.turn))} (${result.turn.map(pct).join(' ')}), turn λ ${lambda.toFixed(2)}, turn spread × λ ${pct(rms(result.turn) * lambda)}, flick ${pct(rms(result.flick))}, tracking ${pct(rms(result.tracking))}, composite ${pct(rms(result.composite))}`,
      );
    }
  }, 600000);

  it('the virtual player: the true scatter of a block against what each bootstrap sees', () => {
    const player = { ...DEFAULT_PLAYER, optimum: SIMULATION.S0, curvature: 0, blockLogSd: 0, trendLogMean: 0, trendLogSd: 0, dayLogSd: 0 };
    const rng = new Rng(2026);
    const sessions: Labelled[][] = [];
    for (let s = 0; s < 600; s++) {
      sessions.push(Array.from({ length: 7 }, (_, order) => labelledSim(simulateBlock(player, SIMULATION.S0, order, { level: 0, trend: 0 }, rng))));
    }
    // True scatter: the blocks are alike but for their trials.
    const all = sessions.flat().map((block) => scoreUnits({ flick: block.flick, track: block.track, turn: block.turn, flagged: { flick: 0, track: 0, turn: 0 } }));
    const within: number[] = [];
    for (const session of sessions) {
      const composite = compositeScores(
        session.map((block) => scoreUnits({ flick: block.flick, track: block.track, turn: block.turn, flagged: { flick: 0, track: 0, turn: 0 } })),
        'move',
      );
      const logs = composite.map((value) => Math.log(value!));
      const mean = logs.reduce((sum, v) => sum + v, 0) / logs.length;
      within.push(logs.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (logs.length - 1));
    }
    console.log(
      `virtual player, true scatter of a block (${all.length} blocks): turn ${pct(sd(all.map((scores) => Math.log(scores.turn!))))}, flick ${pct(sd(all.map((scores) => Math.log(scores.flick!))))}, tracking ${pct(sd(all.map((scores) => Math.log(scores.tracking!))))}, composite within its session ${pct(Math.sqrt(within.reduce((sum, v) => sum + v, 0) / within.length))}`,
    );
    console.log(
      'virtual player, turn time of each angle:',
      SIMULATION.TURN_MS.map((ms, a) => `${TASKS.TURN_ANGLES_DEG[a]}° ${(ms / SIMULATION.TURN_MS[1]!).toFixed(2)} of the middle one`).join(', '),
    );
    for (const way of WAYS) {
      const spread: Spread = { flick: [], tracking: [], turn: [], composite: [] };
      sessions.slice(0, 60).forEach((session, s) => {
        const result = bootstrapSd(session, way, 400, new Rng(100 + s));
        for (const key of ['flick', 'tracking', 'turn', 'composite'] as const) spread[key].push(...result[key]);
      });
      console.log(
        `virtual player, bootstrap sd per block (60 sessions of 7 blocks, 400 draws), ${WAY_NAME[way]}: turn ${pct(rms(spread.turn))}, flick ${pct(rms(spread.flick))}, tracking ${pct(rms(spread.tracking))}, composite ${pct(rms(spread.composite))}`,
      );
    }
  }, 1800000);
});
