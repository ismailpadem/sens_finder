import { describe, expect, it } from 'vitest';
import { TASKS } from '../config';
import { EventLog } from '../input/inputCore';
import { BlockStep, packEvents, planSessionTasks } from './block';
import { buildBlockReport } from './report';
import { blockValidity, PLANNED, summarizeBlock } from './summary';
import { play, playBlock, Sim } from './testSim';

describe('block', () => {
  it('runs warm-up, flick, tracking and wide turn in order, with a card before each', () => {
    const seen: string[] = [];
    const { step, sim } = playBlock({
      onFrame: (_frame, hud) => {
        const label = `${hud.layout}: ${hud.title}`;
        if (seen[seen.length - 1] !== label) seen.push(label);
      },
    });
    expect(seen).toEqual([
      'center: A. Isınma',
      'edge: A · Isınma',
      'center: B. Flick',
      'edge: B · Flick',
      'center: C. Takip',
      'edge: C · Takip 1 / 3',
      'center: C. Takip',
      'edge: C · Takip 2 / 3',
      'center: C. Takip',
      'edge: C · Takip 3 / 3',
      'center: D. Geniş dönüş',
      'edge: D · Geniş dönüş',
    ]);
    expect(step.complete).toBe(true);

    const result = step.result(sim.core)!;
    expect(result.status).toBe('completed');
    expect(result.phase).toBe('done');
    expect(result.warmup).toHaveLength(TASKS.WARMUP_TRIALS);
    expect(result.flick.filter((t) => t.discarded === null)).toHaveLength(36);
    expect(result.tracking.map((r) => r.round)).toEqual([0, 1, 2]);
    expect(result.turns.filter((t) => t.discarded === null)).toHaveLength(6);
    expect(result.timestampCheck?.pass).toBe(true);
    expect(result.warmupExtensions).toBe(0);
    expect(result.sensitivity).toBe(1);
    expect(result.shotResolution).toBe('event');
    // About two and a half minutes, as the spec says.
    const minutes = (result.endedT - result.startedT) / 60000;
    expect(minutes).toBeGreaterThan(1.2);
    expect(minutes).toBeLessThan(3.5);
  });

  it('writes nothing in the middle of the screen while anything is on the stage', () => {
    const step = new BlockStep({ seed: 7, conversion: { sensitivity: 1, mYaw: 0.022 }, resolution: 'event', checkTimestamps: true });
    const sim = new Sim(step);
    let checked = 0;
    play(sim, step, {
      onFrame: (_frame, hud) => {
        const scene = step.scene();
        if (scene.targets.length > 0 || scene.arrow !== 0) {
          expect(hud.layout).toBe('edge');
          checked++;
        }
        // The instruction of the flick task is on its card, before the trials.
        if (hud.layout === 'center' && hud.title === 'B. Flick') expect(hud.lines).toContain('Olabildiğince hızlı ol ama ıskalama.');
      },
    });
    expect(checked).toBeGreaterThan(10000);
  });

  it('shows the instruction card for a moment before a click can start the task', () => {
    const step = new BlockStep({ seed: 7, conversion: { sensitivity: 1, mYaw: 0.022 }, resolution: 'event', checkTimestamps: true });
    const sim = new Sim(step);
    sim.frame();
    const epoch = step.hudEpoch;
    sim.advance(TASKS.INTRO_MIN_MS - 100);
    sim.click();
    sim.frame();
    expect(step.hud().layout).toBe('center');
    sim.advance(200);
    sim.click();
    sim.frame();
    expect(step.hud().layout).toBe('edge');
    expect(step.hud().title).toBe('A · Isınma');
    expect(step.hud().progress).toBe('1 / 10');
    // The stage text must change at once when a card goes.
    expect(step.hudEpoch).toBeGreaterThan(epoch);
    expect(step.scene().targets.map((t) => t.kind)).toEqual(['start']);
  });

  it('keeps every mouse report of the block, in order', () => {
    const { step, sim } = playBlock();
    const result = step.result(sim.core)!;
    const { events } = result;
    expect(events.t).toHaveLength(sim.core.log.length);
    expect(events.dx).toBeInstanceOf(Int16Array);
    let sumDx = 0;
    for (let i = 0; i < events.dx.length; i++) sumDx += events.dx[i]!;
    // The whole turning of the block is in the stored counts.
    expect(sumDx * 0.022).toBeCloseTo(sim.core.aim.yawDeg, 6);
    expect(result.input.mainEvents).toBe(sim.core.counters.mainEvents);
    expect(result.input.mismatches).toBe(0);
    for (const trial of [...result.warmup, ...result.flick, ...result.turns, ...result.tracking]) {
      expect(trial.eventStart).toBeLessThan(trial.eventEnd);
      expect(trial.eventEnd).toBeLessThanOrEqual(events.t.length);
    }
    // A flick trial can be replayed from its slice of the log: the counts between the target and the shot give the shot.
    const trial = result.flick[5]!;
    let yaw = trial.origin.yawDeg;
    for (let i = trial.eventStart; i < trial.eventEnd; i++) {
      if (events.t[i]! > trial.onsetT && events.t[i]! <= trial.shot!.t) yaw += events.dx[i]! * 0.022;
    }
    expect(yaw).toBeCloseTo(trial.shot!.aim.yawDeg, 9);
  });

  it('is fixed by its seed', () => {
    const plan = (seed: number): string[] => {
      const { step, sim } = playBlock({}, { seed });
      const result = step.result(sim.core)!;
      return [
        ...result.flick.map((t) => `${t.conditionId}/${t.side}/${t.distanceDeg.toFixed(4)}/${t.foreperiodMs.toFixed(2)}`),
        ...result.turns.map((t) => `${t.angleDeg}/${t.side}`),
        ...result.tracking.map((r) => r.knots.length + ':' + r.knots[1]!.velocityDegPerS.toFixed(4)),
      ];
    };
    expect(plan(1234)).toEqual(plan(1234));
    expect(plan(1234)).not.toEqual(plan(1235));
  });

  it('measures what the simulated player did', () => {
    const { step, sim } = playBlock({ reactionMs: 180 });
    const result = step.result(sim.core)!;
    const summary = summarizeBlock(result);
    expect(summary.flick.trials).toBe(36);
    expect(summary.flick.hits).toBe(36);
    expect(summary.flick.hitRate).toBe(1);
    expect(summary.flick.conditions.map((c) => c.trials)).toEqual([6, 6, 6, 6, 6, 6]);
    // The player waits 180 ms, measured in 4 ms frames.
    expect(summary.flick.medianReactionMs!).toBeGreaterThanOrEqual(176);
    expect(summary.flick.medianReactionMs!).toBeLessThanOrEqual(184);
    // Further targets take longer at the player's constant speed.
    const byCondition = Object.fromEntries(summary.flick.conditions.map((c) => [c.conditionId, c.medianMovementMs!]));
    expect(byCondition['mid-medium']!).toBeGreaterThan(byCondition['short-medium']!);
    expect(byCondition['short-medium']!).toBeGreaterThan(byCondition['micro-medium']!);
    // It follows the tracking target one frame behind.
    expect(summary.tracking.meanErrorDeg!).toBeLessThan(0.15);
    expect(summary.tracking.onTargetFraction).toBe(1);
    expect(summary.turns.trials).toBe(6);
    expect(summary.turns.misses).toBe(0);
    expect(summary.turns.byAngle.map((a) => a.trials)).toEqual([2, 2, 2]);
    expect(summary.turns.byAngle[2]!.medianTurnMs!).toBeGreaterThan(summary.turns.byAngle[0]!.medianTurnMs!);
    expect(PLANNED).toEqual({ flick: 36, tracking: 3, turns: 6 });
  });
});

