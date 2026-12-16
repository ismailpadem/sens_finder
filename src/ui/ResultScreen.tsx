/**
 * Result screen (spec section 14): the answer computed from every session of the profile that
 * is part of the calculation, with the graph, the curve of every sub-score, the block table,
 * the console command and the weights of the composite.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CheckState } from '../calibration/checks';
import { RESULT, SCORING, SEARCH, TASKS } from '../config';
import { cmPer360, edpi, sensitivityAtDpi } from '../core/math';
import type { BlockDiagnostics } from '../scoring/diagnostics';
import { blockRows, buildSessionReport, profileEstimate, sessionInputs, type BlockRow, type ProfileHardware } from '../session/analysis';
import { planningTarget, type Estimate, type SubScoreReading, type Weights } from '../search/estimate';
import type { BlockStore } from '../storage/blocks';
import type { Profile } from '../storage/profiles';
import type { SessionRecord, SessionStore } from '../storage/sessions';
import { CurveChart, CurveLegend, sharedDomain, type ChartMarker, type ChartPoint, type ChartSpan } from './Chart';
import { inflationValue, localDate, ms, pct, sensText, signedPct, trendText } from './format';
import { Card, Command, CopyButton, Field, num, parseNumber } from './parts';
import { ORDER_AFFECTED_NOTE, ORDER_AFFECTED_TEXT, REASON_SHORT, SUB_LABEL, targetText, verdictText } from './SessionScreen';
import { useDiagnostics, useSessionData } from './useSessionData';

export interface ResultScreenProps {
  profile: Profile;
  blocks: BlockStore;
  sessions: SessionStore;
  /** The page was opened with ?test-hooks: the sessions of the test page are shown. */
  testMode: boolean;
  /** Saves the weights of the composite for the profile; null puts the defaults back. */
  onWeights: (weights: Weights | null) => Promise<void>;
  onOpenSession: () => void;
}

const isoNow = (): string => new Date().toISOString();

const VERDICT_PILL: Record<Estimate['verdict'], string> = {
  insufficient: 'Bekliyor',
  keep: 'Değiştirme',
  change: 'Öneri var',
  'extend-up': 'Aralık dar',
  'extend-down': 'Aralık dar',
};

export interface EquivalentRow {
  label: string;
  sens: number;
  edpi: number;
  cmPer360: number;
  /** The sensitivity that turns just as fast at each of RESULT.DPI_EQUIVALENTS. */
  atDpi: number[];
}

/** The sensitivities the answer names, each with its eDPI, cm/360 and its equal at other DPI values (spec section 14). */
export function equivalentRows(result: Estimate, hardware: ProfileHardware): EquivalentRow[] {
  const row = (label: string, sens: number): EquivalentRow => ({
    label,
    sens,
    edpi: edpi(hardware.dpi, sens),
    cmPer360: cmPer360(hardware.dpi, sens, hardware.mYaw),
    atDpi: RESULT.DPI_EQUIVALENTS.map((dpi) => sensitivityAtDpi(sens, hardware.dpi, dpi)),
  });
  const rows = [row('Mevcut sens', result.current)];
  if (result.recommended !== null) rows.push(row('Önerilen sens', result.recommended));
  if (result.peak) rows.push(row('Eğrinin tepesi', result.peak.sens));
  else if (result.target) rows.push(row(result.target.kind === 'edge-high' ? 'Test edilen en yüksek değer (eğri oraya yükseliyor)' : 'Test edilen en düşük değer (eğri oraya yükseliyor)', result.target.sens));
  if (result.bestRange) {
    rows.push(row('En iyi aralığın alt ucu', result.bestRange[0]));
    rows.push(row('En iyi aralığın üst ucu', result.bestRange[1]));
  }
  return rows;
}

/** The sensitivities at the profile's DPI that the professionals' middle band of eDPI stands for. */
export function proBand(hardware: Pick<ProfileHardware, 'dpi'>): ChartSpan {
  return { from: RESULT.PRO_EDPI_BAND[0] / hardware.dpi, to: RESULT.PRO_EDPI_BAND[1] / hardware.dpi, label: `profesyonellerin orta bandı (${RESULT.PRO_EDPI_BAND[0]}–${RESULT.PRO_EDPI_BAND[1]} eDPI)` };
}

