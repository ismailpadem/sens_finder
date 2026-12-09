import { describe, expect, it } from 'vitest';
import { TASKS } from '../config';
import { Rng } from './rng';
import { Sim } from './testSim';
import { planTrackPath, TrackRound, trackOffsetDeg } from './tracking';
import type { TrackKnot } from './types';

const [MIN_SPEED, MAX_SPEED] = TASKS.TRACK_SPEED_DEG_PER_S;
const [MIN_LEG, MAX_LEG] = TASKS.TRACK_LEG_MS;

/** Times at which the velocity passes through zero: the reversals. */
function reversals(knots: readonly TrackKnot[]): number[] {
  const times: number[] = [];
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1]!;
    const b = knots[i]!;
    if (Math.sign(a.velocityDegPerS) !== Math.sign(b.velocityDegPerS)) {
      times.push(a.tMs + ((b.tMs - a.tMs) * a.velocityDegPerS) / (a.velocityDegPerS - b.velocityDegPerS));
    }
  }
  return times;
}

describe('tracking path', () => {
  it('moves at 12–27°/s between reversals and reverses every 0.4–1.2 s', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const knots = planTrackPath(new Rng(seed));
      expect(knots[0]!.tMs).toBe(0);
      expect(knots[knots.length - 1]!.tMs).toBeGreaterThanOrEqual(TASKS.TRACK_ROUND_MS);
      for (const knot of knots) {
        const speed = Math.abs(knot.velocityDegPerS);
        expect(speed).toBeGreaterThanOrEqual(MIN_SPEED);
        expect(speed).toBeLessThanOrEqual(MAX_SPEED);
      }
      const turns = reversals(knots);
      expect(turns.length).toBeGreaterThanOrEqual(Math.floor(TASKS.TRACK_ROUND_MS / MAX_LEG) - 1);
      let previous = 0;
      for (const t of turns) {
        // The zero crossing sits inside the turn window, so a leg can read a little shorter or longer than planned.
        expect(t - previous).toBeGreaterThanOrEqual(MIN_LEG - TASKS.TRACK_TURN_MS);
        expect(t - previous).toBeLessThanOrEqual(MAX_LEG + TASKS.TRACK_TURN_MS);
        previous = t;
      }
    }
  });

  it('is continuous, slows down at each reversal, and never jumps', () => {
    const knots = planTrackPath(new Rng(11));
    let previous = trackOffsetDeg(knots, 0);
    expect(previous).toBe(0);
    for (let t = 1; t <= TASKS.TRACK_ROUND_MS; t++) {
      const offset = trackOffsetDeg(knots, t);
      // No more than the top speed for one millisecond.
      expect(Math.abs(offset - previous)).toBeLessThanOrEqual(MAX_SPEED / 1000 + 1e-9);
      previous = offset;
    }
    for (const t of reversals(knots)) {
      const speedAtTurn = Math.abs(trackOffsetDeg(knots, t + 1) - trackOffsetDeg(knots, t - 1)) / 0.002;
      expect(speedAtTurn).toBeLessThan(MIN_SPEED / 4);
    }
  });

  it('gives exactly the stored offsets at the knots', () => {
    const knots = planTrackPath(new Rng(21));
    for (const knot of knots) expect(trackOffsetDeg(knots, knot.tMs)).toBeCloseTo(knot.offsetDeg, 9);
  });

  it('stays near where the round began', () => {
    let worst = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const knots = planTrackPath(new Rng(seed));
      for (let t = 0; t <= TASKS.TRACK_ROUND_MS; t += 10) worst = Math.max(worst, Math.abs(trackOffsetDeg(knots, t)));
    }
    // The limit is soft by one shortest, slowest leg: neither length nor speed goes below its minimum.
    expect(worst).toBeLessThanOrEqual(TASKS.TRACK_MAX_OFFSET_DEG + (MIN_SPEED * MIN_LEG) / 1000 + 1e-9);
    expect(worst).toBeGreaterThan(TASKS.TRACK_MAX_OFFSET_DEG / 2);
  });

  it('is fixed by the seed', () => {
    expect(planTrackPath(new Rng(8))).toEqual(planTrackPath(new Rng(8)));
    expect(planTrackPath(new Rng(8))).not.toEqual(planTrackPath(new Rng(9)));
  });
});

