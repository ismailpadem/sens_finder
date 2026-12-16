import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import sessionText from '../../faz4/cs2-sens-oturum-20261209-200020-sens0.45.json?raw';
import { SCORING } from '../config';
import { blockRows, profileEstimate } from '../session/analysis';
import { estimate, type Estimate } from '../search/estimate';
import { exactSession, exactUnits, performanceAt } from '../search/testData';
import { parseSessionExport } from '../storage/sessionExport';
import type { SessionRecord } from '../storage/sessions';
import { AnswerCard, BlockTableCard, equivalentRows, GraphCard, graphModel, OrderAffectedBanner, parseWeights, proBand, SubScoreCard, subGraphModel, WeightsCard } from './ResultScreen';

const HARDWARE = { dpi: 1600, mYaw: 0.022, mousepadWidthCm: 45 };
/** The values of the first real session: S0 0.45 at 1600 DPI, the lowest held at 100 cm/360. */
const TESTED = [0.45, 0.608, 0.333, 0.26, 0.388, 0.45];
const FAST = { repeats: 100, checks: true, curves: true };

const count = (html: string, needle: string): number => html.split(needle).length - 1;
const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
/** The opening tag that carries the given attribute. */
const tag = (html: string, attribute: string): string => html.match(new RegExp(`<[a-z]+[^>]*${attribute}[^>]*>`))?.[0] ?? '';

/** As much of a session record as the numbering of the graphs reads. */
const record = (id: string, startedAt: string): SessionRecord => ({ id, startedAt }) as unknown as SessionRecord;
const ONE = [record('a', '2026-12-10T18:00:00.000Z')];

const changing = (): Estimate => estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 0.3, c: -1 })], FAST);
const keeping = (): Estimate => estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 0.43, c: -0.45 })], FAST);
const rising = (): Estimate => estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 3, c: -0.6 })], FAST);
/** Sub-scores that pull apart: flick down, tracking in the middle, the turn up. */
function mixed(): Estimate {
  const blocks = TESTED.map((value, order) => ({
    order,
    sensitivity: value,
    units: exactUnits({
      flick: performanceAt({ peak: 0.3, c: -1 }, value, order),
      tracking: performanceAt({ peak: 0.4, c: -2 }, value, order),
      turn: performanceAt({ peak: 4, c: -0.5 }, value, order),
    }),
  }));
  return estimate([{ id: 'a', day: '2026-12-10', s0: 0.45, blocks }], FAST);
}

describe('the sensitivities of the answer', () => {
  it('gives each with its eDPI, cm/360 and its equal at 400, 800 and 1600 DPI', () => {
    const result = changing();
    expect(result.verdict).toBe('change');
    expect(result.recommended).toBe(0.3);
    const rows = equivalentRows(result, HARDWARE);
    expect(rows.map((row) => row.label)).toEqual(['Mevcut sens', 'Önerilen sens', 'Eğrinin tepesi', 'En iyi aralığın alt ucu', 'En iyi aralığın üst ucu']);
    // 0.45 at 1600 DPI: eDPI 720; 914.4 / (1600 × 0.45 × 0.022) = 57.7 cm/360; the same turn at 400 DPI needs 1.8.
    expect(rows[0]!.sens).toBe(0.45);
    expect(rows[0]!.edpi).toBeCloseTo(720, 9);
    expect(rows[0]!.cmPer360).toBeCloseTo(57.727, 3);
    expect(rows[0]!.atDpi[0]!).toBeCloseTo(1.8, 12);
    expect(rows[0]!.atDpi[1]!).toBeCloseTo(0.9, 12);
    expect(rows[0]!.atDpi[2]!).toBeCloseTo(0.45, 12);
    expect(rows[1]!.sens).toBe(0.3);
    expect(rows[1]!.edpi).toBeCloseTo(480, 9);
    expect(rows[1]!.atDpi[1]!).toBeCloseTo(0.6, 12);
    // Every row turns equally fast at every DPI.
    for (const row of rows) row.atDpi.forEach((sens, i) => expect(sens * [400, 800, 1600][i]!).toBeCloseTo(row.edpi, 9));
  });

  it('names the end of the range when the curve has no peak, and no recommendation when there is none', () => {
    const up = equivalentRows(rising(), HARDWARE);
    expect(up.map((row) => row.label)).toEqual(['Mevcut sens', 'Test edilen en yüksek değer (eğri oraya yükseliyor)']);
    expect(up[1]!.sens).toBe(0.608);
    const keep = equivalentRows(keeping(), HARDWARE);
    expect(keep.map((row) => row.label)).toEqual(['Mevcut sens', 'Eğrinin tepesi', 'En iyi aralığın alt ucu', 'En iyi aralığın üst ucu']);
  });

  it('places the band of the professionals at the DPI of the profile', () => {
    // 704–960 eDPI.
    expect(proBand({ dpi: 1600 })).toEqual({ from: 0.44, to: 0.6, label: 'profesyonellerin orta bandı (704–960 eDPI)' });
    expect(proBand({ dpi: 800 })).toMatchObject({ from: 0.88, to: 1.2 });
    expect(proBand({ dpi: 400 })).toMatchObject({ from: 1.76, to: 2.4 });
  });
});

