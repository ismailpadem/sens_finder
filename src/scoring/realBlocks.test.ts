/**
 * The two real blocks of 9 December 2026 (see src/tasks/realBlocks.test.ts), scored. Both were
 * played at sens 0.45 with the tracking legs of that day (0.4–1.2 s).
 */
import { describe, expect, it } from 'vitest';
import firstText from '../../faz3/cs2-sens-blok-20261209-161956-sens0.45.json?raw';
import secondText from '../../faz3/cs2-sens-blok-20261209-171841-sens0.45.json?raw';
import { parseBlockExport } from '../storage/blockExport';
import type { EventsView } from '../tasks/movement';
import { relaunchFlick } from '../tasks/reanalyse';
import { blockDiagnostics } from './diagnostics';
import { flickSpread, scoreUnits, steadyErrorDeg } from './scores';
import { unitsOf, withoutNoisy } from './units';

function load(text: string) {
  const { record, events } = parseBlockExport(text);
  const view: EventsView = { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length };
  return { record, view };
}

const first = load(firstText);
const second = load(secondText);

describe('the second real block, scored as recorded', () => {
  const units = unitsOf(second.record);
  const scores = scoreUnits(units);

  it('has every planned trial as a unit', () => {
    expect(units.flick).toHaveLength(36);
    expect(units.turn).toHaveLength(6);
    expect(units.flagged.track).toBe(0);
  });

  it('gives sub-scores of a plausible size', () => {
    console.log('second block', JSON.stringify({ scores, spread: flickSpread(units.flick), steady: steadyErrorDeg(units.track), flagged: units.flagged }));
    console.log('second block diagnostics', JSON.stringify(blockDiagnostics(second.record, second.view)));
    console.log('second block without noisy', JSON.stringify(scoreUnits(withoutNoisy(units))));
    expect(scores.flick!).toBeGreaterThan(2);
    expect(scores.flick!).toBeLessThan(12);
    expect(scores.flickTotal!).toBeLessThan(scores.flick!);
    expect(scores.tracking!).toBeGreaterThan(0.2);
    expect(scores.tracking!).toBeLessThan(3);
    expect(scores.turn!).toBeGreaterThan(0.3);
    expect(scores.turn!).toBeLessThan(2);
  });

  it('keeps the scores of 9 December: a change in the scoring shows here', () => {
    // 6.74 bit/s from the launch, 4.39 from the target; steady tracking error 1.49°; median turn 1.58 s.
    expect(scores.flick!).toBeCloseTo(6.7381, 3);
    expect(scores.flickTotal!).toBeCloseTo(4.3917, 3);
    expect(scores.tracking!).toBeCloseTo(0.6732, 3);
    expect(scores.turn!).toBeCloseTo(0.6346, 3);
    expect(flickSpread(units.flick)!).toBeCloseTo(0.2586, 3);
    expect(steadyErrorDeg(units.track)!).toBeCloseTo(1.4855, 3);
    // Without the trials whose launch is uncertain the flick score hardly moves.
    expect(scoreUnits(withoutNoisy(units)).flick!).toBeCloseTo(6.7217, 3);
    const diagnostics = blockDiagnostics(second.record, second.view);
    expect(diagnostics.trials).toBe(36);
    expect(diagnostics.firstMoveError!).toBeCloseTo(0.003, 3);
    expect(diagnostics.overshootShare!).toBeCloseTo(19 / 36, 9);
    expect(diagnostics.corrections!).toBeCloseTo(43 / 36, 9);
  });
});

describe('the first real block, whose trials are relaunched with the present rule', () => {
  it('can be scored from its raw reports', () => {
    const conversion = { sensitivity: first.record.sensitivity, mYaw: first.record.mYaw };
    // Rule 1 discarded 13 flick attempts that were no early starts; with the launch rule every attempt counts.
    // The repeats are left out so that every planned trial is scored once: its first attempt.
    const flick = first.record.flick
      .filter((trial) => trial.attempt === 0)
      .map((trial) => {
        const launch = relaunchFlick(trial, first.view, conversion);
        return { ...trial, discarded: null, launch, movementStartT: launch!.t, movementMs: trial.shot!.t - launch!.t, reactionMs: launch!.t - trial.onsetT };
      });
    const units = unitsOf({ ...first.record, flick });
    const scores = scoreUnits(units);
    console.log('first block', JSON.stringify({ scores, spread: flickSpread(units.flick), steady: steadyErrorDeg(units.track), flick: units.flick.length, turn: units.turn.length }));
    console.log('first block diagnostics', JSON.stringify(blockDiagnostics({ ...first.record, flick }, first.view)));
    expect(units.flick).toHaveLength(36);
    expect(scores.flick!).toBeCloseTo(5.98, 3);
    expect(scores.flickTotal!).toBeCloseTo(3.9248, 3);
    expect(scores.tracking!).toBeCloseTo(0.6606, 3);
    expect(scores.turn!).toBeCloseTo(0.6781, 3);
  });
});
