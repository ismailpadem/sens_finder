/**
 * The third real session (11 December 2026, S0 0.45 at 1600 DPI, seven blocks), as exported to
 * faz4/, alone and together with the first two. Prints what was measured and the answers; pins
 * the answer of the three sessions. The numbers were checked against an independent
 * recomputation by the user (with the method of the app on 11 December: curved trends, turns
 * drawn by angle, λ).
 *
 * Every block enters here, as when the answer was given: since 16 December 2026 the app leaves out
 * the higher neighbour played right after the lower one (SEARCH.ORDER_AFFECTED); the answers with
 * that rule are pinned in fourthSession.test.ts.
 */
import { describe, expect, it } from 'vitest';
import firstText from '../../faz4/cs2-sens-oturum-20261209-200020-sens0.45.json?raw';
import secondText from '../../faz4/cs2-sens-oturum-20261210-104652-sens0.45.json?raw';
import thirdText from '../../faz4/cs2-sens-oturum-20261211-135031-sens0.45.json?raw';
import { median } from '../core/stats';
import { scoreUnits, steadyErrorDeg } from '../scoring/scores';
import { unitsOf } from '../scoring/units';
import { estimate, planningTarget, relativeScoreAt, type Estimate, type SessionInput } from '../search/estimate';
import { trendHalves } from '../search/fit';
import { openingPair } from '../search/protocol';
import { parseSessionExport } from '../storage/sessionExport';
import type { EventsView } from '../tasks/movement';
import { relaunchFlick, relaunchTurn } from '../tasks/reanalyse';
import { Rng } from '../tasks/rng';
import { lastOpening, sessionInputs } from './analysis';

const exports = [parseSessionExport(firstText), parseSessionExport(secondText), parseSessionExport(thirdText)];
const third = exports[2]!;
const records = exports.flatMap((exported) => exported.blocks.map((block) => block.record));
const inputs = sessionInputs(
  exports.map((exported) => exported.session),
  records,
  false,
);

const pct = (value: number, digits = 1): string => `${value >= 0 ? '+' : ''}${(value * 100).toFixed(digits)}%`;
const sens = (value: number): string => value.toFixed(3);
const range = (pair: readonly [number, number] | null, show: (v: number) => string): string => (pair ? `${show(pair[0])} … ${show(pair[1])}` : '—');
const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
const sdOf = (values: readonly number[]): number => {
  const m = mean(values);
  return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1));
};

/** `first` numbers the sessions of the fit as the user knows them. */
function describeEstimate(name: string, result: Estimate, first = 1): void {
  const fit = result.fit!;
  console.log(
    `${name}: ${result.verdict}, c ${fit.c.toFixed(3)}, T ${result.target!.kind} ${sens(result.target!.sens)}, gain ${pct(result.gain!.value, 2)} (${range(result.gain!.interval, (v) => pct(v, 2))}), ` +
      `peak interval ${range(result.peak?.interval ?? null, sens)}, best range ${range(result.bestRange, sens)}, confidence ${result.confidence}, ` +
      `residual sd ${pct(fit.residualSd ?? Number.NaN)} (${fit.points - fit.parameters} df), bootstrap sd ${pct(result.bootstrap!.blockSd)}, λ ${result.bootstrap!.inflation?.toFixed(3)}`,
  );
  for (const own of fit.sessions) {
    const halves = trendHalves(own);
    console.log(`   trend of session ${own.session + first}: ${pct(Math.exp(own.d) - 1)} per block${halves ? ` (first half ${pct(Math.exp(halves[0]) - 1)}, second half ${pct(Math.exp(halves[1]) - 1)})` : ' (straight)'}`);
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
        `furthest: session ${strongest.session + first} block ${strongest.order + 1} (sens ${strongest.sensitivity}) → T ${strongest.target ? sens(strongest.target.sens) : '—'}, gain ${strongest.gain === null ? '—' : pct(strongest.gain)}`,
    );
  }
}

/** The change of a curve from the current sensitivity to another one. */
const change = (result: Estimate, to: number, from = third.session.s0): number => relativeScoreAt(result, to)! / relativeScoreAt(result, from)! - 1;

