/**
 * "Oturumu dosyaya aktar": one session with everything that was recorded in its blocks, the
 * mouse reports included, as a single JSON file. The file is written by the browser's own
 * download; nothing leaves the computer. Keys are English.
 */
import type { StoredEvents } from '../tasks/types';
import { exportText, readBlockPart } from './blockExport';
import type { BlockRecord } from './blocks';
import type { SessionRecord } from './sessions';

export const SESSION_EXPORT_FORMAT = 1;
export const SESSION_EXPORT_KIND = 'session-raw';

const HEADER = { tool: 'cs2-sens-bulucu', exportKind: SESSION_EXPORT_KIND, exportFormat: SESSION_EXPORT_FORMAT } as const;

export interface SessionBlockData {
  record: BlockRecord;
  events: StoredEvents;
}

/** The file's text: the header and the session on lines of their own, then one line per block. */
export function buildSessionExport(session: SessionRecord, blocks: readonly SessionBlockData[], exportedAt: string): string {
  const head = [...Object.entries(HEADER), ['exportedAt', exportedAt], ['session', session]].map(([key, value]) => `${JSON.stringify(key)}: ${exportText(value)}`);
  const lines = blocks.map(({ record, events }) => `{"block": ${exportText(record)}, "events": ${exportText({ count: events.t.length, t: events.t, dx: events.dx, dy: events.dy })}}`);
  return `{\n${head.join(',\n')},\n"blocks": [\n${lines.join(',\n')}\n]\n}\n`;
}

/** `cs2-sens-oturum-20261210-181500-sens0.45.json`: the session's start, in UTC, and its S0. */
export function sessionExportFileName(session: Pick<SessionRecord, 'startedAt' | 's0'>): string {
  const stamp = session.startedAt.replace(/(\.\d+)?Z$/, '').replace(/[-:]/g, '').replace('T', '-');
  return `cs2-sens-oturum-${stamp}-sens${session.s0}.json`;
}

/** A session with its blocks as they stand in an export file. */
export interface ExportedSession {
  session: SessionRecord;
  blocks: SessionBlockData[];
}

/** Reads an exported file back into the shapes the app works with. Throws when the text is not such a file. */
export function parseSessionExport(text: string): ExportedSession & { exportedAt: string } {
  const data = JSON.parse(text) as Record<string, unknown>;
  if (data['tool'] !== HEADER.tool || data['exportKind'] !== SESSION_EXPORT_KIND) throw new Error('not a session export');
  if (data['exportFormat'] !== SESSION_EXPORT_FORMAT) throw new Error(`unknown export format: ${String(data['exportFormat'])}`);
  return { ...readSessionPart(data), exportedAt: String(data['exportedAt']) };
}

/** A session and its blocks as they stand in an export file (`session`, `blocks`), with the typed arrays restored. */
function readSessionPart(data: Record<string, unknown>): ExportedSession {
  const session = data['session'] as SessionRecord | undefined;
  const parts = data['blocks'];
  if (!session || !Array.isArray(session.planned) || !Array.isArray(session.blockIds)) throw new Error('the session is missing');
  if (!Array.isArray(parts)) throw new Error('the blocks are missing');
  const blocks = parts.map((part) => readBlockPart(part as Record<string, unknown>));
  const ids = blocks.map((block) => block.record.id);
  if (ids.length !== session.blockIds.length || ids.some((id, i) => id !== session.blockIds[i])) throw new Error('the session and its blocks do not belong together');
  return { session, blocks };
}

export const SESSIONS_EXPORT_FORMAT = 1;
export const SESSIONS_EXPORT_KIND = 'sessions-raw';

/**
 * "Tüm oturumları dosyaya aktar": every session of a profile in one file. The text is returned
 * in pieces, one per session, for the browser to join: with the mouse reports a session is
 * several megabytes, and the whole file is never held as one string.
 */
export function buildSessionsExport(sessions: readonly ExportedSession[], exportedAt: string): string[] {
  const head = [
    ['tool', HEADER.tool],
    ['exportKind', SESSIONS_EXPORT_KIND],
    ['exportFormat', SESSIONS_EXPORT_FORMAT],
    ['exportedAt', exportedAt],
  ].map(([key, value]) => `${JSON.stringify(key)}: ${exportText(value)}`);
  const parts = sessions.map(({ session, blocks }, index) => {
    const lines = blocks.map(({ record, events }) => `{"block": ${exportText(record)}, "events": ${exportText({ count: events.t.length, t: events.t, dx: events.dx, dy: events.dy })}}`);
    return `{"session": ${exportText(session)},\n"blocks": [\n${lines.join(',\n')}\n]}${index < sessions.length - 1 ? ',' : ''}\n`;
  });
  return [`{\n${head.join(',\n')},\n"sessions": [\n`, ...parts, ']\n}\n'];
}

/** `cs2-sens-oturumlar-20261210-181500-3.json`: when the file was written, in UTC, and how many sessions it holds. */
export function sessionsExportFileName(exportedAt: string, count: number): string {
  const stamp = exportedAt.replace(/(\.\d+)?Z$/, '').replace(/[-:]/g, '').replace('T', '-');
  return `cs2-sens-oturumlar-${stamp}-${count}.json`;
}

/**
 * Reads a file for the import: one exported session, or a file with several. Throws when the
 * text is neither.
 */
export function parseSessionsFile(text: string): ExportedSession[] {
  const data = JSON.parse(text) as Record<string, unknown>;
  if (data === null || typeof data !== 'object' || data['tool'] !== HEADER.tool) throw new Error('not a file of this app');
  if (data['exportKind'] === SESSION_EXPORT_KIND) {
    if (data['exportFormat'] !== SESSION_EXPORT_FORMAT) throw new Error(`unknown export format: ${String(data['exportFormat'])}`);
    return [readSessionPart(data)];
  }
  if (data['exportKind'] === SESSIONS_EXPORT_KIND) {
    if (data['exportFormat'] !== SESSIONS_EXPORT_FORMAT) throw new Error(`unknown export format: ${String(data['exportFormat'])}`);
    const parts = data['sessions'];
    if (!Array.isArray(parts)) throw new Error('the sessions are missing');
    return parts.map((part) => readSessionPart(part as Record<string, unknown>));
  }
  throw new Error('not a session export');
}