describe('what the graphs draw', () => {
  it('is every fitted block relative to the curve at the current sensitivity, the two markers and the interval of the peak', () => {
    const result = changing();
    const model = graphModel(result, ONE);
    expect(model.points).toHaveLength(6);
    expect(model.points.map((point) => point.sens)).toEqual(TESTED);
    expect(model.points[1]).toMatchObject({ title: 'Oturum 1 · blok 2 · sens 0.608' });
    // Exact blocks lie on the curve: both blocks at the current sensitivity are at 1.
    expect(model.points[0]!.value).toBeCloseTo(1, 6);
    expect(model.points[5]!.value).toBeCloseTo(1, 6);
    expect(model.points[0]!.detail).toBe('mevcut sens’e göre 1.000');
    // exp(ln(0.45 / 0.3)²) = 1.179: the lowest tested value lies a little below the peak.
    expect(model.points[3]!.value).toBeGreaterThan(1.1);
    expect(model.markers).toEqual([
      { sens: 0.45, label: 'mevcut 0.45', kind: 'current' },
      { sens: 0.3, label: 'öneri 0.3', kind: 'target' },
    ]);
    expect(model.interval).toMatchObject({ label: 'tepenin %80 aralığı' });
    expect(model.interval!.from).toBeCloseTo(0.3, 3);
    expect(model.interval!.to).toBeCloseTo(0.3, 3);
  });

  it('labels the best point by what it is', () => {
    expect(graphModel(keeping(), ONE).markers[1]).toMatchObject({ label: 'tepe 0.43', kind: 'target' });
    const up = graphModel(rising(), ONE);
    expect(up.markers[1]).toEqual({ sens: 0.608, label: 'eğrinin en iyi ucu 0.608', kind: 'target' });
    expect(up.interval).toBeNull();
    const none = graphModel(estimate([], FAST), []);
    expect(none.points).toEqual([]);
    expect(none.markers).toHaveLength(1);
  });

  it('numbers the sessions oldest first, whatever order they come in', () => {
    const a = exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 0.3, c: -1 });
    const b = exactSession('b', '2026-12-11', 0.45, TESTED, { peak: 0.3, c: -1 });
    const result = estimate([a, b], FAST);
    const model = graphModel(result, [record('b', '2026-12-11T18:00:00.000Z'), record('a', '2026-12-10T18:00:00.000Z')]);
    expect(model.points).toHaveLength(12);
    expect(model.points[0]!.title).toBe('Oturum 1 · blok 1 · sens 0.45');
    expect(model.points[6]!.title).toBe('Oturum 2 · blok 1 · sens 0.45');
  });

  it('gives every sub-score its own points and best point', () => {
    const result = mixed();
    const subs = result.checks!.subScores;
    const flick = subGraphModel(subs.flick!, result.current, ONE);
    expect(flick.points).toHaveLength(6);
    expect(flick.markers).toEqual([
      { sens: 0.45, label: 'mevcut 0.45', kind: 'current' },
      { sens: subs.flick!.sens, label: 'tepe 0.3', kind: 'target' },
    ]);
    expect(flick.interval).toBeNull();
    expect(subGraphModel(subs.tracking!, result.current, ONE).markers[1]!.label).toBe('tepe 0.4');
    expect(subGraphModel(subs.turn!, result.current, ONE).markers[1]).toMatchObject({ sens: 0.608, label: 'en iyi uç 0.608' });
  });
});

