import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { blockDiagnostics, type BlockDiagnostics } from '../scoring/diagnostics';
import { blockRows, sessionInputs } from '../session/analysis';
import { playStoredSession, TEST_HARDWARE, type StoredSession } from '../session/testSession';
import { estimate, type Estimate, type PeakEstimate, type SessionInput } from '../search/estimate';
import { exactSession, exactUnits, firstSession, performanceAt } from '../search/testData';
import { EstimateCard, relativeRows, SessionResult, verdictText } from './SessionScreen';

const HARDWARE = { ...TEST_HARDWARE, mousepadWidthCm: 45 };
const WIDE = [1, 1.35, 1 / 1.35, 1.82, 1.16, 1];
const FAST = { repeats: 100, checks: true };

/** Tags removed, entities of the quotes and the apostrophe restored. */
const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const all = (result: Estimate, hardware = HARDWARE): string => {
  const text = verdictText(result, hardware);
  return [text.headline, ...text.lines, ...text.warnings].join('\n');
};

describe('the answer in words', () => {
  it('recommends a sensitivity, rounded to two decimals, with its range, gain and confidence', () => {
    const result = estimate([exactSession('a', '2026-12-10', 1, WIDE, { peak: 1.3, c: -1 })], FAST);
    const text = verdictText(result, HARDWARE);
    expect(text.state).toBe('pass');
    expect(text.headline).toBe('Önerilen sens: 1.3');
    // 914.4 / (800 × 1.3 × 0.022) = 39.97 cm/360; eDPI 1040.
    expect(text.lines[0]).toBe('40.0 cm/360, eDPI 1040 (beyan edilen DPI’a göre: 800).');
    expect(text.lines[1]).toBe('Eğrinin tepesi 1.3 (40.0 cm/360); %80 aralık 1.3–1.3 (±%0.0).');
    expect(text.lines[2]).toMatch(/^En iyi aralık \(eğrinin tepe puanının %97’sinin üstünde kaldığı yer\): 1\.092–1\.548\.$/);
    expect(text.lines[3]).toBe('Mevcut sens (1) yerine tepeye geçmenin tahmini puan kazancı +%7.1 (%80 aralık +%7.1 … +%7.1).');
    expect(text.lines[4]).toBe('Güven: Düşük (tek oturum).');
    expect(text.warnings[0]).toBe('Tek oturumun sonucu ±%10–15 oynayabilir. Karar vermeden önce farklı günlerde en az üç oturum yap.');
    expect(text.warnings.join('\n')).toContain('Tarayıcı testi sekmeyi (recoil), hareketi ve oyunun kendi gecikmesini ölçmez.');
    expect(text.warnings.join('\n')).not.toContain('mousepad');
    expect(text.warnings.join('\n')).not.toContain('araştırmadaki');
  });

  it('says to keep the current sensitivity when the gain is too small, and shows where the peak is', () => {
    const result = estimate([exactSession('a', '2026-12-10', 1, firstSession(1), { peak: 1.08, c: -0.45 })], FAST);
    const text = verdictText(result, HARDWARE);
    expect(text.state).toBe('pass');
    expect(text.headline).toBe('Mevcut sens’in en iyi aralıkta, değiştirmene gerek yok.');
    expect(text.lines[0]).toContain('Eğrinin tepesi 1.08');
    expect(text.lines[1]).toContain('tahmini puan kazancı +%0.3');
    expect(text.lines[1]).toContain('en az %3 olması ve aralığının sıfırı içermemesi gerekir');
    expect(all(result)).not.toContain('Önerilen sens');
  });

  it('says keep also when the curve has no peak but its better end is not worth the change', () => {
    // Nearly flat: half a percent to gain at the upper end.
    const result = estimate([exactSession('a', '2026-12-10', 1, firstSession(1), { peak: 3, c: -0.01 })], FAST);
    expect(result.verdict).toBe('keep');
    expect(result.peak).toBeNull();
    const text = verdictText(result, HARDWARE);
    expect(text.headline).toBe('Mevcut sens’in en iyi aralıkta, değiştirmene gerek yok.');
    expect(text.lines[0]).toBe('Eğrinin test edilen aralıkta (0.741–1.35) tepesi yok; ama uçtaki fark güvenilir değil.');
    expect(text.lines[1]).toContain('yerine o uca geçmenin tahmini puan kazancı +%0.6');
    expect(text.lines.join('\n')).not.toContain('Güven:');
  });

  it('asks for a wider range, names the direction, and recommends nothing', () => {
    const up = estimate([exactSession('a', '2026-12-10', 1, WIDE, { peak: 3, c: -0.6 })], FAST);
    const text = verdictText(up, HARDWARE);
    expect(text.state).toBe('warn');
    expect(text.headline).toBe('Aralığı yukarı (daha yüksek sens) doğru genişletmek gerekiyor');
    expect(text.lines[0]).toContain('test edilen en yüksek değerde (1.82, 28.5 cm/360) hâlâ yükseliyor');
    expect(text.lines[0]).toContain('Öneri verilmedi; sonraki oturumun adayları o yöne kaydırılır.');
    expect(all(up)).not.toContain('Önerilen sens');
    expect(all(up)).not.toContain('adayların sınırında');

    const down = estimate([exactSession('a', '2026-12-10', 1, [1, 1.35, 1 / 1.35, 1 / 1.82, 1 / 1.16, 1], { peak: 0.3, c: -0.6 })], FAST);
    expect(verdictText(down, HARDWARE).headline).toBe('Aralığı aşağı (daha düşük sens) doğru genişletmek gerekiyor');
    expect(verdictText(down, HARDWARE).lines[0]).toContain('test edilen en düşük değerde (0.549');
  });

  it('says so when the range cannot go further: the candidates stop at 15 and 100 cm/360', () => {
    // 0.45 at 1600 DPI: the lowest candidate of the first session is held at 100 cm/360 (0.26).
    const hardware = { dpi: 1600, mYaw: 0.022, mousepadWidthCm: 45 };
    const down = estimate([exactSession('a', '2026-12-10', 0.45, [0.45, 0.608, 0.333, 0.26, 0.388, 0.45], { peak: 0.1, c: -0.6 })], FAST);
    expect(down.verdict).toBe('extend-down');
    const text = verdictText(down, hardware);
    expect(text.warnings.join('\n')).toContain('Bu uç, adayların sınırında (100 cm/360); adaylar daha ileri gidemez.');
    // 99.9 cm/360: half a turn is 50 cm on a 45 cm mousepad, and beyond what the research found best.
    expect(text.warnings.join('\n')).toContain('mousepad genişliğinin (45 cm) %60’ından fazla');
    expect(text.warnings.join('\n')).toContain('araştırmadaki en iyi aralığın (20–80 cm/360) dışında');
  });

  it('waits for enough blocks', () => {
    const none = verdictText(estimate([], FAST), HARDWARE);
    expect(none.state).toBe('pending');
    expect(none.headline).toBe('Henüz sonuç yok');
    expect(none.lines[0]).toContain('Şu an puanlı blok sayısı: 0.');
    const three = verdictText(estimate([exactSession('a', '2026-12-10', 1, firstSession(1).slice(0, 3), { peak: 1.1, c: -1 })], FAST), HARDWARE);
    expect(three.headline).toBe('Henüz sonuç yok');
    expect(three.lines[0]).toContain('Şu an puanlı blok sayısı: 3.');
  });

  it('labels the confidence by the sessions, their days and the width of the interval', () => {
    const one = exactSession('a', '2026-12-10', 1, WIDE, { peak: 1.3, c: -1 });
    const three: SessionInput[] = [one, { ...one, id: 'b', day: '2026-12-11' }, { ...one, id: 'c', day: '2026-12-12' }];
    const high = all(estimate(three, FAST));
    expect(high).toContain('Güven: Yüksek (3 oturum, 3 farklı gün, aralık ±%0.0).');
    expect(high).not.toContain('Tek oturumun sonucu');
    const sameDay = all(estimate(three.map((session) => ({ ...session, day: '2026-12-10' })), FAST));
    expect(sameDay).toContain('Güven: Orta (3 oturum, 1 farklı gün, aralık ±%0.0).');
  });

  it('warns after one session when the interval of the peak reaches an end of the tested range', () => {
    // S0 = 1 at 800 DPI: tested 0.741–1.82; the candidates may go from 0.52 to 3.464.
    const at = (peak: number): Estimate => estimate([exactSession('a', '2026-12-10', 1, WIDE, { peak, c: -1 })], FAST);
    const reaching = (result: Estimate, peak: Partial<PeakEstimate>, more: Partial<Estimate> = {}): Estimate => ({ ...result, ...more, peak: { ...result.peak!, ...peak } });
    const inside = at(1.5);
    expect(inside.peak!.atHigh).toBe(false);
    expect(all(inside)).not.toContain('dayanıyor');

    // T = 1.5: the next session opens with 1.5 × 1.35 = 2.025, beyond 1.82.
    const high = verdictText(reaching(inside, { interval: [1.3, 1.82], atHigh: true }), HARDWARE);
    expect(high.warnings[0]).toContain('Tek oturumun sonucu');
    expect(high.warnings[1]).toBe(
      'Tepenin %80 aralığı test edilen en yüksek değere (1.82) dayanıyor: tepe bu ucun ötesinde olabilir; sonraki oturum o yöne genişleyecek (sıradaki aday 2.025).',
    );
    // Said once: the line of the peak leaves it to the warning.
    expect(high.lines.join('\n')).not.toContain('dayanıyor');

    // T = 1.2: its upper neighbour is 1.62, which stays inside what was tested.
    const short = verdictText(reaching(at(1.2), { interval: [1, 1.82], atHigh: true }), HARDWARE);
    expect(short.warnings[1]).toBe(
      'Tepenin %80 aralığı test edilen en yüksek değere (1.82) dayanıyor: tepe bu ucun ötesinde olabilir. Sonraki oturumun o yöndeki adayı (1.62) bu ucu aşmıyor; aralık, tepe tahmini o yöne kaydıkça genişler.',
    );

    // The lower end, and both ends at once: T = 0.9 has the neighbours 0.667 and 1.215.
    const both = verdictText(reaching(at(0.9), { interval: [0.741, 1.82], atLow: true, atHigh: true }), HARDWARE);
    expect(both.warnings[1]).toBe(
      'Tepenin %80 aralığı test edilen en düşük değere (0.741) dayanıyor: tepe bu ucun ötesinde olabilir; sonraki oturum o yöne genişleyecek (sıradaki aday 0.667).',
    );
    expect(both.warnings[2]).toContain('en yüksek değere (1.82) dayanıyor');
    expect(both.warnings[2]).toContain('adayı (1.215) bu ucu aşmıyor');

    // With more sessions the line of the peak says it, and there is no warning of its own.
    const later = verdictText(reaching(inside, { interval: [1.3, 1.82], atHigh: true }, { sessions: 3, days: 3 }), HARDWARE);
    expect(later.lines.join('\n')).toContain('; aralık test edilen uca dayanıyor, tepe onun ötesinde olabilir.');
    expect(later.warnings.join('\n')).not.toContain('Tepenin %80 aralığı');
  });

  it('says so when that end is the limit of the candidates', () => {
    // 0.45 at 1600 DPI: the lowest value of the session is held at 100 cm/360 (0.26).
    const hardware = { dpi: 1600, mYaw: 0.022, mousepadWidthCm: 45 };
    const result = estimate([exactSession('a', '2026-12-10', 0.45, [0.45, 0.608, 0.333, 0.26, 0.388, 0.45], { peak: 0.3, c: -1 })], FAST);
    const text = verdictText({ ...result, peak: { ...result.peak!, interval: [0.26, 0.34], atLow: true } }, hardware);
    expect(text.warnings[1]).toBe(
      'Tepenin %80 aralığı test edilen en düşük değere (0.26) dayanıyor: tepe bu ucun ötesinde olabilir. Bu uç adayların sınırında (100 cm/360); sonraki oturum o yöne genişleyemez.',
    );
  });

  it('warns when the total time or the trials with an uncertain launch tell another story', () => {
    const blocks = WIDE.map((value, order) => {
      const p = performanceAt({ peak: 1.3, c: -1 }, value, order);
      return { order, sensitivity: value, units: exactUnits({ flick: p, tracking: p, turn: p, reactionMs: 150 * value ** 2 }) };
    });
    const result = estimate([{ id: 'a', day: '2026-12-10', s0: 1, blocks }], FAST);
    expect(result.checks!.totalTimeAgrees).toBe(false);
    const text = all(result);
    expect(text).toContain('Flick süresi hedefin belirmesinden ölçülünce sonuç değişiyor: tepe ');
    expect(text).toContain('İki eğrinin tepesi uyuşmuyor.');
    // The usual case: both readings agree and nothing is said.
    const agreeing = all(estimate([exactSession('a', '2026-12-10', 1, WIDE, { peak: 1.3, c: -1 })], FAST));
    expect(agreeing).not.toContain('uyuşmuyor');
    expect(agreeing).not.toContain('duyarlı');
  });

  it('adds the mousepad rule and the research range to a recommendation that needs them', () => {
    const result = estimate([exactSession('a', '2026-12-10', 1, WIDE, { peak: 1.3, c: -1 })], FAST);
    // 1.30 at 400 DPI is 79.9 cm/360: half a turn is 40 cm, more than 60% of 45 cm.
    expect(all(result, { dpi: 400, mYaw: 0.022, mousepadWidthCm: 45 })).toContain('Bu sens’te 180° dönüş 40.0 cm ister; mousepad genişliğinin (45 cm) %60’ından fazla.');
    expect(all(result, { dpi: 300, mYaw: 0.022, mousepadWidthCm: 120 })).toContain('106.6 cm/360, araştırmadaki en iyi aralığın (20–80 cm/360) dışında.');
  });
});

