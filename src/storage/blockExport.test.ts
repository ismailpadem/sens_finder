import { describe, expect, it } from 'vitest';
import { playBlock } from '../tasks/testSim';
import { BLOCK_EXPORT_FORMAT, blockExportFileName, buildBlockExport, parseBlockExport } from './blockExport';
import { makeBlockRecord, type BlockRecord } from './blocks';
import type { StoredEvents } from '../tasks/types';

let made: { record: BlockRecord; events: StoredEvents } | null = null;
/** One simulated block, played once and shared by the tests. */
function block(): { record: BlockRecord; events: StoredEvents } {
  if (!made) {
    const { step, sim } = playBlock({}, { conversion: { sensitivity: 0.45, mYaw: 0.022 } });
    made = makeBlockRecord(step.result(sim.core)!, {
      id: 'b1',
      profileId: 'p1',
      startedAt: '2026-12-09T16:19:56.123Z',
      endedAt: '2026-12-09T16:23:38.000Z',
      declaredDpi: 1600,
      view: { aspectMode: '4:3-stretched', internalResolution: [1280, 960], screenWidth: 1920, screenHeight: 1080, devicePixelRatio: 1 },
      test: false,
    });
  }
  return made;
}

const AT = '2026-12-09T17:00:00.000Z';

describe('raw block export', () => {
  it('carries the whole block and every mouse report, and reads back unchanged', () => {
    const { record, events } = block();
    const text = buildBlockExport(record, events, AT);
    const read = parseBlockExport(text);
    expect(read.exportedAt).toBe(AT);
    expect(read.record).toEqual(record);
    expect(read.events.t).toBeInstanceOf(Float64Array);
    expect(read.events.dx).toBeInstanceOf(Int16Array);
    expect(read.events.t).toEqual(events.t);
    expect(read.events.dx).toEqual(events.dx);
    expect(read.events.dy).toEqual(events.dy);
    expect(read.events.t.length).toBe(record.eventCount);
    expect(read.events.t.length).toBeGreaterThan(5000);
    // The per-frame samples of the tracking rounds are part of the raw data.
    const samples = read.record.tracking[0]!.samples;
    expect(samples.t).toBeInstanceOf(Float64Array);
    expect(samples.t.length).toBeGreaterThan(2900);
    expect(samples.aimYawDeg).toEqual(record.tracking[0]!.samples.aimYawDeg);
    // What each trial's launch was read from is kept with it.
    expect(read.record.flick[0]!.launch).toEqual(record.flick[0]!.launch);
    expect(read.record.movementStartRule).toBe(2);
  });

  it('keeps timestamps to the last digit', () => {
    const { record } = block();
    const events: StoredEvents = {
      t: Float64Array.from([1000.1000000000931, 1000.2249999999767, 123456.78900000011]),
      dx: Int16Array.from([1, -2, 3]),
      dy: Int16Array.from([0, 5, -32000]),
    };
    const read = parseBlockExport(buildBlockExport({ ...record, eventCount: 3 }, events, AT));
    expect(Array.from(read.events.t)).toEqual(Array.from(events.t));
    expect(Array.from(read.events.dy)).toEqual([0, 5, -32000]);
  });

  it('keeps counts that are not whole 16-bit numbers as they were delivered', () => {
    const { record } = block();
    const events: StoredEvents = { t: Float64Array.from([1, 2]), dx: Float64Array.from([0.5, 40000]), dy: Float64Array.from([0, 0]) };
    const read = parseBlockExport(buildBlockExport({ ...record, eventCount: 2 }, events, AT));
    expect(read.events.dx).toBeInstanceOf(Float64Array);
    expect(Array.from(read.events.dx)).toEqual([0.5, 40000]);
  });

  it('is a JSON object with one line per part and a header that names it', () => {
    const { record, events } = block();
    const text = buildBlockExport(record, events, AT);
    const lines = text.trimEnd().split('\n');
    expect(lines[0]).toBe('{');
    expect(lines[lines.length - 1]).toBe('}');
    expect(lines.slice(1, -1).map((line) => line.slice(0, line.indexOf(':')))).toEqual([
      '"tool"',
      '"exportKind"',
      '"exportFormat"',
      '"exportedAt"',
      '"block"',
      '"events"',
    ]);
    const data = JSON.parse(text) as Record<string, unknown>;
    expect(data['tool']).toBe('cs2-sens-bulucu');
    expect(data['exportKind']).toBe('block-raw');
    expect(data['exportFormat']).toBe(BLOCK_EXPORT_FORMAT);
  });

  it('names the file after the start of the block and its sensitivity', () => {
    expect(blockExportFileName(block().record)).toBe('cs2-sens-blok-20261209-161956-sens0.45.json');
    expect(blockExportFileName({ startedAt: '2026-01-02T03:04:05Z', sensitivity: 1.25 })).toBe('cs2-sens-blok-20260102-030405-sens1.25.json');
  });

  it('refuses a file that is not a complete export', () => {
    const { record, events } = block();
    const good = JSON.parse(buildBlockExport(record, events, AT)) as Record<string, any>;
    const text = (change: (data: Record<string, any>) => void): string => {
      const copy = JSON.parse(JSON.stringify(good)) as Record<string, any>;
      change(copy);
      return JSON.stringify(copy);
    };
    expect(() => parseBlockExport('{"reportKind":"block"}')).toThrow('not a block export');
    expect(() => parseBlockExport(text((d) => (d['exportFormat'] = 99)))).toThrow('unknown export format');
    expect(() => parseBlockExport(text((d) => delete d['events']))).toThrow('mouse reports are missing');
    expect(() => parseBlockExport(text((d) => d['events'].t.pop()))).toThrow('mouse reports are incomplete');
    expect(() => parseBlockExport(text((d) => delete d['block']))).toThrow('the block is missing');
    expect(() => parseBlockExport(text((d) => (d['block'].eventCount = 7)))).toThrow('do not belong together');
    expect(() => parseBlockExport('not json')).toThrow();
  });
});