describe('tracking round', () => {
  /** Runs a round; `aim` says where the crosshair is relative to the target on each frame. */
  function runRound(offsetYawDeg: (elapsedMs: number) => number, frameMs = 4): TrackRound {
    const knots = planTrackPath(new Rng(5));
    const round = new TrackRound(0, knots);
    const sim = new Sim(round, { sensitivity: 0.05, mYaw: 0.022 });
    round.begin(sim.core);
    sim.frame();
    const start = sim.now;
    while (!round.done) {
      sim.advance(frameMs);
      const elapsed = sim.now - start;
      sim.aimAt({ yawDeg: trackOffsetDeg(knots, elapsed) + offsetYawDeg(elapsed), pitchDeg: 0 }, 4);
      sim.frame();
    }
    return round;
  }

  it('measures no error for a crosshair that stays on the target centre', () => {
    const record = runRound(() => 0).record!;
    // The simulated mouse moves in whole counts of 0.0011°.
    expect(record.meanErrorDeg!).toBeLessThan(0.001);
    expect(record.onTargetFraction).toBe(1);
    // Ten seconds, less the one frame on which the round ends.
    expect(record.scoredMs).toBeGreaterThanOrEqual(TASKS.TRACK_ROUND_MS - TASKS.TRACK_UNSCORED_MS - 8);
    expect(record.scoredMs).toBeLessThanOrEqual(TASKS.TRACK_ROUND_MS - TASKS.TRACK_UNSCORED_MS);
    expect(record.endT - record.startT).toBeGreaterThanOrEqual(TASKS.TRACK_ROUND_MS);
    expect(record.scoredFromT).toBe(record.startT + TASKS.TRACK_UNSCORED_MS);
  });

  it('measures a constant offset as that error, on or off the target', () => {
    const on = runRound(() => 1).record!;
    expect(on.meanErrorDeg!).toBeCloseTo(1, 2);
    expect(on.onTargetFraction).toBe(1); // 1° is inside the 1.145° radius
    const off = runRound(() => -1.5).record!;
    expect(off.meanErrorDeg!).toBeCloseTo(1.5, 2);
    expect(off.onTargetFraction).toBe(0);
  });

  it('does not measure the first two seconds', () => {
    // Far off for the first 2 s, on the centre afterwards.
    const record = runRound((elapsed) => (elapsed <= TASKS.TRACK_UNSCORED_MS ? 20 : 0)).record!;
    expect(record.meanErrorDeg!).toBeLessThan(0.001);
    expect(record.onTargetFraction).toBe(1);
  });

  it('weights by time: half the time on the target is half, at any frame rate', () => {
    for (const frameMs of [4, 16.7]) {
      const record = runRound((elapsed) => (elapsed > 7000 ? 3 : 0), frameMs).record!;
      expect(record.onTargetFraction!).toBeCloseTo(0.5, 2);
      expect(record.meanErrorDeg!).toBeCloseTo(1.5, 1);
    }
  });

  it('keeps one sample per frame and the path it followed', () => {
    const record = runRound(() => 0.5).record!;
    const frames = record.samples.t.length;
    expect(frames).toBeGreaterThan(2900);
    expect(record.samples.targetYawDeg).toHaveLength(frames);
    expect(record.samples.aimYawDeg).toHaveLength(frames);
    expect(record.samples.aimYawDeg[1000]! - record.samples.targetYawDeg[1000]!).toBeCloseTo(0.5, 2);
    expect(record.knots).toEqual(planTrackPath(new Rng(5)));
    expect(record.eventEnd).toBeGreaterThan(record.eventStart);
  });
});