describe('the result card', () => {
  it('shows the answer, every sub-score against the sensitivity, and the report button', () => {
    const blocks = WIDE.map((value, order) => ({
      order,
      sensitivity: value,
      units: exactUnits({
        flick: performanceAt({ peak: 1.3, c: -1 }, value, order),
        tracking: performanceAt({ peak: 0.9, c: -2 }, value, order),
        turn: performanceAt({ peak: 4, c: -0.5 }, value, order),
      }),
    }));
    const result = estimate([{ id: 'a', day: '2026-12-10', s0: 1, blocks }], FAST);
    const html = renderToStaticMarkup(<EstimateCard result={result} hardware={HARDWARE} report={() => '{}'} />);
    expect(html).toContain(`data-estimate-verdict="${result.verdict}"`);
    expect(html).toContain('data-subscore-table');
    expect(html).toContain('Oturum raporunu kopyala');
    const text = plain(html);
    expect(text).toContain('Sonuç · tüm oturumlar');
    expect(text).toContain('Alt puanların sens’e göre değişimi');
    expect(text).toMatch(/Flick \(kalkış → atış\) 0\.70 tepe 1\.3 /);
    expect(text).toMatch(/Takip 0\.20 tepe 0\.9 /);
    expect(text).toMatch(/Geniş dönüş 0\.10 tepe yok; test edilen en yüksek değere \(1\.82\) doğru yükseliyor/);
    expect(text).toMatch(/Flick \(hedef → atış\) — tepe /);
    expect(text).toContain('Bileşik 1.00');
    expect(text).toContain('ağırlıklar (0.7 / 0.2 / 0.1) üç gerçek oturumdan sonra gözden geçirilecek');
    expect(text).toContain('Hesaba giren oturum: 1; puanlı blok: 6; test edilen aralık 0.741–1.82; bootstrap 100 / 100 tekrar.');
    // The three sub-scores peak at different places, so their weighted sum is not exactly the model's curve: a small trend is left over.
    expect(text).toMatch(/Oturum içi eğilim \(blok başına\): [+−]%0\.\d\./);
  });

  it('has no table and no report button while there is nothing to report', () => {
    const html = renderToStaticMarkup(<EstimateCard result={estimate([], FAST)} hardware={HARDWARE} report={null} />);
    expect(html).toContain('data-estimate-verdict="insufficient"');
    expect(html).not.toContain('data-subscore-table');
    expect(html).not.toContain('Oturum raporunu kopyala');
    expect(plain(html)).toContain('Henüz sonuç yok');
  });
});

