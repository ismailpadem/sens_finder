/**
 * The fourth real session (16 December 2026, S0 0.45 at 1600 DPI, seven blocks), the first that
 * opened with the higher neighbour, alone and together with the first three. Prints what was
 * measured, the answers, and what the order of the opening did; pins the answers with every block
 * and with the order rule of 16 December 2026 (SEARCH.ORDER_AFFECTED), after one, two, three and
 * four sessions. The numbers were checked against an independent recomputation by the user.
 */
import { describe, expect, it } from 'vitest';
import firstText from '../../faz4/cs2-sens-oturum-20261209-200020-sens0.45.json?raw';
import secondText from '../../faz4/cs2-sens-oturum-20261210-104652-sens0.45.json?raw';
import thirdText from '../../faz4/cs2-sens-oturum-20261211-135031-sens0.45.json?raw';
import fourthText from '../../faz4/cs2-sens-oturum-20261216-142949-sens0.45.json?raw';
import { median } from '../core/stats';
import { scoreUnits, steadyErrorDeg } from '../scoring/scores';
import { unitsOf } from '../scoring/units';
import { estimate, planningTarget, type Estimate, type SessionInput } from '../search/estimate';
import { planOpening } from '../search/protocol';
import { Rng } from '../tasks/rng';
import { trendHalves } from '../search/fit';
import { parseSessionExport } from '../storage/sessionExport';
import type { EventsView } from '../tasks/movement';
import { relaunchFlick, relaunchTurn } from '../tasks/reanalyse';
import { lastOpening, orderAffectedBlocks, sessionInputs } from './analysis';

const exports = [parseSessionExport(firstText), parseSessionExport(secondText), parseSessionExport(thirdText), parseSessionExport(fourthText)];
const fourth = exports[3]!;
const records = exports.flatMap((exported) => exported.blocks.map((block) => block.record));
/** Every block, as the answers were given until 16 December 2026. */
const inputs = sessionInputs(
  exports.map((exported) => exported.session),
  records,
  false,
);
/** What the app computes from since then: without the blocks the order of play is taken to have spoiled. */
const ruled = sessionInputs(
  exports.map((exported) => exported.session),
  records,
);

/** The higher neighbour played right after the lower one: block 3 of the first three sessions. */
const AFTER_DOWN: ReadonlyArray<[number, number]> = [
  [0, 2],
  [1, 2],
  [2, 2],
];
/** The two blocks at 0.48. */
const AT_048: ReadonlyArray<[number, number]> = [
  [1, 2],
  [2, 2],
];
const without = (sessions: readonly SessionInput[], out: ReadonlyArray<[number, number]>): SessionInput[] =>
  sessions.map((session, s) => ({ ...session, blocks: session.blocks.filter((block) => !out.some(([k, order]) => k === s && order === block.order)) }));

const rounded = (value: number, digits = 4): number => Math.round(value * 10 ** digits) / 10 ** digits;
const pct = (value: number, digits = 1): string => `${value >= 0 ? '+' : ''}${(value * 100).toFixed(digits)}%`;
const sens = (value: number): string => value.toFixed(3);
const range = (pair: readonly [number, number] | null, show: (v: number) => string): string => (pair ? `${show(pair[0])} … ${show(pair[1])}` : '—');
const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

function line(name: string, result: Estimate): string {
  const fit = result.fit!;
  return (
    `${name}: ${result.verdict}${result.recommended === null ? '' : ` ${result.recommended}`}, c ${fit.c.toFixed(3)}, T ${result.target!.kind} ${sens(result.target!.sens)}, gain ${pct(result.gain!.value, 2)} (${range(result.gain!.interval, (v) => pct(v, 2))}), ` +
    `peak interval ${range(result.peak?.interval ?? null, sens)}, best range ${range(result.bestRange, sens)}, tested ${range(result.tested, sens)}, ` +
    `residual sd ${pct(fit.residualSd ?? Number.NaN)} (${fit.points - fit.parameters} df), bootstrap sd ${pct(result.bootstrap!.blockSd)}, λ ${result.bootstrap!.inflation?.toFixed(3)}`
  );
}