describe('the third real session', () => {
  it('prints what was measured, and checks every launch against the raw mouse reports', () => {
    const { session } = third;
    console.log('session 3', JSON.stringify({ minutes: (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000, status: session.status, planned: session.planned, target: session.target }));
    const composites = estimate([inputs[2]!], { repeats: 0 }).points.map((point) => point.composite);
    let checked = 0;
    let furthest = 0;
    third.blocks.forEach(({ record, events }, i) => {
      const units = unitsOf(record);
      const scores = scoreUnits(units);
      const view: EventsView = { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length };
      const conversion = { sensitivity: record.sensitivity, mYaw: record.mYaw };
      for (const trial of [...record.warmup, ...record.flick]) {
        const again = relaunchFlick(trial, view, conversion);
        if (trial.launch === undefined) continue;
        checked++;
        if ((again === null) !== (trial.launch === null)) furthest = Number.POSITIVE_INFINITY;
        else if (again && trial.launch) furthest = Math.max(furthest, Math.abs(again.t - trial.launch.t));
      }
      for (const trial of record.turns) {
        const again = relaunchTurn(trial, view, conversion);
        if (trial.launch === undefined) continue;
        checked++;
        if ((again === null) !== (trial.launch === null)) furthest = Number.POSITIVE_INFINITY;
        else if (again && trial.launch) furthest = Math.max(furthest, Math.abs(again.t - trial.launch.t));
      }
      const discarded = [...record.flick, ...record.turns].filter((trial) => trial.discarded !== null).map((trial) => `${trial.discarded} ${trial.reactionMs === null ? '' : trial.reactionMs.toFixed(1)}`);
      console.log(
        `block ${i + 1}: sens ${record.sensitivity}, reasons [${record.validity.reasons.join(', ')}], flick ${scores.flick!.toFixed(2)} / ${scores.flickTotal!.toFixed(2)} bit/s (${units.flick.length} trials), ` +
          `steady error ${steadyErrorDeg(units.track)!.toFixed(2)}°, turn median ${Math.round(median(units.turn.map((unit) => unit.totalMs))!)} ms, composite ${composites[i]!.toFixed(3)}, ` +
          `discarded [${discarded.join('; ')}], flagged ${JSON.stringify(units.flagged)}`,
      );
    });
    console.log(`launches found again from the raw reports: ${checked}, largest difference ${furthest} ms`);
  });

  it('prints the answers: the third session alone, the three together, and each session left out', () => {
    describeEstimate('session 3 alone', estimate([inputs[2]!], { checks: true }), 3);
    describeEstimate('three sessions', estimate(inputs, { checks: true }));
    for (const left of [0, 1, 2]) {
      const kept = inputs.filter((_, s) => s !== left);
      const result = estimate(kept);
      console.log(
        `without session ${left + 1}: ${result.verdict}, T ${result.target!.kind} ${sens(result.target!.sens)}, gain ${pct(result.gain!.value, 2)} (${range(result.gain!.interval, (v) => pct(v, 2))}), λ ${result.bootstrap!.inflation!.toFixed(3)}`,
      );
    }
    // Each block against the curve, ln of what is left once the level and the trend of its session are taken out.
    const points = estimate(inputs, { repeats: 0 })
      .points.filter((point) => point.used)
      .map((point) => ({ point, residual: Math.log(point.adjusted! / point.fitted!) }))
      .sort((a, b) => Math.abs(b.residual) - Math.abs(a.residual));
    for (const { point, residual } of points.slice(0, 5)) console.log(`   residual (ln) session ${point.session + 1} block ${point.order + 1} (sens ${point.sensitivity}): ${pct(residual)}`);
  });

  it('prints how the answer of the three sessions depends on the weights, and what each sub-score says about 0.35 and 0.40', () => {
    for (const weights of [
      { flick: 0.7, tracking: 0.2, turn: 0.1 },
      { flick: 0.7, tracking: 0.2, turn: 0.05 },
      { flick: 0.7, tracking: 0.2, turn: 0 },
      { flick: 0.6, tracking: 0.2, turn: 0.2 },
    ]) {
      const result = estimate(inputs, { weights });
      console.log(
        `weights ${weights.flick}/${weights.tracking}/${weights.turn}: ${result.verdict}${result.recommended === null ? '' : ` ${result.recommended}`}, T ${result.target!.kind} ${sens(result.target!.sens)}, ` +
          `gain ${pct(result.gain!.value, 2)} (${range(result.gain!.interval, (v) => pct(v, 2))})`,
      );
    }
    for (const name of ['flick', 'tracking', 'turn'] as const) {
      const result = estimate(inputs, { repeats: 0, weights: { flick: 0, tracking: 0, turn: 0, [name]: 1 } });
      console.log(`${name} alone: ${result.target!.kind} ${sens(result.target!.sens)}; 0.45 → 0.35 ${pct(change(result, 0.35))}, 0.45 → 0.40 ${pct(change(result, 0.4))}`);
    }
  });

  it('prints how the upper neighbour of the opening went: played right after the lower one in all three sessions', () => {
    exports.forEach((exported, s) => {
      const planned = exported.session.planned;
      const s0 = exported.session.s0;
      const rows = exported.blocks.map(({ record }) => {
        const units = unitsOf(record);
        const e = units.flick.map((unit) => unit.e);
        const half = Math.floor(e.length / 2);
        return {
          sens: record.sensitivity,
          flick: scoreUnits(units).flick!,
          moveMs: median(units.flick.map((unit) => unit.moveMs))!,
          errorSd: sdOf(e),
          halves: [sdOf(e.slice(0, half)), sdOf(e.slice(half))],
        };
      });
      const atS0 = rows.filter((row) => row.sens === s0);
      const s0Flick = mean(atS0.map((row) => row.flick));
      console.log(
        `session ${s + 1}: opening ${planned[1]! < planned[2]! ? 'down, up' : 'up, down'} (${planned.slice(0, 3).join(', ')}); at S0 flick ${s0Flick.toFixed(2)} bit/s, ` +
          `movement ${Math.round(mean(atS0.map((row) => row.moveMs)))} ms, error sd ${range([Math.min(...atS0.map((row) => row.errorSd)), Math.max(...atS0.map((row) => row.errorSd))], (v) => v.toFixed(3))} diameters`,
      );
      rows.forEach((row, i) => {
        if (row.sens === s0) return;
        console.log(
          `   block ${i + 1} (sens ${row.sens}): flick ${pct(row.flick / s0Flick - 1)} against S0, movement ${Math.round(row.moveMs)} ms, error sd ${row.errorSd.toFixed(3)} (halves ${row.halves.map((v) => v.toFixed(3)).join(', ')})`,
        );
      });
    });
  });

  it('prints the scatter of a block: from the three blocks at S0, and from the residuals', () => {
    for (const s of [1, 2]) {
      const result = estimate([inputs[s]!], { repeats: 0 });
      const atS0 = result.points.filter((point) => Math.abs(point.sensitivity - inputs[s]!.s0) < 1e-9);
      const logs = atS0.map((point) => Math.log(point.composite!));
      const off = logs[1]! - (logs[0]! + logs[2]!) / 2;
      console.log(
        `session ${s + 1} at S0: orders ${atS0.map((point) => point.order + 1).join(', ')}, composite ${atS0.map((point) => point.composite!.toFixed(3)).join(', ')}; ` +
          `middle against the line ${pct(Math.exp(off) - 1)}, block sd from it ${pct(Math.abs(off) / Math.sqrt(1.5))} (1 df, if the trend is straight)`,
      );
    }
    const chosen: Array<[string, SessionInput[]]> = [
      ['session 1', [inputs[0]!]],
      ['session 2', [inputs[1]!]],
      ['session 3', [inputs[2]!]],
      ['sessions 1 and 2', inputs.slice(0, 2)],
      ['three sessions', inputs],
    ];
    for (const [name, sessions] of chosen) {
      const fitted = estimate(sessions);
      const residual = fitted.fit!.residualSd!;
      const draws = fitted.bootstrap!.blockSd;
      console.log(
        `${name}: residual sd ${pct(residual)} (${fitted.fit!.points - fitted.fit!.parameters} df), bootstrap sd ${pct(draws)}, ` +
          `scatter beyond the draws ${pct(Math.sqrt(Math.max(0, residual ** 2 - draws ** 2)))}, λ ${fitted.bootstrap!.inflation!.toFixed(3)}`,
      );
    }
  });

  it('is a completed session of seven scored blocks, 18.6 minutes long, planned around 0.357', () => {
    const { session } = third;
    expect(session.status).toBe('completed');
    expect(session.planned).toEqual([0.45, 0.264, 0.482, 0.45, 0.307, 0.357, 0.45]);
    expect(session.target).toBeCloseTo(0.357, 3);
    expect((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000).toBeCloseTo(18.59, 2);
    expect(third.blocks.every(({ record }) => record.validity.reasons.length === 0)).toBe(true);
    const composites = estimate([inputs[2]!], { repeats: 0 }).points.map((point) => point.composite!);
    expect(composites.map((value) => Math.round(value * 1000) / 1000)).toEqual([1.033, 1.006, 0.887, 1.039, 0.973, 1.008, 1.054]);
    // Four flick trials launched too early: one in the third block, three in the sixth.
    const early = third.blocks.map(({ record }) => record.flick.filter((trial) => trial.discarded === 'early-start').map((trial) => Math.round(trial.reactionMs! * 10) / 10));
    expect(early).toEqual([[], [], [-90], [], [], [27.5, 74.6, -37.8], []]);
    expect(third.blocks.every(({ record }) => record.turns.every((trial) => trial.discarded === null))).toBe(true);
  });

  it('finds every launch again from the raw mouse reports', () => {
    for (const { record, events } of third.blocks) {
      const view: EventsView = { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length };
      const conversion = { sensitivity: record.sensitivity, mYaw: record.mYaw };
      for (const trial of [...record.warmup, ...record.flick]) expect(relaunchFlick(trial, view, conversion)?.t ?? null).toBe(trial.launch?.t ?? null);
      for (const trial of record.turns) expect(relaunchTurn(trial, view, conversion)?.t ?? null).toBe(trial.launch?.t ?? null);
    }
  });

  it('alone: a peak at 0.345, +3.3%, its interval holds zero; its blocks scatter about the curve: λ 1.34', () => {
    const alone = estimate([inputs[2]!]);
    expect(alone.verdict).toBe('keep');
    expect(alone.target).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.3448, 4) });
    expect(alone.gain!.value).toBeCloseTo(0.0331, 4);
    expect(alone.gain!.interval[0]).toBeLessThan(0);
    expect(alone.fit!.residualSd!).toBeCloseTo(0.078, 3);
    expect(alone.bootstrap!.blockSd).toBeCloseTo(0.0423, 4);
    expect(alone.bootstrap!.inflation!).toBeCloseTo(1.341, 3);
  });

  it('together with the first two: a peak at 0.352, +2.4%, not worth the change', () => {
    const result = estimate(inputs);
    expect(result.verdict).toBe('keep');
    expect(result.recommended).toBeNull();
    expect(result.sessions).toBe(3);
    expect(result.target).toMatchObject({ kind: 'peak', sens: expect.closeTo(0.3521, 4) });
    expect(result.fit!.c).toBeCloseTo(-0.3986, 4);
    expect(result.gain!.value).toBeCloseTo(0.0243, 4);
    expect(result.gain!.interval[0]).toBeCloseTo(0.0023, 4);
    expect(result.gain!.interval[1]).toBeCloseTo(0.0437, 4);
    expect(result.peak!.interval[0]).toBeCloseTo(0.2707, 4);
    expect(result.peak!.interval[1]).toBeCloseTo(0.3884, 4);
    expect(result.bestRange![0]).toBeCloseTo(0.267, 3);
    expect(result.bestRange![1]).toBeCloseTo(0.4642, 4);
    expect(result.confidence).toBe('low');
    // The residuals scatter a little more than the draws predict: 4.9% over 9 degrees of freedom against 4.5%.
    expect(result.fit!.points - result.fit!.parameters).toBe(9);
    expect(result.fit!.residualSd!).toBeCloseTo(0.0491, 4);
    expect(result.bootstrap!.blockSd).toBeCloseTo(0.0447, 4);
    expect(result.bootstrap!.inflation!).toBeCloseTo(1.068, 3);
    // Every session with a curved trend: 2.2%, 0.5% and 0.2% per block.
    expect(result.fit!.sessions.map((own) => own.q === undefined)).toEqual([false, false, false]);
    expect(result.fit!.sessions.map((own) => Math.round((Math.exp(own.d) - 1) * 1000) / 1000)).toEqual([0.022, 0.005, 0.002]);
    // One block out at a time: always a peak, 0.338–0.365, gain +1.7% … +4.8%; the block at 0.608 of the first session moves it furthest.
    const influence = result.influence!;
    expect(influence.refits).toBe(20);
    expect(influence.ruled).toBe(0);
    expect(influence.peaks).toBe(20);
    expect(influence.target![0]).toBeCloseTo(0.3377, 4);
    expect(influence.target![1]).toBeCloseTo(0.3648, 4);
    expect(influence.gain![0]).toBeCloseTo(0.0172, 4);
    expect(influence.gain![1]).toBeCloseTo(0.0479, 4);
    expect(influence.strongest).toMatchObject({ session: 0, order: 2, sensitivity: 0.608 });
    // Any one session left out: still "keep".
    const without = [0, 1, 2].map((left) => estimate(inputs.filter((_, s) => s !== left)));
    expect(without.map((other) => other.verdict)).toEqual(['keep', 'keep', 'keep']);
    expect(without.map((other) => Math.round(other.target!.sens * 1000) / 1000)).toEqual([0.35, 0.357, 0.357]);
    expect(without.map((other) => Math.round(other.gain!.value * 1000) / 1000)).toEqual([0.057, 0.018, 0.022]);
  });

  it('would recommend 0.34 with less weight on the turns: the answer rests on the weights', () => {
    const at = (turn: number, flick = 0.7): Estimate => estimate(inputs, { weights: { flick, tracking: 0.2, turn } });
    expect(at(0.05)).toMatchObject({ verdict: 'change', recommended: 0.34 });
    expect(at(0.05).gain!.value).toBeCloseTo(0.0308, 4);
    expect(at(0)).toMatchObject({ verdict: 'change', recommended: 0.34 });
    expect(at(0).gain!.value).toBeCloseTo(0.0387, 4);
    expect(at(0.2, 0.6)).toMatchObject({ verdict: 'keep' });
    expect(at(0.2, 0.6).gain!.value).toBeCloseTo(0.0117, 4);
  });

  it('opened each of the three sessions with the lower neighbour: the fourth was to open with the higher, around 0.352, and did', () => {
    for (const exported of exports) expect(exported.session.planned[1]!).toBeLessThan(exported.session.planned[2]!);
    const after = lastOpening(
      exports.map((exported) => exported.session),
      records,
    );
    expect(after).toBe('down');
    const target = planningTarget(inputs)!;
    expect(target.sens).toBeCloseTo(0.3521, 4);
    // The pair in the order it is played; the fourth session (16 December 2026) played 0.475 and then 0.261, right after each other.
    expect(openingPair(third.session.s0, target.sens, { dpi: 1600, mYaw: 0.022 }, new Rng(1), after)).toEqual([0.475, 0.261]);
  });

  it('prints each block taken out in turn, three sessions', () => {
    const result = estimate(inputs, { repeats: 0 });
    for (const refit of result.influence!.blocks) {
      console.log(
        `   without session ${refit.session + 1} block ${refit.order + 1} (sens ${refit.sensitivity}): T ${refit.target ? `${refit.target.kind} ${sens(refit.target.sens)}` : '—'}, gain ${refit.gain === null ? '—' : pct(refit.gain)}${refit.ruled ? ' (rule again)' : ''}`,
      );
    }
  });
});

