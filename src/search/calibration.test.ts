/**
 * The virtual player's trials set from the real blocks (requested after the second real session,
 * 10 December 2026; the values in SIMULATION are from the 13 blocks of the first two sessions, the
 * third session was added to the study on 11 December 2026 to see whether they still hold). Run
 * only on request:
 *   npm run calibrate
 *
 * What is measured, with every block's own level taken out first (a block at another sensitivity,
 * or later in a session, is faster or slower as a whole; that is the performance of the player,
 * not the scatter of its trials):
 *  - flick: movement time (a + b × log2(distance / diameter + 1)) × e^ε; the ratio a / b by least
 *    squares on ln(time) over a grid, sd of ε with the degrees of freedom of the block levels and
 *    the ratio taken off; the shot error along the movement axis (mean, and sd within the block);
 *    the reaction (target → launch: mean, and sd within the block);
 *  - tracking: ln of the mean steady error of a leg, sd within the block; the number of legs;
 *  - turns: ln(time) less the mean of the block and the factor of the angle (pooled over all
 *    blocks), sd with the block levels and two angle factors taken off.
 * The levels (the mean time or error) only scale every block alike and do not change what the
 * bootstrap sees; they are given as the geometric mean over all blocks.
 *
 * The second test compares the scatter of a block, as the bootstrap sees it and as it is, between
 * the virtual player (with the numbers in SIMULATION now) and the real sessions.
 */
import { describe, expect, it } from 'vitest';
import firstText from '../../faz4/cs2-sens-oturum-20261209-200020-sens0.45.json?raw';
import secondText from '../../faz4/cs2-sens-oturum-20261210-104652-sens0.45.json?raw';
import thirdText from '../../faz4/cs2-sens-oturum-20261211-135031-sens0.45.json?raw';
import { SIMULATION, TASKS } from '../config';
import { compositeScores, scoreUnits, type SubScores } from '../scoring/scores';
import { unitsOf, type BlockUnits } from '../scoring/units';
import { sessionInputs } from '../session/analysis';
import type { BlockRecord } from '../storage/blocks';
import { parseSessionExport } from '../storage/sessionExport';
import { Rng } from '../tasks/rng';
import { angleFactors, BlockSampler } from './estimate';
import { DEFAULT_PLAYER, simulateBlock } from './simulate';

const exports = [parseSessionExport(firstText), parseSessionExport(secondText), parseSessionExport(thirdText)];
const records = exports.flatMap((exported) => exported.blocks.map((block) => block.record));

const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;
const rms = (values: readonly number[]): number => Math.sqrt(mean(values.map((v) => v * v)));
const sdOf = (values: readonly number[]): number => {
  const m = mean(values);
  return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1));
};

/** Pooled sd within groups: the sum of squares about each group's mean, over n less the number of groups and `extra`. */
function within(groups: ReadonlyArray<readonly number[]>, extra = 0): number {
  let squares = 0;
  let n = 0;
  for (const group of groups) {
    const m = mean(group);
    squares += group.reduce((sum, v) => sum + (v - m) ** 2, 0);
    n += group.length;
  }
  return Math.sqrt(squares / (n - groups.length - extra));
}