describe('the answer card', () => {
  it('gives the recommended sensitivity in large with its console command', () => {
    const html = renderToStaticMarkup(<AnswerCard result={changing()} hardware={HARDWARE} report={() => '{}'} />);
    expect(html).toContain('data-result-verdict="change"');
    expect(html).toContain('data-result-hero="change"');
    expect(html).toContain('<code>sensitivity 0.3</code>');
    expect(html).toContain('data-equivalents');
    expect(html).toContain('Oturum raporunu kopyala');
    const text = plain(html);
    expect(text).toContain('Önerilen sens: 0.3');
    expect(text).toContain('0.3 önerilen sens · 1600 DPI');
    // 0.3 at 1600 DPI: eDPI 480, 914.4 / (1600 × 0.3 × 0.022) = 86.6 cm/360; 1.2 at 400 DPI and 0.6 at 800.
    expect(text).toContain('Mevcut sens 0.45 720 57.7 1.8 0.9 0.45');
    expect(text).toContain('Önerilen sens 0.3 480 86.6 1.2 0.6 0.3');
    expect(text).toContain('400 DPI’da 800 DPI’da 1600 DPI’da');
    expect(text).toContain('Hesaba giren oturum: 1; puanlı blok: 6; test edilen aralık 0.26–0.608; bootstrap 100 / 100 tekrar.');
    expect(text).not.toContain('Konsol komutu yok');
  });

  it('gives no command when nothing is to be changed', () => {
    const html = renderToStaticMarkup(<AnswerCard result={keeping()} hardware={HARDWARE} report={null} />);
    expect(html).toContain('data-result-verdict="keep"');
    expect(html).toContain('data-result-hero="keep"');
    expect(html).not.toContain('sensitivity ');
    expect(html).not.toContain('Oturum raporunu kopyala');
    const text = plain(html);
    expect(text).toContain('Mevcut sens’in en iyi aralıkta, değiştirmene gerek yok.');
    expect(text).toContain('0.45 mevcut sens kalıyor · 1600 DPI');
    expect(text).toContain('Konsol komutu yok: oyunda değiştirilecek bir şey yok.');
    expect(text).toContain('Eğrinin tepesi 0.43 ');
  });

  it('gives neither a command nor a large number when the range has to be widened or the blocks are too few', () => {
    const up = renderToStaticMarkup(<AnswerCard result={rising()} hardware={HARDWARE} report={null} />);
    expect(up).toContain('data-result-verdict="extend-up"');
    expect(up).not.toContain('data-result-hero');
    expect(up).not.toContain('sensitivity ');
    expect(up).toContain('data-equivalents');
    const none = renderToStaticMarkup(<AnswerCard result={estimate([], FAST)} hardware={HARDWARE} report={null} />);
    expect(none).toContain('data-result-verdict="insufficient"');
    expect(none).not.toContain('data-result-hero');
    expect(none).not.toContain('data-equivalents');
    expect(plain(none)).toContain('Henüz sonuç yok');
  });
});

