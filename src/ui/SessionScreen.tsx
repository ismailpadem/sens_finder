/**
 * Search session (spec section 13): six blocks at different sensitivities, played blind, and
 * the answer computed from every session of the profile. The full result screen with its graph
 * and the history belong to the next phase; this screen shows the numbers.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { EnvironmentInfo } from '../app/environment';
import type { AbortReason, Runner } from '../app/runner';
import { evaluateChecks, requiredStatus, type CheckState } from '../calibration/checks';
import type { CalibrationRecord } from '../calibration/types';
import { SCORING, SEARCH, SETUP, TASKS } from '../config';
import { cmPer360 } from '../core/math';
import { pickTargetColor } from '../render/targetColor';
import { blockDiagnostics, type BlockDiagnostics } from '../scoring/diagnostics';
import { blockRows, blocksOf, buildSessionReport, notesFor, sessionInputs, type BlockRow, type ProfileHardware } from '../session/analysis';
import { SessionStep, type SessionBlock } from '../session/sessionStep';
import { estimate, planningTarget, type Estimate, type Target } from '../search/estimate';
import { neighbours, sensLimits } from '../search/protocol';
import { makeBlockRecord, type BlockRecord, type BlockStore } from '../storage/blocks';
import { startingSensitivity, type Profile } from '../storage/profiles';
import { makeSessionRecord, type SessionRecord, type SessionStore } from '../storage/sessions';
import type { ShotResolution } from '../tasks/shot';
import type { SuspectReason } from '../tasks/summary';
import { downloadText } from './download';
import { exportRawSession } from './exportSession';
import { Card, CopyButton, Field, num, parseNumber } from './parts';
import { BlockResult } from './PracticeScreen';
import { useRunnerBusy } from './StageHost';

export interface SessionScreenProps {
  profile: Profile;
  env: EnvironmentInfo;
  runner: Runner;
  blocks: BlockStore;
  sessions: SessionStore;
  /** The page was opened with ?test-hooks: sessions and their blocks are marked as test data. */
  testMode: boolean;
  onPatch: (patch: (calibration: CalibrationRecord) => CalibrationRecord) => Promise<void>;
  onOpenCalibration: () => void;
}

const isoNow = (): string => new Date().toISOString();
const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const localTime = (iso: string): string => new Date(iso).toLocaleString('tr-TR');
const pct = (fraction: number | null | undefined, decimals = 0): string =>
  fraction === null || fraction === undefined || !Number.isFinite(fraction) ? '—' : `%${(fraction * 100).toFixed(decimals)}`;
const signedPct = (fraction: number | null | undefined, decimals = 1): string =>
  fraction === null || fraction === undefined || !Number.isFinite(fraction) ? '—' : `${fraction >= 0 ? '+' : '−'}%${Math.abs(fraction * 100).toFixed(decimals)}`;
const ms = (value: number | null): string => (value === null ? '—' : `${value.toFixed(0)} ms`);
const sensText = (value: number): string => String(Math.round(value * 1000) / 1000);

const ABORT_TEXT: Record<AbortReason, string> = {
  busy: 'Başka bir test çalışıyor.',
  cancelled: 'Oturum başlamadan iptal edildi.',
  'lock-lost': 'Oturum yarıda kesildi (Esc ya da pencere değişimi).',
  'fullscreen-lost': 'Tam ekrandan çıkıldı; oturum yarıda kesildi.',
  'no-data': 'Yeterli veri toplanamadı.',
};

const STATUS_TEXT: Record<SessionRecord['status'], string> = {
  completed: 'tamamlandı',
  aborted: 'yarıda kaldı',
  'timestamp-failed': 'zaman damgası denetimi geçmedi',
};

const REASON_SHORT: Record<SuspectReason, string> = {
  'timestamp-check': 'zaman damgası denetimi geçmedi',
  'lock-lost': 'yarıda kaldı',
  'late-frames': 'geç kareler',
  'low-hit-rate': 'isabet düşük',
  incomplete: 'denemeler eksik',
  'too-many-discards': 'çok deneme atıldı',
};

/** "tepe 0.52" or which end of the tested range the curve still rises towards. */
function targetText(target: Target | null): string {
  if (!target) return 'eğri uydurulamadı';
  if (target.kind === 'peak') return `tepe ${sensText(target.sens)}`;
  return target.kind === 'edge-high'
    ? `tepe yok; test edilen en yüksek değere (${sensText(target.sens)}) doğru yükseliyor`
    : `tepe yok; test edilen en düşük değere (${sensText(target.sens)}) doğru yükseliyor`;
}

