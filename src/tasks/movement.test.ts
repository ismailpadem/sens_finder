import { describe, expect, it } from 'vitest';
import { creepingReach, drift, firstCount, reach, record, tremor, type Motion } from './handSim';
import { axisToTarget, findLaunch, type EventsView, type Launch, type LaunchQuery } from './movement';
import { Rng } from './rng';

/** The click on the start point, and the target 500 ms later. */
const ARM = 1000;
const ONSET = 1500;

const log = (rows: Array<[number, number, number]>): EventsView => ({
  t: rows.map((r) => r[0]),
  dx: rows.map((r) => r[1]),
  dy: rows.map((r) => r[2]),
  length: rows.length,
});

const query = (distanceCounts: number, endT: number, over: Partial<LaunchQuery> = {}): LaunchQuery => ({
  from: 0,
  to: Number.MAX_SAFE_INTEGER,
  armT: ARM,
  onsetT: ONSET,
  endT,
  ux: 1,
  uy: 0,
  distanceCounts,
  ...over,
});

/** A reach of `counts` towards the target, `reactionMs` after it appeared, with whatever else the hand does. */
function trial(counts: number, durationMs: number, reactionMs: number, extra: Motion[] = []): { launch: Launch | null; startT: number; firstT: number } {
  const startT = ONSET + reactionMs;
  const move = reach(startT, durationMs, counts);
  const endT = startT + durationMs + 150;
  return {
    launch: findLaunch(record(ARM, endT, [move, ...extra]), query(counts, endT)),
    startT,
    firstT: firstCount(ARM, endT, move),
  };
}

/** Movements of a flick at 0.45 sens and 1600 DPI: 1° is 101 counts. */
const MOVES = [
  { name: 'micro, 1°', counts: 100, durationMs: 120 },
  { name: 'micro, 2.5°', counts: 250, durationMs: 160 },
  { name: 'short, 8°', counts: 800, durationMs: 200 },
  { name: 'mid, 25°', counts: 2500, durationMs: 280 },
] as const;

/** Largest change of the launch when tremor of every phase is added to a clean movement. */
function tremorShift(counts: number, durationMs: number, amplitude: number, hz: number, angleDeg = 0): number {
  const clean = trial(counts, durationMs, 220).launch!.t;
  let worst = 0;
  for (let phase = 0; phase < 360; phase += 10) {
    const launch = trial(counts, durationMs, 220, [tremor(amplitude, hz, phase, angleDeg)]).launch!;
    worst = Math.max(worst, Math.abs(launch.t - clean));
  }
  return worst;
}

describe('axis to the target', () => {
  it('points along the counts that bring the crosshair to the target: dx right, dy down', () => {
    const axis = axisToTarget({ yawDeg: 10, pitchDeg: 0 }, { yawDeg: 14.4, pitchDeg: 3.3 }, { sensitivity: 1, mYaw: 0.022 });
    // 4.4° right is 200 counts; 3.3° up is 150 counts of upward mouse movement, which is negative dy.
    expect(axis.distanceCounts).toBeCloseTo(250, 9);
    expect(axis.ux).toBeCloseTo(0.8, 9);
    expect(axis.uy).toBeCloseTo(-0.6, 9);
  });

  it('uses m_yaw for the horizontal counts only', () => {
    const axis = axisToTarget({ yawDeg: 0, pitchDeg: 0 }, { yawDeg: -4.4, pitchDeg: -4.4 }, { sensitivity: 2, mYaw: 0.011 });
    expect(axis.ux * axis.distanceCounts).toBeCloseTo(-200, 9);
    expect(axis.uy * axis.distanceCounts).toBeCloseTo(100, 9);
  });
});

