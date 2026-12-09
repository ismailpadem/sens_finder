import { describe, expect, it } from 'vitest';
import { TASKS } from '../config';
import { Rng } from './rng';
import { Sim } from './testSim';
import { arrangeTrackPath, planTrackLegs, planTrackPath, TrackRound, trackOffsetDeg } from './tracking';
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
  it('moves at 12–27°/s between reversals and reverses every 0.6–1.6 s', () => {
    expect([MIN_LEG, MAX_LEG]).toEqual([600, 1600]);
    for (let seed = 1; seed <= 40; seed++) {
      const knots = planTrackPath(new Rng(seed));
      expect(knots[0]!.tMs).toBe(0);
      expect(knots[knots.length - 1]!.tMs).toBeCloseTo(TASKS.TRACK_ROUND_MS, 6);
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
    expect(worst).toBeLessThanOrEqual(TASKS.TRACK_MAX_OFFSET_DEG + 1e-9);
    expect(worst).toBeGreaterThan(TASKS.TRACK_MAX_OFFSET_DEG / 2);
  });

  it('has a lead-in for the unscored time and reverses where the scored part begins', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const turns = reversals(planTrackPath(new Rng(seed)));
      const atStart = turns.filter((t) => Math.abs(t - TASKS.TRACK_UNSCORED_MS) <= TASKS.TRACK_TURN_MS / 2);
      expect(atStart).toHaveLength(1);
      // Two legs before it, nine after it.
      expect(turns.filter((t) => t < atStart[0]!)).toHaveLength(1);
      expect(turns.filter((t) => t > atStart[0]!)).toHaveLength(8);
    }
  });
});

describe('legs of a tracking round', () => {
  const scoredMs = TASKS.TRACK_ROUND_MS - TASKS.TRACK_UNSCORED_MS;

  it('are nine legs of 0.6–1.6 s that fill the scored time exactly', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const legs = planTrackLegs(new Rng(seed));
      expect(legs).toHaveLength(9);
      expect(legs.reduce((sum, leg) => sum + leg.ms, 0)).toBeCloseTo(scoredMs, 6);
      for (const leg of legs) {
        expect(leg.ms).toBeGreaterThanOrEqual(MIN_LEG);
        expect(leg.ms).toBeLessThanOrEqual(MAX_LEG);
        expect(leg.speedDegPerS).toBeGreaterThanOrEqual(MIN_SPEED);
        expect(leg.speedDegPerS).toBeLessThanOrEqual(MAX_SPEED);
      }
    }
  });

  /** Speed and duration of the legs of the scored part of a path, in the order they are run. */
  const scoredLegs = (knots: readonly TrackKnot[]): Array<[number, number]> => {
    const ends = [...reversals(knots), TASKS.TRACK_ROUND_MS];
    const legs: Array<[number, number]> = [];
    // Leg boundaries are the middles of the turn windows; the speed is that of the knot that ends the leg.
    const boundaries = knots.filter((_, i) => i > 0 && i % 2 === 1).map((knot, i, all) => (i === all.length - 1 ? knot.tMs : knot.tMs + TASKS.TRACK_TURN_MS / 2));
    let previous = 0;
    boundaries.forEach((end, i) => {
      const speed = Math.abs(knots[2 * i + 1]!.velocityDegPerS);
      if (previous >= TASKS.TRACK_UNSCORED_MS - 1e-6) legs.push([speed, end - previous]);
      previous = end;
    });
    expect(boundaries.length).toBe(ends.length);
    return legs;
  };

  it('are the same legs in every arrangement, in another order and starting either way', () => {
    const legs = planTrackLegs(new Rng(77));
    const wanted = legs.map((leg): [number, number] => [leg.speedDegPerS, leg.ms]).sort((a, b) => a[0] - b[0]);
    const orders = new Set<string>();
    const firstDirections = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const knots = arrangeTrackPath(legs, new Rng(seed));
      const found = scoredLegs(knots);
      orders.add(found.map((leg) => leg[0].toFixed(3)).join(','));
      const sortedFound = found.slice().sort((a, b) => a[0] - b[0]);
      expect(sortedFound).toHaveLength(wanted.length);
      sortedFound.forEach((leg, i) => {
        expect(leg[0]).toBeCloseTo(wanted[i]![0], 9);
        expect(leg[1]).toBeCloseTo(wanted[i]![1], 6);
      });
      // The first scored leg runs to the left in some blocks and to the right in others.
      firstDirections.add(Math.sign(knots[5]!.velocityDegPerS));
      let worst = 0;
      for (let t = 0; t <= TASKS.TRACK_ROUND_MS; t += 10) worst = Math.max(worst, Math.abs(trackOffsetDeg(knots, t)));
      expect(worst).toBeLessThanOrEqual(TASKS.TRACK_MAX_OFFSET_DEG + 1e-9);
    }
    expect(orders.size).toBeGreaterThan(25);
    expect(firstDirections.size).toBe(2);
  });
});

describe('tracking path, as stored', () => {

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
