import { describe, expect, it } from 'vitest';
import { TASKS } from '../config';
import { arrangeFlick, FlickTask, planFlick, planFlickSet, planWarmup, type FlickItem, type FlickPlan } from './flick';
import { drift, reach, record, tremor, type Motion } from './handSim';
import { Rng } from './rng';
import type { TargetModel } from './scene';
import type { ShotResolution, TaskContext } from './shot';
import { Sim } from './testSim';

const context = (resolution: ShotResolution = 'event'): TaskContext => ({
  conversion: { sensitivity: 1, mYaw: 0.022 },
  resolution,
});

const plan = (over: Partial<FlickPlan> = {}): FlickPlan => ({
  planIndex: 0,
  conditionId: 'short-medium',
  side: 1,
  distanceDeg: 8.8,
  slopeDeg: 0,
  diameterDeg: 1.15,
  foreperiodMs: 400,
  ...over,
});

function rig(plans: FlickPlan[], resolution: ShotResolution = 'event'): { task: FlickTask; sim: Sim } {
  const task = new FlickTask(plans, context(resolution));
  const sim = new Sim(task);
  task.begin(sim.core);
  sim.frame();
  return { task, sim };
}

const kinds = (task: FlickTask): string[] => task.scene().targets.map((t) => t.kind);
const shown = (task: FlickTask, kind: string): TargetModel | undefined => task.scene().targets.find((t) => t.kind === kind);

/** Click the start point and run frames until the target is there. Returns the frame time of its appearance. */
function armAndWait(sim: Sim, task: FlickTask): number {
  sim.aimAt(shown(task, 'start')!);
  sim.click();
  while (!shown(task, 'target')) {
    sim.advance(4);
    sim.frame();
  }
  return sim.now;
}

describe('flick plan', () => {
  it('has every condition six times, half to the right and half to the left', () => {
    const plans = planFlick(new Rng(1));
    expect(plans).toHaveLength(36);
    for (const condition of TASKS.FLICK_CONDITIONS) {
      const own = plans.filter((p) => p.conditionId === condition.id);
      expect(own).toHaveLength(6);
      expect(own.filter((p) => p.side === 1)).toHaveLength(3);
      expect(own.filter((p) => p.side === -1)).toHaveLength(3);
      for (const p of own) {
        expect(p.distanceDeg).toBeGreaterThanOrEqual(condition.minDeg);
        expect(p.distanceDeg).toBeLessThanOrEqual(condition.maxDeg);
        expect(p.diameterDeg).toBe(condition.diameterDeg);
        expect(Math.abs(p.slopeDeg)).toBeLessThanOrEqual(15);
        expect(p.foreperiodMs).toBeGreaterThanOrEqual(300);
        expect(p.foreperiodMs).toBeLessThanOrEqual(700);
      }
    }
    expect(plans.map((p) => p.planIndex)).toEqual(Array.from({ length: 36 }, (_, i) => i));
  });

  it('matches the table of spec section 11', () => {
    expect(TASKS.FLICK_CONDITIONS.map((c) => [c.minDeg, c.maxDeg, c.diameterDeg])).toEqual([
      [1, 2.5, 0.57],
      [2, 4, 1.15],
      [5, 12, 0.57],
      [5, 12, 1.15],
      [15, 30, 1.15],
      [15, 30, 2.29],
    ]);
  });

  it('is in random order and fixed by the seed', () => {
    const a = planFlick(new Rng(42));
    expect(planFlick(new Rng(42))).toEqual(a);
    expect(planFlick(new Rng(43))).not.toEqual(a);
    const sorted = TASKS.FLICK_CONDITIONS.flatMap((c) => Array.from({ length: 6 }, () => c.id));
    expect(a.map((p) => p.conditionId)).not.toEqual(sorted);
  });

  it('gives the blocks of a session the same targets, each in its own order and with its own sides', () => {
    const set = planFlickSet(new Rng(42));
    expect(set).toHaveLength(36);
    const key = (p: FlickItem): string => `${p.conditionId}/${p.distanceDeg}/${p.slopeDeg}/${p.diameterDeg}`;
    const a = arrangeFlick(set, new Rng(1));
    const b = arrangeFlick(set, new Rng(2));
    // What makes a trial hard is the same in both blocks: how far, at what slope, how big.
    expect(a.map(key).sort()).toEqual(set.map(key).sort());
    expect(b.map(key).sort()).toEqual(set.map(key).sort());
    // The order, the sides and the waits are each block's own.
    expect(a.map(key)).not.toEqual(b.map(key));
    const sideOf = (plans: FlickPlan[]): string => plans.slice().sort((x, y) => (key(x) < key(y) ? -1 : 1)).map((p) => p.side).join();
    expect(sideOf(a)).not.toBe(sideOf(b));
    expect(a.map((p) => p.foreperiodMs).sort()).not.toEqual(b.map((p) => p.foreperiodMs).sort());
    for (const plans of [a, b]) {
      expect(plans.map((p) => p.planIndex)).toEqual(Array.from({ length: 36 }, (_, i) => i));
      for (const condition of TASKS.FLICK_CONDITIONS) {
        const own = plans.filter((p) => p.conditionId === condition.id);
        expect(own.filter((p) => p.side === 1)).toHaveLength(3);
        expect(own.filter((p) => p.side === -1)).toHaveLength(3);
      }
    }
    // Arranging does not touch the set, and the same seed arranges it the same way.
    expect(set).toEqual(planFlickSet(new Rng(42)));
    expect(arrangeFlick(set, new Rng(1))).toEqual(a);
  });

  it('plans ten warm-up trials over the conditions', () => {
    const plans = planWarmup(new Rng(5), TASKS.WARMUP_TRIALS);
    expect(plans).toHaveLength(10);
    // Ten out of the twelve condition-and-side pairs: no pair twice.
    expect(new Set(plans.map((p) => `${p.conditionId}/${p.side}`)).size).toBe(10);
    expect(planWarmup(new Rng(5), 5, 10).map((p) => p.planIndex)).toEqual([10, 11, 12, 13, 14]);
  });
});

