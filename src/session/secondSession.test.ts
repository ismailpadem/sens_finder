/**
 * The second real session (10 December 2026, S0 0.45 at 1600 DPI, seven blocks), as exported to
 * faz4/, alone and together with the first. Prints what was measured and the answers with the
 * turns drawn as until 10 December (without regard to their angle) and as now; pins the answer of
 * both sessions and the sensitivity the third session is planned around. The numbers were checked
 * against an independent recomputation by the user (with the turns drawn as until 10 December).
 *
 * Every block enters here, as when the answer was given: since 16 December 2026 the app leaves out
 * the higher neighbour played right after the lower one (SEARCH.ORDER_AFFECTED); the answers with
 * that rule are pinned in fourthSession.test.ts.
 */
import { describe, expect, it } from 'vitest';
import firstText from '../../faz4/cs2-sens-oturum-20261209-200020-sens0.45.json?raw';
import secondText from '../../faz4/cs2-sens-oturum-20261210-104652-sens0.45.json?raw';
import { median } from '../core/stats';
import { scoreUnits, steadyErrorDeg } from '../scoring/scores';
import { unitsOf } from '../scoring/units';
import { estimate, planningTarget, relativeScoreAt, type Estimate, type EstimateOptions } from '../search/estimate';
import { trendHalves } from '../search/fit';
import { parseSessionExport } from '../storage/sessionExport';
import { sessionInputs } from './analysis';

const first = parseSessionExport(firstText);
const second = parseSessionExport(secondText);
const inputs = sessionInputs([first.session, second.session], [...first.blocks, ...second.blocks].map((block) => block.record), false);

const pct = (value: number, digits = 1): string => `${value >= 0 ? '+' : ''}${(value * 100).toFixed(digits)}%`;
const sens = (value: number): string => value.toFixed(3);
const range = (pair: readonly [number, number] | null, show: (v: number) => string): string => (pair ? `${show(pair[0])} … ${show(pair[1])}` : '—');

/** `first` numbers the sessions of the fit as the user knows them: 2 when the second is alone. */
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
  const influence = result.influence!;
  const strongest = influence.strongest!;
  console.log(
    `   one block out (${influence.refits} refits): T ${range(influence.target, sens)} (${influence.peaks} peaks), gain ${range(influence.gain, (v) => pct(v))}; ` +
      `furthest: session ${strongest.session + 1} block ${strongest.order + 1} (sens ${strongest.sensitivity}) → T ${strongest.target ? sens(strongest.target.sens) : '—'}, gain ${strongest.gain === null ? '—' : pct(strongest.gain)}`,
  );
}

