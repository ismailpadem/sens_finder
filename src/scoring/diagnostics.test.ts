import { describe, expect, it } from 'vitest';
import { yawDegPerCount } from '../core/math';
import { reach, record, tremor, type Motion } from '../tasks/handSim';
import type { FlickTrialRecord } from '../tasks/types';
import { flickDiagnostic } from './diagnostics';

const conversion = { sensitivity: 1, mYaw: 0.022 };
const perCount = yawDegPerCount(conversion.sensitivity, conversion.mYaw);
const DISTANCE_DEG = 10;
const ONSET = 1000;
const LAUNCH = 1200;

/** A flick 10° to the right, launched 200 ms after the target and shot at `shotT`, with the hand's motions as given. */
function trialOf(motions: Motion[], shotT: number) {
  const events = record(ONSET - 400, shotT, motions);
  let counts = 0;
  for (let i = 0; i < events.length; i++) counts += events.dx[i]!;
  const alongDeg = counts * perCount - DISTANCE_DEG;
  const trial = {
    discarded: null,
    origin: { yawDeg: 0, pitchDeg: 0 },
    target: { yawDeg: DISTANCE_DEG, pitchDeg: 0 },
    distanceDeg: DISTANCE_DEG,
    diameterDeg: 1.15,
    onsetT: ONSET,
    movementStartT: LAUNCH,
    shot: { t: shotT, error: { alongDeg, acrossDeg: 0, totalDeg: Math.abs(alongDeg) } },
    eventStart: 0,
    eventEnd: events.length,
  } as unknown as FlickTrialRecord;
  return { trial, events };
}

const counts = (deg: number): number => Math.round(deg / perCount);

describe('first move and corrections of a flick', () => {
  it('a single clean reach: no overshoot, no correction', () => {
    const { trial, events } = trialOf([reach(LAUNCH, 260, counts(10))], LAUNCH + 420);
    const d = flickDiagnostic(trial, events, conversion)!;
    expect(d.endedByShot).toBe(false);
    // At 15% of its peak speed a smooth reach still has about 1% of the way to go.
    expect(d.firstMoveError).toBeLessThan(0);
    expect(d.firstMoveError).toBeGreaterThan(-0.025);
    expect(d.peaks).toBe(1);
    expect(d.corrections).toBe(0);
  });

  it('a reach that carries 12% too far and comes back: overshoot, one correction', () => {
    const { trial, events } = trialOf([reach(LAUNCH, 240, counts(11.2)), reach(LAUNCH + 330, 140, -counts(1.2))], LAUNCH + 560);
    const d = flickDiagnostic(trial, events, conversion)!;
    expect(d.firstMoveError).toBeGreaterThan(0.1);
    expect(d.firstMoveError).toBeLessThan(0.125);
    expect(d.corrections).toBe(1);
    // The shot itself was on the target: what is measured is the first move, not the result.
    expect(Math.abs(trial.shot!.error.alongDeg)).toBeLessThan(0.02);
  });

  it('a reach that stops 15% short and is completed: undershoot, one correction', () => {
    const { trial, events } = trialOf([reach(LAUNCH, 240, counts(8.5)), reach(LAUNCH + 320, 150, counts(1.5))], LAUNCH + 560);
    const d = flickDiagnostic(trial, events, conversion)!;
    expect(d.firstMoveError).toBeLessThan(-0.13);
    expect(d.firstMoveError).toBeGreaterThan(-0.16);
    expect(d.corrections).toBe(1);
  });

  it('two corrections are two more peaks', () => {
    const { trial, events } = trialOf(
      [reach(LAUNCH, 240, counts(8)), reach(LAUNCH + 310, 130, counts(2.6)), reach(LAUNCH + 520, 120, -counts(0.6))],
      LAUNCH + 720,
    );
    const d = flickDiagnostic(trial, events, conversion)!;
    expect(d.peaks).toBe(3);
    expect(d.corrections).toBe(2);
  });

  it('a shot fired while the hand is still moving ends the first move', () => {
    const { trial, events } = trialOf([reach(LAUNCH, 300, counts(12))], LAUNCH + 170);
    const d = flickDiagnostic(trial, events, conversion)!;
    expect(d.endedByShot).toBe(true);
    expect(d.firstMoveError).toBeCloseTo(trial.shot!.error.alongDeg / DISTANCE_DEG, 9);
    expect(d.peaks).toBe(1);
  });

  it('tremor while the hand settles is not a correction', () => {
    const { trial, events } = trialOf([reach(LAUNCH, 260, counts(10)), tremor(1.2, 9), tremor(0.8, 11, 40, 90)], LAUNCH + 600);
    const d = flickDiagnostic(trial, events, conversion)!;
    expect(d.corrections).toBe(0);
    expect(Math.abs(d.firstMoveError)).toBeLessThan(0.03);
  });

  it('measures angles, not counts: the same hand movement at half the sensitivity gives the same result', () => {
    const low = { sensitivity: 0.5, mYaw: 0.022 };
    const events = record(ONSET - 400, LAUNCH + 560, [reach(LAUNCH, 240, 2 * counts(11.2)), reach(LAUNCH + 330, 140, -2 * counts(1.2))]);
    let sum = 0;
    for (let i = 0; i < events.length; i++) sum += events.dx[i]!;
    const alongDeg = sum * perCount * 0.5 - DISTANCE_DEG;
    const { trial } = trialOf([], LAUNCH + 560);
    const d = flickDiagnostic({ ...trial, shot: { ...trial.shot!, error: { alongDeg, acrossDeg: 0, totalDeg: Math.abs(alongDeg) } }, eventEnd: events.length }, events, low)!;
    expect(d.firstMoveError).toBeGreaterThan(0.1);
    expect(d.firstMoveError).toBeLessThan(0.125);
    expect(d.corrections).toBe(1);
  });

  it('has nothing to say about a trial that does not count', () => {
    const { trial, events } = trialOf([reach(LAUNCH, 260, counts(10))], LAUNCH + 420);
    expect(flickDiagnostic({ ...trial, discarded: 'early-start' }, events, conversion)).toBeNull();
    expect(flickDiagnostic({ ...trial, movementStartT: null }, events, conversion)).toBeNull();
    expect(flickDiagnostic({ ...trial, shot: null }, events, conversion)).toBeNull();
  });
});
