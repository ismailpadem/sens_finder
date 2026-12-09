import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { STORAGE } from '../config';
import { playBlock } from '../tasks/testSim';
import type { BlockResult } from '../tasks/types';
import { BlockStore, makeBlockRecord, type BlockMeta } from './blocks';
import { getAll, openDb, STORES } from './db';

const meta = (id: string, profileId: string, startedAt: string, test = false): BlockMeta => ({
  id,
  profileId,
  startedAt,
  endedAt: startedAt,
  declaredDpi: 1600,
  view: { aspectMode: '4:3-stretched', internalResolution: [1280, 960], screenWidth: 1920, screenHeight: 1080, devicePixelRatio: 1 },
  test,
});

let played: BlockResult | null = null;
/** One simulated block, played once and shared by the tests. */
function result(): BlockResult {
  if (!played) {
    const { step, sim } = playBlock();
    played = step.result(sim.core)!;
  }
  return played;
}

describe('block record', () => {
  it('carries the validity, the task constants and the count of mouse reports, and keeps the reports apart', () => {
    const { record, events } = makeBlockRecord(result(), meta('b1', 'p1', '2026-12-09T10:00:00.000Z'));
    expect('events' in record).toBe(false);
    expect(events).toBe(result().events);
    expect(record.eventCount).toBe(events.t.length);
    expect(record.kind).toBe('practice');
    expect(record.sessionId).toBeNull();
    expect(record.validity.suspect).toBe(false);
    expect((record.tasks as { MIN_REACTION_MS: number }).MIN_REACTION_MS).toBe(100);
    expect(record.flick).toHaveLength(36);
    expect(record.sensitivity).toBe(1);
    expect(record.declaredDpi).toBe(1600);
    expect(record.format).toBe(3);
    expect(record.movementStartRule).toBe(2);
    expect(record.test).toBe(false);
    expect('sessionOrder' in record).toBe(false);
    expect('session' in record).toBe(false);
  });

  it('of a session block names its session and its place in it', () => {
    const { record } = makeBlockRecord(result(), { ...meta('b2', 'p1', '2026-12-10T10:00:00.000Z'), session: { id: 's1', order: 3 } });
    expect(record.kind).toBe('session');
    expect(record.sessionId).toBe('s1');
    expect(record.sessionOrder).toBe(3);
    expect('session' in record).toBe(false);
  });
});

describe('block storage', () => {
  it('stores a block with its raw data and reads it back unchanged', async () => {
    const db = await openDb(new IDBFactory(), 'blocks-roundtrip');
    const store = new BlockStore(db);
    const { record, events } = makeBlockRecord(result(), meta('b1', 'p1', '2026-12-09T10:00:00.000Z'));
    await store.save(record, events);

    const [read] = await store.listForProfile('p1');
    expect(read).toEqual(record);
    expect(read!.tracking[0]!.samples.t).toBeInstanceOf(Float64Array);
    expect(read!.flick[3]!.shot).toEqual(record.flick[3]!.shot);

    const stored = (await store.events('b1'))!;
    expect(stored.t).toBeInstanceOf(Float64Array);
    expect(stored.dx).toBeInstanceOf(Int16Array);
    expect(stored.t).toEqual(events.t);
    expect(stored.dx).toEqual(events.dx);
    expect(stored.dy).toEqual(events.dy);
    expect(await store.events('nope')).toBeUndefined();
    db.close();
  });

  it('lists the blocks of one profile, newest first', async () => {
    const db = await openDb(new IDBFactory(), 'blocks-list');
    const store = new BlockStore(db);
    for (const [id, profile, at] of [
      ['b1', 'p1', '2026-12-09T10:00:00.000Z'],
      ['b2', 'p2', '2026-12-09T11:00:00.000Z'],
      ['b3', 'p1', '2026-12-09T12:00:00.000Z'],
    ] as const) {
      const { record, events } = makeBlockRecord(result(), meta(id, profile, at));
      await store.save(record, events);
    }
    expect((await store.listForProfile('p1')).map((b) => b.id)).toEqual(['b3', 'b1']);
    expect((await store.listForProfile('p2')).map((b) => b.id)).toEqual(['b2']);
    expect(await store.listForProfile('p3')).toEqual([]);
    db.close();
  });

  it('keeps the blocks of a test page out of the list unless a test page asks', async () => {
    const db = await openDb(new IDBFactory(), 'blocks-test-flag');
    const store = new BlockStore(db);
    for (const [id, at, test] of [
      ['real', '2026-12-09T10:00:00.000Z', false],
      ['scripted', '2026-12-09T11:00:00.000Z', true],
    ] as const) {
      const { record, events } = makeBlockRecord(result(), meta(id, 'p1', at, test));
      await store.save(record, events);
    }
    expect((await store.listForProfile('p1')).map((b) => b.id)).toEqual(['real']);
    expect((await store.listForProfile('p1', true)).map((b) => b.id)).toEqual(['scripted', 'real']);
    // A block stored before the flag existed is a real one.
    const { record, events } = makeBlockRecord(result(), meta('old', 'p1', '2026-12-08T10:00:00.000Z'));
    const { test: _test, ...old } = record;
    await store.save(old, events);
    expect((await store.listForProfile('p1')).map((b) => b.id)).toEqual(['real', 'old']);
    // The mouse reports of a test block are stored like any other, and go with the profile.
    expect(await store.events('scripted')).toBeDefined();
    await store.removeForProfile('p1');
    expect(await store.listForProfile('p1', true)).toEqual([]);
    expect(await store.events('scripted')).toBeUndefined();
    db.close();
  });

  it('removes the blocks of a deleted profile, records and mouse reports, and nothing else', async () => {
    const db = await openDb(new IDBFactory(), 'blocks-remove');
    const store = new BlockStore(db);
    for (const [id, profile] of [
      ['b1', 'p1'],
      ['b2', 'p2'],
      ['b3', 'p1'],
    ] as const) {
      const { record, events } = makeBlockRecord(result(), meta(id, profile, '2026-12-09T10:00:00.000Z'));
      await store.save(record, events);
    }
    await store.removeForProfile('p1');
    expect(await store.listForProfile('p1')).toEqual([]);
    expect(await store.events('b1')).toBeUndefined();
    expect(await store.events('b3')).toBeUndefined();
    expect((await store.listForProfile('p2')).map((b) => b.id)).toEqual(['b2']);
    expect(await store.events('b2')).toBeDefined();
    db.close();
  });
});