describe('the second real session', () => {
  it('prints what was measured', () => {
    const { session } = second;
    console.log('session 2', JSON.stringify({ minutes: (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000, status: session.status, planned: session.planned, target: session.target }));
    second.blocks.forEach(({ record }, i) => {
      const units = unitsOf(record);
      const scores = scoreUnits(units);
      const discarded = [...record.flick, ...record.turns].filter((trial) => trial.discarded !== null).map((trial) => `${trial.discarded} ${trial.reactionMs === null ? '' : trial.reactionMs.toFixed(1)}`);
      console.log(
        `block ${i + 1}: sens ${record.sensitivity}, reasons [${record.validity.reasons.join(', ')}], flick ${scores.flick!.toFixed(2)} / ${scores.flickTotal!.toFixed(2)} bit/s (${units.flick.length} trials), ` +
          `steady error ${steadyErrorDeg(units.track)!.toFixed(2)}°, turn median ${Math.round(median(units.turn.map((unit) => unit.totalMs))!)} ms, composite ${estimate([inputs[1]!], { repeats: 0 }).points[i]!.composite!.toFixed(3)}, ` +
          `discarded [${discarded.join('; ')}], flagged ${JSON.stringify(units.flagged)}`,
      );
    });
  });

  it('prints the answers, as the turns were drawn until 10 December and as now', () => {
    for (const turnByAngle of [false, true]) {
      const options: EstimateOptions = { checks: true, turnByAngle };
      const label = turnByAngle ? 'turns by angle (now)' : 'turns as they are (until 10 December)';
      describeEstimate(`${label} | session 1 alone`, estimate([inputs[0]!], options));
      describeEstimate(`${label} | session 2 alone`, estimate([inputs[1]!], options), 2);
      describeEstimate(`${label} | both sessions`, estimate(inputs, options));
    }
  });

  it('prints how the answer of both sessions depends on the trend rule, and what the third session is planned around', () => {
    for (const trend of ['own', 'straight'] as const) describeEstimate(`trend rule ${trend} | both sessions`, estimate(inputs, { trend }));
    const target = planningTarget(inputs);
    console.log(`T for the third session: ${target?.kind} ${target ? target.sens : '—'}`);
    // Each block against the curve, with the level and the trend of its session taken out.
    for (const point of estimate(inputs, { repeats: 0 }).points) {
      if (!point.used) continue;
      console.log(`   session ${point.session + 1} block ${point.order + 1} (sens ${point.sensitivity}): residual ${pct(point.adjusted! / point.fitted! - 1)}, against the peak of the curve ${pct(point.adjusted! - 1)}`);
    }
  });

  it('prints each block taken out in turn, both sessions: with the trend terms of the full fit (now) and with the rule applied again (until 10 December)', () => {
    // The gain at T (a peak rounded as the recommendation) against the current sensitivity, from the fitted curve.
    const gainOf = (result: Estimate): number | null => {
      if (!result.target) return null;
      const at = result.target.kind === 'peak' ? Math.round(result.target.sens * 100) / 100 : result.target.sens;
      return relativeScoreAt(result, at)! / relativeScoreAt(result, second.session.s0)! - 1;
    };
    const answer = estimate(inputs, { repeats: 0 });
    const refits = answer.influence!.blocks;
    inputs.forEach((session, s) => {
      session.blocks.forEach((block, i) => {
        const without = inputs.map((other, k) => (k === s ? { ...other, blocks: other.blocks.filter((_, j) => j !== i) } : other));
        const again = estimate(without, { repeats: 0 });
        const gain = gainOf(again);
        const held = refits.find((refit) => refit.session === s && refit.order === block.order)!;
        console.log(
          `   without session ${s + 1} block ${block.order + 1} (sens ${block.sensitivity}): ` +
            `terms held: T ${held.target ? `${held.target.kind} ${sens(held.target.sens)}` : '—'}, gain ${held.gain === null ? '—' : pct(held.gain)}${held.ruled ? ' (rule again)' : ''} | ` +
            `rule again: T ${again.target ? `${again.target.kind} ${sens(again.target.sens)}` : '—'}, gain ${gain === null ? '—' : pct(gain)}, ${again.fit!.sessions.map((own) => (own.q === undefined ? 'straight' : 'curved')).join('/')} ` +
            `(answer ${pct(gainOf(answer)!)})`,
        );
      });
    });
  });

  it('prints the scatter of a block from the three blocks at S0, and from the residuals', () => {
    const result = estimate([inputs[1]!], { repeats: 0 });
    const atS0 = result.points.filter((point) => Math.abs(point.sensitivity - second.session.s0) < 1e-9);
    const logs = atS0.map((point) => Math.log(point.composite!));
    // Three blocks at orders 0, 3 and 6: the middle one against the straight line through the other two.
    const off = logs[1]! - (logs[0]! + logs[2]!) / 2;
    console.log(
      `session 2 at S0: orders ${atS0.map((point) => point.order + 1).join(', ')}, composite ${atS0.map((point) => point.composite!.toFixed(3)).join(', ')}; ` +
        `first to last ${pct(Math.exp(logs[2]! - logs[0]!) - 1)}, middle against the line ${pct(Math.exp(off) - 1)}, block sd from it ${pct(Math.abs(off) / Math.sqrt(1.5))} (1 df, if the trend is straight)`,
    );
    for (const turnByAngle of [false, true]) {
      for (const [name, chosen] of [
        ['session 1', [inputs[0]!]],
        ['session 2', [inputs[1]!]],
        ['both', inputs],
      ] as const) {
        const fitted = estimate(chosen, { turnByAngle });
        const residual = fitted.fit!.residualSd!;
        const draws = fitted.bootstrap!.blockSd;
        console.log(
          `${turnByAngle ? 'by angle' : 'as they are'} | ${name}: residual sd ${pct(residual)} (${fitted.fit!.points - fitted.fit!.parameters} df), bootstrap sd ${pct(draws)}, ` +
            `scatter beyond the draws ${pct(Math.sqrt(Math.max(0, residual ** 2 - draws ** 2)))}, λ ${fitted.bootstrap!.inflation!.toFixed(3)}`,
        );
      }
    }
  });

  it('is a completed session of seven scored blocks, 18.1 minutes long, planned around 0.355', () => {
    const { session } = second;
    expect(session.status).toBe('completed');
    expect(session.planned).toEqual([0.45, 0.263, 0.48, 0.45, 0.355, 0.306, 0.45]);
    expect(session.target).toBeCloseTo(0.3554, 4);
    expect((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000).toBeCloseTo(18.09, 2);
    expect(second.blocks.every(({ record }) => record.validity.reasons.length === 0)).toBe(true);
    const alone = estimate([inputs[1]!], { repeats: 0 });
    expect(alone.points.map((point) => Math.round(point.composite! * 1000) / 1000)).toEqual([1.025, 0.983, 0.903, 0.995, 1.054, 1.013, 1.028]);
    // Three launches too early in the last block.
    const discarded = second.blocks.flatMap(({ record }) => [...record.flick, ...record.turns].filter((trial) => trial.discarded !== null));
    expect(discarded.map((trial) => trial.discarded)).toEqual(['early-start', 'early-start', 'early-start']);
    expect(discarded.map((trial) => Math.round(trial.reactionMs! * 10) / 10)).toEqual([9.9, -0.3, -26.2]);
  });

  it('alone: a peak at 0.351, +8.1%, but its interval holds zero', () => {
    const alone = estimate([inputs[1]!]);
    expect(alone.verdict).toBe('keep');
    expect(alone.target!.kind).toBe('peak');
    expect(alone.target!.sens).toBeCloseTo(0.351, 3);
    expect(alone.gain!.value).toBeCloseTo(0.0806, 3);
    expect(alone.gain!.interval[0]).toBeLessThan(0);
    expect(alone.bootstrap!.inflation).toBe(1);
  });

  it('together with the first: a peak at 0.357, +2.2%, not worth the change; the third session is planned around 0.357', () => {
    const result = estimate(inputs, { checks: true });
    expect(result.verdict).toBe('keep');
    expect(result.target!.kind).toBe('peak');
    expect(result.target!.sens).toBeCloseTo(0.357, 3);
    expect(result.fit!.c).toBeCloseTo(-0.4101, 4);
    expect(result.gain!.value).toBeCloseTo(0.0222, 4);
    expect(result.fit!.residualSd!).toBeCloseTo(0.0431, 3);
    // The residuals do not scatter more than the draws predict: nothing to widen.
    expect(result.bootstrap!.blockSd).toBeCloseTo(0.0463, 4);
    expect(result.bootstrap!.inflation).toBe(1);
    expect(result.gain!.interval[0]).toBeCloseTo(0.0009, 4);
    expect(result.gain!.interval[1]).toBeCloseTo(0.0408, 4);
    expect(result.peak!.interval[0]).toBeCloseTo(0.2663, 4);
    expect(result.peak!.interval[1]).toBeCloseTo(0.3994, 4);
    expect(result.bestRange![0]).toBeCloseTo(0.2718, 4);
    expect(result.bestRange![1]).toBeCloseTo(0.4688, 4);
    // Drawn as until 10 December: gain +0.04% … +4.06%, peak 0.2684–0.4005.
    const asTheyAre = estimate(inputs, { turnByAngle: false });
    expect(asTheyAre.gain!.interval[0]).toBeCloseTo(0.0004, 4);
    expect(asTheyAre.gain!.interval[1]).toBeCloseTo(0.0406, 4);
    expect(asTheyAre.peak!.interval[1]).toBeCloseTo(0.4005, 4);
    // The trend: session 1 +2.2% per block, session 2 +0.5%.
    expect(Math.exp(result.fit!.sessions[0]!.d) - 1).toBeCloseTo(0.022, 3);
    expect(Math.exp(result.fit!.sessions[1]!.d) - 1).toBeCloseTo(0.005, 3);
    // One block out at a time, both sessions with their curved trend as in the full fit: always a peak, 0.345–0.372,
    // gain +1.5% … +5.8%; the block at 0.608 of the first session moves it furthest. With the rule applied again
    // (until 10 December) the first block of session 2 at S0 turned both trends straight, and the peak went to 0.318.
    const influence = result.influence!;
    expect(influence.refits).toBe(13);
    expect(influence.ruled).toBe(0);
    expect(influence.peaks).toBe(13);
    expect(influence.target![0]).toBeCloseTo(0.3446, 4);
    expect(influence.target![1]).toBeCloseTo(0.3723, 4);
    expect(influence.gain![0]).toBeCloseTo(0.0149, 4);
    expect(influence.gain![1]).toBeCloseTo(0.0581, 4);
    expect(influence.strongest).toMatchObject({ session: 0, order: 2, sensitivity: 0.608 });
    // The plan of the third session takes no bootstrap: the change of the draws does not move it.
    expect(planningTarget(inputs)).toMatchObject({ kind: 'peak' });
    expect(planningTarget(inputs)!.sens).toBeCloseTo(0.357, 3);
  });
});