describe('flick trial', () => {
  it('runs start point → wait → target → shot, and measures reaction and movement time', () => {
    const { task, sim } = rig([plan()]);
    expect(kinds(task)).toEqual(['start']);

    // A click beside the start point does not arm the trial.
    sim.move(100, 0);
    sim.click();
    expect(kinds(task)).toEqual(['start']);

    sim.aimAt(shown(task, 'start')!);
    const armT = sim.now;
    sim.click();
    expect(kinds(task)).toEqual(['start-armed']);

    // A click during the wait is not a shot.
    sim.advance(100);
    sim.click();
    sim.frame();
    expect(kinds(task)).toEqual(['start-armed']);

    // The target appears on the first frame at or after the planned wait, not before.
    sim.run(296);
    expect(kinds(task)).toEqual(['start-armed']);
    sim.advance(4);
    sim.frame();
    const onsetT = sim.now;
    expect(onsetT - armT).toBe(400);
    const target = shown(task, 'target')!;
    expect(kinds(task)).toEqual(['target']);
    expect(target.diameterDeg).toBe(1.15);
    expect(target.yawDeg).toBeCloseTo(8.8, 10);
    expect(target.pitchDeg).toBeCloseTo(0, 10);

    // React after 200 ms, travel for 80 ms, shoot 20 ms later.
    sim.run(200);
    const moveStartT = sim.now;
    for (let i = 0; i < 20; i++) {
      sim.move(20, 0);
      sim.advance(4);
      sim.frame();
    }
    sim.advance(16);
    const shotT = sim.now;
    sim.click();
    sim.frame();

    expect(task.records).toHaveLength(1);
    const record = task.records[0]!;
    expect(record.discarded).toBeNull();
    expect(record.armT).toBe(armT);
    expect(record.onsetT).toBe(onsetT);
    expect(record.movementStartT).toBe(moveStartT);
    expect(record.reactionMs).toBe(200);
    expect(record.movementMs).toBe(shotT - moveStartT);
    expect(record.shot!.hit).toBe(true);
    expect(record.shot!.error.alongDeg).toBeCloseTo(0, 9);
    expect(record.shot!.error.totalDeg).toBeCloseTo(0, 9);
    expect(record.origin).toEqual({ yawDeg: 0, pitchDeg: 0 });
    expect(record.flags).toEqual([]);
    // The trial's mouse reports are a slice of the block's log, from the click on the start point on.
    expect(record.eventEnd - record.eventStart).toBe(20);
    expect(sim.core.log.t[record.eventStart]).toBe(moveStartT);

    // The target stays for a moment in its hit colour, then the task is over.
    expect(kinds(task)).toEqual(['hit']);
    expect(task.done).toBe(false);
    sim.run(TASKS.FEEDBACK_MS + 4);
    expect(task.done).toBe(true);
    expect(task.progress()).toEqual({ done: 1, total: 1 });
  });

  it('ends on a miss too, with the signed error along the movement', () => {
    const { task, sim } = rig([plan({ side: -1, distanceDeg: 11 })]);
    armAndWait(sim, task);
    const target = shown(task, 'target')!;
    expect(target.yawDeg).toBeCloseTo(-11, 10);
    sim.run(200);
    // Stops 1.1° short of the centre: outside the 0.575° radius.
    sim.move(-450, 0);
    sim.advance(60);
    sim.click();
    sim.advance(4);
    sim.frame();
    const record = task.records[0]!;
    expect(record.discarded).toBeNull();
    expect(record.shot!.hit).toBe(false);
    expect(record.shot!.error.alongDeg).toBeCloseTo(-1.1, 9);
    expect(record.shot!.error.totalDeg).toBeCloseTo(1.1, 9);
    expect(kinds(task)).toEqual(['miss']);
    expect(task.progress().done).toBe(1);
  });

  it('places the target from where the crosshair is when it appears, not from the start point', () => {
    const { task, sim } = rig([plan({ slopeDeg: 10, distanceDeg: 6 })]);
    sim.aimAt(shown(task, 'start')!);
    sim.click();
    // Drift a little during the wait: 5 counts right, 3 counts up.
    sim.advance(100);
    sim.move(5, -3);
    sim.frame();
    while (!shown(task, 'target')) {
      sim.advance(4);
      sim.frame();
    }
    const target = shown(task, 'target')!;
    const origin = { yawDeg: 5 * 0.022, pitchDeg: 3 * 0.022 };
    expect(Math.hypot(target.yawDeg - origin.yawDeg, target.pitchDeg - origin.pitchDeg)).toBeCloseTo(6, 10);
    expect(target.pitchDeg - origin.pitchDeg).toBeCloseTo(6 * Math.sin((10 * Math.PI) / 180), 10);
  });

  it('discards a trial whose movement began less than 100 ms after the target, and repeats it at the end', () => {
    const first = plan({ planIndex: 0 });
    const second = plan({ planIndex: 1, side: -1 });
    const { task, sim } = rig([first, second]);
    armAndWait(sim, task);
    // Moves 60 ms after the target appeared: a guess.
    sim.run(60);
    sim.aimAt(shown(task, 'target')!, 1);
    sim.advance(100);
    sim.click();
    sim.advance(4);
    sim.frame();
    expect(task.records[0]!.discarded).toBe('early-start');
    expect(task.records[0]!.reactionMs).toBe(60);
    expect(task.note).toContain('Erken hareket');
    expect(task.repeats).toBe(1);
    expect(task.progress()).toEqual({ done: 0, total: 2 });

    // The second trial, then the repeat of the first.
    for (const expected of [1, 0]) {
      armAndWait(sim, task);
      sim.run(200);
      sim.aimAt(shown(task, 'target')!);
      sim.advance(40);
      sim.click();
      sim.advance(4);
      sim.frame();
      const record = task.records[task.records.length - 1]!;
      expect(record.planIndex).toBe(expected);
      expect(record.discarded).toBeNull();
    }
    expect(task.records.map((r) => [r.planIndex, r.attempt])).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
    ]);
    expect(task.note).toBe('');
    sim.run(TASKS.FEEDBACK_MS + 4);
    expect(task.done).toBe(true);
    expect(task.progress()).toEqual({ done: 2, total: 2 });
  });

  it('treats a movement already under way when the target appears as an early start', () => {
    const { task, sim } = rig([plan()]);
    sim.aimAt(shown(task, 'start')!);
    sim.click();
    // Keeps moving through the wait and past the target's appearance.
    while (!shown(task, 'target')) {
      sim.advance(4);
      sim.move(3, 0);
      sim.frame();
    }
    for (let i = 0; i < 40; i++) {
      sim.advance(4);
      sim.move(3, 0);
      sim.frame();
    }
    sim.click();
    sim.advance(4);
    sim.frame();
    expect(task.records[0]!.discarded).toBe('early-start');
    expect(task.records[0]!.reactionMs).toBeLessThan(0);
  });

  it('does not take tremor during the wait for the start of the movement', () => {
    const { task, sim } = rig([plan()]);
    sim.aimAt(shown(task, 'start')!);
    sim.click();
    sim.advance(150);
    sim.move(1, 0);
    sim.frame();
    while (!shown(task, 'target')) {
      sim.advance(4);
      sim.frame();
    }
    sim.advance(30);
    sim.move(-1, 0); // one more stray count, after the target appeared
    sim.frame();
    sim.run(220);
    const startT = sim.now;
    sim.aimAt(shown(task, 'target')!);
    sim.advance(50);
    sim.click();
    sim.advance(4);
    sim.frame();
    const record = task.records[0]!;
    expect(record.discarded).toBeNull();
    expect(record.movementStartT).toBe(startT);
  });

  it('discards a shot without movement and a target left standing', () => {
    const { task, sim } = rig([plan({ planIndex: 0 }), plan({ planIndex: 1 })]);
    armAndWait(sim, task);
    sim.run(300);
    sim.click();
    sim.advance(4);
    sim.frame();
    expect(task.records[0]!.discarded).toBe('no-movement');
    expect(task.records[0]!.movementMs).toBeNull();

    armAndWait(sim, task);
    sim.run(TASKS.FLICK_TIMEOUT_MS - 4);
    expect(task.records).toHaveLength(1);
    sim.run(8);
    expect(task.records[1]!.discarded).toBe('timeout');
    expect(task.records[1]!.shot).toBeNull();
    expect(task.note).toContain('Süre doldu');
  });

  it('stops repeating discarded trials after the limit, so the task always ends', () => {
    const { task, sim } = rig([plan()]);
    for (let i = 0; i <= TASKS.MAX_REPEATS; i++) {
      armAndWait(sim, task);
      sim.run(300);
      sim.click();
      sim.advance(4);
      sim.frame();
    }
    expect(task.repeats).toBe(TASKS.MAX_REPEATS);
    expect(task.records).toHaveLength(TASKS.MAX_REPEATS + 1);
    expect(task.note).toContain('sayılmadı');
    sim.run(TASKS.FEEDBACK_MS + 4);
    expect(task.done).toBe(true);
    expect(task.progress()).toEqual({ done: 0, total: 1 });
  });

  it('flags a trial with a jump in the mouse data and keeps the data', () => {
    const { task, sim } = rig([plan({ distanceDeg: 30, conditionId: 'mid-large', diameterDeg: 2.29 })]);
    armAndWait(sim, task);
    sim.run(200);
    sim.move(4000, 0);
    sim.advance(4);
    sim.frame();
    sim.aimAt(shown(task, 'target')!);
    sim.advance(40);
    sim.click();
    sim.advance(4);
    sim.frame();
    const record = task.records[0]!;
    expect(record.flags).toEqual(['jump']);
    expect(record.discarded).toBeNull();
    expect(sim.core.log.dx[record.eventStart]).toBe(4000);
  });

  it('records the longest frame between the target and the shot', () => {
    const { task, sim } = rig([plan()]);
    armAndWait(sim, task);
    sim.run(200);
    sim.aimAt(shown(task, 'target')!);
    sim.advance(21);
    sim.frame();
    sim.advance(4);
    sim.click();
    sim.frame();
    expect(task.records[0]!.maxFrameMs).toBe(21);
  });

  it('accepts more trials after it has finished (a longer warm-up)', () => {
    const { task, sim } = rig([plan()]);
    armAndWait(sim, task);
    sim.run(200);
    sim.aimAt(shown(task, 'target')!);
    sim.advance(40);
    sim.click();
    sim.run(TASKS.FEEDBACK_MS + 8);
    expect(task.done).toBe(true);
    task.extend([plan({ planIndex: 1 })]);
    expect(task.done).toBe(false);
    expect(task.progress()).toEqual({ done: 1, total: 2 });
    expect(kinds(task)).toEqual(['start']);
  });
});