/** "Oturum 2 · blok 3": the number of a session among the profile's sessions, oldest first. */
function numbering(sessions: readonly SessionRecord[]): (sessionId: string) => number {
  const ids = sessions
    .slice()
    .sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0))
    .map((session) => session.id);
  return (sessionId) => ids.indexOf(sessionId) + 1;
}

export interface GraphModel {
  points: ChartPoint[];
  markers: ChartMarker[];
  interval: ChartSpan | null;
}

const pointOf = (number: number, order: number, sensitivity: number, relative: number): ChartPoint => ({
  sens: sensitivity,
  value: relative,
  title: `Oturum ${number} · blok ${order + 1} · sens ${sensText(sensitivity)}`,
  detail: `mevcut sens’e göre ${relative.toFixed(3)}`,
});

/** What the large graph draws besides the curve: the blocks, the current sensitivity, the best point and the interval of the peak. */
export function graphModel(result: Estimate, sessions: readonly SessionRecord[]): GraphModel {
  const numberOf = numbering(sessions);
  const points = result.points.filter((point) => point.relative !== null).map((point) => pointOf(numberOf(point.sessionId), point.order, point.sensitivity, point.relative!));
  const markers: ChartMarker[] = [{ sens: result.current, label: `mevcut ${sensText(result.current)}`, kind: 'current' }];
  if (result.target) {
    const label = result.recommended !== null ? `öneri ${result.recommended}` : result.target.kind === 'peak' ? `tepe ${sensText(result.target.sens)}` : `eğrinin en iyi ucu ${sensText(result.target.sens)}`;
    markers.push({ sens: result.recommended ?? result.target.sens, label, kind: 'target' });
  }
  const interval = result.peak ? { from: result.peak.interval[0], to: result.peak.interval[1], label: `tepenin %${SEARCH.INTERVAL * 100} aralığı` } : null;
  return { points, markers, interval };
}

/** The same for one sub-score fitted on its own. */
export function subGraphModel(reading: SubScoreReading, current: number, sessions: readonly SessionRecord[]): GraphModel {
  const numberOf = numbering(sessions);
  return {
    points: reading.points.map((point) => pointOf(numberOf(point.sessionId), point.order, point.sensitivity, point.relative)),
    markers: [
      { sens: current, label: `mevcut ${sensText(current)}`, kind: 'current' },
      { sens: reading.sens, label: reading.kind === 'peak' ? `tepe ${sensText(reading.sens)}` : `en iyi uç ${sensText(reading.sens)}`, kind: 'target' },
    ],
    interval: null,
  };
}

const gainText = (gain: { value: number; interval: [number, number] } | null): string =>
  gain ? `${signedPct(gain.value)} (${signedPct(gain.interval[0])} … ${signedPct(gain.interval[1])})` : '—';

const GRAPHED = ['flick', 'tracking', 'turn'] as const;

const SUB_TITLE: Record<(typeof GRAPHED)[number], string> = { flick: 'Flick', tracking: 'Takip', turn: 'Geniş dönüş' };