describe('launch of a clean movement', () => {
  it.each(MOVES)('$name: lies at the foot of the rise, not before the hand started', ({ counts, durationMs }) => {
    const { launch, startT, firstT } = trial(counts, durationMs, 220);
    expect(launch).not.toBeNull();
    // The hand starts at startT; the mouse reports its first count a few ms later.
    expect(launch!.t).toBeGreaterThanOrEqual(startT);
    expect(launch!.t).toBeLessThanOrEqual(startT + 0.08 * durationMs);
    expect(Math.abs(launch!.t - firstT)).toBeLessThanOrEqual(11);
    expect(launch!.noise).toBe(0);
    expect(launch!.noisy).toBe(false);
    expect(launch!.sinceArm).toBe(false);
    expect(launch!.anchorT).toBeGreaterThan(launch!.t);
  });

  it('is the same in every direction', () => {
    const base = trial(800, 200, 220).launch!.t;
    for (const angleDeg of [20, 90, 135, 200, 310]) {
      const a = (angleDeg * Math.PI) / 180;
      const startT = ONSET + 220;
      const endT = startT + 350;
      const events = record(ARM, endT, [reach(startT, 200, 800, Math.cos(a), Math.sin(a))]);
      const launch = findLaunch(events, query(800, endT, { ux: Math.cos(a), uy: Math.sin(a) }))!;
      expect(Math.abs(launch.t - base)).toBeLessThanOrEqual(1.5);
    }
  });

  it('dates a movement that starts at full speed, or comes in a single report, at its first count', () => {
    const steady: Array<[number, number, number]> = [];
    for (let i = 0; i < 100; i++) steady.push([1720 + i, 6, 0]);
    expect(findLaunch(log(steady), query(600, 1900))!.t).toBe(1720);
    expect(findLaunch(log([[1731, 400, 0]]), query(400, 1900))!.t).toBe(1731);
  });

  it('does not depend on how the movement ends: a correction or a second, faster swipe leaves it where it was', () => {
    const first = trial(800, 200, 220).launch!.t;
    const startT = ONSET + 220;
    // The reach stops 100 counts short; 120 ms later a quick correction covers the rest.
    const endT = startT + 600;
    const corrected = findLaunch(record(ARM, endT, [reach(startT, 200, 700), reach(startT + 320, 60, 100)]), query(800, endT))!;
    expect(Math.abs(corrected.t - trial(700, 200, 220).launch!.t)).toBeLessThanOrEqual(1);
    // A turn in two swipes: the second is faster than the first.
    const turn = findLaunch(record(ARM, startT + 900, [reach(startT, 300, 3000), reach(startT + 450, 200, 4000)]), query(7000, startT + 900))!;
    expect(turn.t).toBeGreaterThanOrEqual(startT);
    expect(turn.t).toBeLessThanOrEqual(startT + 30);
    expect(first).toBeGreaterThan(startT);
  });
});

describe('launch and tremor', () => {
  it('finds the launch although the hand never rests (the block of 9 December 2026)', () => {
    // Counts keep coming through the wait and while the target appears; there is never a pause of 25 ms.
    const restless = [tremor(1.5, 9, 40, 0), tremor(1.5, 11, 200, 90), drift(12, -8)];
    for (const { counts, durationMs } of MOVES) {
      const { launch, startT } = trial(counts, durationMs, 230, restless);
      expect(launch).not.toBeNull();
      expect(launch!.t - startT).toBeGreaterThanOrEqual(-6);
      expect(launch!.t - startT).toBeLessThanOrEqual(0.08 * durationMs + 6);
      expect(launch!.noise).toBeGreaterThan(0);
    }
  });

  it.each(MOVES)('$name: tremor of ±1 count shifts the launch by no more than 5 ms, whatever its phase', ({ counts, durationMs }) => {
    expect(tremorShift(counts, durationMs, 1, 9)).toBeLessThanOrEqual(5);
    expect(tremorShift(counts, durationMs, 1, 12, 60)).toBeLessThanOrEqual(5);
  });

  it('strong tremor of ±2 counts: under 3 ms from 8° on, under 8 ms for the smallest movements', () => {
    // At 1° the hand moves 1.6 mm; tremor of ±2 counts is then a fifth of the peak speed.
    expect(tremorShift(100, 120, 2, 9)).toBeLessThanOrEqual(8);
    expect(tremorShift(250, 160, 2, 9)).toBeLessThanOrEqual(6);
    expect(tremorShift(800, 200, 2, 9)).toBeLessThanOrEqual(3);
    expect(tremorShift(2500, 280, 2, 9)).toBeLessThanOrEqual(3);
    // A wide turn at 0.45 sens: 90° is about 9000 counts.
    expect(tremorShift(9000, 500, 2, 9)).toBeLessThanOrEqual(2);
  });

  it('follows the launch wherever it is: reaction times do not pile up at any limit', () => {
    const rng = new Rng(20261209);
    const errors: number[] = [];
    const found: number[] = [];
    for (let i = 0; i < 120; i++) {
      const move = MOVES[i % MOVES.length]!;
      const reactionMs = Math.round(rng.uniform(140, 420));
      const noise = [tremor(rng.uniform(0.5, 1.5), rng.uniform(8, 12), rng.uniform(0, 360), rng.uniform(0, 180)), drift(rng.uniform(-15, 15), rng.uniform(-15, 15))];
      const { launch, startT } = trial(move.counts, move.durationMs, reactionMs, noise);
      expect(launch).not.toBeNull();
      errors.push(launch!.t - startT - 0.04 * move.durationMs);
      found.push(Math.round(launch!.t - ONSET));
    }
    // Every launch lies within a few ms of where the hand started; none is pinned to a limit of the search.
    expect(Math.min(...errors)).toBeGreaterThan(-12);
    expect(Math.max(...errors)).toBeLessThan(12);
    expect(new Set(found).size).toBeGreaterThan(80);
    expect(Math.min(...found)).toBeGreaterThanOrEqual(130);
  });
});