describe('the session card', () => {
  let stored: StoredSession | null = null;
  const session = (): StoredSession => (stored ??= playStoredSession('s1', '2026-12-10T18:15:00.000Z'));
  const answer = (): Estimate => estimate(sessionInputs([session().session], session().blocks), FAST);

  function diagnosticsOf(s: StoredSession): Map<string, BlockDiagnostics> {
    const out = new Map<string, BlockDiagnostics>();
    for (const block of s.blocks) {
      const events = s.events.get(block.id)!;
      out.set(block.id, blockDiagnostics(block, { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length }));
    }
    return out;
  }

  it('reveals the sensitivity of every block once the session is over', () => {
    const s = session();
    const rows = blockRows(s.session, s.blocks, answer());
    const html = renderToStaticMarkup(
      <SessionResult session={s.session} rows={rows} diagnostics={diagnosticsOf(s)} onOpenBlock={() => undefined} onExport={() => undefined} exportNote={null} />,
    );
    expect(html).toContain('data-session-result="s1"');
    expect(html).toContain('data-session-status="completed"');
    expect(html).toContain('data-session-export');
    s.session.planned.forEach((sens, order) => expect(html).toContain(`data-session-row="${order}" data-row-sens="${sens}"`));
    const text = plain(html);
    expect(text).toContain('tamamlandı');
    expect(text).toContain('S0 = 1.25; ilk oturum düzeni (S0 çevresi). Oynanan blok: 7 / 7.');
    expect(text).toContain('Sens değerleri oturum sırasında gösterilmedi; aşağıda açıklanıyor.');
    // 1.25 at 800 DPI: 41.6 cm/360; every shot of the simulated player lands.
    expect(text).toMatch(/1 1\.25 41\.6 0\.\d{3} \d+\.\d{2} \d+\.\d{2} %100 \d+ ms 0\.07° 1820 ms [+−]%0\.0 0\.00 geçerli/);
    expect(text).toContain('Oturum ortalamasına göre alt puanlar');
    expect(text).toContain('Oturumu dosyaya aktar');
    expect(text).not.toContain('test oturumu');
    expect(text).not.toContain('puan dışı kalan deneme');
  });

  it('marks what was not scored, and waits for the diagnostics until the mouse reports are read', () => {
    let rested = false;
    let inSecond = false;
    const cut = playStoredSession(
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
    const html = renderToStaticMarkup(
      <SessionResult session={cut.session} rows={blockRows(cut.session, cut.blocks, null)} diagnostics={new Map()} onOpenBlock={null} onExport={null} exportNote="yazıldı" />,
    );
    expect(html).toContain('data-session-status="aborted"');
    expect(html).not.toContain('data-session-export>');
    expect(html).toContain('data-session-export-note');
    const text = plain(html);
    expect(text).toContain('yarıda kaldı');
    expect(text).toContain('S0 = 1.25; adaylar önceki oturumların tahmini T = 1.6 çevresinde seçildi. Oynanan blok: 2 / 7.');
    expect(text).toContain('Bu bir test oturumu.');
    expect(text).toContain('yarım · puanlanmadı');
    expect(text).toContain('… …');
  });

  it('puts every sub-score beside the session mean, sorted by sensitivity', () => {
    const s = session();
    const rows = relativeRows(blockRows(s.session, s.blocks, answer()));
    expect(rows.map((row) => row.sensitivity)).toEqual(s.session.planned.slice().sort((a, b) => a - b));
    for (const name of ['flick', 'tracking', 'turn'] as const) {
      expect(rows.reduce((sum, row) => sum + row[name]!, 0) / rows.length).toBeCloseTo(1, 9);
    }
    // The composite is the weighted sum of the three.
    for (const row of rows) expect(row.composite!).toBeCloseTo(0.7 * row.flick! + 0.2 * row.tracking! + 0.1 * row.turn!, 9);
    // The simulated player turns sooner at a higher sensitivity and follows equally well at any.
    expect(rows[rows.length - 1]!.turn!).toBeGreaterThan(rows[0]!.turn!);
    expect(Math.abs(rows[0]!.tracking! - 1)).toBeLessThan(0.01);
    // A block without scores has no relative scores either.
    const bare = relativeRows(blockRows(s.session, s.blocks, null));
    expect(bare.every((row) => row.flick === null && row.composite === null)).toBe(true);
  });

  it('marks a block of the layout until 16 December left out by the order rule, says why, and counts it in the answer', () => {
    // The same blocks, played as until 16 December 2026: the lower neighbour second, the higher one right after it.
    const s = session();
    const blocks = s.blocks.map((block) => (block.sessionOrder === 1 ? { ...block, sensitivity: 0.926 } : block.sessionOrder === 2 ? { ...block, sensitivity: 1.688 } : block));
    const result = estimate(sessionInputs([s.session], blocks), FAST);
    const rows = blockRows(s.session, blocks, result);
    const html = renderToStaticMarkup(<SessionResult session={s.session} rows={rows} diagnostics={new Map()} onOpenBlock={null} onExport={null} exportNote={null} />);
    expect(html.split('data-order-affected').length - 1).toBe(1);
    const text = plain(html);
    expect(text).toMatch(/3 1\.688 \d+\.\d — \d+\.\d{2} .* geçerli · sıradan etkilenmiş: S0’ın altındaki 2\. bloktan hemen sonra S0’ın üstünde oynandı, eğriye girmedi/);
    expect(text).toContain('Kural puana değil düzene bakar (16 Aralık 2026 kararı).');
    // Beside the session mean it has its own sub-scores, against the mean of the six others, but no composite.
    const relative = relativeRows(rows);
    const out = relative.filter((row) => row.composite === null);
    expect(out.map((row) => row.order)).toEqual([2]);
    expect(out[0]!.flick).not.toBeNull();
    const kept = relative.filter((row) => row.composite !== null);
    expect(kept).toHaveLength(6);
    expect(kept.reduce((sum, row) => sum + row.flick!, 0) / kept.length).toBeCloseTo(1, 9);
    const card = plain(renderToStaticMarkup(<EstimateCard result={result} hardware={{ ...TEST_HARDWARE, mousepadWidthCm: 45 }} report={null} orderAffected={1} />));
    expect(card).toContain('puanlı blok: 6; sıradan etkilenmiş sayılıp eğriye girmeyen blok: 1;');
    // The session as it was played, S0 between the neighbours, has nothing to mark.
    expect(renderToStaticMarkup(<SessionResult session={s.session} rows={blockRows(s.session, s.blocks, answer())} diagnostics={new Map()} onOpenBlock={null} onExport={null} exportNote={null} />)).not.toContain('data-order-affected');
  });
});