/**
 * One session whose interval of the peak reaches an end of the tested range: the peak may lie
 * beyond that end (spec section 13). Says whether the next session's candidates pass that end;
 * they are the neighbours of T, so they do not always.
 */
function edgeWarnings(result: Estimate, hardware: ProfileHardware): string[] {
  const { peak, tested, target } = result;
  if (result.sessions > 1 || !peak || !tested || !target) return [];
  const limits = sensLimits(hardware);
  const [down, up] = neighbours(result.current, target.sens, hardware);
  const one = (high: boolean): string => {
    const end = high ? tested[1] : tested[0];
    const next = high ? Math.max(down, up) : Math.min(down, up);
    const start = `Tepenin %${SEARCH.INTERVAL * 100} aralığı test edilen en ${high ? 'yüksek' : 'düşük'} değere (${sensText(end)}) dayanıyor: tepe bu ucun ötesinde olabilir`;
    if (high ? end >= limits[1] * 0.995 : end <= limits[0] * 1.005) {
      return `${start}. Bu uç adayların sınırında (${high ? SEARCH.CM_RANGE[0] : SEARCH.CM_RANGE[1]} cm/360); sonraki oturum o yöne genişleyemez.`;
    }
    if (high ? next > end * 1.001 : next < end / 1.001) return `${start}; sonraki oturum o yöne genişleyecek (sıradaki aday ${sensText(next)}).`;
    return `${start}. Sonraki oturumun o yöndeki adayı (${sensText(next)}) bu ucu aşmıyor; aralık, tepe tahmini o yöne kaydıkça genişler.`;
  };
  return [...(peak.atLow ? [one(false)] : []), ...(peak.atHigh ? [one(true)] : [])];
}

export interface VerdictText {
  state: CheckState;
  headline: string;
  lines: string[];
  warnings: string[];
}

