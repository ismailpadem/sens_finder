import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { blocksOf } from '../session/analysis';
import { playStoredSession, type StoredSession } from '../session/testSession';
import { BlockStore } from '../storage/blocks';
import { openDb } from '../storage/db';
import { parseSessionExport } from '../storage/sessionExport';
import { SessionStore } from '../storage/sessions';
import { exportRawSession } from './exportSession';

const AT = '2026-12-10T19:00:00.000Z';

let played: StoredSession | null = null;
/** A session broken off during its second rest: two finished blocks. */
function session(): StoredSession {
  if (!played) {
    let rests = 0;
    let wasRest = false;
    played = playStoredSession('s1', '2026-12-10T18:15:00.000Z', { s0: 0.45, hardware: { dpi: 1600, mYaw: 0.022 } }, {
      onFrame: (_frame, hud) => {
        const rest = hud.title === 'Mola';
        if (rest && !wasRest) rests++;
        wasRest = rest;
        return rests < 2;
      },
    });
  }
  return played;
}

describe('exporting a stored session', () => {
  it('writes one file with the session and every mouse report of its blocks, read from the store', async () => {
    const db = await openDb(new IDBFactory(), 'session-export-ok');
    const blocks = new BlockStore(db);
    const sessions = new SessionStore(db);
    const s = session();
    expect(s.blocks).toHaveLength(2);
    for (const record of s.blocks) await blocks.save(record, s.events.get(record.id)!);
    await sessions.save(s.session);
    const [stored] = await sessions.listForProfile('p1');
    const own = blocksOf(stored!, await blocks.listForProfile('p1'));

    const saved: Array<[string, string]> = [];
    const outcome = await exportRawSession(stored!, own, blocks, AT, (fileName, text) => saved.push([fileName, text]));
    const reports = s.blocks.reduce((sum, record) => sum + record.eventCount, 0);
    expect(outcome).toEqual({
      ok: true,
      note: `cs2-sens-oturum-20261210-181500-sens0.45.json tarayıcının indirilenler klasörüne yazıldı (2 blok, ${reports} mouse olayı).`,
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]![0]).toBe('cs2-sens-oturum-20261210-181500-sens0.45.json');

    const read = parseSessionExport(saved[0]![1]);
    expect(read.session).toEqual(JSON.parse(JSON.stringify(s.session)));
    expect(read.blocks.map((block) => block.record)).toEqual(s.blocks);
    read.blocks.forEach((block, i) => expect(block.events.t).toEqual(s.events.get(s.blocks[i]!.id)!.t));
    db.close();
  });

  it('writes no file, and says why, when a block or its mouse reports are not there', async () => {
    const db = await openDb(new IDBFactory(), 'session-export-missing');
    const blocks = new BlockStore(db);
    const s = session();
    const saved: string[] = [];
    const save = (fileName: string): void => void saved.push(fileName);

    const fewer = await exportRawSession(s.session, s.blocks.slice(0, 1), blocks, AT, save);
    expect(fewer).toEqual({ ok: false, note: 'Oturum kaydındaki blok sayısı (2) depodaki bloklarla (1) uyuşmuyor; dosya yazılmadı.' });

    await blocks.save(s.blocks[0]!, s.events.get(s.blocks[0]!.id)!);
    const missing = await exportRawSession(s.session, s.blocks, blocks, AT, save);
    expect(missing).toEqual({ ok: false, note: '2. bloğun mouse olayları depoda bulunamadı; dosya yazılmadı.' });

    await blocks.save(s.blocks[1]!, s.events.get(s.blocks[1]!.id)!);
    const cut = await exportRawSession(s.session, [s.blocks[0]!, { ...s.blocks[1]!, eventCount: s.blocks[1]!.eventCount + 1 }], blocks, AT, save);
    expect(cut.ok).toBe(false);
    expect(cut.note).toContain('2. blokta depodaki mouse olayı sayısı');

    const broken = await exportRawSession(s.session, s.blocks, { events: () => Promise.reject(new Error('read failed')) }, AT, save);
    expect(broken).toEqual({ ok: false, note: 'Oturum dosyaya aktarılamadı: read failed' });

    const full = await exportRawSession(s.session, s.blocks, blocks, AT, () => {
      throw new Error('disk full');
    });
    expect(full).toEqual({ ok: false, note: 'Oturum dosyaya aktarılamadı: disk full' });
    expect(saved).toEqual([]);
    db.close();
  });
});
