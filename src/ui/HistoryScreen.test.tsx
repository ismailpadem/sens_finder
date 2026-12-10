import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { historyRows, type HistoryRow } from '../session/history';
import { playStoredSession, type StoredSession } from '../session/testSession';
import { estimate, type Estimate } from '../search/estimate';
import { exactSession } from '../search/testData';
import type { ImportOutcome } from '../storage/sessionImport';
import { importLine, progressEntries, ProgressTable, refusalText, SessionsTable, shortTarget } from './HistoryScreen';
import { localTime } from './format';

const FAST = { repeats: 60 };
const TESTED = [0.45, 0.608, 0.333, 0.26, 0.388, 0.45];

const count = (html: string, needle: string): number => html.split(needle).length - 1;
const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

let a: StoredSession | null = null;
let b: StoredSession | null = null;
const first = (): StoredSession => (a ??= playStoredSession('s1', '2026-12-10T18:15:00.000Z'));
/** A test session of the next day, broken off a few trials into its second block. */
function cut(): StoredSession {
  if (!b) {
    let rested = false;
    let inSecond = false;
    b = playStoredSession(
      's2',
      '2026-12-11T19:00:00.000Z',
      { seed: 5, target: 1.6 },
      {
        onFrame: (_frame, hud) => {
          if (hud.title === 'Mola') rested = true;
          if (rested && hud.title.startsWith('B')) inSecond = true;
          return !(inSecond && hud.progress.includes('· 5 / 36'));
        },
      },
      true,
    );
  }
  return b;
}
const rows = (excludeFirst = false): HistoryRow[] =>
  historyRows(
    [excludeFirst ? { ...first().session, excluded: true } : first().session, { ...cut().session, importedAt: '2026-12-12T08:00:00.000Z' }],
    [...first().blocks, ...cut().blocks],
    FAST,
  );

describe('the words of the history screen', () => {
  it('name T in a few words', () => {
    const at = (peak: number, c: number): Estimate => estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak, c })], FAST);
    expect(shortTarget(at(0.3, -1))).toBe('tepe 0.3');
    expect(shortTarget(at(3, -0.6))).toBe('en yüksek uç 0.608');
    expect(shortTarget(at(0.05, -0.6))).toBe('en düşük uç 0.26');
    expect(shortTarget(estimate([], FAST))).toBe('—');
    expect(shortTarget(null)).toBe('—');
  });

  it('say why a session of a file was not taken in', () => {
    expect(refusalText({ kind: 'exists', sameProfile: true })).toBe('zaten bu profilde kayıtlı');
    expect(refusalText({ kind: 'exists', sameProfile: false })).toBe('başka bir profilde kayıtlı');
    expect(refusalText({ kind: 'format', detail: 'blocks format 9' })).toBe('tanınmayan kayıt biçimi (blocks format 9)');
    expect(refusalText({ kind: 'empty' })).toBe('blok içermiyor');
    expect(refusalText({ kind: 'dpi', file: 800, profile: 1600 })).toBe('dosyada 800 DPI, bu profilde 1600 DPI: sens değerleri karşılaştırılamaz');
    expect(refusalText({ kind: 'm-yaw', file: 0.0165, profile: 0.022 })).toBe('dosyada m_yaw 0.0165, bu profilde 0.022: sens değerleri karşılaştırılamaz');
    expect(refusalText({ kind: 'aspect', file: '16:9', profile: '4:3-stretched' })).toBe('dosyada 16:9, bu profilde 4:3-stretched görüntü modu');
    expect(refusalText({ kind: 'test' })).toBe('test kipinde kaydedilmiş; normal açılan sayfanın sonuçlarına giremez');
  });

  it('give one line per session of an imported file', () => {
    const session = first().session;
    const taken: ImportOutcome = { session, blocks: 6, refusal: null };
    expect(importLine(taken)).toBe(`${localTime(session.startedAt)} · S0 1.25: içe aktarıldı (6 blok).`);
    const refused: ImportOutcome = { session, blocks: 0, refusal: { kind: 'exists', sameProfile: true } };
    expect(importLine(refused)).toBe(`${localTime(session.startedAt)} · S0 1.25: içe aktarılmadı (zaten bu profilde kayıtlı).`);
  });
});

