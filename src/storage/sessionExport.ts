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

/** Reads an exported file back into the shapes the app works with. Throws when the text is not such a file. */
export function parseSessionExport(text: string): { session: SessionRecord; blocks: SessionBlockData[]; exportedAt: string } {
  const data = JSON.parse(text) as Record<string, unknown>;
  if (data['tool'] !== HEADER.tool || data['exportKind'] !== SESSION_EXPORT_KIND) throw new Error('not a session export');
  if (data['exportFormat'] !== SESSION_EXPORT_FORMAT) throw new Error(`unknown export format: ${String(data['exportFormat'])}`);
  const session = data['session'] as SessionRecord | undefined;
  const parts = data['blocks'];
  if (!session || !Array.isArray(session.planned) || !Array.isArray(session.blockIds)) throw new Error('the session is missing');
  if (!Array.isArray(parts)) throw new Error('the blocks are missing');
  const blocks = parts.map((part) => readBlockPart(part as Record<string, unknown>));
  const ids = blocks.map((block) => block.record.id);
  if (ids.length !== session.blockIds.length || ids.some((id, i) => id !== session.blockIds[i])) throw new Error('the session and its blocks do not belong together');
  return { session, blocks, exportedAt: String(data['exportedAt']) };
}
