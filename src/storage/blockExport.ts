/**
 * "Ham bloğu dosyaya aktar": one block with everything that was recorded, the mouse reports
 * included, as a JSON file. The file is written by the browser's own download; nothing leaves
 * the computer. Keys are English.
 */
import type { StoredEvents, TrackSamples } from '../tasks/types';
import type { BlockRecord } from './blocks';

export const BLOCK_EXPORT_FORMAT = 1;
export const BLOCK_EXPORT_KIND = 'block-raw';

const HEADER = { tool: 'cs2-sens-bulucu', exportKind: BLOCK_EXPORT_KIND, exportFormat: BLOCK_EXPORT_FORMAT } as const;

/** Typed arrays are written as plain arrays of numbers; a double survives that unchanged. */
const plain = (_key: string, value: unknown): unknown => (ArrayBuffer.isView(value) ? Array.from(value as unknown as ArrayLike<number>) : value);

/** One value of an export file as JSON text on a single line. */
export const exportText = (value: unknown): string => JSON.stringify(value, plain);

/**
 * The file's text. One line per part, so the parts can be told apart in an editor although
 * the line with the mouse reports is long.
 */
export function buildBlockExport(record: BlockRecord, events: StoredEvents, exportedAt: string): string {
  const parts: Array<[string, unknown]> = [
    ...Object.entries(HEADER),
    ['exportedAt', exportedAt],
    ['block', record],
    ['events', { count: events.t.length, t: events.t, dx: events.dx, dy: events.dy }],
  ];
  return `{\n${parts.map(([key, value]) => `${JSON.stringify(key)}: ${exportText(value)}`).join(',\n')}\n}\n`;
}

/** `cs2-sens-blok-20261209-161956-sens0.45.json`: the block's start, in UTC, and its sensitivity. */
export function blockExportFileName(record: Pick<BlockRecord, 'startedAt' | 'sensitivity'>): string {
  const stamp = record.startedAt.replace(/(\.\d+)?Z$/, '').replace(/[-:]/g, '').replace('T', '-');
  return `cs2-sens-blok-${stamp}-sens${record.sensitivity}.json`;
}

const isNumbers = (value: unknown): value is number[] => Array.isArray(value) && value.every((v) => typeof v === 'number');

function counts(values: number[]): Int16Array | Float64Array {
  const fits = values.every((v) => Number.isInteger(v) && Math.abs(v) <= 32767);
  return fits ? Int16Array.from(values) : Float64Array.from(values);
}

/** Reads an exported file back into the shapes the app works with. Throws when the text is not such a file. */
export function parseBlockExport(text: string): { record: BlockRecord; events: StoredEvents; exportedAt: string } {
  const data = JSON.parse(text) as Record<string, unknown>;
  if (data['tool'] !== HEADER.tool || data['exportKind'] !== BLOCK_EXPORT_KIND) throw new Error('not a block export');
  if (data['exportFormat'] !== BLOCK_EXPORT_FORMAT) throw new Error(`unknown export format: ${String(data['exportFormat'])}`);
  return { ...readBlockPart(data), exportedAt: String(data['exportedAt']) };
}

/** A block and its mouse reports as they stand in an export file (`block`, `events`), with the typed arrays restored. */
export function readBlockPart(data: Record<string, unknown>): { record: BlockRecord; events: StoredEvents } {
  const events = data['events'] as { count?: unknown; t?: unknown; dx?: unknown; dy?: unknown } | undefined;
  if (!events || !isNumbers(events.t) || !isNumbers(events.dx) || !isNumbers(events.dy)) throw new Error('mouse reports are missing');
  if (events.t.length !== events.dx.length || events.t.length !== events.dy.length || events.t.length !== events.count) {
    throw new Error('mouse reports are incomplete');
  }
  const record = data['block'] as BlockRecord;
  if (!record || !Array.isArray(record.flick) || !Array.isArray(record.tracking)) throw new Error('the block is missing');
  if (record.eventCount !== events.t.length) throw new Error('the block and its mouse reports do not belong together');
  for (const round of record.tracking) {
    const samples = round.samples as unknown as Record<keyof TrackSamples, number[]>;
    round.samples = {
      t: Float64Array.from(samples.t),
      targetYawDeg: Float64Array.from(samples.targetYawDeg),
      aimYawDeg: Float64Array.from(samples.aimYawDeg),
      aimPitchDeg: Float64Array.from(samples.aimPitchDeg),
    };
  }
  return { record, events: { t: Float64Array.from(events.t), dx: counts(events.dx), dy: counts(events.dy) } };
}