describe('flick trial with a hand that never rests', () => {
  /**
   * One trial at 0.45 sens: the hand trembles and drifts from the click on the start point on,
   * and reaches for the target `reactionMs` after it appeared. Reports come once per millisecond.
   */
  function restless(reactionMs: number, noise: Motion[]): FlickTask {
    const conversion = { sensitivity: 0.45, mYaw: 0.022 };
    const task = new FlickTask([plan({ distanceDeg: 7.92, diameterDeg: 2.29 })], { conversion, resolution: 'event' });
    const sim = new Sim(task, conversion);
    task.begin(sim.core);
    sim.frame();
    sim.aimAt(shown(task, 'start')!);
    sim.click();
    const armT = sim.now;
    const onsetT = armT + 400;
    // 7.92° is 800 counts at this sensitivity.
    const rows = record(armT, onsetT + reactionMs + 420, [...noise, reach(onsetT + reactionMs, 200, 800)]).rows;
    let next = 0;
    for (let t = armT + 1; t <= onsetT + reactionMs + 420; t++) {
      sim.now = t;
      while (next < rows.length && rows[next]![0] <= t) {
        const [stamp, dx, dy] = rows[next++]!;
        sim.move(dx, dy, 1, stamp);
      }
      if ((t - armT) % 4 === 0) sim.frame();
    }
    sim.click();
    sim.advance(4);
    sim.frame();
    return task;
  }

  const noise = [tremor(1.5, 9, 30), tremor(1.5, 11, 140, 90), drift(14, -9)];

  it('does not discard the trial: tremor while the target appears is no early start', () => {
    const record0 = restless(230, noise).records[0]!;
    expect(record0.discarded).toBeNull();
    expect(record0.shot!.hit).toBe(true);
    // The reach started 230 ms after the target; the launch is dated at the foot of its rise.
    expect(record0.reactionMs!).toBeGreaterThan(224);
    expect(record0.reactionMs!).toBeLessThan(250);
    expect(record0.launch!.noise).toBeGreaterThan(0);
    expect(record0.launch!.sinceArm).toBe(false);
    expect(record0.movementMs! + record0.reactionMs!).toBeCloseTo(record0.shot!.t - record0.onsetT, 9);
  });

  it('still discards a launch that came sooner than a reaction can', () => {
    const record0 = restless(60, noise).records[0]!;
    expect(record0.discarded).toBe('early-start');
    expect(record0.reactionMs!).toBeGreaterThan(50);
    expect(record0.reactionMs!).toBeLessThan(80);
  });
});