describe('database upgrade', () => {
  /** A database as phase 2 left it: version 1 with profiles and meta. */
  function openVersion1(factory: IDBFactory, name: string): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = factory.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('profiles', { keyPath: 'id' });
        request.result.createObjectStore('meta');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function put(db: IDBDatabase, store: string, value: unknown, key?: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      if (key === undefined) tx.objectStore(store).put(value);
      else tx.objectStore(store).put(value, key);
    });
  }

  it('adds the block stores and leaves the profiles of the earlier version as they were', async () => {
    const factory = new IDBFactory();
    const old = await openVersion1(factory, 'upgrade');
    const profile = { id: 'p1', createdAt: 'x', updatedAt: 'y', settings: { mouseName: 'M' }, calibration: { motion: { rawLock: true } } };
    await put(old, 'profiles', profile);
    await put(old, 'meta', 'p1', 'activeProfileId');
    old.close();

    const db = await openDb(factory, 'upgrade');
    expect(db.version).toBe(STORAGE.DB_VERSION);
    expect(STORAGE.DB_VERSION).toBe(3);
    expect([...db.objectStoreNames].sort()).toEqual(['blockEvents', 'blocks', 'meta', 'profiles', 'sessions']);
    expect(await getAll(db, STORES.profiles)).toEqual([profile]);
    const store = new BlockStore(db);
    const { record, events } = makeBlockRecord(result(), meta('b1', 'p1', '2026-12-09T10:00:00.000Z'));
    await store.save(record, events);
    expect(await store.listForProfile('p1')).toHaveLength(1);
    db.close();
  });

  it('waits, and says so, while an older version of the app holds the database in another tab', async () => {
    const factory = new IDBFactory();
    // The other tab: phase-2 code, which does not close its connection when asked to.
    const other = await openVersion1(factory, 'blocked');
    let blocked = 0;
    let opened = false;
    const opening = openDb(factory, 'blocked', () => {
      blocked++;
    }).then((db) => {
      opened = true;
      return db;
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(blocked).toBe(1);
    expect(opened).toBe(false);
    // The user closes that tab: the upgrade goes through.
    other.close();
    const db = await opening;
    expect(db.version).toBe(STORAGE.DB_VERSION);
    db.close();
  });

  it('gets out of the way when a newer version asks for the database', async () => {
    const factory = new IDBFactory();
    const current = await openDb(factory, 'newer');
    const next = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open('newer', STORAGE.DB_VERSION + 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('blocked by the current version'));
    });
    expect(next.version).toBe(STORAGE.DB_VERSION + 1);
    expect(() => current.transaction(STORES.profiles)).toThrow();
    next.close();
  });
});
