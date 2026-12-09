import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { sessionInputs } from '../session/analysis';
import { playStoredSession, type StoredSession } from '../session/testSession';
import { BlockStore } from './blocks';
import { openDb } from './db';
import { buildSessionExport, buildSessionsExport, parseSessionsFile, sessionsExportFileName, SESSIONS_EXPORT_KIND, type ExportedSession, type SessionBlockData } from './sessionExport';
import { adopt, importSessions, refusalOf, type ImportTarget } from './sessionImport';
import { SessionStore } from './sessions';

const AT = '2026-12-12T10:00:00.000Z';
/** The profile that takes the sessions in; the test sessions were recorded at 800 DPI. */
const TARGET: ImportTarget = { profileId: 'p9', declaredDpi: 800, mYaw: 0.022, aspectMode: '4:3-stretched', testMode: false };

/** A session broken off in its second block, as short as a stored session gets. */
function cutSession(id: string, startedAt: string, test = false): StoredSession {
  let rested = false;
  let inSecond = false;
  return playStoredSession(
    id,
    startedAt,
    {},
    {
      onFrame: (_frame, hud) => {
        if (hud.title === 'Mola') rested = true;
        if (rested && hud.title.startsWith('C')) inSecond = true;
        return !(inSecond && hud.layout === 'edge');
      },
    },
    test,
  );
}

let first: StoredSession | null = null;
let second: StoredSession | null = null;
const one = (): StoredSession => (first ??= cutSession('s1', '2026-12-10T18:15:00.000Z'));
const two = (): StoredSession => (second ??= cutSession('s2', '2026-12-11T18:15:00.000Z'));
const data = (s: StoredSession): SessionBlockData[] => s.blocks.map((record) => ({ record, events: s.events.get(record.id)! }));
const exported = (s: StoredSession): ExportedSession => ({ session: s.session, blocks: data(s) });

describe('a file with several sessions', () => {
  it('is named after the time it was written and the number of its sessions', () => {
    expect(sessionsExportFileName('2026-12-12T10:00:00.000Z', 3)).toBe('cs2-sens-oturumlar-20261212-100000-3.json');
  });

  it('is built in pieces, one per session, and reads back unchanged', () => {
    const parts = buildSessionsExport([exported(one()), exported(two())], AT);
    // A head, one piece per session and a tail: the whole file is never one string in the app.
    expect(parts).toHaveLength(4);
    const text = parts.join('');
    const raw = JSON.parse(text) as { tool: string; exportKind: string; exportFormat: number; exportedAt: string; sessions: unknown[] };
    expect(raw).toMatchObject({ tool: 'cs2-sens-bulucu', exportKind: SESSIONS_EXPORT_KIND, exportFormat: 1, exportedAt: AT });
    expect(raw.sessions).toHaveLength(2);

    const read = parseSessionsFile(text);
    expect(read.map((entry) => entry.session.id)).toEqual(['s1', 's2']);
    read.forEach((entry, i) => {
      const original = [one(), two()][i]!;
      expect(entry.session).toEqual(JSON.parse(JSON.stringify(original.session)));
      expect(entry.blocks.map((block) => block.record)).toEqual(original.blocks);
      entry.blocks.forEach((block) => {
        const events = original.events.get(block.record.id)!;
        expect(Array.from(block.events.t)).toEqual(Array.from(events.t));
        expect(Array.from(block.events.dx)).toEqual(Array.from(events.dx));
      });
    });
  });

  it('reads a file of one session too, and nothing else', () => {
    const single = parseSessionsFile(buildSessionExport(one().session, data(one()), AT));
    expect(single).toHaveLength(1);
    expect(single[0]!.session.id).toBe('s1');
    expect(single[0]!.blocks).toHaveLength(2);
    expect(buildSessionsExport([], AT).join('')).toContain('"sessions": [\n]');
    expect(parseSessionsFile(buildSessionsExport([], AT).join(''))).toEqual([]);
    expect(() => parseSessionsFile('{"tool": "something-else"}')).toThrow('not a file of this app');
    expect(() => parseSessionsFile('{"tool": "cs2-sens-bulucu", "exportKind": "block-raw"}')).toThrow('not a session export');
    expect(() => parseSessionsFile('{"tool": "cs2-sens-bulucu", "exportKind": "sessions-raw", "exportFormat": 2}')).toThrow('unknown export format');
    expect(() => parseSessionsFile('{"tool": "cs2-sens-bulucu", "exportKind": "sessions-raw", "exportFormat": 1}')).toThrow('the sessions are missing');
    expect(() => parseSessionsFile('not json')).toThrow();
  });
});