function describeEstimate(name: string, result: Estimate): void {
  console.log(line(name, result));
  for (const own of result.fit!.sessions) {
    const halves = trendHalves(own);
    console.log(`   trend of session ${own.session + 1}: ${pct(Math.exp(own.d) - 1)} per block${halves ? ` (first half ${pct(Math.exp(halves[0]) - 1)}, second half ${pct(Math.exp(halves[1]) - 1)})` : ' (straight)'}`);
  }
  const checks = result.checks;
  if (checks) {
    console.log(`   total time: ${checks.totalTime?.kind} ${checks.totalTime ? sens(checks.totalTime.sens) : '—'}; without unsteady launches: ${checks.withoutNoisy?.kind} ${checks.withoutNoisy ? sens(checks.withoutNoisy.sens) : '—'}`);
    for (const [key, reading] of Object.entries(checks.subScores)) {
      if (!reading) continue;
      console.log(`   ${key}: ${reading.kind} ${sens(reading.sens)}, gain ${reading.gain ? `${pct(reading.gain.value)} (${range(reading.gain.interval, (v) => pct(v))})` : '—'}, λ ${reading.inflation?.toFixed(2)}`);
    }
  }
  const influence = result.influence;
  if (influence?.strongest) {
    const strongest = influence.strongest;
    console.log(
      `   one block out (${influence.refits} refits, ${influence.ruled} by the rule): T ${range(influence.target, sens)} (${influence.peaks} peaks), gain ${range(influence.gain, (v) => pct(v))}; ` +
        `furthest: session ${strongest.session + 1} block ${strongest.order + 1} (sens ${strongest.sensitivity}) → T ${strongest.target ? sens(strongest.target.sens) : '—'}, gain ${strongest.gain === null ? '—' : pct(strongest.gain)}`,
    );
  }
}

