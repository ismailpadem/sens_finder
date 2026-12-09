/** Minimal IndexedDB wrapper. Everything stays in the browser profile on this machine (spec rule 2). */
import { STORAGE } from '../config';

export const STORES = {
  profiles: 'profiles',
  meta: 'meta',
  /** One record per block: settings, trials, validity. */
  blocks: 'blocks',
  /** The mouse reports of a block, under the block's id. Kept apart so that listing blocks stays light. */
  blockEvents: 'blockEvents',
  /** One record per session of the sensitivity search; its blocks are in the blocks store. */
  sessions: 'sessions',
} as const;

/** Index of the blocks store by the profile a block belongs to. */
export const BLOCKS_BY_PROFILE = 'profileId';
/** Index of the sessions store by the profile a session belongs to. */
export const SESSIONS_BY_PROFILE = 'profileId';

export type StoreName = (typeof STORES)[keyof typeof STORES];

/** One additive step per version: stores are added, existing data is never touched. */
export function upgradeDb(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    db.createObjectStore(STORES.profiles, { keyPath: 'id' });
    db.createObjectStore(STORES.meta);
  }
  if (oldVersion < 2) {
    const blocks = db.createObjectStore(STORES.blocks, { keyPath: 'id' });
    blocks.createIndex(BLOCKS_BY_PROFILE, BLOCKS_BY_PROFILE);
    db.createObjectStore(STORES.blockEvents);
  }
  if (oldVersion < 3) {
    const sessions = db.createObjectStore(STORES.sessions, { keyPath: 'id' });
    sessions.createIndex(SESSIONS_BY_PROFILE, SESSIONS_BY_PROFILE);
  }
}

/**
 * @param factory   injectable so tests can pass an in-memory implementation
 * @param onBlocked called when another tab still holds the database in an older version; the
 *                  open then waits and goes through as soon as that tab is closed
 */
export function openDb(
  factory: IDBFactory = indexedDB,
  name: string = STORAGE.DB_NAME,
  onBlocked: (() => void) | null = null,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, STORAGE.DB_VERSION);
    request.onupgradeneeded = (event) => upgradeDb(request.result, event.oldVersion);
    request.onsuccess = () => {
      const db = request.result;
      // A newer version of the app opened elsewhere must not find this connection in its way.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('could not open the database'));
    request.onblocked = () => {
      if (onBlocked) onBlocked();
      else reject(new Error('database upgrade is blocked by another tab'));
    };
  });
}

function read<T>(db: IDBDatabase, store: StoreName, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = run(db.transaction(store, 'readonly').objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('read failed'));
  });
}

/** Resolves when the transaction has committed, not merely when the request succeeded. */
function write(db: IDBDatabase, store: StoreName, run: (s: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('write aborted'));
    run(tx.objectStore(store));
  });
}

export function getAll<T>(db: IDBDatabase, store: StoreName): Promise<T[]> {
  return read<T[]>(db, store, (s) => s.getAll() as IDBRequest<T[]>);
}

export function getValue<T>(db: IDBDatabase, store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  return read<T | undefined>(db, store, (s) => s.get(key) as IDBRequest<T | undefined>);
}

/** @param key only for stores without a key path */
export function putValue(db: IDBDatabase, store: StoreName, value: unknown, key?: IDBValidKey): Promise<void> {
  return write(db, store, (s) => {
    if (key === undefined) s.put(value);
    else s.put(value, key);
  });
}

export function deleteValue(db: IDBDatabase, store: StoreName, key: IDBValidKey): Promise<void> {
  return write(db, store, (s) => {
    s.delete(key);
  });
}