describe('the tasks of a session', () => {
  const flickOf = (seed: number, tasks = planSessionTasks(99)): string[] => {
    const { step, sim } = playBlock({}, { seed, tasks });
    return step.result(sim.core)!.flick.map((t) => `${t.conditionId}/${t.distanceDeg.toFixed(6)}/${Math.abs(t.slopeDeg).toFixed(6)}`);
  };

  it('are fixed by the session seed', () => {
    const tasks = planSessionTasks(99);
    expect(planSessionTasks(99)).toEqual(tasks);
    expect(planSessionTasks(100).flick).not.toEqual(tasks.flick);
    expect(planSessionTasks(100).track).not.toEqual(tasks.track);
    expect(tasks.flick).toHaveLength(36);
    expect(tasks.track).toHaveLength(TASKS.TRACK_ROUNDS);
  });

  it('give two blocks the same flick targets in another order; a block that stands alone draws its own', () => {
    const a = flickOf(1);
    const b = flickOf(2);
    expect(a).not.toEqual(b);
    expect(a.slice().sort()).toEqual(b.slice().sort());
    const { step, sim } = playBlock({}, { seed: 1 });
    const alone = step.result(sim.core)!.flick.map((t) => `${t.conditionId}/${t.distanceDeg.toFixed(6)}/${Math.abs(t.slopeDeg).toFixed(6)}`);
    expect(alone.slice().sort()).not.toEqual(a.slice().sort());
  });
});