describe('the fourth real session', () => {
  it('prints what was measured, and checks every launch against the raw mouse reports', () => {
    const { session } = fourth;
    console.log('session 4', JSON.stringify({ minutes: (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000, status: session.status, planned: session.planned, target: session.target }));
    const composites = estimate([inputs[3]!], { repeats: 0 }).points.map((point) => point.composite);
    let checked = 0;
    let furthest = 0;
    fourth.blocks.forEach(({ record, events }, i) => {
      const units = unitsOf(record);
      const scores = scoreUnits(units);
      const view: EventsView = { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length };
      const conversion = { sensitivity: record.sensitivity, mYaw: record.mYaw };
      for (const trial of [...record.warmup, ...record.flick]) {
        if (trial.launch === undefined) continue;
        const again = relaunchFlick(trial, view, conversion);
        checked++;
        furthest = Math.max(furthest, again === null || trial.launch === null ? (again === trial.launch ? 0 : Number.POSITIVE_INFINITY) : Math.abs(again.t - trial.launch.t));
      }
      for (const trial of record.turns) {
        if (trial.launch === undefined) continue;
        const again = relaunchTurn(trial, view, conversion);
        checked++;
        furthest = Math.max(furthest, again === null || trial.launch === null ? (again === trial.launch ? 0 : Number.POSITIVE_INFINITY) : Math.abs(again.t - trial.launch.t));
      }
      const discarded = [...record.flick, ...record.turns].filter((trial) => trial.discarded !== null).map((trial) => `${trial.discarded} ${trial.reactionMs === null ? '' : trial.reactionMs.toFixed(1)}`);
      console.log(
        `block ${i + 1}: sens ${record.sensitivity}, reasons [${record.validity.reasons.join(', ')}], flick ${scores.flick!.toFixed(2)} / ${scores.flickTotal!.toFixed(2)} bit/s, ` +
          `steady error ${steadyErrorDeg(units.track)!.toFixed(2)}°, turn median ${Math.round(median(units.turn.map((unit) => unit.totalMs))!)} ms, composite ${composites[i]!.toFixed(3)}, discarded [${discarded.join('; ')}]`,
      );
    });
    console.log(`launches found again from the raw reports: ${checked}, largest difference ${furthest} ms`);
  });

  it('prints the answers', () => {
    describeEstimate('session 4 alone', estimate([inputs[3]!], { checks: true }));
    describeEstimate('four sessions', estimate(inputs, { checks: true }));
    describeEstimate('four sessions without the two blocks at 0.48', estimate(without(inputs, AT_048), { checks: true }));
    describeEstimate('four sessions without the three higher neighbours played after the lower one', estimate(without(inputs, AFTER_DOWN), { checks: true }));
    for (const left of [0, 1, 2, 3]) console.log(line(`without session ${left + 1}`, estimate(inputs.filter((_, s) => s !== left))));
    const points = estimate(inputs, { repeats: 0 })
      .points.filter((point) => point.used)
      .map((point) => ({ point, residual: Math.log(point.adjusted! / point.fitted!) }))
      .sort((a, b) => Math.abs(b.residual) - Math.abs(a.residual));
    for (const { point, residual } of points.slice(0, 6)) console.log(`   residual (ln) session ${point.session + 1} block ${point.order + 1} (sens ${point.sensitivity}): ${pct(residual)}`);
  });

  it('prints how the answer depends on the weights, with and without the three blocks', () => {
    for (const [name, sessions] of [
      ['four sessions', inputs],
      ['without the three', without(inputs, AFTER_DOWN)],
    ] as const) {
      for (const weights of [
        { flick: 0.7, tracking: 0.2, turn: 0.1 },
        { flick: 0.7, tracking: 0.2, turn: 0.05 },
        { flick: 0.7, tracking: 0.2, turn: 0 },
        { flick: 0.6, tracking: 0.2, turn: 0.2 },
      ]) {
        console.log(line(`${name}, weights ${weights.flick}/${weights.tracking}/${weights.turn}`, estimate(sessions, { weights })));
      }
    }
  });

  it('prints the order of the opening: each neighbour against the blocks at S0 of its session', () => {
    exports.forEach((exported, s) => {
      const s0 = exported.session.s0;
      const blocks = exported.blocks.map(({ record }) => ({ sens: record.sensitivity, flick: scoreUnits(unitsOf(record)).flick! }));
      const composites = estimate([inputs[s]!], { repeats: 0 }).points.map((point) => point.composite!);
      const atS0 = blocks.map((_entry, i) => i).filter((i) => blocks[i]!.sens === s0);
      const flickS0 = mean(atS0.map((i) => blocks[i]!.flick));
      const compositeS0 = mean(atS0.map((i) => composites[i]!));
      const row = (i: number): string => `block ${i + 1} (sens ${blocks[i]!.sens}, after ${i === 0 ? '—' : blocks[i - 1]!.sens}): flick ${pct(blocks[i]!.flick / flickS0 - 1)}, composite ${pct(composites[i]! / compositeS0 - 1)}`;
      console.log(`session ${s + 1}:`);
      blocks.forEach((_entry, i) => console.log(`   ${row(i)}`));
    });
  });

  it('prints the answer after one, two, three and four sessions: every block, and without the higher neighbour played after the lower one', () => {
    for (let count = 1; count <= 4; count++) {
      const sessions = inputs.slice(0, count);
      console.log(line(`${count} session(s), every block`, estimate(sessions)));
      console.log(line(`${count} session(s), rule`, estimate(without(sessions, AFTER_DOWN.filter(([s]) => s < count)))));
    }
  });

  it('prints every number the pins below hold, with more digits', () => {
    const show = (name: string, result: Estimate): void =>
      console.log(
        `${name}: ${JSON.stringify({ verdict: result.verdict, kind: result.target?.kind, T: result.target && rounded(result.target.sens), c: result.fit && rounded(result.fit.c), gain: result.gain && rounded(result.gain.value), interval: result.gain?.interval.map((v) => rounded(v)), peak: result.peak?.interval.map((v) => rounded(v)), best: result.bestRange?.map((v) => rounded(v)), tested: result.tested, residual: result.fit?.residualSd && rounded(result.fit.residualSd), blockSd: result.bootstrap && rounded(result.bootstrap.blockSd), lambda: result.bootstrap?.inflation && rounded(result.bootstrap.inflation, 3), df: result.fit && result.fit.points - result.fit.parameters, influence: result.influence && { refits: result.influence.refits, ruled: result.influence.ruled, peaks: result.influence.peaks, target: result.influence.target?.map((v) => rounded(v)), gain: result.influence.gain?.map((v) => rounded(v)), strongest: result.influence.strongest && [result.influence.strongest.session, result.influence.strongest.order] } })}`,
      );
    show('session 4 alone', estimate([inputs[3]!]));
    show('four sessions, every block', estimate(inputs));
    for (let count = 1; count <= 4; count++) show(`${count}, rule`, estimate(ruled.slice(0, count)));
  });

  it('is a completed session of seven scored blocks, 16.5 minutes long, planned around 0.352, that opened with the higher neighbour', () => {
    const { session } = fourth;
    expect(session.status).toBe('completed');
    expect(session.planned).toEqual([0.45, 0.475, 0.261, 0.45, 0.409, 0.352, 0.45]);
    expect(session.target).toBeCloseTo(0.352, 3);
    expect((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000).toBeCloseTo(16.5, 1);
    expect(fourth.blocks.every(({ record }) => record.validity.reasons.length === 0)).toBe(true);
    const composites = estimate([inputs[3]!], { repeats: 0 }).points.map((point) => point.composite!);
    expect(composites.map((value) => rounded(value, 3))).toEqual([0.929, 1.003, 0.942, 1.015, 0.956, 1.133, 1.021]);
    // Five flick trials launched too early: one in the first block, one in the third, three in the fourth.
    const early = fourth.blocks.map(({ record }) => record.flick.filter((trial) => trial.discarded === 'early-start').map((trial) => rounded(trial.reactionMs!, 1)));
    expect(early).toEqual([[-124], [], [-30], [2.5, 84.8, -41.4], [], [], []]);
    expect(fourth.blocks.every(({ record }) => record.turns.every((trial) => trial.discarded === null))).toBe(true);
  });

  it('finds every launch again from the raw mouse reports', () => {
    for (const { record, events } of fourth.blocks) {
      const view: EventsView = { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length };
      const conversion = { sensitivity: record.sensitivity, mYaw: record.mYaw };
      for (const trial of [...record.warmup, ...record.flick]) expect(relaunchFlick(trial, view, conversion)?.t ?? null).toBe(trial.launch?.t ?? null);
      for (const trial of record.turns) expect(relaunchTurn(trial, view, conversion)?.t ?? null).toBe(trial.launch?.t ?? null);
    }
  });

  it('leaves out by the order rule exactly the third block of the first three sessions, and nothing of the fourth', () => {
    const sessions = exports.map((exported) => exported.session);
    expect(orderAffectedBlocks(sessions, records).map((block) => [block.session, block.order, block.sensitivity])).toEqual([
      [0, 2, 0.608],
      [1, 2, 0.48],
      [2, 2, 0.482],
    ]);
    expect(ruled).toEqual(without(inputs, AFTER_DOWN));
  });

  it('with every block, four sessions: a peak at 0.356, +2.4%, not worth the change', () => {
    const result = estimate(inputs);
    expect(result).toMatchObject({ verdict: 'keep', recommended: null, sessions: 4 });
    expect(result.target).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.3555, 4) });
    expect(result.fit!.c).toBeCloseTo(-0.4292, 4);
    expect(result.gain!.value).toBeCloseTo(0.0241, 4);
    expect(result.gain!.interval.map((v) => rounded(v))).toEqual([0.0026, 0.0413]);
    expect(result.peak!.interval.map((v) => rounded(v))).toEqual([0.3053, 0.3908]);
    expect(result.bestRange!.map((v) => rounded(v))).toEqual([0.2723, 0.464]);
    expect(result.fit!.points - result.fit!.parameters).toBe(13);
    expect(result.fit!.residualSd!).toBeCloseTo(0.0533, 4);
    expect(result.bootstrap!.blockSd).toBeCloseTo(0.0458, 4);
    expect(result.bootstrap!.inflation!).toBeCloseTo(1.126, 3);
    // Every session with a curved trend; the fourth gets better by 1.6% per block, in both halves alike.
    expect(result.fit!.sessions.map((own) => own.q === undefined)).toEqual([false, false, false, false]);
    expect(rounded(Math.exp(result.fit!.sessions[3]!.d) - 1, 3)).toBe(0.016);
    const influence = result.influence!;
    expect([influence.refits, influence.ruled, influence.peaks]).toEqual([27, 0, 27]);
    expect(influence.target!.map((v) => rounded(v))).toEqual([0.3464, 0.3652]);
    expect(influence.gain!.map((v) => rounded(v))).toEqual([0.0179, 0.0446]);
    expect(influence.strongest).toMatchObject({ session: 0, order: 2, sensitivity: 0.608 });
    // The fourth session alone: a peak at 0.360, +3.1%, its blocks scattered about the curve (λ 1.35).
    const alone = estimate([inputs[3]!]);
    expect(alone.verdict).toBe('keep');
    expect(alone.target).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.3599, 4) });
    expect(alone.gain!.value).toBeCloseTo(0.0313, 4);
    expect(alone.gain!.interval[0]).toBeLessThan(0);
    expect(alone.bootstrap!.inflation!).toBeCloseTo(1.349, 3);
  });

  it('with the order rule, after one, two, three and four sessions: "keep" every time', () => {
    const after = [1, 2, 3, 4].map((count) => estimate(ruled.slice(0, count)));
    expect(after.map((result) => result.verdict)).toEqual(['keep', 'keep', 'keep', 'keep']);
    expect(after.map((result) => result.target!.kind)).toEqual(['peak', 'peak', 'edge-high', 'peak']);
    expect(after.map((result) => rounded(result.target!.sens))).toEqual([0.3449, 0.3721, 0.45, 0.3956]);
    expect(after.map((result) => rounded(result.gain!.value))).toEqual([0.057, 0.0151, 0, 0.0041]);
    // Nothing above S0 is left of the first three sessions: no peak after three, the tested range ends at 0.45.
    expect(after.map((result) => result.tested![1])).toEqual([0.45, 0.45, 0.45, 0.475]);
    expect(after[2]!.peak).toBeNull();
    // Four sessions: 0.396, +0.4% (−2.4% … +2.8%); the interval of the peak reaches the top of what was tested.
    const four = after[3]!;
    expect(four.fit!.c).toBeCloseTo(-0.2459, 4);
    expect(four.gain!.interval.map((v) => rounded(v))).toEqual([-0.0241, 0.0282]);
    expect(four.peak!.interval.map((v) => rounded(v))).toEqual([0.3428, 0.475]);
    expect(four.peak!.atHigh).toBe(true);
    expect(four.bestRange!.map((v) => rounded(v))).toEqual([0.2782, 0.475]);
    expect(four.fit!.points - four.fit!.parameters).toBe(10);
    expect(four.fit!.residualSd!).toBeCloseTo(0.0456, 4);
    expect(four.bootstrap!.blockSd).toBeCloseTo(0.0422, 4);
    expect(four.bootstrap!.inflation!).toBeCloseTo(1.059, 3);
    expect([four.influence!.refits, four.influence!.ruled, four.influence!.peaks]).toEqual([24, 0, 21]);
  });

  it('plans the fifth session around 0.396: the lower neighbour first, then S0, then the higher one', () => {
    const sessions = exports.map((exported) => exported.session);
    // The fourth played its neighbours as blocks 2 and 3, the higher one first: the fifth reverses that.
    expect(lastOpening(sessions, records)).toBe('up');
    const target = planningTarget(ruled)!;
    expect(target).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.3956, 4) });
    expect(planOpening(fourth.session.s0, target.sens, { dpi: 1600, mYaw: 0.022 }, new Rng(1), 'up')).toEqual([0.45, 0.293, 0.45, 0.534]);
    // With every block it would have been planned around 0.355, with 0.263 and 0.48.
    expect(planOpening(fourth.session.s0, planningTarget(inputs)!.sens, { dpi: 1600, mYaw: 0.022 }, new Rng(1), 'up')).toEqual([0.45, 0.263, 0.45, 0.48]);
  });
});