describe('launch of a slow start', () => {
  it('a micro movement that starts slowly is not dated late', () => {
    // 1.2° in 320 ms: the first count comes 25 ms after the hand started.
    const { launch, startT, firstT } = trial(120, 320, 220);
    expect(firstT - startT).toBe(25);
    expect(launch!.t).toBeGreaterThanOrEqual(startT);
    expect(launch!.t).toBeLessThanOrEqual(firstT);
    // The window grew to read the low speed.
    expect(launch!.windowMs).toBeGreaterThan(11);
  });

  it('a creep that tremor could not be told from is not the launch; the reach that follows it is', () => {
    const startT = ONSET + 220;
    const endT = startT + 400;
    // 6 counts in 60 ms (1.6 mm/s at 1600 DPI), then the reach.
    const events = record(ARM, endT, [creepingReach(startT, 60, 6, 140, 120)]);
    const launch = findLaunch(events, query(120, endT))!;
    expect(launch.t).toBeGreaterThanOrEqual(startT + 60);
    expect(launch.t).toBeLessThanOrEqual(startT + 75);
  });
});

describe('launch: early starts and shots without a movement', () => {
  it('a launch sooner than a reaction can be is found where it is, with or without tremor', () => {
    for (const extra of [[], [tremor(1.5, 9, 90)]]) {
      const { launch, startT } = trial(800, 200, 60, extra);
      expect(launch!.t - ONSET).toBeLessThan(100);
      expect(launch!.t - startT).toBeGreaterThanOrEqual(-3);
    }
  });

  it('tremor while the target appears does not make a start early', () => {
    for (let phase = 0; phase < 360; phase += 30) {
      const { launch } = trial(250, 160, 230, [tremor(2, 9, phase), tremor(1.5, 12, phase * 2, 90)]);
      expect(launch!.t - ONSET).toBeGreaterThan(200);
    }
  });

  it('a movement that began before the target appeared is dated before it', () => {
    const startT = ONSET - 80;
    const endT = ONSET + 400;
    const launch = findLaunch(record(ARM, endT, [reach(startT, 220, 900)]), query(600, endT))!;
    expect(launch.t).toBeLessThan(ONSET);
    expect(launch.t).toBeGreaterThanOrEqual(startT);
    expect(launch.sinceArm).toBe(false);
  });

  it('a hand that has been moving the same way since the click on the start point never launched', () => {
    const rows: Array<[number, number, number]> = [];
    for (let t = ARM + 2; t < ONSET + 400; t += 4) rows.push([t, 3, 0]);
    const launch = findLaunch(log(rows), query(200, ONSET + 400))!;
    expect(launch.sinceArm).toBe(true);
    expect(launch.t).toBe(ARM);
  });

  it('gives null when the crosshair never covers a quarter of the way', () => {
    const endT = ONSET + 600;
    // No report at all.
    expect(findLaunch(log([]), query(400, endT))).toBeNull();
    // Tremor only.
    expect(findLaunch(record(ARM, endT, [tremor(2, 9)]), query(400, endT))).toBeNull();
    // A reach away from the target.
    expect(findLaunch(record(ARM, endT, [reach(ONSET + 200, 200, -800)]), query(800, endT))).toBeNull();
    // A reach that stops after a fifth of the way.
    expect(findLaunch(record(ARM, endT, [reach(ONSET + 200, 150, 160)]), query(800, endT))).toBeNull();
    // A reach that comes after the shot.
    expect(findLaunch(record(ARM, endT, [reach(ONSET + 700, 200, 800)]), query(800, endT))).toBeNull();
  });

  it('a start in the wrong direction: the launch is the movement that went to the target', () => {
    const endT = ONSET + 900;
    // 150 counts the wrong way, then back and on to the target.
    const events = record(ARM, endT, [reach(ONSET + 200, 120, -150), reach(ONSET + 360, 220, 950)]);
    const launch = findLaunch(events, query(800, endT))!;
    expect(launch.t).toBeGreaterThanOrEqual(ONSET + 360);
    expect(launch.t).toBeLessThanOrEqual(ONSET + 385);
  });

  it('looks only at the reports of the trial', () => {
    const before = record(ARM - 400, ARM - 1, [reach(ARM - 380, 200, 900)]).rows;
    const own = record(ARM, ONSET + 600, [reach(ONSET + 220, 200, 800)]).rows;
    const events = log([...before, ...own]);
    const launch = findLaunch(events, query(800, ONSET + 600, { from: before.length, to: events.length }))!;
    expect(launch.t).toBe(findLaunch(log(own), query(800, ONSET + 600))!.t);
  });
});
