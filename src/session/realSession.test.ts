/**
 * The first real session (9 December 2026, S0 0.45 at 1600 DPI), as exported to faz4/.
 * Its answer is pinned here: a change in the scoring, the fit or the bootstrap shows as a
 * failure. The numbers were checked against an independent recomputation by the user.
 *
 * Every block enters here, as when the answer was given: since 16 December 2026 the app leaves out
 * the higher neighbour played right after the lower one (SEARCH.ORDER_AFFECTED); the answers with
 * that rule are pinned in fourthSession.test.ts.
 */
import { describe, expect, it } from 'vitest';
import sessionText from '../../faz4/cs2-sens-oturum-20261209-200020-sens0.45.json?raw';
import { median } from '../core/stats';
import { compositeScores, scoreUnits, steadyErrorDeg } from '../scoring/scores';
import { unitsOf } from '../scoring/units';
import { BlockSampler, estimate } from '../search/estimate';
import { parseSessionExport } from '../storage/sessionExport';
import { Rng } from '../tasks/rng';
import { sessionInputs } from './analysis';

const exported = parseSessionExport(sessionText);
const records = exported.blocks.map((block) => block.record);
const inputs = sessionInputs([exported.session], records, false);
const result = estimate(inputs, { checks: true });

const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;

describe('the first real session', () => {
  it('prints what was measured', () => {
    const { session } = exported;
    console.log('session', JSON.stringify({ startedAt: session.startedAt, endedAt: session.endedAt, minutes: (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000, status: session.status, s0: session.s0, target: session.target, planned: session.planned }));
    records.forEach((record, i) => {
      const units = unitsOf(record);
      const scores = scoreUnits(units);
      const discarded = [...record.flick, ...record.turns].filter((trial) => trial.discarded !== null).map((trial) => ({ why: trial.discarded, reactionMs: trial.reactionMs === null ? null : Math.round(trial.reactionMs * 10) / 10 }));
      console.log(
        `block ${i + 1}`,
        JSON.stringify({
          sens: record.sensitivity,
          minutes: Math.round(((record.endedT - record.startedT) / 60000) * 100) / 100,
          reasons: record.validity.reasons,
          composite: result.points[i]!.composite,
          scores,
          steadyDeg: steadyErrorDeg(units.track),
          turnMedianMs: median(units.turn.map((unit) => unit.totalMs)),
          flick: units.flick.length,
          flagged: units.flagged,
          discarded,
        }),
      );
    });
    console.log('fit', JSON.stringify(result.fit));
    console.log('answer', JSON.stringify({ verdict: result.verdict, target: result.target, peak: result.peak, gain: result.gain, tested: result.tested, bestRange: result.bestRange, confidence: result.confidence, bootstrap: result.bootstrap }));
    console.log('checks', JSON.stringify(result.checks));
  });

  it('prints the scatter of a block: what the bootstrap sees, and what the curve leaves', () => {
    const rng = new Rng(7);
    const draw = (n: number): number => Math.floor(rng.next() * n);
    const samplers = inputs[0]!.blocks.map((block) => new BlockSampler(block.units));
    const logs = samplers.map(() => [] as number[]);
    for (let r = 0; r < 2000; r++) {
      const drawn = samplers.map((sampler) => {
        const out = { flick: null, flickTotal: null, tracking: null, turn: null };
        sampler.sample(draw, out);
        return out;
      });
      compositeScores(drawn, 'move').forEach((value, i) => {
        if (value !== null) logs[i]!.push(Math.log(value));
      });
    }
    const sd = (values: number[]): number => {
      const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
      return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1));
    };
    const perBlock = logs.map(sd);
    console.log('bootstrap sd of ln(composite) per block', perBlock.map(pct).join(' '), '| rms', pct(Math.sqrt(perBlock.reduce((sum, v) => sum + v * v, 0) / perBlock.length)));
    console.log('residual sd of the fit', pct(result.fit!.residualSd!), `(${result.fit!.points - result.fit!.parameters} degrees of freedom)`);
  });

  it('prints the warm-up question: the first twelve scored flick trials of a block against the last twelve', () => {
    records.forEach((record, i) => {
      const counted = record.flick.filter((trial) => trial.discarded === null && trial.shot !== null && trial.movementMs !== null);
      const part = (trials: typeof counted) => ({
        moveMs: Math.round(median(trials.map((trial) => trial.movementMs!))!),
        totalMs: Math.round(median(trials.map((trial) => trial.shot!.t - trial.onsetT))!),
        reactionMs: Math.round(median(trials.map((trial) => trial.reactionMs!))!),
        hits: trials.filter((trial) => trial.shot!.hit).length,
      });
      console.log(`block ${i + 1} (sens ${record.sensitivity})`, JSON.stringify({ first12: part(counted.slice(0, 12)), middle12: part(counted.slice(12, 24)), last12: part(counted.slice(-12)), warmup: part(record.warmup.filter((trial) => trial.discarded === null && trial.shot !== null && trial.movementMs !== null)) }));
    });
  });

  it('prints the same question with the conditions taken out: ln(time) against the mean of the trial\'s condition in its block', () => {
    const rows: Array<{ block: number; third: number; total: number; move: number; miss: number }> = [];
    records.forEach((record, block) => {
      const counted = record.flick.filter((trial) => trial.discarded === null && trial.shot !== null && trial.movementMs !== null);
      const mean = (values: number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
      const byCondition = new Map<string, typeof counted>();
      for (const trial of counted) byCondition.set(trial.conditionId, [...(byCondition.get(trial.conditionId) ?? []), trial]);
      counted.forEach((trial, position) => {
        const same = byCondition.get(trial.conditionId)!;
        rows.push({
          block,
          third: Math.min(2, Math.floor(position / 12)),
          total: Math.log(trial.shot!.t - trial.onsetT) - mean(same.map((other) => Math.log(other.shot!.t - other.onsetT))),
          move: Math.log(trial.movementMs!) - mean(same.map((other) => Math.log(other.movementMs!))),
          miss: trial.shot!.hit ? 0 : 1,
        });
      });
    });
    const summary = (subset: typeof rows, key: 'total' | 'move' | 'miss'): string => {
      const values = subset.map((row) => row[key]);
      const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
      const sd = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1));
      return `${(mean * 100).toFixed(1)}% ±${((sd / Math.sqrt(values.length)) * 100).toFixed(1)} (n ${values.length})`;
    };
    for (const [name, pick] of [
      ['all blocks', () => true],
      ['blocks 2-6 (after a change of sensitivity)', (row: (typeof rows)[number]) => row.block > 0],
      ['blocks 2-5 (a sensitivity other than S0)', (row: (typeof rows)[number]) => row.block > 0 && row.block < 5],
    ] as const) {
      for (const third of [0, 1, 2]) {
        const subset = rows.filter((row) => pick(row) && row.third === third);
        console.log(`${name}, third ${third + 1}: total ${summary(subset, 'total')} | move ${summary(subset, 'move')} | misses ${summary(subset, 'miss')}`);
      }
    }
    // The first four scored trials alone.
    records.forEach((_, block) => {
      const early = rows.filter((row) => row.block === block).slice(0, 4);
      console.log(`block ${block + 1}: first four trials, total ${summary(early, 'total')}`);
    });
  });

  it('is a completed session of six scored blocks, 15.6 minutes long', () => {
    expect(exported.session.status).toBe('completed');
    expect(exported.session.planned).toEqual([0.45, 0.333, 0.608, 0.388, 0.26, 0.45]);
    expect(records).toHaveLength(6);
    expect(records.every((record) => record.validity.reasons.length === 0)).toBe(true);
    expect(inputs[0]!.blocks).toHaveLength(6);
    expect(result.sessions).toBe(1);
    expect((Date.parse(exported.session.endedAt) - Date.parse(exported.session.startedAt)) / 60000).toBeCloseTo(15.57, 2);
  });

  it('keeps the composite scores of 9 December', () => {
    expect(result.points.map((point) => Math.round(point.composite! * 1000) / 1000)).toEqual([0.936, 0.969, 0.953, 1.093, 1.026, 1.024]);
    // Between the two blocks at S0: +9.4% in the composite, +3.5% flick, +34% tracking, +8.4% turn.
    const [first, last] = [result.points[0]!, result.points[5]!];
    expect(last.composite! / first.composite!).toBeCloseTo(1.0941, 3);
    expect(last.scores.flick! / first.scores.flick!).toBeCloseTo(1.0346, 3);
    expect(last.scores.tracking! / first.scores.tracking!).toBeCloseTo(1.3373, 3);
    expect(last.scores.turn! / first.scores.turn!).toBeCloseTo(1.0841, 3);
  });

  it('keeps the answer of 9 December: a peak at 0.355 that is not worth the change; its intervals widened since 10 December, its turns drawn by angle since the second session', () => {
    expect(result.verdict).toBe('keep');
    expect(result.target!.kind).toBe('peak');
    expect(result.target!.sens).toBeCloseTo(0.3554, 4);
    // The trend within the session: +2.2% per block.
    expect(Math.exp(result.fit!.sessions[0]!.d) - 1).toBeCloseTo(0.0219, 4);
    expect(result.fit!.c).toBeCloseTo(-0.225, 4);
    expect(result.fit!.residualSd!).toBeCloseTo(0.054, 4);
    expect(result.gain!.value).toBeCloseTo(0.0126, 4);
    // The residuals (5.4% over 2 degrees of freedom) against what the draws see of a block (4.3%):
    // λ² = (RSS / σ² + 4) / (2 + 4), λ = 1.091.
    expect(result.bootstrap!.blockSd).toBeCloseTo(0.0431, 4);
    expect(result.bootstrap!.inflation!).toBeCloseTo(1.0906, 4);
    expect(result.gain!.interval[0]).toBeCloseTo(-0.0105, 4);
    expect(result.gain!.interval[1]).toBeCloseTo(0.0384, 4);
    // The interval of the peak reaches both ends tested; the lower is the limit of the candidates (100 cm/360).
    expect(result.peak!.interval[0]).toBeCloseTo(0.26, 9);
    expect(result.peak!.interval[1]).toBeCloseTo(0.608, 9);
    const bare = estimate(inputs, { inflate: false });
    expect(bare.gain!.interval[0]).toBeCloseTo(-0.0086, 4);
    expect(bare.gain!.interval[1]).toBeCloseTo(0.0362, 4);
    expect(bare.peak!.interval[1]).toBeCloseTo(0.5096, 4);
    expect(bare.verdict).toBe('keep');
    // Until the second session (10 December) a turn was drawn from all turns of its block, whatever its angle:
    // the draws saw 4.5% of a block, λ was 1.075, gain −1.00% … +3.76%, peak 0.26–0.5619.
    // Before 10 December the bootstrap was not widened either: gain −0.85% … +3.59%, peak 0.26–0.4903.
    const asTheyAre = estimate(inputs, { turnByAngle: false });
    expect(asTheyAre.bootstrap!.blockSd).toBeCloseTo(0.0446, 4);
    expect(asTheyAre.bootstrap!.inflation!).toBeCloseTo(1.0751, 4);
    expect(asTheyAre.gain!.interval[0]).toBeCloseTo(-0.01, 4);
    expect(asTheyAre.gain!.interval[1]).toBeCloseTo(0.0376, 4);
    expect(asTheyAre.peak!.interval[1]).toBeCloseTo(0.5619, 4);
    const bareAsTheyAre = estimate(inputs, { inflate: false, turnByAngle: false });
    expect(bareAsTheyAre.gain!.interval[0]).toBeCloseTo(-0.0085, 4);
    expect(bareAsTheyAre.gain!.interval[1]).toBeCloseTo(0.0359, 4);
    expect(bareAsTheyAre.peak!.interval[1]).toBeCloseTo(0.4903, 4);
    // One block out at a time (no bootstrap): the peak or the best end 0.26–0.409, a peak in 4 of 6 fits,
    // gain +0.5% … +5.7%; the block at 0.608 moves it furthest.
    const influence = result.influence!;
    expect(influence.refits).toBe(6);
    // One session with two blocks at S0: its trend is straight in the full fit and stays so in every refit.
    expect(influence.ruled).toBe(0);
    expect(influence.blocks.every((refit) => !refit.ruled)).toBe(true);
    expect(influence.peaks).toBe(4);
    expect(influence.target![0]).toBeCloseTo(0.26, 9);
    expect(influence.target![1]).toBeCloseTo(0.4088, 4);
    expect(influence.gain![0]).toBeCloseTo(0.0052, 4);
    expect(influence.gain![1]).toBeCloseTo(0.057, 4);
    expect(influence.strongest).toMatchObject({ session: 0, order: 2, sensitivity: 0.608 });
    expect(influence.strongest!.target!.sens).toBeCloseTo(0.3449, 4);
    expect(result.peak!.atLow).toBe(true);
    expect(result.confidence).toBe('low');
  });

  it('keeps the other readings: the sub-scores pull in different directions', () => {
    const checks = result.checks!;
    expect(checks.subScores.flick).toMatchObject({ kind: 'edge-low', sens: 0.26 });
    expect(checks.subScores.flickTotal).toMatchObject({ kind: 'edge-low', sens: 0.26 });
    expect(checks.subScores.turn).toMatchObject({ kind: 'edge-high', sens: 0.608 });
    expect(checks.subScores.tracking!.kind).toBe('peak');
    expect(checks.subScores.tracking!.sens).toBeCloseTo(0.3939, 4);
    // Each sub-score widened by its own residuals: only tracking scatters about its curve more than its draws predict.
    expect(checks.subScores.flick!.inflation).toBe(1);
    expect(checks.subScores.flickTotal!.inflation).toBe(1);
    expect(checks.subScores.turn!.inflation).toBe(1);
    expect(checks.subScores.tracking!.inflation!).toBeCloseTo(1.2108, 4);
    expect(checks.subScores.tracking!.gain!.interval[0]).toBeCloseTo(-0.0083, 4);
    expect(checks.subScores.tracking!.gain!.interval[1]).toBeCloseTo(0.0349, 4);
    // The turn with each turn drawn by its angle: −5.1% … +23.0% (drawn as they were: −7.0% … +25.8%).
    expect(checks.subScores.turn!.gain!.interval[0]).toBeCloseTo(-0.0515, 4);
    expect(checks.subScores.turn!.gain!.interval[1]).toBeCloseTo(0.2304, 4);
    expect(checks.totalTime!.sens).toBeCloseTo(0.3651, 4);
    expect(checks.totalTimeAgrees).toBe(true);
    expect(checks.withoutNoisy!.sens).toBeCloseTo(0.348, 4);
    expect(checks.withoutNoisyAgrees).toBe(true);
    expect(checks.noisyShare!).toBeCloseTo(12 / 216, 9);
  });

  it('has two discarded trials, both launched too early', () => {
    const discarded = records.flatMap((record) => [...record.flick, ...record.turns].filter((trial) => trial.discarded !== null));
    expect(discarded.map((trial) => trial.discarded)).toEqual(['early-start', 'early-start']);
    expect(discarded.map((trial) => Math.round(trial.reactionMs!))).toEqual([55, 84]);
  });
});
