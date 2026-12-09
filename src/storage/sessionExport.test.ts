import { describe, expect, it } from 'vitest';
import { playStoredSession, type StoredSession } from '../session/testSession';
import { buildBlockExport } from './blockExport';
import { buildSessionExport, parseSessionExport, SESSION_EXPORT_FORMAT, sessionExportFileName, type SessionBlockData } from './sessionExport';

const AT = '2026-12-10T19:00:00.000Z';

let played: StoredSession | null = null;
/** A session broken off in its second block: two blocks, one of them unfinished. */
function session(): StoredSession {
  if (!played) {
    let rested = false;
    let inSecond = false;
    played = playStoredSession(
      's1',
      '2026-12-10T18:15:00.250Z',
      { s0: 0.45, hardware: { dpi: 1600, mYaw: 0.022 } },
      {
        onFrame: (_frame, hud) => {
          if (hud.title === 'Mola') rested = true;
          if (rested && hud.title.startsWith('C')) inSecond = true;
          return !(inSecond && hud.layout === 'edge');
        },
      },
    );
  }
  return played;
}

const data = (s: StoredSession): SessionBlockData[] => s.blocks.map((record) => ({ record, events: s.events.get(record.id)! }));

describe('session export', () => {
  it('is named after the start of the session, in UTC, and its S0', () => {
    expect(sessionExportFileName(session().session)).toBe('cs2-sens-oturum-20261210-181500-sens0.45.json');
    expect(sessionExportFileName({ startedAt: '2027-01-02T03:04:05Z', s0: 1.25 })).toBe('cs2-sens-oturum-20270102-030405-sens1.25.json');
  });

  it('holds the session and every block with all of its mouse reports, and reads back unchanged', () => {
    const s = session();
    expect(s.blocks).toHaveLength(2);
    const text = buildSessionExport(s.session, data(s), AT);
    const read = parseSessionExport(text);
    expect(read.exportedAt).toBe(AT);
    expect(read.session).toEqual(JSON.parse(JSON.stringify(s.session)));
    expect(read.session.blockIds).toEqual(['s1-b0', 's1-b1']);
    expect(read.blocks).toHaveLength(2);
    read.blocks.forEach((block, i) => {
      const original = s.blocks[i]!;
      const events = s.events.get(original.id)!;
      expect(block.record).toEqual(original);
      expect(block.record.sessionId).toBe('s1');
      expect(block.record.sessionOrder).toBe(i);
      expect(block.events.t).toEqual(events.t);
      expect(block.events.dx).toEqual(events.dx);
      expect(block.events.dy).toEqual(events.dy);
      expect(block.events.t.length).toBeGreaterThan(1000);
      // The tracking samples come back as the typed arrays they were.
      for (const round of block.record.tracking) expect(round.samples.t).toBeInstanceOf(Float64Array);
    });
    // The second block was played at another sensitivity than the first, and the file says which.
    expect(read.blocks[1]!.record.sensitivity).toBe(s.session.planned[1]);
    expect(read.blocks[1]!.record.sensitivity).not.toBe(0.45);
  });

  it('is one line for the session and one per block', () => {
    const s = session();
    const lines = buildSessionExport(s.session, data(s), AT).trimEnd().split('\n');
    expect(lines[0]).toBe('{');
    expect(lines[1]).toBe('"tool": "cs2-sens-bulucu",');
    expect(lines[2]).toBe('"exportKind": "session-raw",');
    expect(lines[3]).toBe(`"exportFormat": ${SESSION_EXPORT_FORMAT},`);
    expect(lines[4]).toBe(`"exportedAt": "${AT}",`);
    expect(lines[5]!.startsWith('"session": {')).toBe(true);
    expect(lines[6]).toBe('"blocks": [');
    expect(lines.slice(7, 9).every((line) => line.startsWith('{"block": {'))).toBe(true);
    expect(lines.slice(9)).toEqual([']', '}']);
  });

  it('refuses a text that is not a session export, or whose blocks are not the session’s', () => {
    const s = session();
    const blocks = data(s);
    expect(() => parseSessionExport('{}')).toThrow('not a session export');
    expect(() => parseSessionExport(buildBlockExport(blocks[0]!.record, blocks[0]!.events, AT))).toThrow('not a session export');
    const text = buildSessionExport(s.session, blocks, AT);
    expect(() => parseSessionExport(text.replace(`"exportFormat": ${SESSION_EXPORT_FORMAT}`, '"exportFormat": 99'))).toThrow('unknown export format: 99');
    expect(() => parseSessionExport(buildSessionExport(s.session, blocks.slice(0, 1), AT))).toThrow('do not belong together');
    expect(() => parseSessionExport(buildSessionExport(s.session, blocks.slice().reverse(), AT))).toThrow('do not belong together');
    const cut = { record: blocks[0]!.record, events: { ...blocks[0]!.events, t: blocks[0]!.events.t.slice(1) } };
    expect(() => parseSessionExport(buildSessionExport(s.session, [cut, blocks[1]!], AT))).toThrow('mouse reports are incomplete');
  });
});
