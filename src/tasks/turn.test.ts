import { describe, expect, it } from 'vitest';
import { TASKS } from '../config';
import { Rng } from './rng';
import type { TargetModel } from './scene';
import type { TaskContext } from './shot';
import { Sim } from './testSim';
import { planTurns, TurnTask, type TurnPlan } from './turn';

const context: TaskContext = { conversion: { sensitivity: 2, mYaw: 0.022 }, resolution: 'event', gateCounts: 4 };

const plan = (over: Partial<TurnPlan> = {}): TurnPlan => ({ planIndex: 0, angleDeg: 135, side: 1, foreperiodMs: 500, ...over });

function rig(plans: TurnPlan[]): { task: TurnTask; sim: Sim } {
  const task = new TurnTask(plans, context);
  const sim = new Sim(task, context.conversion);
  task.begin(sim.core);
  sim.frame();
  return { task, sim };
}

const shown = (task: TurnTask, kind: string): TargetModel | undefined => task.scene().targets.find((t) => t.kind === kind);

function armAndWait(sim: Sim, task: TurnTask): void {
  sim.aimAt(shown(task, 'start')!);
  sim.click();
  while (!shown(task, 'target')) {
    sim.advance(4);
    sim.frame();
  }
}

describe('wide-turn plan', () => {
  it('has 90°, 135° and 180° once to the right and once to the left, in random order', () => {
    const plans = planTurns(new Rng(4));
    expect(plans).toHaveLength(6);
    expect(plans.map((p) => `${p.angleDeg}/${p.side}`).sort()).toEqual(['135/-1', '135/1', '180/-1', '180/1', '90/-1', '90/1']);
    expect(planTurns(new Rng(4))).toEqual(plans);
    const orders = new Set(Array.from({ length: 20 }, (_, seed) => planTurns(new Rng(seed)).map((p) => `${p.angleDeg}/${p.side}`).join(' ')));
    expect(orders.size).toBeGreaterThan(10);
    expect(TASKS.TURN_DIAMETER_DEG).toBe(4.59);
  });
});

describe('wide-turn trial', () => {
  it('shows the arrow and the target on the same frame, to the planned side', () => {
    const { task, sim } = rig([plan({ side: -1, angleDeg: 90 })]);
    expect(task.scene().arrow).toBe(0);
    sim.aimAt(shown(task, 'start')!);
    sim.click();
    sim.run(496);
    expect(task.scene().arrow).toBe(0);
    expect(shown(task, 'target')).toBeUndefined();
    sim.advance(4);
    sim.frame();
    expect(task.scene().arrow).toBe(-1);
    const target = shown(task, 'target')!;
    expect(target.yawDeg).toBeCloseTo(-90, 10);
    expect(target.pitchDeg).toBe(0);
    expect(target.diameterDeg).toBe(4.59);
  });

  it('measures from the start of the movement to the hit; a miss does not end the trial', () => {
    const { task, sim } = rig([plan()]);
    armAndWait(sim, task);
    sim.run(240);
    const startT = sim.now;
    // Turn 120° in 300 ms and shoot too early: a miss.
    for (let i = 0; i < 75; i++) {
      sim.move(36, 0, 4, sim.now + 3);
      sim.advance(4);
      sim.frame();
    }
    sim.click();
    sim.advance(4);
    sim.frame();
    expect(task.records).toHaveLength(0);
    expect(shown(task, 'target')).toBeDefined();
    // The arrow is gone once the target is well inside the picture.
    expect(task.scene().arrow).toBe(0);

    sim.aimAt(shown(task, 'target')!);
    sim.advance(80);
    const hitT = sim.now;
    sim.click();
    sim.advance(4);
    sim.frame();

    const record = task.records[0]!;
    expect(record.discarded).toBeNull();
    expect(record.misses).toBe(1);
    expect(record.shots.map((s) => s.hit)).toEqual([false, true]);
    expect(record.hitT).toBe(hitT);
    expect(record.movementStartT).toBe(startT);
    expect(record.turnMs).toBe(hitT - startT);
    expect(record.reactionMs).toBe(240);
    expect(record.shots[0]!.error.alongDeg).toBeCloseTo(120 * 0.99 - 135, 6);
  });

  it('keeps the arrow until the target is within 30° of the crosshair', () => {
    const { task, sim } = rig([plan({ angleDeg: 180, side: 1 })]);
    armAndWait(sim, task);
    expect(task.scene().arrow).toBe(1);
    sim.aimAt({ yawDeg: 149, pitchDeg: 0 });
    expect(task.scene().arrow).toBe(1);
    sim.aimAt({ yawDeg: 151, pitchDeg: 0 });
    expect(task.scene().arrow).toBe(0);
  });

  it('puts the next start point where the user is looking, so nobody has to turn back', () => {
    const { task, sim } = rig([plan({ planIndex: 0 }), plan({ planIndex: 1, side: -1, angleDeg: 90 })]);
    armAndWait(sim, task);
    sim.run(200);
    sim.aimAt(shown(task, 'target')!);
    sim.advance(60);
    sim.click();
    sim.advance(4);
    sim.frame();
    const start = shown(task, 'start')!;
    expect(start.yawDeg).toBeCloseTo(sim.core.aim.yawDeg, 10);
    expect(start.yawDeg).toBeCloseTo(135, 1);
    expect(start.pitchDeg).toBe(0);
    armAndWait(sim, task);
    expect(shown(task, 'target')!.yawDeg).toBeCloseTo(sim.core.aim.yawDeg - 90, 10);
    expect(task.scene().arrow).toBe(-1);
  });

  it('discards a guess and a turn that takes too long, and repeats them', () => {
    const { task, sim } = rig([plan()]);
    armAndWait(sim, task);
    sim.run(40);
    sim.aimAt(shown(task, 'target')!);
    sim.advance(200);
    sim.click();
    sim.advance(4);
    sim.frame();
    expect(task.records[0]!.discarded).toBe('early-start');
    expect(task.repeats).toBe(1);

    armAndWait(sim, task);
    sim.run(TASKS.TURN_TIMEOUT_MS + 8);
    expect(task.records[1]!.discarded).toBe('timeout');
    expect(task.records[1]!.hitT).toBeNull();
    expect(task.records[1]!.attempt).toBe(1);
    expect(task.repeats).toBe(2);
    expect(task.done).toBe(false);
  });
});
