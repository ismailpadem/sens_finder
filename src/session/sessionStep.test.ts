import { describe, expect, it } from 'vitest';
import type { HudModel } from '../calibration/steps';
import { SEARCH, TASKS } from '../config';
import { compositeScores } from '../scoring/scores';
import { planClosing } from '../search/protocol';
import { Rng, streamFor } from '../tasks/rng';
import { play, Sim, type PlayerOptions } from '../tasks/testSim';
import type { BlockResult, TrackKnot } from '../tasks/types';
import { liveScores, SessionStep, type SessionBlock, type SessionOptions, type SessionResult } from './sessionStep';

const HARDWARE = { dpi: 800, mYaw: 0.022 };
const S0 = 1.25;

interface Played {
  step: SessionStep;
  sim: Sim;
  kept: SessionBlock[];
  huds: HudModel[];
}

/** A session played by the simulated player, who is told the sensitivity of every block (the user's hand finds it out by itself). */
function playSession(options: Partial<SessionOptions> = {}, player: PlayerOptions = {}, prepare: (sim: Sim) => void = () => undefined): Played {
  const kept: SessionBlock[] = [];
  const huds: HudModel[] = [];
  const step = new SessionStep({ seed: 20261210, s0: S0, target: null, hardware: HARDWARE, resolution: 'event', onBlock: (block) => kept.push(block), ...options });
  const sim = new Sim(step, { sensitivity: S0, mYaw: HARDWARE.mYaw });
  prepare(sim);
  step.begin(sim.core);
  play(sim, step, {
    ...player,
    onFrame: (frame, hud) => {
      sim.follow({ sensitivity: step.sensitivity, mYaw: HARDWARE.mYaw });
      huds.push(hud);
      return player.onFrame?.(frame, hud);
    },
  });
  return { step, sim, kept, huds };
}

let whole: (Played & { result: SessionResult }) | null = null;
/** One complete first session, played once. */
function session(): Played & { result: SessionResult } {
  if (!whole) {
    const played = playSession();
    whole = { ...played, result: played.step.result()! };
  }
  return whole;
}

/** Speed and duration of every leg of the scored part of a round, sorted: the same set means equally hard. */
function legs(knots: readonly TrackKnot[]): string[] {
  const out: string[] = [];
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1]!;
    const b = knots[i]!;
    if (a.velocityDegPerS === b.velocityDegPerS && b.tMs > TASKS.TRACK_UNSCORED_MS + 1) out.push(`${Math.abs(a.velocityDegPerS).toFixed(4)}`);
  }
  return out.sort();
}

const flickSet = (block: BlockResult): string[] =>
  block.flick
    .filter((trial) => trial.attempt === 0)
    .map((trial) => `${trial.conditionId}:${trial.distanceDeg.toFixed(6)}:${Math.abs(trial.slopeDeg).toFixed(6)}`)
    .sort();