describe('the tables of the history screen', () => {
  it('list every session with what can be done with it', () => {
    const html = renderToStaticMarkup(<SessionsTable rows={rows()} busy={false} onExclude={() => undefined} onExport={() => undefined} onDelete={() => undefined} />);
    expect(html).toContain('data-history-table');
    expect(html).toContain('data-history-row="s1" data-history-included="true"');
    expect(html).toContain('data-history-row="s2" data-history-included="true"');
    expect(count(html, 'data-history-exclude')).toBe(2);
    expect(count(html, 'data-history-export')).toBe(2);
    expect(count(html, 'data-history-delete')).toBe(2);
    expect(html).not.toContain('disabled');
    const text = plain(html);
    const tested = `${Math.min(...first().session.planned)}–${Math.max(...first().session.planned)}`;
    expect(text).toContain(`1 ${localTime('2026-12-10T18:15:00.000Z')} 1.25 S0 (ilk oturum düzeni) tamamlandı 7 / 7 ${tested} evet Hesaptan çıkar Dosyaya aktar Sil`);
    // One scored block of two played: stored and listed, but no part of the curve.
    expect(text).toContain(`2 ${localTime('2026-12-11T19:00:00.000Z')} · test · içe aktarıldı 1.25 T = 1.6 yarıda kaldı 1 / 2 `);
    expect(text).toContain('eğriye girmiyor (3 puanlı bloktan az) Hesaptan çıkar');
  });

  it('mark a session left out and offer to take it back in', () => {
    const html = renderToStaticMarkup(<SessionsTable rows={rows(true)} busy onExclude={() => undefined} onExport={null} onDelete={null} />);
    expect(html).toContain('class="row-muted" data-history-row="s1" data-history-included="false"');
    expect(count(html, 'data-history-exclude')).toBe(2);
    expect(count(html, 'disabled=""')).toBe(2);
    expect(html).not.toContain('data-history-export');
    expect(html).not.toContain('data-history-delete');
    const text = plain(html);
    expect(text).toContain('hayır (çıkarıldı) Hesaba kat');
  });

  it('show how the combined estimate stood after each session in the calculation', () => {
    const all = rows();
    const html = renderToStaticMarkup(<ProgressTable rows={all} />);
    expect(html).toContain('data-progress-table');
    expect(html).toContain(`data-progress-row="1" data-progress-verdict="${all[0]!.after!.verdict}"`);
    expect(html).toContain(`data-progress-row="2" data-progress-verdict="${all[1]!.after!.verdict}"`);
    const text = plain(html);
    // The first row has nothing before it; the second session adds no scored block to the curve, so T does not move.
    expect(text).toContain(`1 1 ${shortTarget(all[0]!.after)} `);
    expect(text).toContain(`2 1 ${shortTarget(all[1]!.after)} `);
    expect(text).toContain('+%0.0');
    // A session left out has no row.
    const fewer = renderToStaticMarkup(<ProgressTable rows={rows(true)} />);
    expect(fewer).not.toContain('data-progress-row="1"');
    expect(fewer).toContain('data-progress-row="2" data-progress-verdict="insufficient"');
    expect(plain(fewer)).toContain('henüz sonuç yok');
  });

  it('give the graph one entry per session that has a best point', () => {
    const all = rows();
    const entries = progressEntries(all);
    expect(entries.map((entry) => entry.number)).toEqual([1, 2]);
    expect(entries[0]).toMatchObject({ target: all[0]!.after!.target!.sens, s0: 1.25, title: `Oturum 1 sonrası: ${shortTarget(all[0]!.after)}` });
    expect(entries[0]!.interval).toEqual(all[0]!.after!.peak ? all[0]!.after!.peak.interval : null);
    expect(entries[0]!.detail).toMatch(/S0 1\.25$/);
    // Without the first session nothing has a best point yet.
    expect(progressEntries(rows(true))).toEqual([]);
    expect(progressEntries([])).toEqual([]);
  });
});
