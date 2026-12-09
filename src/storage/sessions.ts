/**
 * Sessions of the sensitivity search in IndexedDB (spec section 13). A session record says
 * what was planned and which blocks were played; the blocks themselves, with their raw data,
 * are in the blocks store. Scores and estimates are not stored: they are computed from the blocks.
 *
 * Sessions belong to a profile and go with it when the profile is deleted.
 */
import { SCORING, SEARCH } from '../config';
import type { SessionStatus } from '../session/sessionStep';
import { SESSIONS_BY_PROFILE, STORES } from './db';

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
}

export type SessionMeta = Pick<SessionRecord, 'id' | 'profileId' | 'startedAt' | 'endedAt' | 'declaredDpi' | 'mYaw' | 'test'>;

export function makeSessionRecord(
  meta: SessionMeta,
  session: Pick<SessionRecord, 'status' | 'seed' | 's0' | 'target' | 'planned'>,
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
