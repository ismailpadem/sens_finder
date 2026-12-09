import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { parseBlockExport } from '../storage/blockExport';
import { BlockStore, makeBlockRecord, type BlockRecord } from '../storage/blocks';
import { openDb } from '../storage/db';
import { playBlock } from '../tasks/testSim';
import type { StoredEvents } from '../tasks/types';
import { exportRawBlock } from './exportBlock';

function played(): { record: BlockRecord; events: StoredEvents } {
  const { step, sim } = playBlock({ maxFrames: 9000 }, { conversion: { sensitivity: 0.45, mYaw: 0.022 } });
  return makeBlockRecord(step.aborted(sim.core)!, {
    id: 'b1',
    profileId: 'p1',
    startedAt: '2026-12-09T16:19:56.123Z',
    endedAt: '2026-12-09T16:23:38.000Z',
    declaredDpi: 1600,
    view: { aspectMode: '4:3-stretched', internalResolution: [1280, 960], screenWidth: 1920, screenHeight: 1080, devicePixelRatio: 1 },
    test: false,
  });
}

const AT = '2026-12-09T17:00:00.000Z';

describe('exporting a stored block', () => {
  it('writes one file with the block as stored and every one of its mouse reports', async () => {
    const db = await openDb(new IDBFactory(), 'export-ok');
    const store = new BlockStore(db);
    const { record, events } = played();
    await store.save(record, events);
    const [stored] = await store.listForProfile('p1');

    const saved: Array<[string, string]> = [];
    const outcome = await exportRawBlock(stored!, store, AT, (fileName, text) => saved.push([fileName, text]));
    expect(outcome.ok).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0]![0]).toBe('cs2-sens-blok-20261209-161956-sens0.45.json');
    expect(outcome.note).toContain('cs2-sens-blok-20261209-161956-sens0.45.json');
    expect(outcome.note).toContain(`${events.t.length} mouse olayı`);

    const read = parseBlockExport(saved[0]![1]);
    expect(read.record).toEqual(record);
    expect(read.events.t).toEqual(events.t);
    expect(read.events.dx).toEqual(events.dx);
    expect(read.events.dy).toEqual(events.dy);
    expect(read.events.t.length).toBeGreaterThan(1000);
    db.close();
  });

  it('writes no file, and says why, when the mouse reports are not there or do not fit the block', async () => {
    const db = await openDb(new IDBFactory(), 'export-missing');
    const store = new BlockStore(db);
    const { record, events } = played();
    const saved: string[] = [];
    const save = (fileName: string): void => void saved.push(fileName);

    const missing = await exportRawBlock(record, store, AT, save);
    expect(missing.ok).toBe(false);
    expect(missing.note).toContain('bulunamadı');

    await store.save(record, events);
    const cut = await exportRawBlock({ ...record, eventCount: record.eventCount + 1 }, store, AT, save);
    expect(cut.ok).toBe(false);
    expect(cut.note).toContain('uyuşmuyor');

    const broken = await exportRawBlock(record, { events: () => Promise.reject(new Error('read failed')) }, AT, save);
    expect(broken).toEqual({ ok: false, note: 'Blok dosyaya aktarılamadı: read failed' });

    const full = await exportRawBlock(record, store, AT, () => {
      throw new Error('disk full');
    });
    expect(full).toEqual({ ok: false, note: 'Blok dosyaya aktarılamadı: disk full' });
    expect(saved).toEqual([]);
    db.close();
  });
});