describe('a first session', () => {
  it('plays seven blocks: S0, a neighbour, S0, the other neighbour, two values chosen from those four blocks, and S0 again', () => {
    const { result, kept, step } = session();
    expect(step.complete).toBe(true);
    expect(result.status).toBe('completed');
    expect(result.blocks).toHaveLength(SEARCH.BLOCKS_PER_SESSION);
    expect(SEARCH.BLOCKS_PER_SESSION).toBe(7);
    expect(result.planned).toHaveLength(7);
    expect(result.planned[0]).toBe(S0);
    expect(result.planned[2]).toBe(S0);
    expect(result.planned[6]).toBe(S0);
    expect([result.planned[1]!, result.planned[3]!].sort()).toEqual([0.926, 1.688]);
    // No value twice, except S0.
    expect(new Set(result.planned).size).toBe(5);
    result.blocks.forEach((block, order) => {
      expect(block.order).toBe(order);
      expect(block.sensitivity).toBe(result.planned[order]);
      expect(block.result.sensitivity).toBe(result.planned[order]);
      expect(block.result.status).toBe('completed');
    });
    // Every block was handed over as soon as it had ended.
    expect(kept).toEqual(result.blocks);
  });

  it('chooses blocks 5 and 6 from the scores of the first four', () => {
    const { result } = session();
    const scores = compositeScores(result.blocks.slice(0, 4).map((block) => liveScores(block.result)));
    expect(scores.every((score) => score !== null)).toBe(true);
    // The same two values, whichever of them was played first.
    const expected = planClosing(S0, null, result.planned.slice(0, 4), scores, HARDWARE, new Rng(1));
    expect(result.planned.slice(4, 6).sort()).toEqual(expected.slice(0, 2).sort());
    expect(result.planned.slice(4)).toHaveLength(3);
    expect(new Set(result.planned.slice(4, 6)).size).toBe(2);
  });

  it('plays blocks 5 and 6 in an order that the seed decides', () => {
    const scores = [1.05, 1, 1.05, 0.95];
    const first = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      const step = new SessionStep({ seed, s0: S0, target: null, hardware: HARDWARE, resolution: 'event' });
      const opening = step.plan;
      expect(opening).toHaveLength(4);
      const closing = planClosing(S0, null, opening, scores, HARDWARE, streamFor(seed, 'session-order-closing'));
      expect(closing[2]).toBe(S0);
      first.add(closing[0]!);
    }
    expect(first.size).toBe(2);
  });

  it('checks the timestamps during the warm-up of the first block only', () => {
    const { result } = session();
    expect(result.blocks[0]!.result.timestampCheck?.pass).toBe(true);
    for (const block of result.blocks.slice(1)) expect(block.result.timestampCheck).toBeNull();
  });

  it('gives every block its own mouse reports, recorded at its own sensitivity', () => {
    const { result } = session();
    for (const { result: block } of result.blocks) {
      expect(block.events.t.length).toBeGreaterThan(1000);
      // The reports of a block begin after the block began: none is left over from the block before.
      expect(block.events.t[0]!).toBeGreaterThanOrEqual(block.startedT - 1);
      expect(block.warmup[0]!.eventStart).toBeLessThan(200);
      expect(block.input.mainEvents).toBeLessThan(40000);
      // Every shot of the simulated player lands, which it only does when the view turned at the block's sensitivity.
      expect(block.flick.filter((trial) => trial.shot?.hit).length).toBe(36);
    }
    const starts = result.blocks.map((block) => block.result.startedT);
    for (let i = 1; i < starts.length; i++) expect(starts[i]!).toBeGreaterThan(result.blocks[i - 1]!.result.endedT);
  });

  it('makes its blocks equally hard: the same flick targets and tracking legs, in another order and mirrored', () => {
    const { result } = session();
    const [first, ...others] = result.blocks.map((block) => block.result);
    for (const other of others) {
      expect(flickSet(other)).toEqual(flickSet(first!));
      for (let round = 0; round < TASKS.TRACK_ROUNDS; round++) {
        expect(legs(other.tracking[round]!.knots)).toEqual(legs(first!.tracking[round]!.knots));
      }
      // Not the same sequence again.
      expect(other.flick.map((trial) => trial.conditionId).join()).not.toBe(first!.flick.map((trial) => trial.conditionId).join());
      expect(other.seed).not.toBe(first!.seed);
    }
    const sides = result.blocks.map((block) => block.result.flick.map((trial) => trial.side).join(''));
    expect(new Set(sides).size).toBeGreaterThan(1);
    // Half of each condition goes right and half left in every block.
    for (const { result: block } of result.blocks) {
      for (const condition of TASKS.FLICK_CONDITIONS) {
        const own = block.flick.filter((trial) => trial.conditionId === condition.id && trial.attempt === 0);
        expect(own.filter((trial) => trial.side === 1)).toHaveLength(TASKS.FLICK_TRIALS_PER_CONDITION / 2);
      }
    }
  });

  it('is blind: the stage names the block and never the sensitivity', () => {
    const { result, huds } = session();
    const texts = new Set<string>();
    for (const hud of huds) for (const text of [hud.title, hud.progress, hud.hint, ...hud.lines]) texts.add(text);
    for (let order = 1; order <= 7; order++) {
      expect([...texts].some((text) => text.includes(`Blok ${order} / 7`))).toBe(true);
    }
    const all = [...texts].join('\n');
    for (const sens of result.planned) expect(all).not.toContain(String(sens));
    for (const word of ['sens', 'Sens', 'çarpan', 'hız ×', 'cm/360', '1.35', '1.16', '1.82']) expect(all).not.toContain(word);
    // While a trial runs there is one line at the edge; it carries the block number too.
    const edge = huds.filter((hud) => hud.layout === 'edge');
    expect(edge.length).toBeGreaterThan(1000);
    expect(edge.every((hud) => /^Blok [1-7] \/ 7/.test(hud.progress))).toBe(true);
    expect([...texts].some((text) => text.includes('Esc: oturumu bırak'))).toBe(true);
    expect(all).not.toContain('bloğu bırak');
  });
});