describe.runIf(import.meta.env.MODE === 'calibrate')('calibration: the virtual player from the real blocks', () => {
  it('measures the trials of the real blocks: of the first two sessions, and of all three', () => {
    for (const [label, count] of [
      ['sessions 1–2', 2],
      ['sessions 1–3', exports.length],
    ] as const) {
      console.log(`${label}:`);
      measure(exports.slice(0, count).flatMap((exported) => exported.blocks.map((block) => block.record)));
    }
  });

  function measure(records: readonly BlockRecord[]): void {
    // Flick, with the nominal distance of each scored trial.
    const flick = records.map((record) => {
      const units = unitsOf(record);
      const trials = record.flick.filter((trial) => trial.discarded === null && trial.shot !== null && trial.movementMs !== null);
      expect(units.flagged.flick).toBe(0);
      expect(trials).toHaveLength(units.flick.length);
      return trials.map((trial, i) => ({
        id: Math.log2(trial.distanceDeg / trial.diameterDeg + 1),
        moveMs: trial.movementMs!,
        e: units.flick[i]!.e,
        reactionMs: units.flick[i]!.totalMs - units.flick[i]!.moveMs,
      }));
    });
    const residualsAt = (ratio: number): number[][] => flick.map((block) => block.map((trial) => Math.log(trial.moveMs) - Math.log(ratio + trial.id)));
    let best = { ratio: 0, sd: Number.POSITIVE_INFINITY };
    for (let ratio = 0; ratio <= 10.0001; ratio += 0.01) {
      const sd = within(residualsAt(ratio), 1);
      if (sd < best.sd) best = { ratio, sd };
    }
    const b = Math.exp(mean(residualsAt(best.ratio).map(mean)));
    console.log(
      `flick (${flick.flat().length} trials in ${flick.length} blocks): movement time ${Math.round(best.ratio * b)} + ${Math.round(b)} × log2(distance / diameter + 1) ms (a / b ${best.ratio.toFixed(2)}), ` +
        `scatter (ln) ${best.sd.toFixed(3)}; SIMULATION now ${SIMULATION.FITTS_A_MS} + ${SIMULATION.FITTS_B_MS}, ${SIMULATION.MT_LOG_SD}`,
    );
    const errors = flick.map((block) => block.map((trial) => trial.e));
    console.log(`flick shot error (diameters): mean ${mean(errors.flat()).toFixed(3)}, sd within the block ${within(errors).toFixed(3)}; SIMULATION now ${SIMULATION.ERROR_MEAN}, ${SIMULATION.ERROR_SD}`);
    const reactions = flick.map((block) => block.map((trial) => trial.reactionMs));
    console.log(`flick reaction (ms): mean ${mean(reactions.flat()).toFixed(0)}, sd within the block ${within(reactions).toFixed(0)}; SIMULATION now ${SIMULATION.REACTION_MS.join(', ')}`);

    // Tracking: one value per steady leg.
    const legs = records.map((record) => unitsOf(record).track);
    const legLogs = legs.map((block) => block.map((leg) => Math.log(leg.errorDegMs / leg.ms)));
    console.log(
      `tracking: legs per block ${legs.map((block) => block.length).join(' ')} (virtual player ${TASKS.TRACK_ROUNDS * 9}), steady part of a leg ${mean(legs.flat().map((leg) => leg.ms)).toFixed(0)} ms on average; ` +
        `error ${Math.exp(mean(legLogs.flat())).toFixed(2)}°, scatter (ln) ${within(legLogs).toFixed(3)}; SIMULATION now ${SIMULATION.TRACK_ERROR_DEG}°, ${SIMULATION.TRACK_LOG_SD}`,
    );

    // Turns: the angle factors pooled over all blocks of both sessions.
    const turns = records.map((record) => unitsOf(record).turn);
    const factors = angleFactors(turns.map((turn) => ({ turn })))!;
    const plain = turns.map((block) => block.map((unit) => Math.log(unit.totalMs) - factors.get(unit.angleDeg)!));
    const level = Math.exp(mean(turns.flat().map((unit) => Math.log(unit.totalMs))));
    console.log(
      `turns (${turns.flat().length} in ${turns.length} blocks): ${TASKS.TURN_ANGLES_DEG.map((angle) => `${angle}° ${Math.round(level * Math.exp(factors.get(angle)!))} ms (×${Math.exp(factors.get(angle)!).toFixed(3)})`).join(', ')}, ` +
        `scatter (ln) ${within(plain, TASKS.TURN_ANGLES_DEG.length - 1).toFixed(3)}; SIMULATION now ${SIMULATION.TURN_MS.join(', ')} ms, ${SIMULATION.TURN_LOG_SD}`,
    );
    records.forEach((record, i) => {
      const own = angleFactors([{ turn: turns[i]! }])!;
      console.log(`   block ${i + 1} (sens ${record.sensitivity}): 135° / 90° ${Math.exp(own.get(135)! - own.get(90)!).toFixed(2)}, 180° / 90° ${Math.exp(own.get(180)! - own.get(90)!).toFixed(2)}`);
    });
  }

  it('compares the scatter of a block: the virtual player with SIMULATION now, and the real sessions', () => {
    const names = ['flick', 'tracking', 'turn', 'composite'] as const;
    type Spread = Record<(typeof names)[number], number[]>;
    const empty = (): Spread => ({ flick: [], tracking: [], turn: [], composite: [] });
    /** sd over the draws of ln(each score) per block, the draws as the app makes them (turns by angle; without it, as until 10 December). */
    const bootstrap = (session: readonly BlockUnits[], repeats: number, rng: Rng, byAngle = true): Spread => {
      const draw = (n: number): number => Math.floor(rng.next() * n);
      const angles = byAngle ? angleFactors(session) : null;
      const samplers = session.map((units) => new BlockSampler(units, angles));
      const logs = session.map(() => empty());
      for (let r = 0; r < repeats; r++) {
        const drawn = samplers.map((sampler) => {
          const out: SubScores = { flick: null, flickTotal: null, tracking: null, turn: null };
          sampler.sample(draw, out);
          return out;
        });
        const composite = compositeScores(drawn, 'move');
        drawn.forEach((scores, i) => {
          logs[i]!.flick.push(Math.log(scores.flick!));
          logs[i]!.tracking.push(Math.log(scores.tracking!));
          logs[i]!.turn.push(Math.log(scores.turn!));
          logs[i]!.composite.push(Math.log(composite[i]!));
        });
      }
      const result = empty();
      for (const name of names) result[name] = logs.map((block) => sdOf(block[name]));
      return result;
    };
    const line = (spread: Spread): string => names.map((name) => `${name} ${pct(rms(spread[name]))}`).join(', ');

    const inputs = sessionInputs(
      exports.map((exported) => exported.session),
      records,
    );
    const both = empty();
    inputs.forEach((input, s) => {
      const spread = bootstrap(
        input.blocks.map((block) => block.units),
        2000,
        new Rng(31 + s),
      );
      for (const name of names) both[name].push(...spread[name]);
      console.log(`real session ${s + 1}, bootstrap sd per block: ${line(spread)}`);
      // Block by block, the turns drawn as until 10 December and by angle (the same seed).
      const old = bootstrap(
        input.blocks.map((block) => block.units),
        2000,
        new Rng(31 + s),
        false,
      );
      input.blocks.forEach((block, i) => {
        console.log(
          `   block ${block.order + 1} (sens ${block.sensitivity}): turn ${pct(old.turn[i]!)} → ${pct(spread.turn[i]!)}, composite ${pct(old.composite[i]!)} → ${pct(spread.composite[i]!)}`,
        );
      });
    });
    console.log(`real sessions together, bootstrap sd per block: ${line(both)}`);

    // The virtual player at its optimum: blocks alike but for their trials.
    const player = { ...DEFAULT_PLAYER, optimum: SIMULATION.S0, curvature: 0, blockLogSd: 0, trendLogMean: 0, trendLogSd: 0, dayLogSd: 0 };
    const rng = new Rng(2026);
    const sessions = Array.from({ length: 600 }, () => Array.from({ length: 7 }, (_, order) => simulateBlock(player, SIMULATION.S0, order, { level: 0, trend: 0 }, rng)));
    const truth = empty();
    for (const session of sessions) {
      const scores = session.map(scoreUnits);
      const composite = compositeScores(scores, 'move');
      truth.flick.push(...scores.map((s) => Math.log(s.flick!)));
      truth.tracking.push(...scores.map((s) => Math.log(s.tracking!)));
      truth.turn.push(...scores.map((s) => Math.log(s.turn!)));
      // The composite within its session: its sd about the session's mean.
      const logs = composite.map((value) => Math.log(value!));
      const m = mean(logs);
      truth.composite.push(...logs.map((value) => (value - m) * Math.sqrt(logs.length / (logs.length - 1))));
    }
    const truthLine = names.map((name) => `${name} ${pct(name === 'composite' ? rms(truth.composite) : sdOf(truth[name]))}`).join(', ');
    console.log(`virtual player, true sd of a block (${sessions.length * 7} blocks): ${truthLine}`);
    const virtual = empty();
    sessions.slice(0, 60).forEach((session, s) => {
      const spread = bootstrap(session, 400, new Rng(100 + s));
      for (const name of names) virtual[name].push(...spread[name]);
    });
    console.log(`virtual player, bootstrap sd per block (60 sessions of 7 blocks, 400 draws): ${line(virtual)}`);
  }, 1800000);
});