describe('the graph cards', () => {
  it('draw the composite against the sensitivity with the band of the professionals when it is in view', () => {
    const html = renderToStaticMarkup(<GraphCard result={changing()} sessions={ONE} hardware={HARDWARE} />);
    expect(html).toContain('data-chart="main"');
    expect(count(html, 'data-chart-point')).toBe(6);
    expect(count(html, 'data-chart-line')).toBe(1);
    expect(count(html, 'data-chart-band')).toBe(1);
    expect(count(html, 'data-chart-span')).toBe(1);
    expect(html).toContain('>öneri 0.3<');
    const text = plain(html);
    expect(text).toContain('Profesyonellerin orta bandı 704–960 eDPI, bu DPI’da 0.44–0.6 sens eder.');
    expect(text).toContain('Dikey eksen, bileşik puanın mevcut sens’teki (0.45) eğri değerine oranıdır');
    // At 400 DPI the same sensitivities are far below the band: it is named, not drawn.
    const low = renderToStaticMarkup(<GraphCard result={changing()} sessions={ONE} hardware={{ ...HARDWARE, dpi: 400 }} />);
    expect(count(low, 'data-chart-span')).toBe(0);
    expect(plain(low)).toContain('Profesyonellerin orta bandı (704–960 eDPI; bu DPI’da 1.76–2.4 sens) test edilen aralığın dışında kalıyor.');
  });

  it('draw nothing without a curve', () => {
    expect(renderToStaticMarkup(<GraphCard result={estimate([], FAST)} sessions={[]} hardware={HARDWARE} />)).toBe('');
    // Asked for without the curves: the same answer, and no graph.
    const bare = estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 0.3, c: -1 })], { repeats: 100, checks: true });
    expect(bare.curve).toBeNull();
    expect(renderToStaticMarkup(<GraphCard result={bare} sessions={ONE} hardware={HARDWARE} />)).toBe('');
  });

  it('show the curve of every sub-score on its own, to one vertical scale, with the table', () => {
    const result = mixed();
    const html = renderToStaticMarkup(<SubScoreCard result={result} sessions={ONE} weights={SCORING.WEIGHTS} />);
    expect(html).toContain('data-subscore-charts');
    for (const name of ['flick', 'tracking', 'turn']) expect(html).toContain(`data-subscore-chart="${name}"`);
    expect(count(html, 'data-chart="compact"')).toBe(3);
    expect(count(html, 'data-chart-point')).toBe(18);
    expect(count(html, 'data-chart-line')).toBe(3);
    expect(html).toContain('data-subscore-table');
    const text = plain(html);
    expect(text).toContain('Flick · ağırlık 0.70');
    expect(text).toContain('Takip · ağırlık 0.20');
    expect(text).toContain('Geniş dönüş · ağırlık 0.10');
    expect(text).toMatch(/Flick \(kalkış → atış\) 0\.70 tepe 0\.3 \+%17\.9 \(\+%17\.9 … \+%17\.9\)/);
    // exp(2 × ln(0.45 / 0.4)²) − 1 = 2.8%.
    expect(text).toMatch(/Takip 0\.20 tepe 0\.4 \+%2\.8 \(\+%2\.8 … \+%2\.8\)/);
    expect(text).toMatch(/Geniş dönüş 0\.10 tepe yok; test edilen en yüksek değere \(0\.608\) doğru yükseliyor \+%\d+\.\d /);
    expect(text).toMatch(/Flick \(hedef → atış\) — tepe /);
    expect(text).toContain('Bileşik 1.00');
    // The same vertical ticks in all three graphs.
    const ticks = (name: string): string[] => {
      const part = html.slice(html.indexOf(`data-subscore-chart="${name}"`));
      const svg = part.slice(0, part.indexOf('</svg>'));
      // In a small graph only the labels of the vertical axis end at their anchor.
      return [...svg.matchAll(/text-anchor="end">([^<]+)</g)].map((match) => match[1]!);
    };
    expect(ticks('flick').length).toBeGreaterThan(1);
    expect(ticks('tracking')).toEqual(ticks('flick'));
    expect(ticks('turn')).toEqual(ticks('flick'));
  });

  it('show other weights where they are in use, and nothing without the checks', () => {
    const weights = { flick: 0.5, tracking: 0.3, turn: 0.2 };
    const text = plain(renderToStaticMarkup(<SubScoreCard result={mixed()} sessions={ONE} weights={weights} />));
    expect(text).toContain('Flick · ağırlık 0.50');
    expect(text).toContain('Takip 0.30 ');
    expect(renderToStaticMarkup(<SubScoreCard result={estimate([], FAST)} sessions={[]} weights={weights} />)).toBe('');
    const unchecked = estimate([exactSession('a', '2026-12-10', 0.45, TESTED, { peak: 0.3, c: -1 })], { repeats: 100 });
    expect(renderToStaticMarkup(<SubScoreCard result={unchecked} sessions={ONE} weights={weights} />)).toBe('');
  });
});

