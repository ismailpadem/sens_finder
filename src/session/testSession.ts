/**
 * For the unit tests only: a session played by the simulated player and turned into the
 * records the session screen stores.
 */
import { makeBlockRecord, type BlockRecord, type BlockView } from '../storage/blocks';
import { makeSessionRecord, type SessionRecord } from '../storage/sessions';
import { play, Sim, type PlayerOptions } from '../tasks/testSim';
import type { StoredEvents } from '../tasks/types';
import { SessionStep, type SessionOptions, type SessionResult } from './sessionStep';

export const TEST_HARDWARE = { dpi: 800, mYaw: 0.022 };
export const TEST_S0 = 1.25;

const VIEW: BlockView = { aspectMode: '4:3-stretched', internalResolution: [1280, 960], screenWidth: 1920, screenHeight: 1080, devicePixelRatio: 1 };

export interface StoredSession {
  session: SessionRecord;
  /** In the order they were played. */
  blocks: BlockRecord[];
  events: Map<string, StoredEvents>;
  result: SessionResult;
}

/**
 * @param id        also the prefix of the block ids: `${id}-b0`, `${id}-b1`, …
 * @param startedAt wall-clock time of the session's start; the blocks follow it as they were played
 * @param player    `onFrame` returning false breaks the session off there
 */
export function playStoredSession(
  id: string,
  startedAt: string,
  options: Partial<SessionOptions> = {},
  player: PlayerOptions = {},
  test = false,
): StoredSession {
  const step = new SessionStep({ seed: 20261210, s0: TEST_S0, target: null, hardware: TEST_HARDWARE, resolution: 'event', ...options });
  const sim = new Sim(step, { sensitivity: step.sensitivity, mYaw: TEST_HARDWARE.mYaw });
  step.begin(sim.core);
  play(sim, step, {
    ...player,
    onFrame: (frame, hud) => {
      // The simulated player is told the sensitivity of every block; a hand finds it out by itself.
      sim.follow({ sensitivity: step.sensitivity, mYaw: TEST_HARDWARE.mYaw });
      return player.onFrame?.(frame, hud);
    },
  });
  const result = step.complete ? step.result() : step.aborted(sim.core);
  if (!result) throw new Error('the session left no record');

  const origin = Date.parse(startedAt) - result.blocks[0]!.result.startedT;
  const at = (t: number): string => new Date(origin + t).toISOString();
  const events = new Map<string, StoredEvents>();
  const blocks = result.blocks.map((block) => {
    const made = makeBlockRecord(block.result, {
      id: `${id}-b${block.order}`,
      profileId: 'p1',
      startedAt: at(block.result.startedT),
      endedAt: at(block.result.endedT),
      declaredDpi: TEST_HARDWARE.dpi,
      view: VIEW,
      test,
      session: { id, order: block.order },
    });
    events.set(made.record.id, made.events);
    return made.record;
  });
  const session = makeSessionRecord(
    { id, profileId: 'p1', startedAt, endedAt: blocks[blocks.length - 1]!.endedAt, declaredDpi: TEST_HARDWARE.dpi, mYaw: TEST_HARDWARE.mYaw, test },
    result,
    blocks.map((block) => block.id),
  );
  return { session, blocks, events, result };
}