describe('the rest between two blocks', () => {
  /** Plays until the first rest begins. */
  function atRest(): Played {
    return playSession({}, { onFrame: (_frame, hud) => hud.title !== 'Mola' });
  }

  it('counts down 25 seconds and then opens the next block by itself', () => {
    const { step, sim, kept } = atRest();
    expect(kept).toHaveLength(1);
    expect(step.hud()).toMatchObject({ layout: 'center', title: 'Mola', progress: 'Blok 1 / 7 bitti' });
    expect(step.hud().lines[1]).toBe('Sıradaki blok 25 saniye sonra açılır.');
    expect(step.scene().targets).toHaveLength(0);
    sim.run(10000);
    expect(step.hud().lines[1]).toBe('Sıradaki blok 15 saniye sonra açılır.');
    sim.run(SEARCH.BREAK_MS - 10000 - 8);
    expect(step.hud().title).toBe('Mola');
    sim.run(16);
    // The warm-up card of the second block: it waits for a click, so the rest can be as long as the user likes.
    expect(step.hud()).toMatchObject({ layout: 'center', title: 'A. Isınma' });
    expect(step.hud().progress).toContain('Blok 2 / 7');
    sim.run(5000);
    expect(step.hud().title).toBe('A. Isınma');
  });

  it('can be skipped with a click, but not with the click that ended the last trial', () => {
    const { step, sim } = atRest();
    sim.run(200);
    sim.click();
    expect(step.hud().title).toBe('Mola');
    sim.run(TASKS.INTRO_MIN_MS);
    sim.click();
    sim.frame();
    expect(step.hud().title).toBe('A. Isınma');
    expect(step.sensitivity).not.toBe(S0);
  });

  it('turns the view at the next sensitivity from the first report of the next block', () => {
    const { step, sim } = atRest();
    sim.run(1000);
    sim.click();
    sim.frame();
    const next = step.sensitivity;
    expect(sim.core.log.length).toBe(0);
    expect(sim.core.aim.yawDeg).toBe(0);
    sim.move(100, 0);
    expect(sim.core.aim.yawDeg).toBeCloseTo(100 * next * 0.022, 12);
  });
});