describe('flick shot and event order', () => {
  /** A shot whose last 30 counts of movement are delivered after the click although they are older. */
  function lateShot(resolution: ShotResolution): FlickTask {
    const { task, sim } = rig([plan({ distanceDeg: 8.8, diameterDeg: 0.57, conditionId: 'short-small' })], resolution);
    armAndWait(sim, task);
    sim.run(200);
    // 8.8° is 400 counts. 370 arrive before the click; the click is handled; then 30 older counts arrive.
    sim.move(370, 0);
    sim.advance(40);
    const clickT = sim.now;
    sim.advance(0.5);
    sim.click(clickT);
    sim.move(30, 0, 1, clickT - 1);
    sim.advance(4);
    sim.frame();
    return task;
  }

  it('resolved at event time, the shot misses the 30 counts and the trial is flagged', () => {
    const record = lateShot('event').records[0]!;
    expect(record.shot!.resolution).toBe('event');
    expect(record.shot!.lateEvents).toBe(1);
    expect(record.shot!.lateDx).toBe(30);
    expect(record.shot!.hit).toBe(false);
    expect(record.shot!.error.alongDeg).toBeCloseTo(-0.66, 9);
    expect(record.flags).toEqual(['event-order']);
  });

  it('resolved by timestamp, the same shot includes them and hits', () => {
    const record = lateShot('timestamp').records[0]!;
    expect(record.shot!.resolution).toBe('timestamp');
    expect(record.shot!.lateEvents).toBe(1);
    expect(record.shot!.hit).toBe(true);
    expect(record.shot!.error.alongDeg).toBeCloseTo(0, 9);
    expect(record.shot!.eventAim.yawDeg).toBeCloseTo(370 * 0.022, 9);
    expect(record.shot!.aim.yawDeg).toBeCloseTo(8.8, 9);
    expect(record.flags).toEqual([]);
  });

  it('waits for a frame that began after the click before judging it', () => {
    const { task, sim } = rig([plan()]);
    armAndWait(sim, task);
    sim.run(200);
    sim.aimAt(shown(task, 'target')!);
    sim.advance(40);
    const frameT = sim.now;
    // The click is handled 1 ms into the frame; that frame's own callback still carries the earlier frame time.
    sim.now = frameT + 1;
    sim.click();
    sim.now = frameT;
    sim.frame();
    expect(task.records).toHaveLength(0);
    sim.now = frameT + 4;
    sim.frame();
    expect(task.records).toHaveLength(1);
    expect(task.records[0]!.shot!.lagMs).toBe(0);
  });

  it('both ways agree when nothing arrived out of order', () => {
    const results = (['event', 'timestamp'] as const).map((resolution) => {
      const { task, sim } = rig([plan()], resolution);
      armAndWait(sim, task);
      sim.run(200);
      sim.move(380, 9, 4);
      sim.advance(40);
      sim.click();
      sim.advance(4);
      sim.frame();
      return task.records[0]!.shot!;
    });
    expect(results[0]!.aim).toEqual(results[1]!.aim);
    expect(results[0]!.hit).toBe(results[1]!.hit);
    expect(results[0]!.lateEvents + results[1]!.lateEvents).toBe(0);
  });
});