describe('the weights of the composite', () => {
  it('are read from what was typed', () => {
    expect(parseWeights('0.7', '0.2', '0.1')).toEqual({ flick: 0.7, tracking: 0.2, turn: 0.1 });
    // A decimal comma is accepted; a sub-score may be switched off.
    expect(parseWeights('0,5', '1', '0')).toEqual({ flick: 0.5, tracking: 1, turn: 0 });
    expect(parseWeights('0', '0', '0')).toBeNull();
    expect(parseWeights('-1', '0.2', '0.1')).toBeNull();
    expect(parseWeights('10.5', '0.2', '0.1')).toBeNull();
    expect(parseWeights('', '0.2', '0.1')).toBeNull();
    expect(parseWeights('abc', '0.2', '0.1')).toBeNull();
    expect(parseWeights('10', '0', '0')).toEqual({ flick: 10, tracking: 0, turn: 0 });
  });

  it('are shown with their shares and where the curve stands with them', () => {
    const html = renderToStaticMarkup(<WeightsCard weights={SCORING.WEIGHTS} custom={false} preview={(weights) => `tepe ${weights.flick}`} onSave={() => Promise.resolve()} />);
    expect(tag(html, 'data-weight="flick"')).toContain('value="0.7"');
    expect(tag(html, 'data-weight="tracking"')).toContain('value="0.2"');
    expect(tag(html, 'data-weight="turn"')).toContain('value="0.1"');
    // Nothing was changed: nothing to save, and nothing to go back to.
    expect(tag(html, 'data-weights-save')).toContain('disabled');
    expect(tag(html, 'data-weights-reset')).toContain('disabled');
    const text = plain(html);
    expect(text).toContain('Varsayılan: flick 0.7, takip 0.2, geniş dönüş 0.1.');
    expect(text).toContain('üç gerçek oturumdan sonra gözden geçirilecek');
    expect(text).toContain('Paylar: flick %70.0, takip %20.0, geniş dönüş %10.0. Bu ağırlıklarla eğri: tepe 0.7.');
    expect(text).toContain('Bu profilde varsayılan ağırlıklar kullanılıyor.');
  });

  it('can be put back once they were changed, and say so', () => {
    const html = renderToStaticMarkup(<WeightsCard weights={{ flick: 1, tracking: 1, turn: 2 }} custom preview={null} onSave={() => Promise.resolve()} />);
    expect(tag(html, 'data-weights-reset')).toContain('<button');
    expect(tag(html, 'data-weights-reset')).not.toContain('disabled');
    expect(tag(html, 'data-weights-save')).toContain('disabled');
    const text = plain(html);
    expect(text).toContain('Paylar: flick %25.0, takip %25.0, geniş dönüş %50.0.');
    expect(text).not.toContain('Bu ağırlıklarla eğri');
    expect(text).toContain('Bu profilde varsayılandan farklı ağırlıklar kullanılıyor.');
  });
});

/**
 * The first real session as the screen shows it since 16 December 2026: its third block (0.608,
 * played right after 0.333) is left out by the order rule. What it said with every block, on
 * 9 December, is pinned in src/session/realSession.test.ts.
 */
