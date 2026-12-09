import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { makeBlockRecord, type BlockRecord } from '../storage/blocks';
import { playBlock } from '../tasks/testSim';
import type { BlockResult as Result, DiscardReason } from '../tasks/types';
import { BlockResult } from './PracticeScreen';

let played: Result | null = null;
function result(): Result {
  if (!played) {
    const { step, sim } = playBlock({}, { conversion: { sensitivity: 0.45, mYaw: 0.022 } });
    played = step.result(sim.core)!;
  }
  return played;
}

function record(change: (result: Result) => Result = (r) => r, test = false): BlockRecord {
  return makeBlockRecord(change(result()), {
    id: 'b1',
    profileId: 'p1',
    startedAt: '2026-12-09T16:19:56.123Z',
    endedAt: '2026-12-09T16:23:38.000Z',
    declaredDpi: 1600,
    view: { aspectMode: '4:3-stretched', internalResolution: [1280, 960], screenWidth: 1920, screenHeight: 1080, devicePixelRatio: 1 },
    test,
  }).record;
}

const store = { events: () => Promise.resolve(undefined) };
/** The card as text: tags removed, entities of the quotes and the apostrophe restored. */
const textOf = (block: BlockRecord): string =>
  renderToStaticMarkup(<BlockResult block={block} blocks={store} />)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');

const discards = (flick: DiscardReason[], turns: DiscardReason[]) => (r: Result): Result => ({
  ...r,
  flick: [...r.flick, ...flick.map((reason, i) => ({ ...r.flick[i]!, discarded: reason }))],
  turns: [...r.turns, ...turns.map((reason) => ({ ...r.turns[0]!, discarded: reason }))],
});

describe('block result card', () => {
  it('offers the raw export and shows a clean block as valid, with no discarded trial', () => {
    const html = renderToStaticMarkup(<BlockResult block={record()} blocks={store} />);
    expect(html).toContain('data-export-raw');
    expect(html).toContain('Ham bloğu dosyaya aktar');
    expect(html).toContain('data-block-suspect="no"');
    const text = textOf(record());
    expect(text).toContain('Geçerli');
    expect(text).toContain('Sayılan deneme 36 / 36; atılan 0.');
    expect(text).toContain('Puanlı 42 denemeye karşı 0; sınır %15 (6 deneme)');
    expect(text).toMatch(/En kısa tepki süresi \d+ ms/);
    expect(text).toContain('Hareket başlangıcı kalkış tanımıyla bulundu (kural 2).');
    expect(text).not.toContain('test bloğu');
  });

  it('lists discarded trials by reason and marks the block once they pass the limit', () => {
    const few = textOf(record(discards(['early-start', 'timeout'], ['no-movement'])));
    expect(few).toContain('atılan 2 (erken hareket 1, süre doldu 1)');
    expect(few).toContain('atılan deneme: 1 (hedefe doğru hareket yok 1)');
    expect(few).toContain('Puanlı 42 denemeye karşı 3 (erken hareket 1, hedefe doğru hareket yok 1, süre doldu 1)');
    expect(few).toContain('Geçerli');

    const many = record(discards(Array<DiscardReason>(13).fill('early-start'), Array<DiscardReason>(3).fill('early-start')));
    expect(many.validity.reasons).toEqual(['too-many-discards']);
    const html = renderToStaticMarkup(<BlockResult block={many} blocks={store} />);
    expect(html).toContain('data-suspect-reason="too-many-discards"');
    expect(html).toContain('data-block-suspect="yes"');
    const text = textOf(many);
    expect(text).toContain('Şüpheli');
    expect(text).toContain('Puanlı 42 denemeye karşı 16 (erken hareket 16) deneme atıldı; sınır planlananın %15 kadarı.');
  });

  it('says so when a block was measured with the earlier movement-start rule, or on a test page', () => {
    const { movementStartRule: _rule, ...old } = record();
    const text = textOf({ ...old, format: 1, moveGateCounts: 6.3 });
    expect(text).toContain('Hareket başlangıcı eski tanımla bulundu');
    expect(text).toContain('eşik 6.3 sayım');
    expect(text).toContain('“erken hareket” sayıları güvenilir değil');
    expect(textOf(record((r) => r, true))).toContain('Bu bir test bloğu.');
  });
});