describe('timestamp check during the warm-up', () => {
  it('lets the scored trials start when timestamps are distinct and fresh', () => {
    const { step, sim } = playBlock();
    const verdict = step.result(sim.core)!.timestampCheck!;
    expect(verdict.sufficient).toBe(true);
    expect(verdict.distinct.stackedFraction).toBe(0);
    expect(verdict.pass).toBe(true);
  });

  it('ends the block before any scored trial when timestamps are stacked', () => {
    const { step, sim } = playBlock({}, {}, (s) => {
      s.stamps = 'stacked';
    });
    expect(step.complete).toBe(true);
    const result = step.result(sim.core)!;
    expect(result.status).toBe('timestamp-failed');
    expect(result.phase).toBe('warmup');
    expect(result.flick).toHaveLength(0);
    expect(result.tracking).toHaveLength(0);
    expect(result.timestampCheck!.distinct.pass).toBe(false);
    expect(blockValidity(result)).toEqual({ suspect: true, reasons: ['timestamp-check'], canGoFaster: false });
  });

  it('extends the warm-up when there is too little movement to judge, and does not go on without a verdict', () => {
    // A player that jumps to every target with a single mouse event.
    const { step, sim } = playBlock({ speed: 1e9 });
    const result = step.result(sim.core)!;
    expect(result.warmupExtensions).toBe(TASKS.WARMUP_MAX_EXTENSIONS);
    expect(result.warmup).toHaveLength(TASKS.WARMUP_TRIALS + TASKS.WARMUP_MAX_EXTENSIONS * TASKS.WARMUP_EXTENSION_TRIALS);
    expect(result.timestampCheck!.sufficient).toBe(false);
    expect(result.status).toBe('timestamp-failed');
    expect(result.flick).toHaveLength(0);
    // The added trials continue the numbering.
    expect(result.warmup.map((t) => t.planIndex)).toEqual(Array.from({ length: 30 }, (_, i) => i));
  });

  it('is skipped for a block that is not the first of its session', () => {
    const { step, sim } = playBlock({ speed: 1e9 }, { checkTimestamps: false });
    const result = step.result(sim.core)!;
    expect(result.timestampCheck).toBeNull();
    expect(result.status).toBe('completed');
    expect(result.warmup).toHaveLength(TASKS.WARMUP_TRIALS);
  });
});