describe('whether a session of a file fits the profile', () => {
  const entry = (): ExportedSession => exported(one());
  const withBlocks = (change: (record: SessionBlockData['record']) => SessionBlockData['record']): ExportedSession => ({
    session: one().session,
    blocks: data(one()).map(({ record, events }) => ({ record: change(record), events })),
  });

  it('does when the DPI, m_yaw and the aspect mode agree', () => {
    expect(refusalOf(entry(), TARGET, undefined)).toBeNull();
  });

  it('does not when the session is already stored', () => {
    expect(refusalOf(entry(), TARGET, { profileId: 'p9' })).toEqual({ kind: 'exists', sameProfile: true });
    expect(refusalOf(entry(), TARGET, { profileId: 'p1' })).toEqual({ kind: 'exists', sameProfile: false });
  });

  it('does not when a sensitivity would mean another turning speed', () => {
    expect(refusalOf(entry(), { ...TARGET, declaredDpi: 1600 }, undefined)).toEqual({ kind: 'dpi', file: 800, profile: 1600 });
    expect(refusalOf(entry(), { ...TARGET, mYaw: 0.0165 }, undefined)).toEqual({ kind: 'm-yaw', file: 0.022, profile: 0.0165 });
    // One block recorded at another DPI is enough.
    expect(refusalOf(withBlocks((record) => (record.sessionOrder === 1 ? { ...record, declaredDpi: 400 } : record)), TARGET, undefined)).toEqual({ kind: 'dpi', file: 400, profile: 800 });
  });

  it('does not when the picture was another', () => {
    expect(refusalOf(entry(), { ...TARGET, aspectMode: '16:9' }, undefined)).toEqual({ kind: 'aspect', file: '4:3-stretched', profile: '16:9' });
  });

  it('does not when the file is of another shape', () => {
    expect(refusalOf({ ...entry(), session: { ...one().session, format: 9 } }, TARGET, undefined)).toEqual({ kind: 'format', detail: 'session format 9' });
    expect(refusalOf(withBlocks((record) => ({ ...record, format: 2 })), TARGET, undefined)).toEqual({ kind: 'format', detail: 'block format 2' });
    expect(refusalOf(withBlocks((record) => ({ ...record, sessionId: 'another' })), TARGET, undefined)).toEqual({ kind: 'format', detail: 'a block that is not of this session' });
    expect(refusalOf({ session: one().session, blocks: [] }, TARGET, undefined)).toEqual({ kind: 'empty' });
  });

  it('keeps the sessions of a test page out of a normally opened page', () => {
    const scripted: ExportedSession = { ...entry(), session: { ...one().session, test: true } };
    expect(refusalOf(scripted, TARGET, undefined)).toEqual({ kind: 'test' });
    expect(refusalOf(scripted, { ...TARGET, testMode: true }, undefined)).toBeNull();
  });
});

describe('importing sessions', () => {
  it('hands the session and its blocks to the profile and notes when', () => {
    const adopted = adopt(exported(one()), TARGET, AT);
    expect(adopted.session).toEqual({ ...one().session, profileId: 'p9', importedAt: AT });
    expect(adopted.blocks.map((block) => block.record.profileId)).toEqual(['p9', 'p9']);
    expect(adopted.blocks[0]!.record).toEqual({ ...one().blocks[0]!, profileId: 'p9' });
    // The original is left as it was.
    expect(one().session.profileId).toBe('p1');
  });

  it('writes the sessions of a file with their blocks and mouse reports, and gives the same input for the estimate', async () => {
    const db = await openDb(new IDBFactory(), 'import-roundtrip');
    const sessions = new SessionStore(db);
    const blocks = new BlockStore(db);
    const file = parseSessionsFile(buildSessionsExport([exported(one()), exported(two())], AT).join(''));

    const outcomes = await importSessions(file, TARGET, sessions, AT);
    expect(outcomes).toEqual([
      { session: { id: 's1', startedAt: '2026-12-10T18:15:00.000Z', s0: one().session.s0 }, blocks: 2, refusal: null },
      { session: { id: 's2', startedAt: '2026-12-11T18:15:00.000Z', s0: two().session.s0 }, blocks: 2, refusal: null },
    ]);
    const stored = await sessions.listForProfile('p9');
    expect(stored.map((session) => [session.id, session.profileId, session.importedAt])).toEqual([
      ['s1', 'p9', AT],
      ['s2', 'p9', AT],
    ]);
    const storedBlocks = await blocks.listForProfile('p9');
    expect(storedBlocks.map((block) => block.id).sort()).toEqual(['s1-b0', 's1-b1', 's2-b0', 's2-b1']);
    for (const block of storedBlocks) {
      const original = [one(), two()].find((s) => s.events.has(block.id))!;
      expect((await blocks.events(block.id))!.t.length).toBe(original.events.get(block.id)!.t.length);
    }
    // What the estimate is computed from is the same as before the export.
    const before = sessionInputs([one().session, two().session], [...one().blocks, ...two().blocks]);
    const after = sessionInputs(stored, storedBlocks);
    expect(after.map((input) => input.blocks.map((block) => block.units))).toEqual(before.map((input) => input.blocks.map((block) => block.units)));

    // The same file again: nothing is taken twice, and nothing is overwritten.
    const again = await importSessions(file, TARGET, sessions, '2026-12-13T10:00:00.000Z');
    expect(again.map((outcome) => outcome.refusal)).toEqual([
      { kind: 'exists', sameProfile: true },
      { kind: 'exists', sameProfile: true },
    ]);
    expect((await sessions.get('s1'))!.importedAt).toBe(AT);
    // Nor into another profile: the session would be taken away from the first.
    const elsewhere = await importSessions(file, { ...TARGET, profileId: 'p2' }, sessions, AT);
    expect(elsewhere.map((outcome) => outcome.refusal)).toEqual([
      { kind: 'exists', sameProfile: false },
      { kind: 'exists', sameProfile: false },
    ]);
    expect(await sessions.listForProfile('p2')).toEqual([]);
    db.close();
  });

  it('takes what fits and leaves the rest, one session at a time', async () => {
    const db = await openDb(new IDBFactory(), 'import-partial');
    const sessions = new SessionStore(db);
    const blocks = new BlockStore(db);
    const other: ExportedSession = { session: { ...two().session, declaredDpi: 1600 }, blocks: data(two()) };
    const outcomes = await importSessions([other, exported(one())], TARGET, sessions, AT);
    expect(outcomes.map((outcome) => outcome.refusal)).toEqual([{ kind: 'dpi', file: 1600, profile: 800 }, null]);
    expect((await sessions.listForProfile('p9')).map((session) => session.id)).toEqual(['s1']);
    expect((await blocks.listForProfile('p9')).map((block) => block.id).sort()).toEqual(['s1-b0', 's1-b1']);
    db.close();
  });
});
