/**
 * The fifth real session (17 December 2026, S0 0.45 at 1600 DPI, seven blocks), the first played in
 * the order of 16 December 2026: S0 between the two neighbours. Pins what was measured, the answer
 * after five sessions with the order rule and with every block, and the plan of a sixth session.
 */
import { describe, expect, it } from 'vitest';
import firstText from '../../faz4/cs2-sens-oturum-20261209-200020-sens0.45.json?raw';
import secondText from '../../faz4/cs2-sens-oturum-20261210-104652-sens0.45.json?raw';
import thirdText from '../../faz4/cs2-sens-oturum-20261211-135031-sens0.45.json?raw';
import fourthText from '../../faz4/cs2-sens-oturum-20261216-142949-sens0.45.json?raw';
import fifthText from '../../faz4/cs2-sens-oturum-20261217-093826-sens0.45.json?raw';
import { scoreUnits } from '../scoring/scores';
import { unitsOf } from '../scoring/units';
import { estimate, planningTarget } from '../search/estimate';
import { planOpening } from '../search/protocol';
import { parseSessionExport } from '../storage/sessionExport';
import type { EventsView } from '../tasks/movement';
import { relaunchFlick, relaunchTurn } from '../tasks/reanalyse';
import { Rng } from '../tasks/rng';
import { lastOpening, orderAffectedBlocks, sessionInputs } from './analysis';

const exports = [firstText, secondText, thirdText, fourthText, fifthText].map((text) => parseSessionExport(text));
const fifth = exports[4]!;
const sessions = exports.map((exported) => exported.session);
const records = exports.flatMap((exported) => exported.blocks.map((block) => block.record));
/** Every block. */
const inputs = sessionInputs(sessions, records, false);
/** What the app computes from: without the blocks the order of play is taken to have spoiled. */
const ruled = sessionInputs(sessions, records);

const rounded = (value: number, digits = 4): number => Math.round(value * 10 ** digits) / 10 ** digits;
const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

describe('the fifth real session', () => {
  it('is a completed session of seven scored blocks, 16.4 minutes long, played as the fourth had planned it', () => {
    const { session } = fifth;
    expect(session.status).toBe('completed');
    expect(session.planned).toEqual([0.45, 0.293, 0.45, 0.534, 0.34, 0.396, 0.45]);
    expect(session.target).toBeCloseTo(0.3956, 4);
    expect((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000).toBeCloseTo(16.4, 1);
    expect(fifth.blocks.every(({ record }) => record.validity.reasons.length === 0)).toBe(true);
    const composites = estimate([inputs[4]!], { repeats: 0 }).points.map((point) => point.composite!);
    expect(composites.map((value) => rounded(value, 3))).toEqual([1.037, 1.002, 1.044, 0.903, 1.003, 1, 1.011]);
    // One flick trial launched too early, in the fourth block.
    const early = fifth.blocks.map(({ record }) => record.flick.filter((trial) => trial.discarded === 'early-start').map((trial) => rounded(trial.reactionMs!, 1)));
    expect(early).toEqual([[], [], [], [11.8], [], [], []]);
    expect(fifth.blocks.every(({ record }) => record.turns.every((trial) => trial.discarded === null))).toBe(true);
  });

  it('finds every launch again from the raw mouse reports', () => {
    for (const { record, events } of fifth.blocks) {
      const view: EventsView = { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length };
      const conversion = { sensitivity: record.sensitivity, mYaw: record.mYaw };
      for (const trial of [...record.warmup, ...record.flick]) expect(relaunchFlick(trial, view, conversion)?.t ?? null).toBe(trial.launch?.t ?? null);
      for (const trial of record.turns) expect(relaunchTurn(trial, view, conversion)?.t ?? null).toBe(trial.launch?.t ?? null);
    }
  });

  it('has a higher neighbour far below S0 although S0 was played before it; the order rule leaves out nothing of it', () => {
    const flick = fifth.blocks.map(({ record }) => scoreUnits(unitsOf(record)).flick!);
    const composites = estimate([inputs[4]!], { repeats: 0 }).points.map((point) => point.composite!);
    const againstS0 = (values: readonly number[], i: number): number => values[i]! / mean([values[0]!, values[2]!, values[6]!]) - 1;
    // 0.293, played after S0, and 0.534, played after S0.
    expect([againstS0(flick, 1), againstS0(composites, 1)].map((v) => rounded(v, 3))).toEqual([-0.005, -0.028]);
    expect([againstS0(flick, 3), againstS0(composites, 3)].map((v) => rounded(v, 3))).toEqual([-0.16, -0.124]);
    expect(orderAffectedBlocks(sessions, records).map((block) => [block.session, block.order, block.sensitivity])).toEqual([
      [0, 2, 0.608],
      [1, 2, 0.48],
      [2, 2, 0.482],
    ]);
  });

  it('with the order rule, five sessions: a peak at 0.369, +2.1%, not worth the change', () => {
    const result = estimate(ruled);
    expect(result).toMatchObject({ verdict: 'keep', recommended: null, sessions: 5, confidence: 'medium' });
    expect(result.target).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.3686, 4) });
    expect(result.fit!.c).toBeCloseTo(-0.5236, 4);
    expect(result.gain!.value).toBeCloseTo(0.0211, 4);
    expect(result.gain!.interval.map((v) => rounded(v))).toEqual([-0.0027, 0.0454]);
    // The interval of the peak no longer reaches the top of what was tested (0.475 after four sessions).
    expect(result.peak!.interval.map((v) => rounded(v))).toEqual([0.3454, 0.4235]);
    expect(result.peak!.atHigh).toBe(false);
    expect(result.tested![1]).toBe(0.534);
    expect(result.bestRange!.map((v) => rounded(v))).toEqual([0.2896, 0.4691]);
    expect(result.fit!.points - result.fit!.parameters).toBe(14);
    expect(result.bootstrap!.inflation!).toBeCloseTo(1.001, 3);
    const influence = result.influence!;
    expect([influence.refits, influence.ruled, influence.peaks]).toEqual([31, 0, 31]);
    expect(influence.target!.map((v) => rounded(v))).toEqual([0.3607, 0.4268]);
    expect(influence.gain!.map((v) => rounded(v))).toEqual([0.0005, 0.0272]);
    expect(influence.strongest).toMatchObject({ session: 4, order: 3, sensitivity: 0.534 });
  });

  it('says "keep" without any one session, with every block and with other weights', () => {
    for (const left of [0, 1, 2, 3, 4]) expect(estimate(ruled.filter((_, s) => s !== left)).verdict).toBe('keep');
    for (const weights of [
      { flick: 0.7, tracking: 0.2, turn: 0.05 },
      { flick: 0.7, tracking: 0.2, turn: 0 },
      { flick: 0.6, tracking: 0.2, turn: 0.2 },
    ])
      expect(estimate(ruled, { weights }).verdict).toBe('keep');
    const every = estimate(inputs);
    expect(every).toMatchObject({ verdict: 'keep', recommended: null });
    expect(every.target).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.3578, 4) });
    expect(every.gain!.value).toBeCloseTo(0.0257, 4);
    expect(every.gain!.interval.map((v) => rounded(v))).toEqual([0.0085, 0.0407]);
  });

  it('plans a sixth session around 0.369: the higher neighbour first', () => {
    expect(lastOpening(sessions, records)).toBe('down');
    const target = planningTarget(ruled)!;
    expect(target).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.3686, 4) });
    expect(planOpening(fifth.session.s0, target.sens, { dpi: 1600, mYaw: 0.022 }, new Rng(1), 'down')).toEqual([0.45, 0.498, 0.45, 0.273]);
  });
});
