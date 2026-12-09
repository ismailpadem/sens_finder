import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { SEARCH, STORAGE } from '../config';
import { playBlock } from '../tasks/testSim';
import { BlockStore, makeBlockRecord } from './blocks';
import { openDb, upgradeDb } from './db';
import { makeSessionRecord, SESSION_FORMAT, SessionStore, type SessionMeta } from './sessions';

const meta = (id: string, profileId: string, startedAt: string, test = false): SessionMeta => ({
  id,
  profileId,
  startedAt,
  endedAt: startedAt,
  declaredDpi: 1600,
  mYaw: 0.022,
  test,
});
const played = { status: 'completed' as const, seed: 7, s0: 0.45, target: null, planned: [0.45, 0.608, 0.333, 0.522, 0.388, 0.45] };

describe('session record', () => {
  it('says what was planned and which blocks were played, and keeps the constants it was planned with', () => {
    const planned = played.planned.slice();
    const record = makeSessionRecord(meta('s1', 'p1', '2026-12-10T10:00:00.000Z'), { ...played, planned }, ['b1', 'b2']);
    expect(record).toMatchObject({ id: 's1', profileId: 'p1', format: SESSION_FORMAT, status: 'completed', s0: 0.45, target: null, blockIds: ['b1', 'b2'], test: false });
    expect(record.planned).toEqual(planned);
    // A copy: what the running session does to its list later does not reach the record.
    planned.push(9);
    expect(record.planned).toHaveLength(6);
    expect((record.search as typeof SEARCH).STEP).toBe(1.35);
    expect((record.scoring as { WEIGHTS: unknown }).WEIGHTS).toEqual({ flick: 0.7, tracking: 0.2, turn: 0.1 });
  });
});

describe('session storage', () => {
  it('stores a session, replaces it when it is written again, and lists a profile’s sessions oldest first', async () => {
    const db = await openDb(new IDBFactory(), 'sessions-roundtrip');
    const store = new SessionStore(db);
    const second = makeSessionRecord(meta('s2', 'p1', '2026-12-11T10:00:00.000Z'), { ...played, target: 0.5 }, ['b7']);
    const first = makeSessionRecord(meta('s1', 'p1', '2026-12-10T10:00:00.000Z'), { ...played, status: 'aborted', planned: played.planned.slice(0, 3) }, ['b1']);
    const other = makeSessionRecord(meta('s3', 'p2', '2026-12-10T12:00:00.000Z'), played, []);
    await store.save(second);
    await store.save(first);
    await store.save(other);
    expect((await store.listForProfile('p1')).map((s) => s.id)).toEqual(['s1', 's2']);
    expect(await store.listForProfile('p1')).toEqual([first, second]);

    // The record is written after every block of a running session.
    const grown = { ...first, status: 'completed' as const, planned: played.planned, blockIds: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'] };
    await store.save(grown);
    expect(await store.listForProfile('p1')).toEqual([grown, second]);
    expect(await store.listForProfile('nobody')).toEqual([]);
    db.close();
  });

  it('keeps the sessions of a test page out of the list unless a test page asks', async () => {
    const db = await openDb(new IDBFactory(), 'sessions-test-flag');
    const store = new SessionStore(db);
    await store.save(makeSessionRecord(meta('real', 'p1', '2026-12-10T10:00:00.000Z'), played, []));
    await store.save(makeSessionRecord(meta('scripted', 'p1', '2026-12-10T11:00:00.000Z', true), played, []));
    expect((await store.listForProfile('p1')).map((s) => s.id)).toEqual(['real']);
    expect((await store.listForProfile('p1', true)).map((s) => s.id)).toEqual(['real', 'scripted']);
    db.close();
  });

  it('removes the sessions of a deleted profile and nothing else', async () => {
    const db = await openDb(new IDBFactory(), 'sessions-remove');
    const store = new SessionStore(db);
    await store.save(makeSessionRecord(meta('s1', 'p1', '2026-12-10T10:00:00.000Z'), played, []));
    await store.save(makeSessionRecord(meta('s2', 'p1', '2026-12-11T10:00:00.000Z'), played, []));
    await store.save(makeSessionRecord(meta('s3', 'p2', '2026-12-10T10:00:00.000Z'), played, []));
    await store.removeForProfile('p1');
    expect(await store.listForProfile('p1')).toEqual([]);
    expect((await store.listForProfile('p2')).map((s) => s.id)).toEqual(['s3']);
    db.close();
  });
});

describe('database upgrade to version 3', () => {
  it('adds the sessions store and leaves the blocks of version 2 as they were', async () => {
    const factory = new IDBFactory();
    // A database as phase 3 left it.
    const old = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open('upgrade-3', 2);
      request.onupgradeneeded = (event) => {
        const db = request.result;
        // The steps of the first two versions, exactly as the app made them.
        if (event.oldVersion < 2) upgradeDb({ createObjectStore: (name: string, options?: IDBObjectStoreParameters) => (name === 'sessions' ? { createIndex: () => undefined } : db.createObjectStore(name, options)) } as unknown as IDBDatabase, 0);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    expect([...old.objectStoreNames].sort()).toEqual(['blockEvents', 'blocks', 'meta', 'profiles']);
    const { step, sim } = playBlock();
    const { record, events } = makeBlockRecord(step.result(sim.core)!, {
      id: 'b1',
      profileId: 'p1',
      startedAt: '2026-12-09T10:00:00.000Z',
      endedAt: '2026-12-09T10:03:00.000Z',
      declaredDpi: 1600,
      view: { aspectMode: '4:3-stretched', internalResolution: [1280, 960], screenWidth: 1920, screenHeight: 1080, devicePixelRatio: 1 },
      test: false,
    });
    await new BlockStore(old).save(record, events);
    old.close();

    const db = await openDb(factory, 'upgrade-3');
    expect(db.version).toBe(STORAGE.DB_VERSION);
    expect([...db.objectStoreNames].sort()).toEqual(['blockEvents', 'blocks', 'meta', 'profiles', 'sessions']);
    const blocks = new BlockStore(db);
    expect(await blocks.listForProfile('p1')).toEqual([record]);
    expect((await blocks.events('b1'))!.t.length).toBe(events.t.length);
    const sessions = new SessionStore(db);
    await sessions.save(makeSessionRecord(meta('s1', 'p1', '2026-12-10T10:00:00.000Z'), played, ['b1']));
    expect(await sessions.listForProfile('p1')).toHaveLength(1);
    db.close();
  });
});
