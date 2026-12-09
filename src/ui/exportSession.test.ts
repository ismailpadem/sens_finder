import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { blocksOf } from '../session/analysis';
import { playStoredSession, type StoredSession } from '../session/testSession';
import { BlockStore } from '../storage/blocks';
import { openDb } from '../storage/db';
import { parseSessionExport, parseSessionsFile } from '../storage/sessionExport';
import { SessionStore } from '../storage/sessions';
import { exportAllSessions, exportRawSession } from './exportSession';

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

describe('exporting every session of a profile', () => {
  let second: StoredSession | null = null;
  /** Another session of the next day, broken off during its first rest: one finished block. */
  function other(): StoredSession {
    if (!second) {
      second = playStoredSession('s2', '2026-12-11T19:30:00.000Z', { s0: 0.45, seed: 7, hardware: { dpi: 1600, mYaw: 0.022 } }, { onFrame: (_frame, hud) => hud.title !== 'Mola' });
    }
    return second;
  }

  it('writes one file in pieces that holds every session with its blocks and their mouse reports', async () => {
    const db = await openDb(new IDBFactory(), 'sessions-export-ok');
    const blocks = new BlockStore(db);
    const stored = [session(), other()];
    expect(other().blocks).toHaveLength(1);
    for (const s of stored) for (const record of s.blocks) await blocks.save(record, s.events.get(record.id)!);
    const records = stored.flatMap((s) => s.blocks);
    const sessions = stored.map((s) => s.session);

    const saved: Array<[string, string[]]> = [];
    const outcome = await exportAllSessions(sessions, (one) => blocksOf(one, records), blocks, AT, (fileName, parts) => saved.push([fileName, parts]));
    const reports = records.reduce((sum, record) => sum + record.eventCount, 0);
    expect(outcome).toEqual({
      ok: true,
      note: `cs2-sens-oturumlar-20261210-190000-2.json tarayıcının indirilenler klasörüne yazıldı (2 oturum, 3 blok, ${reports} mouse olayı).`,
    });
    expect(saved).toHaveLength(1);
    const [fileName, parts] = saved[0]!;
    expect(fileName).toBe('cs2-sens-oturumlar-20261210-190000-2.json');
    // A head, one piece per session and a tail: no single string has to hold the whole file.
    expect(parts).toHaveLength(4);

    const read = parseSessionsFile(parts.join(''));
    expect(read.map((entry) => entry.session)).toEqual(JSON.parse(JSON.stringify(sessions)));
    expect(read.map((entry) => entry.blocks.map((block) => block.record))).toEqual(stored.map((s) => s.blocks));
    read.forEach((entry, i) => entry.blocks.forEach((block, j) => expect(block.events.dx).toEqual(stored[i]!.events.get(stored[i]!.blocks[j]!.id)!.dx)));
    // The file of one session is read by the same function.
    const single: string[] = [];
    await exportRawSession(session().session, session().blocks, blocks, AT, (_name, text) => single.push(text));
    expect(parseSessionsFile(single[0]!).map((entry) => entry.session.id)).toEqual(['s1']);
    db.close();
  });

  it('writes nothing when there is no session, or when one of them is not whole in the store', async () => {
    const db = await openDb(new IDBFactory(), 'sessions-export-missing');
    const blocks = new BlockStore(db);
    const s = session();
    const saved: string[] = [];
    const save = (fileName: string): void => void saved.push(fileName);
    const when = new Date(s.session.startedAt).toLocaleString('tr-TR');

    expect(await exportAllSessions([], () => [], blocks, AT, save)).toEqual({ ok: false, note: 'Aktarılacak oturum yok.' });

    const fewer = await exportAllSessions([s.session], () => s.blocks.slice(0, 1), blocks, AT, save);
    expect(fewer).toEqual({ ok: false, note: `${when} oturumunun kaydındaki blok sayısı (2) depodaki bloklarla (1) uyuşmuyor; dosya yazılmadı.` });

    await blocks.save(s.blocks[0]!, s.events.get(s.blocks[0]!.id)!);
    const missing = await exportAllSessions([s.session], () => s.blocks, blocks, AT, save);
    expect(missing).toEqual({ ok: false, note: `${when} oturumunun 2. bloğunun mouse olayları depoda eksik; dosya yazılmadı.` });

    const broken = await exportAllSessions([s.session], () => s.blocks, { events: () => Promise.reject(new Error('read failed')) }, AT, save);
    expect(broken).toEqual({ ok: false, note: 'Oturumlar dosyaya aktarılamadı: read failed' });
    expect(saved).toEqual([]);
    db.close();
  });
});
