/**
 * Blocks in IndexedDB (spec sections 12 and 15). A block is stored with its raw data: every
 * trial and every timestamped mouse report, so scores can be recomputed later. Blocks belong
 * to a profile and are never removed on their own; only deleting the profile removes them.
 */
import { TASKS } from '../config';
import type { AspectMode } from '../core/aspect';
import { blockValidity, type BlockValidity } from '../tasks/summary';
import type { BlockResult, StoredEvents } from '../tasks/types';
import { BLOCKS_BY_PROFILE, STORES } from './db';

/**
 * Version of the stored shape.
 * 1: movement start by rule 1 (`moveGateCounts`). 2: by the launch (`movementStartRule`, `launch` per trial), and `test`.
 * 3: blocks of a session (`kind: 'session'`, `sessionId`, `sessionOrder`).
 */
export const BLOCK_FORMAT = 3;

/** The picture the block was played on. */
export interface BlockView {
  aspectMode: AspectMode;
  internalResolution: [number, number] | null;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  /** '#rrggbb' of the crosshair and of the test targets, which follow it (blocks of format 2 on). */
  crosshairColor?: string;
  targetColor?: string;
}

export interface BlockRecord extends Omit<BlockResult, 'events'> {
  id: string;
  profileId: string;
  format: number;
  /** 'practice': a single block at one sensitivity, outside any session. 'session': one of the blocks of a search session. */
  kind: 'practice' | 'session';
  sessionId: string | null;
  /** Position in its session, from 0; absent for a practice block. */
  sessionOrder?: number;
  /** Wall-clock times; the times inside the trials are on the browser's own time line. */
  startedAt: string;
  endedAt: string;
  /** cm/360 is computed from this (spec section 6). */
  declaredDpi: number;
  view: BlockView;
  /** The task constants the block was run with, so later changes to them stay traceable. */
  tasks: Readonly<Record<string, unknown>>;
  validity: BlockValidity;
  /** Number of mouse reports stored for this block. */
  eventCount: number;
  /**
   * True for a block recorded on a page opened with ?test-hooks, where a script may have played.
   * Such a block is never listed among the results of a normally opened page.
   */
  test?: boolean;
}

export interface BlockMeta {
  id: string;
  profileId: string;
  startedAt: string;
  endedAt: string;
  declaredDpi: number;
  view: BlockView;
  test: boolean;
  /** The session the block was played in; left out for a practice block. */
  session?: { id: string; order: number };
}

/** Splits what a block produced into the record and its mouse reports, which are stored apart. */
export function makeBlockRecord(result: BlockResult, meta: BlockMeta): { record: BlockRecord; events: StoredEvents } {
  const { events, ...rest } = result;
  const { session, ...own } = meta;
  return {
    record: {
      ...rest,
      ...own,
      format: BLOCK_FORMAT,
      kind: session ? 'session' : 'practice',
      sessionId: session?.id ?? null,
      ...(session ? { sessionOrder: session.order } : {}),
      tasks: TASKS,
      validity: blockValidity(result),
      eventCount: events.t.length,
    },
    events,
  };
}

function settled(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('write aborted'));
  });
}

function requested<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('read failed'));
  });
}

export class BlockStore {
  constructor(private readonly db: IDBDatabase) {}

  /** The record and its mouse reports are written together or not at all. */
  save(record: BlockRecord, events: StoredEvents): Promise<void> {
    const tx = this.db.transaction([STORES.blocks, STORES.blockEvents], 'readwrite');
    const done = settled(tx);
    tx.objectStore(STORES.blocks).put(record);
    tx.objectStore(STORES.blockEvents).put(events, record.id);
    return done;
  }

  /**
   * Newest first.
   * @param includeTest also the blocks recorded on a test page; only a test page asks for them
   */
  async listForProfile(profileId: string, includeTest = false): Promise<BlockRecord[]> {
    const index = this.db.transaction(STORES.blocks, 'readonly').objectStore(STORES.blocks).index(BLOCKS_BY_PROFILE);
    const all = await requested(index.getAll(profileId) as IDBRequest<BlockRecord[]>);
    return all
      .filter((block) => includeTest || block.test !== true)
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));
  }

  events(id: string): Promise<StoredEvents | undefined> {
    const store = this.db.transaction(STORES.blockEvents, 'readonly').objectStore(STORES.blockEvents);
    return requested(store.get(id) as IDBRequest<StoredEvents | undefined>);
  }

  /** Only for when the profile itself is deleted. */
  async removeForProfile(profileId: string): Promise<void> {
    const tx = this.db.transaction([STORES.blocks, STORES.blockEvents], 'readwrite');
    const done = settled(tx);
    const blocks = tx.objectStore(STORES.blocks);
    const events = tx.objectStore(STORES.blockEvents);
    const keys = blocks.index(BLOCKS_BY_PROFILE).getAllKeys(profileId);
    keys.onsuccess = () => {
      for (const key of keys.result) {
        blocks.delete(key);
        events.delete(key);
      }
    };
    return done;
  }
}