describe('block validity', () => {
  it('is valid, with a hint to go faster, when every shot hits', () => {
    const { step, sim } = playBlock();
    expect(blockValidity(step.result(sim.core)!)).toEqual({ suspect: false, reasons: [], canGoFaster: true });
  });

  it('marks a hit rate below 60% as suspicious', () => {
    const half = playBlock({ missEvery: 2 });
    const result = half.step.result(half.sim.core)!;
    const summary = summarizeBlock(result);
    expect(summary.flick.hitRate!).toBeLessThan(TASKS.MIN_HIT_RATE);
    expect(blockValidity(result).reasons).toEqual(['low-hit-rate']);
    // Two misses in three is still above the limit: valid, without the hint.
    const better = playBlock({ missEvery: 4 });
    expect(blockValidity(better.step.result(better.sim.core)!)).toEqual({ suspect: false, reasons: [], canGoFaster: false });
  });

  it('marks a block with more than 2% late frames as suspicious and flags the trials they fell in', () => {
    const { step, sim } = playBlock({ frameMs: (frame) => (frame % 25 === 0 ? 9 : 4) });
    const result = step.result(sim.core)!;
    expect(result.frames!.lateFraction).toBeGreaterThan(0.02);
    expect(blockValidity(result).reasons).toEqual(['late-frames']);
    expect(result.flick.some((t) => t.flags.includes('late-frame'))).toBe(true);
    expect(result.tracking.every((r) => r.flags.includes('late-frame'))).toBe(true);
    // A single slow frame, in the middle of the second tracking round, does not; only that round is flagged.
    let slowNext = false;
    let used = false;
    const one = playBlock({
      frameMs: () => {
        if (!slowNext) return 4;
        slowNext = false;
        return 30;
      },
      onFrame: (_frame, hud) => {
        if (used || hud.title !== 'C · Takip 2 / 3' || hud.progress !== '5 s') return;
        used = true;
        slowNext = true;
      },
    });
    const single = one.step.result(one.sim.core)!;
    expect(single.frames!.lateFrames).toBe(1);
    expect(single.frames!.maxMs).toBe(30);
    expect(blockValidity(single).suspect).toBe(false);
    expect(single.tracking.map((r) => r.flags)).toEqual([[], ['late-frame'], []]);
    expect(single.tracking[1]!.maxFrameMs).toBe(30);
    expect([...single.flick, ...single.turns].filter((t) => t.flags.includes('late-frame'))).toHaveLength(0);
  });

  it('keeps what was recorded when the lock is lost, marked as aborted', () => {
    const { step, sim } = playBlock({ onFrame: (_frame, hud) => !(hud.title === 'B · Flick' && hud.progress === '9 / 36') });
    expect(step.complete).toBe(false);
    expect(step.result(sim.core)!.phase).toBe('flick');
    const partial = step.aborted(sim.core)!;
    expect(partial.status).toBe('aborted');
    expect(partial.phase).toBe('flick');
    expect(partial.warmup).toHaveLength(10);
    expect(partial.flick).toHaveLength(8);
    expect(partial.turns).toHaveLength(0);
    expect(partial.events.t).toHaveLength(sim.core.log.length);
    expect(blockValidity(partial).reasons).toEqual(['lock-lost']);
  });

  it('keeps nothing when the block is left before the first trial', () => {
    const step = new BlockStep({ seed: 1, conversion: { sensitivity: 1, mYaw: 0.022 }, resolution: 'event', checkTimestamps: true });
    const sim = new Sim(step);
    sim.run(400);
    expect(step.aborted(sim.core)).toBeNull();
  });
});

describe('stored events', () => {
  it('packs whole counts into 16-bit integers and anything else as delivered', () => {
    const whole = new EventLog();
    whole.push(1.5, 3, -4);
    whole.push(2.5, -3000, 12);
    const packed = packEvents(whole);
    expect(packed.t).toEqual(Float64Array.from([1.5, 2.5]));
    expect(packed.dx).toEqual(Int16Array.from([3, -3000]));
    expect(packed.dy).toEqual(Int16Array.from([-4, 12]));

    const odd = new EventLog();
    odd.push(1, 0.5, 0);
    odd.push(2, 40000, 0);
    const kept = packEvents(odd);
    expect(kept.dx).toEqual(Float64Array.from([0.5, 40000]));
    expect(kept.dy).toBeInstanceOf(Float64Array);
  });
});

describe('block report', () => {
  it('is plain JSON with one row per trial and without the bulk data', () => {
    const { step, sim } = playBlock();
    const { events, ...result } = step.result(sim.core)!;
    const record = {
      ...result,
      id: 'b1',
      profileId: 'p1',
      format: 1,
      kind: 'practice' as const,
      sessionId: null,
      startedAt: '2026-12-09T10:00:00.000Z',
      endedAt: '2026-12-09T10:02:30.000Z',
      declaredDpi: 1600,
      view: { aspectMode: '4:3-stretched' as const, internalResolution: [1280, 960] as [number, number], screenWidth: 1920, screenHeight: 1080, devicePixelRatio: 1 },
      tasks: TASKS,
      validity: blockValidity(result),
      eventCount: events.t.length,
    };
    const text = JSON.stringify(buildBlockReport(record, '2026-12-09T10:03:00.000Z'));
    const report = JSON.parse(text) as Record<string, any>;
    expect(report.reportKind).toBe('block');
    expect(report.block.sensitivity).toBe(1);
    expect(report.flick).toHaveLength(36);
    expect(report.flick[0].shot.hit).toBe(true);
    expect(report.tracking[0].frames).toBeGreaterThan(2900);
    expect(report.turns).toHaveLength(6);
    expect(report.summary.flick.hitRate).toBe(1);
    expect(report.validity.suspect).toBe(false);
    // Small enough to paste: the mouse reports and the per-frame samples stay in the browser.
    expect(text.length).toBeLessThan(40000);
    expect(report.block.eventCount).toBe(events.t.length);
  });
});
