/**
 * Sessions of the sensitivity search in IndexedDB (spec section 13). A session record says
 * what was planned and which blocks were played; the blocks themselves, with their raw data,
 * are in the blocks store. Scores and estimates are not stored: they are computed from the blocks.
 *
 * Sessions belong to a profile and go with it when the profile is deleted.
 */
import { SCORING, SEARCH } from '../config';
import type { Weights } from '../search/estimate';
import type { SessionStatus } from '../session/sessionStep';
import type { StoredEvents } from '../tasks/types';
import type { BlockRecord } from './blocks';
import { BLOCKS_BY_PROFILE, SESSIONS_BY_PROFILE, STORES } from './db';

export const SESSION_FORMAT = 1;

export interface SessionRecord {
  id: string;
  profileId: string;
  format: number;
  /** Wall-clock times of the first block's start and of the last block's end. */
  startedAt: string;
  endedAt: string;
  /**
   * 'aborted' also while the session is still being played: the record is written after every
   * block, so that a session cut short by anything at all keeps its finished blocks.
   */
  status: SessionStatus;
  seed: number;
  /** The sensitivity in use when the session was played: its first and last block. */
  s0: number;
  /** T the session was planned around; null for a first session. */
  target: number | null;
  /** Sensitivities in the order of the blocks, as far as they were decided. */
  planned: number[];
  /** The stored blocks in the order they were played. */
  blockIds: string[];
  declaredDpi: number;
  mYaw: number;
  /** The constants the session was planned with, so later changes to them stay traceable. */
  search: Readonly<Record<string, unknown>>;
  scoring: Readonly<Record<string, unknown>>;
  /** True for a session recorded on a page opened with ?test-hooks; never part of a result of a normally opened page. */
  test: boolean;
  /** The weights of the composite the session was planned with; absent in sessions recorded before they could be set (the defaults then). */
  weights?: Weights;
  /** True for a session left out of the calculation on the history screen (spec section 14). Its record and blocks stay. */
  excluded?: boolean;
  /** When the session was read from an export file instead of being played on this page. */
  importedAt?: string;
}

/**
 * How many blocks a session was planned with: the number among the constants stored with it.
 * Six until 10 December 2026, seven since.
 */
export function plannedBlocks(session: Pick<SessionRecord, 'search'>): number {
  const stored = session.search?.['BLOCKS_PER_SESSION'];
  return typeof stored === 'number' && Number.isInteger(stored) && stored > 0 ? stored : SEARCH.LEGACY_BLOCKS_PER_SESSION;
}

/**
 * Where a session played the two neighbours of its opening, positions from 0: its own copy of
 * SEARCH.NEIGHBOUR_ORDERS, or the second and third block for a session recorded before 16 December 2026.
 */
export function neighbourOrders(session: Pick<SessionRecord, 'search'>): readonly [number, number] {
  const stored = session.search?.['NEIGHBOUR_ORDERS'];
  if (Array.isArray(stored) && stored.length === 2 && stored.every((order) => Number.isInteger(order) && order > 0)) return [stored[0] as number, stored[1] as number];
  return [SEARCH.LEGACY_NEIGHBOUR_ORDERS[0], SEARCH.LEGACY_NEIGHBOUR_ORDERS[1]];
}

export type SessionMeta = Pick<SessionRecord, 'id' | 'profileId' | 'startedAt' | 'endedAt' | 'declaredDpi' | 'mYaw' | 'test'>;

export function makeSessionRecord(
  meta: SessionMeta,
  session: Pick<SessionRecord, 'status' | 'seed' | 's0' | 'target' | 'planned'> & { weights?: Weights },
  blockIds: readonly string[],
): SessionRecord {
  return {
    ...meta,
    format: SESSION_FORMAT,
    status: session.status,
    seed: session.seed,
    s0: session.s0,
    target: session.target,
    planned: session.planned.slice(),
    blockIds: blockIds.slice(),
    search: SEARCH,
    scoring: SCORING,
    ...(session.weights ? { weights: { ...session.weights } } : {}),
  };
}

function settled(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('write aborted'));
  });
}

export class SessionStore {
  constructor(private readonly db: IDBDatabase) {}