describe('a session that is broken off', () => {
  it('keeps the finished blocks and the unfinished one as far as it got', () => {
    let rests = 0;
    let inSecond = false;
    const { step, sim, kept } = playSession(
      {},
      {
        onFrame: (_frame, hud) => {
          if (hud.title === 'Mola') rests = 1;
          if (rests === 1 && hud.title.startsWith('B')) inSecond = true;
          // Stop a few trials into the flick task of the second block.
          return !(inSecond && hud.progress.includes('· 5 / 36'));
        },
      },
    );
    const result = step.aborted(sim.core)!;
    expect(result.status).toBe('aborted');
    expect(result.blocks).toHaveLength(2);
    expect(result.blocks[0]!.result.status).toBe('completed');
    expect(result.blocks[1]!.result.status).toBe('aborted');
    expect(result.blocks[1]!.result.phase).toBe('flick');
    expect(result.blocks[1]!.result.flick.length).toBeGreaterThanOrEqual(4);
    expect(result.planned).toHaveLength(4);
    expect(kept).toEqual(result.blocks);
  });

  it('during a rest: the finished blocks only', () => {
    const { step, sim } = playSession({}, { onFrame: (_frame, hud) => hud.title !== 'Mola' });
    const result = step.aborted(sim.core)!;
    expect(result.status).toBe('aborted');
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]!.result.status).toBe('completed');
  });

  it('before the first trial: nothing', () => {
    const { step, sim } = playSession({}, { maxFrames: 100 });
    expect(step.aborted(sim.core)).toBeNull();
    expect(step.result()).toBeNull();
  });

  it('ends at once when the timestamp check of the first block does not pass', () => {
    const { step, kept } = playSession({}, {}, (sim) => {
      sim.stamps = 'stacked';
    });
    expect(step.complete).toBe(true);
    const result = step.result()!;
    expect(result.status).toBe('timestamp-failed');
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]!.result.status).toBe('timestamp-failed');
    expect(result.blocks[0]!.result.flick).toHaveLength(0);
    expect(kept).toHaveLength(1);
  });
});

describe('a later session', () => {
  it('tests S0 and the neighbours of T, then T and the middle between T and its better neighbour', () => {
    const { step, sim } = playSession({ target: 1.6, seed: 77 });
    const result = step.result()!;
    expect(result.status).toBe('completed');
    expect(result.target).toBe(1.6);
    expect(result.planned[0]).toBe(S0);
    expect([result.planned[1]!, result.planned[3]!].sort()).toEqual([1.185, 2.16]);
    expect(result.planned[2]).toBe(S0);
    // T and the middle, in either order.
    const closing = result.planned.slice(4, 6);
    expect(closing).toContain(1.6);
    const middle = closing.find((v) => v !== 1.6);
    expect([Math.sqrt(1.6 * 2.16), Math.sqrt(1.6 * 1.185)].map((v) => Math.round(v * 1000) / 1000)).toContain(middle);
    expect(result.planned[6]).toBe(S0);
    expect(result.planned).toHaveLength(7);
    expect(sim.core.aim.yawDeg).toBeDefined();
  });

  it('opens in the reverse order of the last session of the profile', () => {
    const plan = (after: 'down' | 'up' | null): number[] => new SessionStep({ seed: 5, s0: S0, target: null, after, hardware: HARDWARE, resolution: 'event' }).plan;
    expect(plan('down')).toEqual([S0, 1.688, S0, 0.926]);
    expect(plan('up')).toEqual([S0, 0.926, S0, 1.688]);
    expect(plan(null)).toEqual(new SessionStep({ seed: 5, s0: S0, target: null, hardware: HARDWARE, resolution: 'event' }).plan);
  });

  it('is fixed by its seed', () => {
    const a = new SessionStep({ seed: 5, s0: S0, target: null, hardware: HARDWARE, resolution: 'event' });
    const b = new SessionStep({ seed: 5, s0: S0, target: null, hardware: HARDWARE, resolution: 'event' });
    const orders = new Set<number>();
    for (let seed = 0; seed < 30; seed++) {
      const step = new SessionStep({ seed, s0: S0, target: null, hardware: HARDWARE, resolution: 'event' });
      const sim = new Sim(step, { sensitivity: S0, mYaw: 0.022 });
      step.begin(sim.core);
      play(sim, step, { onFrame: (_frame, hud) => hud.title !== 'Mola', maxFrames: 60000 });
      sim.run(1000);
      sim.click();
      orders.add(step.sensitivity);
      if (orders.size === 2) break;
    }
    // The two neighbours come in either order.
    expect([...orders].sort()).toEqual([0.926, 1.688]);
    expect(a.sensitivity).toBe(b.sensitivity);
  });
});