/** The answer in words (spec section 13). Kept apart from the card so it can be tested as text. */
export function verdictText(result: Estimate, hardware: ProfileHardware): VerdictText {
  const lines: string[] = [];
  const warnings: string[] = [];
  const cm = (sens: number): string => `${num(cmPer360(hardware.dpi, sens, hardware.mYaw), 1)} cm/360`;
  const scored = result.points.filter((point) => point.composite !== null).length;
  if (result.verdict === 'insufficient' || !result.target || !result.gain || !result.tested) {
    return {
      state: 'pending',
      headline: 'Henüz sonuç yok',
      lines: [`Eğri için aynı oturumdan en az dört puanlı blok ve üç farklı sens gerekir. Şu an puanlı blok sayısı: ${scored}.`],
      warnings,
    };
  }
  const { target, gain, peak, tested } = result;
  const gainLine = `Mevcut sens (${sensText(result.current)}) yerine ${
    target.kind === 'peak' ? 'tepeye' : 'o uca'
  } geçmenin tahmini puan kazancı ${signedPct(gain.value)} (%${SEARCH.INTERVAL * 100} aralık ${signedPct(gain.interval[0])} … ${signedPct(gain.interval[1])}).`;
  const peakLine = peak
    ? `Eğrinin tepesi ${sensText(peak.sens)} (${cm(peak.sens)}); %${SEARCH.INTERVAL * 100} aralık ${sensText(peak.interval[0])}–${sensText(peak.interval[1])} (±${pct(peak.halfWidth, 1)})${
        // With one session this is said in a warning of its own, together with what the next session does.
        result.sessions > 1 && (peak.atLow || peak.atHigh) ? '; aralık test edilen uca dayanıyor, tepe onun ötesinde olabilir' : ''
      }.`
    : null;
  const confidenceLine = (): string | null => {
    if (!peak || !result.confidence) return null;
    const label = result.confidence === 'low' ? 'Düşük' : result.confidence === 'medium' ? 'Orta' : 'Yüksek';
    const why =
      result.sessions <= 1
        ? 'tek oturum'
        : `${result.sessions} oturum, ${result.days} farklı gün, aralık ±${pct(peak.halfWidth, 1)}`;
    return `Güven: ${label} (${why}).`;
  };

  let state: CheckState = 'pass';
  let headline: string;
  if (result.verdict === 'keep') {
    headline = 'Mevcut sens’in en iyi aralıkta, değiştirmene gerek yok.';
    if (peakLine) lines.push(peakLine);
    else lines.push(`Eğrinin test edilen aralıkta (${sensText(tested[0])}–${sensText(tested[1])}) tepesi yok; ama uçtaki fark güvenilir değil.`);
    lines.push(`${gainLine} Değiştirmeye değmesi için kazancın en az ${pct(SEARCH.MIN_GAIN)} olması ve aralığının sıfırı içermemesi gerekir.`);
  } else if (result.verdict === 'change') {
    headline = `Önerilen sens: ${result.recommended}`;
    lines.push(`${cm(result.recommended!)}, eDPI ${num(hardware.dpi * result.recommended!, 0)} (beyan edilen DPI’a göre: ${hardware.dpi}).`);
    if (peakLine) lines.push(peakLine);
    if (result.bestRange) lines.push(`En iyi aralık (eğrinin tepe puanının %${SEARCH.BEST_RANGE_FRACTION * 100}’sinin üstünde kaldığı yer): ${sensText(result.bestRange[0])}–${sensText(result.bestRange[1])}.`);
    lines.push(gainLine);
  } else {
    state = 'warn';
    const up = result.verdict === 'extend-up';
    headline = `Aralığı ${up ? 'yukarı (daha yüksek sens)' : 'aşağı (daha düşük sens)'} doğru genişletmek gerekiyor`;
    lines.push(
      `Eğri, test edilen en ${up ? 'yüksek' : 'düşük'} değerde (${sensText(target.sens)}, ${cm(target.sens)}) hâlâ yükseliyor; tepe test edilen aralığın (${sensText(tested[0])}–${sensText(
        tested[1],
      )}) dışında. Öneri verilmedi; sonraki oturumun adayları o yöne kaydırılır.`,
    );
    lines.push(gainLine);
    const limits = sensLimits(hardware);
    if (up ? target.sens >= limits[1] * 0.995 : target.sens <= limits[0] * 1.005) {
      warnings.push(`Bu uç, adayların sınırında (${up ? SEARCH.CM_RANGE[0] : SEARCH.CM_RANGE[1]} cm/360); adaylar daha ileri gidemez.`);
    }
  }
  const confidence = confidenceLine();
  if (confidence) lines.push(confidence);

  if (result.sessions <= 1) warnings.push('Tek oturumun sonucu ±%10–15 oynayabilir. Karar vermeden önce farklı günlerde en az üç oturum yap.');
  warnings.push(...edgeWarnings(result, hardware));
  const notes = notesFor(result, hardware);
  if (notes && result.verdict !== 'keep') {
    if (notes.mousepad) {
      warnings.push(
        `Bu sens’te 180° dönüş ${num(notes.cmPer360 / 2, 1)} cm ister; mousepad genişliğinin (${hardware.mousepadWidthCm} cm) %${SEARCH.MOUSEPAD_FRACTION * 100}’ından fazla. Kaba bir kuraldır, engel değildir.`,
      );
    }
    if (notes.outsideResearchRange) {
      warnings.push(`${num(notes.cmPer360, 1)} cm/360, araştırmadaki en iyi aralığın (${SEARCH.RESEARCH_CM_RANGE[0]}–${SEARCH.RESEARCH_CM_RANGE[1]} cm/360) dışında.`);
    }
  }
  const checks = result.checks;
  if (checks) {
    if (checks.totalTimeAgrees === false) {
      warnings.push(`Flick süresi hedefin belirmesinden ölçülünce sonuç değişiyor: ${targetText(checks.totalTime)} (kalkıştan ölçülünce: ${targetText(target)}). İki eğrinin tepesi uyuşmuyor.`);
    }
    if (checks.withoutNoisyAgrees === false) {
      warnings.push(`Kalkışı belirsiz flick denemeleri (${pct(checks.noisyShare)}) çıkarılınca sonuç değişiyor: ${targetText(checks.withoutNoisy)}. Sonuç bu denemelere duyarlı.`);
    }
  }
  warnings.push('Aralıklar denemelerin blok içindeki dağılımından hesaplanır; bir bloğun tamamını etkileyen değişimleri (tutuş, dikkat) görmez.');
  warnings.push('Tarayıcı testi sekmeyi (recoil), hareketi ve oyunun kendi gecikmesini ölçmez.');
  return { state, headline, lines, warnings };
}

const SUB_LABEL: Record<'flick' | 'flickTotal' | 'tracking' | 'turn', string> = {
  flick: 'Flick (kalkış → atış)',
  flickTotal: 'Flick (hedef → atış)',
  tracking: 'Takip',
  turn: 'Geniş dönüş',
};