describe('the first real session on the result screen', () => {
  const exported = parseSessionExport(sessionText);
  const sessions = [exported.session];
  const records = exported.blocks.map((block) => block.record);
  let cached: Estimate | null = null;
  const result = (): Estimate => (cached ??= profileEstimate(sessions, records, SCORING.WEIGHTS, true)!);

  it('says to keep 0.45, without a console command', () => {
    const html = renderToStaticMarkup(<AnswerCard result={result()} hardware={HARDWARE} report={null} />);
    expect(html).toContain('data-result-verdict="keep"');
    expect(html).toContain('data-result-hero="keep"');
    expect(html).not.toContain('sensitivity ');
    const text = plain(html);
    expect(text).toContain('Mevcut sens’in en iyi aralıkta, değiştirmene gerek yok.');
    expect(text).toContain('Mevcut sens 0.45 720 57.7 1.8 0.9 0.45');
    // The peak at 0.345: eDPI 552, 75.3 cm/360; the same turn at 400 DPI needs 1.38.
    expect(text).toContain('Eğrinin tepesi 0.345 552 75.3 1.38 0.69 0.345');
    expect(text).toContain('En iyi aralığın alt ucu 0.283 453 91.7 1.133 0.567 0.283');
    expect(text).toContain('En iyi aralığın üst ucu 0.42 672 61.9 1.68 0.84 0.42');
    expect(text).toContain('kazancı +%5.7 (%80 aralık −%2.7 … +%15.2)');
    // Without the block at 0.608 nothing above S0 is left: the interval of the peak reaches both ends.
    expect(text).toContain('Hesaba giren oturum: 1; puanlı blok: 5; test edilen aralık 0.26–0.45; bootstrap 1000 / 1000 tekrar.');
    expect(text).toContain('Tepenin %80 aralığı test edilen en yüksek değere (0.45) dayanıyor');
    expect(text).toContain('Aralıklar eğrinin artıklarına göre genişletildi (λ = 1.13)');
    // How much the answer rests on a single block: each one taken out in turn, the curve fitted again with the trend
    // terms of the full fit. Five blocks of one session: taking out the first at S0 moves the answer furthest.
    expect(text).toContain(
      'Tek blok çıkarılınca (her blok sırayla çıkarılıp eğri yeniden uydurulur, oturumların eğilim terimleri tam uydurmadaki gibi kalır; 5 kez): tepe 0.281–0.404, kazanç +%0.7 … +%44.8. ' +
        'En çok etkileyen blok: oturum 1, blok 1 (sens 0.45); o çıkınca tepe 0.334, kazanç +%44.8.',
    );
  });

  it('draws its five fitted blocks, the curve with its band, the interval of the peak and the band of the professionals', () => {
    const r = result();
    const html = renderToStaticMarkup(<GraphCard result={r} sessions={sessions} hardware={HARDWARE} />);
    expect(count(html, 'data-chart-point')).toBe(5);
    expect(count(html, 'data-chart-line')).toBe(1);
    expect(count(html, 'data-chart-band')).toBe(1);
    expect(count(html, 'data-chart-interval')).toBe(1);
    expect(count(html, 'data-chart-span')).toBe(1);
    expect(plain(html)).toContain('Bant, bootstrap’teki eğrilerin (eğrinin artıklarına göre genişletilmiş, λ = 1.13) her sens’teki %80 aralığıdır');
    // With λ = 1 nothing was widened, and the caption says so.
    const unwidened = renderToStaticMarkup(<GraphCard result={{ ...r, bootstrap: { ...r.bootstrap!, inflation: 1 } }} sessions={sessions} hardware={HARDWARE} />);
    expect(plain(unwidened)).toContain('Bant, bootstrap’teki eğrilerin (eğrinin artıklarına göre denetlenmiş, genişletme gerekmemiş, λ = 1.00) her sens’teki %80 aralığıdır');
    expect(html).toContain('>mevcut 0.45<');
    expect(html).toContain('>tepe 0.345<');
    // The curve is 1 at the current sensitivity, and the gain is what it reaches at its peak.
    const curve = r.curve!;
    expect(curve.sens[0]).toBeCloseTo(0.26, 9);
    expect(curve.sens[curve.sens.length - 1]).toBeCloseTo(0.45, 9);
    expect(Math.max(...curve.fitted) - 1).toBeCloseTo(r.gain!.value, 3);
    // The band holds 1.00 at the peak: the gain is not to be trusted, which is what the verdict says.
    const top = curve.fitted.indexOf(Math.max(...curve.fitted));
    expect(curve.low![top]!).toBeLessThan(1);
    expect(curve.high![top]!).toBeGreaterThan(1);
    // The points of the graph are the last column of the block table; the block left out has none.
    const rows = blockRows(exported.session, records, r);
    expect(rows.map((row) => row.relative === null)).toEqual([false, false, true, false, false, false]);
    expect(rows.filter((row) => row.relative !== null).map((row) => row.relative!.toFixed(3))).toEqual(graphModel(r, sessions).points.map((point) => point.value.toFixed(3)));
  });

  it('shows where each sub-score pulls: every one to a peak below 0.45 once the block at 0.608 is left out', () => {
    const r = result();
    const subs = r.checks!.subScores;
    expect(subs.flick!.kind).toBe('peak');
    expect(subs.flick!.sens).toBeCloseTo(0.308, 3);
    expect(subs.tracking!.kind).toBe('peak');
    expect(subs.tracking!.sens).toBeCloseTo(0.36, 2);
    expect(subs.turn!.kind).toBe('peak');
    expect(subs.turn!.sens).toBeCloseTo(0.396, 3);
    const html = renderToStaticMarkup(<SubScoreCard result={r} sessions={sessions} weights={SCORING.WEIGHTS} />);
    expect(count(html, 'data-chart="compact"')).toBe(3);
    expect(count(html, 'data-chart-point')).toBe(15);
    const text = plain(html);
    // The intervals are widened by the residuals: the composite's by λ = 1.13, tracking's by its own 1.23; flick and turn need none.
    expect(text).toContain('Flick (kalkış → atış) 0.70 tepe 0.308 +%6.6 (−%3.5 … +%16.9) 1.00');
    expect(text).toContain('Takip 0.20 tepe 0.36 +%8.4 (−%4.9 … +%26.7) 1.23');
    expect(text).toContain('Geniş dönüş 0.10 tepe 0.396 +%2.6 (−%4.3 … +%14.4) 1.00');
    expect(text).toContain('Bileşik 1.00 tepe 0.345 +%5.7 (−%2.7 … +%15.2) 1.13');
    expect(text).toContain('Her aralık, o alt puanın kendi eğrisinin artıklarına göre genişletildi');
    console.log(
      'sub-score gains',
      JSON.stringify(Object.fromEntries(Object.entries(subs).map(([name, reading]) => [name, reading ? { kind: reading.kind, sens: reading.sens, gain: reading.gain } : null]))),
    );
  });

  it('lists every block with what the graph draws for it, and marks the one the order rule left out', () => {
    const r = result();
    const rows = blockRows(exported.session, records, r).map((row) => ({ ...row, number: 1, day: '09.12.2026', excluded: false }));
    const html = renderToStaticMarkup(<BlockTableCard sessions={1} rows={rows} diagnostics={new Map()} />);
    expect(html).toContain('data-block-table');
    expect(count(html, 'data-block-row')).toBe(6);
    const text = plain(html);
    // Composite of the blocks in the order they were played, within the five that enter the session's mean.
    for (const [order, sens, composite] of [
      [1, '0.45', '0.927'],
      [2, '0.333', '0.960'],
      [4, '0.388', '1.083'],
      [5, '0.26', '1.015'],
      [6, '0.45', '1.014'],
    ] as const) {
      expect(text).toMatch(new RegExp(`1 · 09\\.12\\.2026 ${order} ${sens.replace('.', '\\.')} \\d+\\.\\d ${composite.replace('.', '\\.')} \\d\\.\\d{3} `));
    }
    // The block at 0.608 keeps its own scores (6.13 bit/s, 3.7% below the mean of the two at S0) but has no composite.
    expect(text).toContain('1 · 09.12.2026 3 0.608 42.7 — — 6.13 %94');
    expect(count(html, 'data-order-affected')).toBe(1);
    expect(text).toContain('geçerli · sıradan etkilenmiş: S0’ın altındaki 2. bloktan hemen sonra S0’ın üstünde oynandı, eğriye girmedi');
    expect(text).toContain('Sıradan etkilenmiş: 3. blok S0’ın üstünde ve 2. blok S0’ın altındaysa 3. blok eğriye ve oturum ortalamasına girmez; ham verisi durur.');
    // Above the table the result screen names it.
    const banner = plain(renderToStaticMarkup(<OrderAffectedBanner rows={rows} />));
    expect(banner).toContain('Sıradan etkilenmiş sayılan 1 blok eğriye ve oturum ortalamasına girmedi: oturum 1 blok 3 (0.608).');
    // Not for a session left out of the calculation, and not when there is none.
    expect(renderToStaticMarkup(<OrderAffectedBanner rows={rows.map((row) => ({ ...row, excluded: true }))} />)).toBe('');
    expect(renderToStaticMarkup(<OrderAffectedBanner rows={rows.map((row) => ({ ...row, orderAffected: false }))} />)).toBe('');
    const muted = renderToStaticMarkup(<BlockTableCard sessions={1} rows={rows.map((row) => ({ ...row, excluded: true }))} diagnostics={new Map()} />);
    expect(count(muted, 'class="row-muted"')).toBe(6);
    expect(plain(muted)).toContain('hesap dışı · ');
  });
});