/** The answer in large: what to type into the game, or that nothing needs to change. */
export function AnswerCard({ result, hardware, report }: { result: Estimate; hardware: ProfileHardware; report: (() => string) | null }): ReactNode {
  const text = verdictText(result, hardware);
  const rows = result.verdict === 'insufficient' ? [] : equivalentRows(result, hardware);
  const state: CheckState = text.state;
  return (
    <Card title="Sonuç" state={state} stateText={VERDICT_PILL[result.verdict]}>
      <div data-result-verdict={result.verdict}>
        <p className={`banner ${state === 'pass' ? 'banner-pass' : 'banner-warn'}`} data-result-headline>
          {text.headline}
        </p>
        {result.verdict === 'change' && result.recommended !== null ? (
          <div className="hero" data-result-hero="change">
            <span className="hero-value">{result.recommended}</span>
            <span className="hero-label">önerilen sens · {hardware.dpi} DPI</span>
            <span>
              Konsol komutu: <Command text={`sensitivity ${result.recommended}`} />
            </span>
          </div>
        ) : null}
        {result.verdict === 'keep' ? (
          <div className="hero" data-result-hero="keep">
            <span className="hero-value">{sensText(result.current)}</span>
            <span className="hero-label">mevcut sens kalıyor · {hardware.dpi} DPI</span>
            <span className="note">Konsol komutu yok: oyunda değiştirilecek bir şey yok.</span>
          </div>
        ) : null}
        {text.lines.map((line, index) => (
          <p key={index}>{line}</p>
        ))}
        <p className="note">
          Hesaba giren oturum: {result.sessions}; puanlı blok: {result.points.filter((point) => point.used).length}
          {result.tested ? `; test edilen aralık ${sensText(result.tested[0])}–${sensText(result.tested[1])}` : ''}
          {result.bootstrap ? `; bootstrap ${result.bootstrap.used} / ${result.bootstrap.repeats} tekrar` : ''}.
        </p>

        {rows.length > 0 ? (
          <>
            <h3>Sens karşılıkları</h3>
            <div className="table-scroll">
              <table data-equivalents>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}> </th>
                    <th>Sens ({hardware.dpi} DPI)</th>
                    <th>eDPI</th>
                    <th>cm/360</th>
                    {RESULT.DPI_EQUIVALENTS.map((dpi) => (
                      <th key={dpi}>{dpi} DPI’da</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.label}>
                      <td style={{ textAlign: 'left' }}>{row.label}</td>
                      <td>{sensText(row.sens)}</td>
                      <td>{num(row.edpi, 0)}</td>
                      <td>{num(row.cmPer360, 1)}</td>
                      {row.atDpi.map((sens, index) => (
                        <td key={index}>{sensText(sens)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">
              cm/360, mouse yazılımında beyan edilen DPI’a ({hardware.dpi}) göre hesaplanır; gerçek DPI ölçülmediyse birkaç yüzde sapabilir. Öbür DPI sütunları aynı dönüş hızını
              (aynı eDPI) veren sens değerleridir.
            </p>
          </>
        ) : null}

        <ul className="checks">
          {text.warnings.map((warning, index) => (
            <li key={index}>
              <span>{warning}</span>
            </li>
          ))}
        </ul>
        {report ? (
          <div className="actions">
            <CopyButton label="Oturum raporunu kopyala" text={report} />
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** Score against sensitivity: the blocks, the fitted curve with its band, the current sensitivity and the professionals' band. */
export function GraphCard({ result, sessions, hardware }: { result: Estimate; sessions: readonly SessionRecord[]; hardware: ProfileHardware }): ReactNode {
  if (!result.curve) return null;
  const model = graphModel(result, sessions);
  const span = proBand(hardware);
  const [low, high] = [result.curve.sens[0]!, result.curve.sens[result.curve.sens.length - 1]!];
  const spanShown = span.to > low && span.from < high;
  return (
    <Card title="Puan–sens grafiği">
      <CurveChart
        name="Mevcut sens’e göre bileşik puanın sens’e göre değişimi"
        points={model.points}
        curve={result.curve}
        markers={model.markers}
        interval={model.interval}
        span={span}
        cm={(sens) => cmPer360(hardware.dpi, sens, hardware.mYaw)}
        yTitle="bileşik puan, mevcut sens’e göre (1.00 = mevcut sens)"
      />
      <CurveLegend interval={model.interval !== null} span={spanShown ? 'profesyonellerin orta bandı' : null} />
      <p className="note">
        Dikey eksen, bileşik puanın mevcut sens’teki ({sensText(result.current)}) eğri değerine oranıdır: 1.05, mevcut sens’ten %5 fazlası demektir. Her nokta bir bloktur;
        oturumunun düzeyi ve blok sırasına bağlı eğilimi çıkarılmıştır. Bant, bootstrap’teki eğrilerin
        {result.bootstrap?.inflation !== undefined
          ? ` (eğrinin artıklarına göre ${result.bootstrap.inflation > 1 ? 'genişletilmiş' : 'denetlenmiş, genişletme gerekmemiş'}, λ = ${inflationValue(result.bootstrap.inflation)})`
          : ''}{' '}
        her sens’teki %
        {SEARCH.INTERVAL * 100} aralığıdır; her eğri mevcut sens’te 1.00 sayıldığı için orada daralır. Bant en iyi noktada 1.00’i içeriyorsa kazanç güvenilir değildir.
        {spanShown
          ? ` Profesyonellerin orta bandı ${RESULT.PRO_EDPI_BAND[0]}–${RESULT.PRO_EDPI_BAND[1]} eDPI, bu DPI’da ${sensText(span.from)}–${sensText(span.to)} sens eder.`
          : ` Profesyonellerin orta bandı (${RESULT.PRO_EDPI_BAND[0]}–${RESULT.PRO_EDPI_BAND[1]} eDPI; bu DPI’da ${sensText(span.from)}–${sensText(span.to)} sens) test edilen aralığın dışında kalıyor.`}{' '}
        Grafikteki her değer aşağıdaki blok tablosunda da vardır.
      </p>
    </Card>
  );
}

/** Each sub-score fitted on its own (spec section 14): three graphs to one vertical scale, and the table. */
export function SubScoreCard({ result, sessions, weights }: { result: Estimate; sessions: readonly SessionRecord[]; weights: Weights }): ReactNode {
  const checks = result.checks;
  if (!checks || !result.fit) return null;
  const models = GRAPHED.map((name) => {
    const reading = checks.subScores[name];
    return { name, reading, model: reading ? subGraphModel(reading, result.current, sessions) : null };
  });
  const domain = sharedDomain(models.flatMap(({ reading, model }) => (reading && model ? [{ points: model.points, curve: reading.curve }] : [])));
  const trend = result.fit.sessions;
  return (
    <Card title="Alt puanların sens’e göre değişimi">
      <div className="chart-row" data-subscore-charts>
        {models.map(({ name, reading, model }) => (
          <div key={name} data-subscore-chart={name}>
            <h4>
              {SUB_TITLE[name]} · ağırlık {weights[name].toFixed(2)}
            </h4>
            {reading && model ? (
              <>
                <CurveChart name={`${SUB_TITLE[name]} puanının sens’e göre değişimi`} points={model.points} curve={reading.curve} markers={model.markers} yDomain={domain} compact />
                <p className="note">{targetText(reading)}</p>
              </>
            ) : (
              <p className="note">Bu alt puan için eğri uydurulamadı.</p>
            )}
          </div>
        ))}
      </div>
      <p className="note">
        Üç grafik aynı dikey ölçektedir (1.00 = o alt puanın mevcut sens’teki eğri değeri): eğrinin dikliği, o alt puanın sens’e ne kadar duyarlı olduğunu gösterir. Gri çizgi
        mevcut sens, mavi çizgi o alt puanın tek başına en iyi noktasıdır.
      </p>
      <div className="table-scroll">
        <table data-subscore-table>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Alt puan</th>
              <th>Ağırlık</th>
              <th style={{ textAlign: 'left' }}>Tek başına uydurulunca</th>
              <th>Mevcut sens’e göre kazanç (%{SEARCH.INTERVAL * 100} aralık)</th>
              <th>λ</th>
            </tr>
          </thead>
          <tbody>
            {(['flick', 'flickTotal', 'tracking', 'turn'] as const).map((name) => (
              <tr key={name} data-subscore={name}>
                <td style={{ textAlign: 'left' }}>{SUB_LABEL[name]}</td>
                <td>{name === 'flickTotal' ? '—' : weights[name].toFixed(2)}</td>
                <td style={{ textAlign: 'left' }}>{targetText(checks.subScores[name])}</td>
                <td>{gainText(checks.subScores[name]?.gain ?? null)}</td>
                <td data-subscore-inflation>{inflationValue(checks.subScores[name]?.inflation)}</td>
              </tr>
            ))}
            <tr>
              <td style={{ textAlign: 'left' }}>
                <strong>Bileşik</strong>
              </td>
              <td>{(weights.flick + weights.tracking + weights.turn).toFixed(2)}</td>
              <td style={{ textAlign: 'left' }}>{targetText(result.target)}</td>
              <td>{gainText(result.gain)}</td>
              <td data-subscore-inflation>{inflationValue(result.bootstrap?.inflation)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="note">
        Her alt puan bileşikle aynı modelle tek başına uyduruldu. Kazanç, o alt puanın kendi en iyi noktasındaki eğri değerinin mevcut sens’tekine oranıdır; aralığı sıfırı
        içeriyorsa o alt puanın çektiği yön bu veriyle güvenilir değildir. Her aralık, o alt puanın kendi eğrisinin artıklarına göre genişletildi: λ, bootstrap’teki
        eğrilerin uydurulan eğriden kaç kat uzaklaştırıldığıdır (1.00: genişletme gerekmedi). Toplam süreyle (hedef → atış) bileşik: {targetText(checks.totalTime)}. Kalkışı belirsiz denemeler (
        {pct(checks.noisyShare)}) çıkarılınca: {targetText(checks.withoutNoisy)}.
        {trend.length > 0 ? ` Oturum içi eğilim (blok başına): ${trend.map(trendText).join(', ')}.` : ''}
      </p>
    </Card>
  );
}

interface TableRow extends BlockRow {
  number: number;
  day: string;
  excluded: boolean;
}

/** The blocks of the sessions in the calculation that the order rule left out (SEARCH.ORDER_AFFECTED), named one by one. */
export function OrderAffectedBanner({ rows }: { rows: readonly TableRow[] }): ReactNode {
  const affected = rows.filter((row) => row.orderAffected && !row.excluded);
  if (affected.length === 0) return null;
  return (
    <p className="banner banner-warn" data-result-order-affected={affected.length}>
      Sıradan etkilenmiş sayılan {affected.length} blok eğriye ve oturum ortalamasına girmedi:{' '}
      {affected.map((row) => `oturum ${row.number} blok ${row.order + 1} (${sensText(row.sensitivity)})`).join(', ')}. Bu bloklar S0’ın üstünde, S0’ın altındaki 2. bloktan
      hemen sonra oynandı. Kural puana değil düzene bakar; ham verileri duruyor ve blok tablosunda işaretli.
    </p>
  );
}

/** Every block of every session (spec section 14). */
export function BlockTableCard({
  sessions,
  rows,
  diagnostics,
}: {
  sessions: number;
  rows: readonly TableRow[];
  diagnostics: ReadonlyMap<string, BlockDiagnostics>;
}): ReactNode {
  return (
    <Card title="Blok tablosu">
      <div className="table-scroll">
        <table data-block-table>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Oturum</th>
              <th>Blok</th>
              <th>Sens</th>
              <th>cm/360</th>
              <th>Bileşik</th>
              <th>Mevcut sens’e göre</th>
              <th>Flick (bit/s)</th>
              <th>İsabet</th>
              <th>Medyan hareket süresi</th>
              <th>Takip hatası</th>
              <th>Dönüş süresi</th>
              <th>İlk hamle</th>
              <th>Düzeltme</th>
              <th style={{ textAlign: 'left' }}>Durum</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const d = diagnostics.get(row.id);
              return (
                <tr key={row.id} className={row.excluded ? 'row-muted' : undefined} data-block-row={`${row.number}-${row.order}`}>
                  <td style={{ textAlign: 'left' }}>
                    {row.number} · {row.day}
                  </td>
                  <td>{row.order + 1}</td>
                  <td>{sensText(row.sensitivity)}</td>
                  <td>{num(row.cmPer360, 1)}</td>
                  <td>{num(row.composite, 3)}</td>
                  <td>{num(row.relative, 3)}</td>
                  <td>{num(row.scores?.flick, 2)}</td>
                  <td>{pct(row.hitRate)}</td>
                  <td>{ms(row.medianMoveMs)}</td>
                  <td>{row.steadyErrorDeg === null ? '—' : `${num(row.steadyErrorDeg, 2)}°`}</td>
                  <td>{ms(row.turnMs)}</td>
                  <td>{d ? signedPct(d.firstMoveError) : '…'}</td>
                  <td>{d ? num(d.corrections, 2) : '…'}</td>
                  <td style={{ textAlign: 'left' }}>
                    {row.excluded ? 'hesap dışı · ' : ''}
                    {row.status !== 'completed' ? 'yarım' : row.reasons.length === 0 ? 'geçerli' : row.reasons.map((reason) => REASON_SHORT[reason]).join(', ')}
                    {row.scorable ? '' : ' · puanlanmadı'}
                    {row.orderAffected ? <span data-order-affected>{` · ${ORDER_AFFECTED_TEXT}`}</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.some((row) => row.orderAffected) ? <p className="note">{ORDER_AFFECTED_NOTE}</p> : null}
      <p className="note">
        {sessions} oturumun blokları, oynandıkları sırayla. Bileşik: 1.000 = o oturumun ortalaması. “Mevcut sens’e göre”, grafikteki noktadır: bloğun bileşik puanı, oturumunun
        düzeyi ve eğilimi çıkarıldıktan sonra, eğrinin mevcut sens’teki değerine oranlanır. Takip hatası, hedef yön değiştirdikten {TASKS.TRACK_SETTLE_MS} ms sonrasındaki
        kararlı izlemedir. Dönüş süresi hedefin belirmesinden isabete kadardır. İlk hamle: artı hedefi aştı, eksi kısa kaldı (uzaklığın yüzdesi, medyan). Düzeltme: deneme başına ek
        hamle sayısı (ortalama).
      </p>
    </Card>
  );
}

const sameWeights = (a: Weights, b: Weights): boolean => a.flick === b.flick && a.tracking === b.tracking && a.turn === b.turn;

/** What three typed weights stand for; null when one of them is not a number in range or all are zero. */
export function parseWeights(flick: string, tracking: string, turn: string): Weights | null {
  const weights = { flick: parseNumber(flick), tracking: parseNumber(tracking), turn: parseNumber(turn) };
  const values = [weights.flick, weights.tracking, weights.turn];
  if (values.some((value) => !Number.isFinite(value) || value < RESULT.WEIGHT_RANGE[0] || value > RESULT.WEIGHT_RANGE[1])) return null;
  return values.some((value) => value > 0) ? weights : null;
}

/** Weights of the sub-scores in the composite (spec section 12). */
export function WeightsCard({
  weights,
  custom,
  preview,
  onSave,
}: {
  /** The weights in use. */
  weights: Weights;
  /** They were changed for this profile. */
  custom: boolean;
  /** Where the curve's best point would lie with other weights; null when there is no curve yet. */
  preview: ((weights: Weights) => string) | null;
  onSave: (weights: Weights | null) => Promise<void>;
}): ReactNode {
  const [flick, setFlick] = useState(String(weights.flick));
  const [tracking, setTracking] = useState(String(weights.tracking));
  const [turn, setTurn] = useState(String(weights.turn));
  const [note, setNote] = useState<string | null>(null);
  // Saved weights come back through the profile: the fields follow them.
  useEffect(() => {
    setFlick(String(weights.flick));
    setTracking(String(weights.tracking));
    setTurn(String(weights.turn));
  }, [weights]);

  const typed = parseWeights(flick, tracking, turn);
  const changed = typed !== null && !sameWeights(typed, weights);
  const sum = typed ? typed.flick + typed.tracking + typed.turn : 0;
  const save = (next: Weights | null): void => {
    setNote(null);
    void onSave(next).then(
      () => setNote(next === null ? 'Varsayılan ağırlıklara dönüldü.' : 'Kaydedildi; sonuç bu ağırlıklarla yeniden hesaplandı.'),
      (error: unknown) => setNote(`Kaydedilemedi: ${error instanceof Error ? error.message : String(error)}`),
    );
  };
  const field = (label: string, value: string, set: (text: string) => void, name: string): ReactNode => (
    <Field label={label} error={Number.isFinite(parseNumber(value)) && parseNumber(value) >= RESULT.WEIGHT_RANGE[0] && parseNumber(value) <= RESULT.WEIGHT_RANGE[1] ? null : `${RESULT.WEIGHT_RANGE[0]}–${RESULT.WEIGHT_RANGE[1]} arası bir sayı gir.`}>
      <input type="text" inputMode="decimal" value={value} data-weight={name} onChange={(event) => set(event.target.value)} />
    </Field>
  );
  return (
    <Card title="Ağırlık ayarı">
      <p>
        Bileşik puan, üç alt puanın ağırlıklı toplamıdır. Varsayılan: flick {SCORING.WEIGHTS.flick}, takip {SCORING.WEIGHTS.tracking}, geniş dönüş {SCORING.WEIGHTS.turn}. Ağırlıklar
        üç gerçek oturumdan sonra gözden geçirilecek; o zamana kadar varsayılanlar kalır.
      </p>
      <div className="grid grid-narrow grid-top">
        {field('Flick', flick, setFlick, 'flick')}
        {field('Takip', tracking, setTracking, 'tracking')}
        {field('Geniş dönüş', turn, setTurn, 'turn')}
      </div>
      {typed ? (
        <p className="note" data-weight-preview>
          Paylar: flick {pct(typed.flick / sum, 1)}, takip {pct(typed.tracking / sum, 1)}, geniş dönüş {pct(typed.turn / sum, 1)}.
          {preview ? ` Bu ağırlıklarla eğri: ${preview(typed)}${changed ? ` (şu an: ${preview(weights)})` : ''}.` : ''}
        </p>
      ) : (
        <p className="message">En az bir ağırlık sıfırdan büyük olmalı.</p>
      )}
      <div className="actions">
        <button type="button" className="button-primary" data-weights-save disabled={!changed} onClick={() => typed && save(sameWeights(typed, SCORING.WEIGHTS) ? null : typed)}>
          Kaydet
        </button>
        <button type="button" data-weights-reset disabled={!custom} onClick={() => save(null)}>
          Varsayılana dön
        </button>
        {note ? (
          <span className="saved" data-weights-note>
            {note}
          </span>
        ) : null}
      </div>
      <p className="note">
        Ağırlıklar bileşik puanı, dolayısıyla sonucu ve sonraki oturumun adaylarını değiştirir. Kaydedilmiş oturumların ham verisi değişmez; sonuç her seferinde bloklardan yeniden
        hesaplanır. {custom ? 'Bu profilde varsayılandan farklı ağırlıklar kullanılıyor.' : 'Bu profilde varsayılan ağırlıklar kullanılıyor.'}
      </p>
    </Card>
  );
}

export function ResultScreen({ profile, blocks, sessions, testMode, onWeights, onOpenSession }: ResultScreenProps): ReactNode {
  const { settings } = profile;
  const { data, error } = useSessionData(profile.id, sessions, blocks, testMode);
  const weights: Weights = profile.weights ?? SCORING.WEIGHTS;
  const hardware: ProfileHardware = useMemo(
    () => ({ dpi: settings.declaredDpi, mYaw: settings.mYaw, mousepadWidthCm: settings.mousepadWidthCm }),
    [settings.declaredDpi, settings.mYaw, settings.mousepadWidthCm],
  );
  const result = useMemo(() => (data ? profileEstimate(data.sessions, data.blocks, weights, true) : null), [data, weights]);
  const inputs = useMemo(() => (data ? sessionInputs(data.sessions, data.blocks) : []), [data]);
  const diagnostics = useDiagnostics(blocks, data?.blocks ?? NO_BLOCKS);
  const rows = useMemo((): TableRow[] => {
    if (!data) return [];
    return data.sessions.flatMap((session, index) =>
      blockRows(session, data.blocks, result).map((row) => ({ ...row, number: index + 1, day: localDate(session.startedAt), excluded: session.excluded === true })),
    );
  }, [data, result]);

  if (error) return <p className="banner banner-fail">Kayıtlı oturumlar okunamadı: {error}</p>;
  if (!data) return <p className="note">Yükleniyor…</p>;

  const excluded = data.sessions.filter((session) => session.excluded === true).length;
  return (
    <div className="screen" data-result-screen>
      {testMode ? (
        <p className="banner banner-warn">Test kipi: bu sayfada test oturumları da hesaba girer. Normal açılan sayfada görünmezler.</p>
      ) : null}
      {result ? (
        <>
          <AnswerCard
            result={result}
            hardware={hardware}
            report={() => buildSessionReport(data.sessions, data.blocks, result, hardware, diagnostics, isoNow(), weights)}
          />
          {excluded > 0 ? (
            <p className="banner banner-warn" data-result-excluded>
              {excluded} oturum hesaptan çıkarılmış durumda (Geçmiş ekranı); sonuç kalan oturumlardan hesaplandı.
            </p>
          ) : null}
          <OrderAffectedBanner rows={rows} />
          <GraphCard result={result} sessions={data.sessions} hardware={hardware} />
          <SubScoreCard result={result} sessions={data.sessions} weights={weights} />
          <BlockTableCard sessions={data.sessions.length} rows={rows} diagnostics={diagnostics} />
        </>
      ) : (
        <Card title="Sonuç" state="pending">
          <p data-result-empty>
            {data.sessions.length === 0 ? 'Henüz oturum yok. Sonuç, ilk oturumdan sonra burada görünür.' : 'Hesaba giren oturum yok: bütün oturumlar hesaptan çıkarılmış. Geçmiş ekranından en az birini hesaba kat.'}
          </p>
          <div className="actions">
            <button type="button" className="button-primary" onClick={onOpenSession}>
              Oturum ekranına git
            </button>
          </div>
        </Card>
      )}
      <WeightsCard
        weights={weights}
        custom={profile.weights !== undefined}
        preview={inputs.length > 0 ? (typed) => targetText(planningTarget(inputs, { weights: typed })) : null}
        onSave={onWeights}
      />
    </div>
  );
}

const NO_BLOCKS: never[] = [];