export function EstimateCard({ result, hardware, report }: { result: Estimate; hardware: ProfileHardware; report: (() => string) | null }): ReactNode {
  const text = verdictText(result, hardware);
  const checks = result.checks;
  const trend = result.fit?.sessions ?? [];
  return (
    <Card title="Sonuç · tüm oturumlar" state={text.state} stateText={result.verdict === 'insufficient' ? 'Bekliyor' : result.verdict === 'keep' ? 'Değiştirme' : result.verdict === 'change' ? 'Öneri var' : 'Aralık dar'}>
      <div data-estimate-verdict={result.verdict}>
        <p className={`banner ${text.state === 'pass' ? 'banner-pass' : 'banner-warn'}`} data-estimate-headline>
          {text.headline}
        </p>
        {text.lines.map((line, index) => (
          <p key={index}>{line}</p>
        ))}
        <p className="note">
          Hesaba giren oturum: {result.sessions}; puanlı blok: {result.points.filter((point) => point.used).length}
          {result.tested ? `; test edilen aralık ${sensText(result.tested[0])}–${sensText(result.tested[1])}` : ''}
          {result.bootstrap ? `; bootstrap ${result.bootstrap.used} / ${result.bootstrap.repeats} tekrar` : ''}.
        </p>

        {checks && result.fit ? (
          <>
            <h3>Alt puanların sens’e göre değişimi</h3>
            <table data-subscore-table>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Alt puan</th>
                  <th>Ağırlık</th>
                  <th style={{ textAlign: 'left' }}>Tek başına uydurulunca</th>
                </tr>
              </thead>
              <tbody>
                {(['flick', 'flickTotal', 'tracking', 'turn'] as const).map((name) => (
                  <tr key={name} data-subscore={name}>
                    <td style={{ textAlign: 'left' }}>{SUB_LABEL[name]}</td>
                    <td>{name === 'flickTotal' ? '—' : SCORING.WEIGHTS[name].toFixed(2)}</td>
                    <td style={{ textAlign: 'left' }}>{targetText(checks.subScores[name])}</td>
                  </tr>
                ))}
                <tr>
                  <td style={{ textAlign: 'left' }}>
                    <strong>Bileşik</strong>
                  </td>
                  <td>1.00</td>
                  <td style={{ textAlign: 'left' }}>{targetText(result.target)}</td>
                </tr>
              </tbody>
            </table>
            <p className="note">
              Her alt puan aynı modelle tek başına uyduruldu; ağırlıklar ({SCORING.WEIGHTS.flick} / {SCORING.WEIGHTS.tracking} / {SCORING.WEIGHTS.turn}) ilk gerçek
              oturumdan sonra gözden geçirilecek. Toplam süreyle (hedef → atış) bileşik: {targetText(checks.totalTime)}. Kalkışı belirsiz denemeler (
              {pct(checks.noisyShare)}) çıkarılınca: {targetText(checks.withoutNoisy)}.
              {trend.length > 0
                ? ` Oturum içi eğilim (blok başına): ${trend.map((entry) => signedPct(Math.exp(entry.d) - 1)).join(', ')}.`
                : ''}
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

export function SessionResult({
  session,
  rows,
  diagnostics,
  onOpenBlock,
  onExport,
  exportNote,
}: {
  session: SessionRecord;
  rows: BlockRow[];
  diagnostics: ReadonlyMap<string, BlockDiagnostics>;
  onOpenBlock: ((id: string) => void) | null;
  onExport: (() => void) | null;
  exportNote: string | null;
}): ReactNode {
  const state: CheckState = session.status === 'completed' ? 'pass' : session.status === 'aborted' ? 'warn' : 'fail';
  const flagged = rows.reduce((sum, row) => sum + row.flagged, 0);
  return (
    <Card title={`Oturum · ${localTime(session.startedAt)}`} state={state} stateText={STATUS_TEXT[session.status]}>
      <div data-session-result={session.id} data-session-status={session.status}>
        <p className="note">
          S0 = {sensText(session.s0)}
          {session.target === null ? '; ilk oturum düzeni (S0 çevresi)' : `; adaylar önceki oturumların tahmini T = ${sensText(session.target)} çevresinde seçildi`}. Oynanan
          blok: {rows.length} / {SEARCH.BLOCKS_PER_SESSION}. Sens değerleri oturum sırasında gösterilmedi; aşağıda açıklanıyor.
          {session.test ? ' Bu bir test oturumu.' : ''}
        </p>
        <table data-session-table>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Blok</th>
              <th>Sens</th>
              <th>cm/360</th>
              <th>Bileşik</th>
              <th>Flick (bit/s)</th>
              <th>Flick, toplam süreyle</th>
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
                <tr key={row.id} data-session-row={row.order} data-row-sens={row.sensitivity}>
                  <td style={{ textAlign: 'left' }}>
                    {onOpenBlock ? (
                      <button type="button" className="button-small" onClick={() => onOpenBlock(row.id)}>
                        {row.order + 1}
                      </button>
                    ) : (
                      row.order + 1
                    )}
                  </td>
                  <td>{sensText(row.sensitivity)}</td>
                  <td>{num(row.cmPer360, 1)}</td>
                  <td>{num(row.composite, 3)}</td>
                  <td>{num(row.scores?.flick, 2)}</td>
                  <td>{num(row.scores?.flickTotal, 2)}</td>
                  <td>{pct(row.hitRate)}</td>
                  <td>{ms(row.medianMoveMs)}</td>
                  <td>{row.steadyErrorDeg === null ? '—' : `${num(row.steadyErrorDeg, 2)}°`}</td>
                  <td>{ms(row.turnMs)}</td>
                  <td>{d ? signedPct(d.firstMoveError) : '…'}</td>
                  <td>{d ? num(d.corrections, 2) : '…'}</td>
                  <td style={{ textAlign: 'left' }}>
                    {row.status !== 'completed' ? 'yarım' : row.reasons.length === 0 ? 'geçerli' : row.reasons.map((reason) => REASON_SHORT[reason]).join(', ')}
                    {row.scorable ? '' : ' · puanlanmadı'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="note">
          Bileşik: her alt puan oturumdaki blokların ortalamasına bölünür, {SCORING.WEIGHTS.flick} / {SCORING.WEIGHTS.tracking} / {SCORING.WEIGHTS.turn} ağırlıklarıyla
          toplanır (1.000 = oturum ortalaması). Takip hatası, hedef yön değiştirdikten {TASKS.TRACK_SETTLE_MS} ms sonrasındaki kararlı izlemedir. Dönüş süresi hedefin
          belirmesinden isabete kadardır. İlk hamle: artı hedefi aştı, eksi kısa kaldı (uzaklığın yüzdesi, medyan). Düzeltme: deneme başına ek hamle sayısı (ortalama).
          {flagged > 0 ? ` İşaret yüzünden puan dışı kalan deneme: ${flagged}.` : ''} Blok numarasına tıklayınca o bloğun ayrıntısı açılır.
        </p>

        <h3>Oturum ortalamasına göre alt puanlar</h3>
        <table data-relative-table>
          <thead>
            <tr>
              <th>Sens</th>
              <th style={{ textAlign: 'left' }}>Blok</th>
              <th>Flick</th>
              <th>Takip</th>
              <th>Dönüş</th>
              <th>Bileşik</th>
              <th>Eğilim çıkarılmış</th>
              <th>Eğri</th>
            </tr>
          </thead>
          <tbody>
            {relativeRows(rows).map((row) => (
              <tr key={row.id}>
                <td>{sensText(row.sensitivity)}</td>
                <td style={{ textAlign: 'left' }}>{row.order + 1}</td>
                <td>{num(row.flick, 3)}</td>
                <td>{num(row.tracking, 3)}</td>
                <td>{num(row.turn, 3)}</td>
                <td>{num(row.composite, 3)}</td>
                <td>{num(row.adjusted, 3)}</td>
                <td>{num(row.fitted, 3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="note">
          Sens’e göre sıralı. Son iki sütun, oturumun düzeyi ve blok sırasına bağlı eğilimi çıkarıldıktan sonra bloğun puanı ile uydurulan eğrinin o sens’teki değeridir; ikisi
          de eğrinin en iyi noktasına oranlıdır.
        </p>
        <div className="actions">
          {onExport ? (
            <button type="button" data-session-export onClick={onExport}>
              Oturumu dosyaya aktar
            </button>
          ) : null}
          {exportNote ? (
            <span className="message" data-session-export-note>
              {exportNote}
            </span>
          ) : null}
        </div>
        <p className="note">
          Dosya, oturumun bütün bloklarını mouse olayları ve takip örnekleriyle birlikte içerir; tarayıcının indirilenler klasörüne yazılır, hiçbir yere gönderilmez.
        </p>
      </div>
    </Card>
  );
}

interface RelativeRow {
  id: string;
  order: number;
  sensitivity: number;
  flick: number | null;
  tracking: number | null;
  turn: number | null;
  composite: number | null;
  adjusted: number | null;
  fitted: number | null;
}

/** Each sub-score divided by its mean over the session's scored blocks, sorted by sensitivity. */
export function relativeRows(rows: readonly BlockRow[]): RelativeRow[] {
  const complete = rows.filter((row) => row.composite !== null && row.scores !== null);
  const mean = (pick: (row: BlockRow) => number | null): number | null => {
    const values = complete.map(pick).filter((value): value is number => value !== null);
    return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  };
  const means = { flick: mean((row) => row.scores!.flick), tracking: mean((row) => row.scores!.tracking), turn: mean((row) => row.scores!.turn) };
  const relative = (value: number | null | undefined, base: number | null): number | null => (value === null || value === undefined || base === null ? null : value / base);
  return rows
    .map((row) => ({
      id: row.id,
      order: row.order,
      sensitivity: row.sensitivity,
      flick: relative(row.scores?.flick, means.flick),
      tracking: relative(row.scores?.tracking, means.tracking),
      turn: relative(row.scores?.turn, means.turn),
      composite: row.composite,
      adjusted: row.adjusted,
      fitted: row.fitted,
    }))
    .sort((a, b) => a.sensitivity - b.sensitivity || a.order - b.order);
}

interface Loaded {
  sessions: SessionRecord[];
  blocks: BlockRecord[];
}

export function SessionScreen({ profile, env, runner, blocks, sessions, testMode, onPatch, onOpenCalibration }: SessionScreenProps): ReactNode {
  const { settings, calibration } = profile;
  const busy = useRunnerBusy(runner);
  const status = useMemo(() => requiredStatus(evaluateChecks(calibration, env)), [calibration, env]);
  const [s0Text, setS0Text] = useState(String(startingSensitivity(settings)));
  const [message, setMessage] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openBlockId, setOpenBlockId] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<ReadonlyMap<string, BlockDiagnostics>>(new Map());
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const hardware: ProfileHardware = useMemo(
    () => ({ dpi: settings.declaredDpi, mYaw: settings.mYaw, mousepadWidthCm: settings.mousepadWidthCm }),
    [settings.declaredDpi, settings.mYaw, settings.mousepadWidthCm],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([sessions.listForProfile(profile.id, testMode), blocks.listForProfile(profile.id, testMode)]).then(
      ([foundSessions, foundBlocks]) => {
        if (cancelled) return;
        setLoaded({ sessions: foundSessions, blocks: foundBlocks.filter((block) => block.kind === 'session') });
        setSelectedId((old) => (old && foundSessions.some((session) => session.id === old) ? old : (foundSessions[foundSessions.length - 1]?.id ?? null)));
      },
      (error: unknown) => {
        if (!cancelled) setMessage(`Kayıtlı oturumlar okunamadı: ${errorText(error)}`);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sessions, blocks, profile.id, testMode, version]);

  const inputs = useMemo(() => (loaded ? sessionInputs(loaded.sessions, loaded.blocks) : []), [loaded]);
  const result = useMemo(() => (inputs.length > 0 ? estimate(inputs, { checks: true }) : null), [inputs]);
  const selected = loaded?.sessions.find((session) => session.id === selectedId) ?? null;
  const rows = useMemo(() => (selected && loaded ? blockRows(selected, loaded.blocks, result) : []), [selected, loaded, result]);
  const openBlock = loaded?.blocks.find((block) => block.id === openBlockId && block.sessionId === selectedId) ?? null;

  // The diagnostic measurements need the mouse reports, which are stored apart from the blocks.
  useEffect(() => {
    if (!selected || !loaded) return;
    let cancelled = false;
    const own = blocksOf(selected, loaded.blocks);
    void Promise.all(
      own.map(async (block) => {
        const events = await blocks.events(block.id);
        return events ? ([block.id, blockDiagnostics(block, { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length })] as const) : null;
      }),
    ).then(
      (found) => {
        if (cancelled) return;
        setDiagnostics((old) => {
          const next = new Map(old);
          for (const entry of found) if (entry) next.set(entry[0], entry[1]);
          return next;
        });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [selected, loaded, blocks]);

  const s0 = parseNumber(s0Text);
  const valid = s0 >= SETUP.SENSITIVITY_RANGE[0] && s0 <= SETUP.SENSITIVITY_RANGE[1];
  const resolution: ShotResolution = calibration.clickOrder?.summary.verdict === 'pass' ? 'event' : 'timestamp';
  const sessionCount = loaded?.sessions.length ?? 0;

  const start = (): void => {
    if (!valid || !status.ready || !loaded) return;
    setMessage(null);
    setExportNote(null);
    const sessionId = crypto.randomUUID();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const startedAt = isoNow();
    const target = planningTarget(inputs)?.sens ?? null;
    const saved: string[] = [];
    const writes: Array<Promise<void>> = [];
    const record = (endedAt: string, state: Pick<SessionRecord, 'status' | 'planned'>): SessionRecord =>
      makeSessionRecord(
        { id: sessionId, profileId: profile.id, startedAt, endedAt, declaredDpi: settings.declaredDpi, mYaw: settings.mYaw, test: testMode },
        { ...state, seed, s0, target },
        saved,
      );
    // Every block is written as soon as it ends, and the session record with it: whatever happens next, they are kept.
    const onBlock = (block: SessionBlock): void => {
      const endedAt = isoNow();
      const made = makeBlockRecord(block.result, {
        id: crypto.randomUUID(),
        profileId: profile.id,
        startedAt: new Date(Date.now() - (block.result.endedT - block.result.startedT)).toISOString(),
        endedAt,
        declaredDpi: settings.declaredDpi,
        view: {
          aspectMode: settings.aspectMode,
          internalResolution: settings.internalResolution,
          screenWidth: env.screen.width,
          screenHeight: env.screen.height,
          devicePixelRatio: env.devicePixelRatio,
          crosshairColor: settings.crosshair.color,
          targetColor: `#${pickTargetColor(settings.crosshair.color).toString(16).padStart(6, '0')}`,
        },
        test: testMode,
        session: { id: sessionId, order: block.order },
      });
      saved.push(made.record.id);
      // The session as it stands now; 'aborted' until the last block has been played.
      const soFar = record(endedAt, { status: 'aborted', planned: step.plan });
      writes.push(blocks.save(made.record, made.events).then(() => sessions.save(soFar)));
    };
    const step: SessionStep = new SessionStep({ seed, s0, target, hardware: { dpi: settings.declaredDpi, mYaw: settings.mYaw }, resolution, onBlock });

    void runner.start(step, { sensitivity: s0, mYaw: settings.mYaw }).then(async (outcome) => {
      if (outcome.status === 'no-raw-input') {
        setMessage(`Tarayıcı ham girdi vermedi (${outcome.detail}). Oturum başlatılmadı. Uygulamayı Chrome ile aç.`);
        void onPatch((c) => ({ ...c, rawLockFailure: { at: isoNow(), detail: outcome.detail } }));
        return;
      }
      const ended = outcome.status === 'completed' ? outcome.result : (outcome.partial ?? null);
      const failures = (await Promise.allSettled(writes)).filter((write): write is PromiseRejectedResult => write.status === 'rejected');
      const notes: string[] = [];
      if (outcome.status === 'aborted') {
        notes.push(`${ABORT_TEXT[outcome.reason]} ${ended ? `Kaydı olan ${ended.blocks.length} blok saklandı.` : 'Kayıt tutulmadı.'}`);
      } else if (ended?.status === 'timestamp-failed') {
        notes.push('Zaman damgası denetimi ısınmada geçmedi; puanlı deneme başlatılmadı ve oturum bitirildi. Uygulamayı Chrome ile aç.');
      }
      if (failures.length > 0) notes.push(`Bir blok kaydedilemedi: ${errorText(failures[0]!.reason)}`);
      if (ended) {
        try {
          await sessions.save(record(isoNow(), { status: ended.status, planned: ended.planned }));
          setSelectedId(sessionId);
          setOpenBlockId(null);
        } catch (error) {
          notes.push(`Oturum kaydedilemedi: ${errorText(error)}`);
        }
      }
      setMessage(notes.length > 0 ? notes.join(' ') : null);
      setVersion((old) => old + 1);
    });
  };

  const exportSession = (): void => {
    if (!selected || !loaded) return;
    setExportNote(null);
    void exportRawSession(selected, blocksOf(selected, loaded.blocks), blocks, isoNow(), downloadText).then((outcome) => setExportNote(outcome.note));
  };

  return (
    <div className="screen">
      <Card title="Sens arama oturumu">
        {testMode ? (
          <p className="banner banner-warn" data-test-mode>
            Test kipi (adres ?test-hooks ile açıldı): bu sayfada kaydedilen oturumlar test verisi olarak işaretlenir ve normal açılan sayfada sonuçlara girmez.
          </p>
        ) : null}
        <p>
          Bir oturum {SEARCH.BLOCKS_PER_SESSION} bloktur ve yaklaşık 18–20 dakika sürer. Her blok başka bir sens ile oynanır; hangisi olduğu oturum sırasında gösterilmez, ekranda yalnızca “Blok 3 / 6” yazar. Değerler oturum bitince
          açıklanır.
        </p>
        <ol className="steps">
          <li>İlk ve son blok şu an kullandığın sens (S0) ile oynanır; aradakiler ona ya da önceki oturumların tahminine göre seçilir.</li>
          <li>Her blok ısınmayla başlar: sens değiştiği için ilk {TASKS.WARMUP_TRIALS} deneme alışman içindir ve puansızdır.</li>
          <li>Bloklar arasında {SEARCH.BREAK_MS / 1000} saniyelik mola vardır; tıklayarak atlayabilir ya da sıradaki bloğun kartında istediğin kadar bekleyebilirsin.</li>
          <li>Testler serbest elle, kendi tutuşunla yapılır. Olabildiğince hızlı ol ama ıskalama; her blokta aynı şekilde oyna.</li>
        </ol>
        {status.ready ? null : (
          <p className="banner banner-warn" data-session-blocked>
            Oturum başlamadan önce kalibrasyonun zorunlu maddeleri gerekli. Eksik: {status.blocking.map((c) => c.label).join(', ')}.{' '}
            <button type="button" className="button-small" onClick={onOpenCalibration}>
              Kalibrasyona git
            </button>
          </p>
        )}
        <div className="grid">
          <Field
            label="Şu an kullandığın sens (S0)"
            error={valid ? null : `${SETUP.SENSITIVITY_RANGE[0]} ile ${SETUP.SENSITIVITY_RANGE[1]} arasında bir sayı gir.`}
            hint={`m_yaw ${settings.mYaw}`}
          >
            <input type="text" inputMode="decimal" value={s0Text} data-session-s0 onChange={(e) => setS0Text(e.target.value)} />
          </Field>
        </div>
        {valid ? (
          <p className="note">
            {num(cmPer360(settings.declaredDpi, s0, settings.mYaw), 2)} cm/360 (beyan edilen DPI’a göre: {settings.declaredDpi}). Bu, profilin {sessionCount + 1}. oturumu olacak
            {sessionCount === 0 ? '.' : '; adaylar önceki oturumların tahmini çevresinde seçilir.'} Adaylar {SEARCH.CM_RANGE[0]}–{SEARCH.CM_RANGE[1]} cm/360 dışına çıkmaz.
          </p>
        ) : null}
        <div className="actions">
          <button type="button" className="button-primary" data-session-start disabled={busy || !valid || !status.ready || !loaded} onClick={start}>
            Oturumu başlat
          </button>
          {message ? (
            <span className="message" data-session-message>
              {message}
            </span>
          ) : null}
        </div>
        <p className="note">Çıkmak için Esc. Yarıda bırakılan oturumun biten blokları saklanır; yarım kalan blok puanlanmaz.</p>
      </Card>

      {result ? (
        <EstimateCard
          result={result}
          hardware={hardware}
          report={loaded ? () => buildSessionReport(loaded.sessions, loaded.blocks, result, hardware, diagnostics, isoNow()) : null}
        />
      ) : null}

      {loaded && loaded.sessions.length > 1 ? (
        <Card title="Kayıtlı oturumlar">
          <div className="grid">
            <Field label="Gösterilen oturum" hint={`${loaded.sessions.length} oturum kayıtlı. Oturumlar yalnızca profil silinirse silinir.`}>
              <select
                value={selectedId ?? ''}
                onChange={(e) => {
                  setSelectedId(e.target.value);
                  setOpenBlockId(null);
                  setExportNote(null);
                }}
              >
                {loaded.sessions
                  .slice()
                  .reverse()
                  .map((session) => (
                    <option key={session.id} value={session.id}>
                      {localTime(session.startedAt)} · S0 {sensText(session.s0)} · {STATUS_TEXT[session.status]}
                      {session.test ? ' · test' : ''}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        </Card>
      ) : null}

      {selected ? (
        <SessionResult session={selected} rows={rows} diagnostics={diagnostics} onOpenBlock={setOpenBlockId} onExport={exportSession} exportNote={exportNote} />
      ) : null}
      {openBlock ? <BlockResult key={openBlock.id} block={openBlock} blocks={blocks} /> : null}
    </div>
  );
}