  /** Writes the record, replacing an earlier state of the same session. */
  save(record: SessionRecord): Promise<void> {
    const tx = this.db.transaction(STORES.sessions, 'readwrite');
    const done = settled(tx);
    tx.objectStore(STORES.sessions).put(record);
    return done;
  }

  /**
   * Oldest first, the order in which they are joined into one estimate.
   * @param includeTest also the sessions recorded on a test page; only a test page asks for them
   */
  listForProfile(profileId: string, includeTest = false): Promise<SessionRecord[]> {
    return new Promise((resolve, reject) => {
      const index = this.db.transaction(STORES.sessions, 'readonly').objectStore(STORES.sessions).index(SESSIONS_BY_PROFILE);
      const request = index.getAll(profileId) as IDBRequest<SessionRecord[]>;
      request.onsuccess = () =>
        resolve(
          request.result
            .filter((session) => includeTest || session.test !== true)
            .sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0)),
        );
      request.onerror = () => reject(request.error ?? new Error('read failed'));
    });
  }

  /** One session by its id, in whichever profile it is; undefined when there is none. */
  get(id: string): Promise<SessionRecord | undefined> {
    return new Promise((resolve, reject) => {
      const request = this.db.transaction(STORES.sessions, 'readonly').objectStore(STORES.sessions).get(id) as IDBRequest<SessionRecord | undefined>;
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('read failed'));
    });
  }

  /** Leaves a session out of the calculation, or takes it back in. Nothing else of its record changes. */
  setExcluded(id: string, excluded: boolean): Promise<void> {
    const tx = this.db.transaction(STORES.sessions, 'readwrite');
    const done = settled(tx);
    const store = tx.objectStore(STORES.sessions);
    const request = store.get(id) as IDBRequest<SessionRecord | undefined>;
    request.onsuccess = () => {
      if (!request.result) return;
      const { excluded: _old, ...rest } = request.result;
      store.put(excluded ? { ...rest, excluded: true } : rest);
    };
    return done;
  }

  /** Writes a session read from a file, with its blocks and their mouse reports: all of it or nothing. */
  saveWithBlocks(record: SessionRecord, blocks: ReadonlyArray<{ record: BlockRecord; events: StoredEvents }>): Promise<void> {
    const tx = this.db.transaction([STORES.sessions, STORES.blocks, STORES.blockEvents], 'readwrite');
    const done = settled(tx);
    tx.objectStore(STORES.sessions).put(record);
    for (const block of blocks) {
      tx.objectStore(STORES.blocks).put(block.record);
      tx.objectStore(STORES.blockEvents).put(block.events, block.record.id);
    }
    return done;
  }

  /** Deletes one session with its blocks and their mouse reports: all of it or nothing (spec section 14). */
  remove(session: Pick<SessionRecord, 'id' | 'profileId' | 'blockIds'>): Promise<void> {
    const tx = this.db.transaction([STORES.sessions, STORES.blocks, STORES.blockEvents], 'readwrite');
    const done = settled(tx);
    const blocks = tx.objectStore(STORES.blocks);
    const events = tx.objectStore(STORES.blockEvents);
    const drop = (id: IDBValidKey): void => {
      blocks.delete(id);
      events.delete(id);
    };
    tx.objectStore(STORES.sessions).delete(session.id);
    for (const id of session.blockIds) drop(id);
    // A block that was stored when the tab closed before the session record was written again is not in blockIds.
    const own = blocks.index(BLOCKS_BY_PROFILE).openCursor(session.profileId);
    own.onsuccess = () => {
      const cursor = own.result;
      if (!cursor) return;
      if ((cursor.value as BlockRecord).sessionId === session.id) drop(cursor.primaryKey);
      cursor.continue();
    };
    return done;
  }

  /** Only for when the profile itself is deleted. The blocks of the sessions go with the profile's other blocks. */
  removeForProfile(profileId: string): Promise<void> {
    const tx = this.db.transaction(STORES.sessions, 'readwrite');
    const done = settled(tx);
    const store = tx.objectStore(STORES.sessions);
    const keys = store.index(SESSIONS_BY_PROFILE).getAllKeys(profileId);
    keys.onsuccess = () => {
      for (const key of keys.result) store.delete(key);
    };
    return done;
  }
}
