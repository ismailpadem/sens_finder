/**
 * Practice block (spec section 15, phase 3): one block at one sensitivity, to try the task
 * flow. Nothing is scored here; the raw data of the block is stored.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { EnvironmentInfo } from '../app/environment';
import type { AbortReason, Runner } from '../app/runner';
import { evaluateChecks, requiredStatus } from '../calibration/checks';
import type { CalibrationRecord } from '../calibration/types';
import { FRAMES, SETUP, TASKS } from '../config';
import { cmPer360 } from '../core/math';
import type { TimestampVerdict } from '../core/timestamps';
import { makeBlockRecord, type BlockRecord, type BlockStore } from '../storage/blocks';
import { startingSensitivity, type Profile } from '../storage/profiles';
import { BlockStep } from '../tasks/block';
import { buildBlockReport } from '../tasks/report';
import type { ShotRecord, ShotResolution } from '../tasks/shot';
import { pickTargetColor } from '../render/targetColor';
import { PLANNED, summarizeBlock, type DiscardCounts, type SuspectReason } from '../tasks/summary';
import { downloadText } from './download';
import { exportRawBlock } from './exportBlock';
import { Card, CopyButton, Field, num, parseNumber, Pill } from './parts';
import { useRunnerBusy } from './StageHost';

export interface PracticeScreenProps {
  profile: Profile;
  env: EnvironmentInfo;
  runner: Runner;
  blocks: BlockStore;
  /** The page was opened with ?test-hooks: blocks are marked as test blocks. */
  testMode: boolean;
  onPatch: (patch: (calibration: CalibrationRecord) => CalibrationRecord) => Promise<void>;
  onOpenCalibration: () => void;
}

const isoNow = (): string => new Date().toISOString();
const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const pct = (fraction: number | null, decimals = 0): string => (fraction === null ? '—' : `%${(fraction * 100).toFixed(decimals)}`);
const ms = (value: number | null): string => (value === null ? '—' : `${value.toFixed(0)} ms`);
const localTime = (iso: string): string => new Date(iso).toLocaleString('tr-TR');

const ABORT_TEXT: Record<AbortReason, string> = {
  busy: 'Başka bir test çalışıyor.',
  cancelled: 'Blok başlamadan iptal edildi.',
  'lock-lost': 'Blok yarıda kesildi (Esc ya da pencere değişimi).',
  'fullscreen-lost': 'Tam ekrandan çıkıldı; blok yarıda kesildi.',
  'no-data': 'Yeterli veri toplanamadı.',
};

const RESOLUTION_TEXT: Record<ShotResolution, string> = {
  event: 'olay anında (hareket halinde tıklama testi geçti)',
  timestamp: 'zaman damgasına göre, bir sonraki karede (hareket halinde tıklama testinde geç gelen hareket bulundu)',
};

function timestampText(verdict: TimestampVerdict): string {
  if (!verdict.sufficient) return `Veri yetersiz: ${verdict.moveEvents} hareket olayı.`;
  const distinct = verdict.distinct.applicable
    ? `Ayrıklık: aynı damgalı olay oranı ${pct(verdict.distinct.stackedFraction ?? 0, 1)} (sınır ${pct(verdict.distinct.limit)}).`
    : 'Ayrıklık: uygulanmadı (kare başına tek alt hareket).';
  return `${distinct} Güncellik: medyan fark ${verdict.fresh.medianLagMs ?? '—'} ms (sınır ${verdict.fresh.limitMs} ms).`;
}

/** "erken hareket 2, süre doldu 1"; empty when nothing was discarded. */
function discardText(by: DiscardCounts): string {
  const parts = [
    by['early-start'] > 0 ? `erken hareket ${by['early-start']}` : '',
    by['no-movement'] > 0 ? `hedefe doğru hareket yok ${by['no-movement']}` : '',
    by.timeout > 0 ? `süre doldu ${by.timeout}` : '',
  ].filter((part) => part !== '');
  return parts.join(', ');
}

const withReasons = (count: number, by: DiscardCounts): string => (count > 0 ? `${count} (${discardText(by)})` : '0');

function reasonText(reason: SuspectReason, block: BlockRecord): string {
  const summary = summarizeBlock(block);
  const hitRate = summary.flick.hitRate;
  switch (reason) {
    case 'timestamp-check':
      return `Zaman damgası denetimi geçmedi, puanlı deneme başlatılmadı. ${block.timestampCheck ? timestampText(block.timestampCheck) : ''} Uygulamayı Chrome ile aç.`;
    case 'lock-lost':
      return 'Blok sırasında fare kilidi ya da tam ekran kaybedildi; blok yarım kaldı.';
    case 'late-frames':
      return `Karelerin ${pct(block.frames?.lateFraction ?? null, 1)} kadarı geç geldi (sınır ${pct(FRAMES.MAX_LATE_FRACTION)}; geç = medyanın ${FRAMES.LATE_FACTOR} katından uzun).`;
    case 'low-hit-rate':
      return `Flick isabet oranı ${pct(hitRate)}; sınır ${pct(TASKS.MIN_HIT_RATE)}. Biraz yavaşla.`;
    case 'incomplete':
      return 'Atılan denemelerin bir kısmı yinelenemedi; blok eksik kaldı.';
    case 'too-many-discards':
      return `Puanlı ${summary.discards.planned} denemeye karşı ${withReasons(summary.discards.discarded, summary.discards.by)} deneme atıldı; sınır planlananın ${pct(TASKS.MAX_DISCARD_FRACTION)} kadarı.`;
  }
}

/** One word for the list of stored blocks; the result card spells the reasons out. */
function blockLabel(block: BlockRecord): string {
  if (block.status === 'timestamp-failed') return 'denetim geçmedi';
  if (block.status === 'aborted') return 'yarım';
  return block.validity.suspect ? 'şüpheli' : 'geçerli';
}

export function BlockResult({ block, blocks }: { block: BlockRecord; blocks: Pick<BlockStore, 'events'> }): ReactNode {
  const summary = useMemo(() => summarizeBlock(block), [block]);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const exportRaw = (): void => {
    setExportNote(null);
    void exportRawBlock(block, blocks, isoNow(), downloadText).then((outcome) => setExportNote(outcome.note));
  };
  const shots: ShotRecord[] = [
    ...block.warmup.map((t) => t.shot),
    ...block.flick.map((t) => t.shot),
    ...block.turns.flatMap((t) => t.shots),
  ].filter((s): s is ShotRecord => s !== null);
  const outOfOrder = shots.filter((s) => s.lateEvents > 0 || s.earlyEvents > 0).length;
  const flagged = [...block.flick, ...block.tracking, ...block.turns];
  const flagCount = (flag: string): number => flagged.filter((t) => (t.flags as string[]).includes(flag)).length;
  const { validity } = block;
  const state = block.status === 'timestamp-failed' ? 'fail' : validity.suspect ? 'warn' : 'pass';
  const stateText = block.status === 'timestamp-failed' ? 'Denetim geçmedi' : validity.suspect ? 'Şüpheli' : 'Geçerli';

  return (
    <Card title={`Blok sonucu · sens ${block.sensitivity}`} state={state} stateText={stateText}>
      <div data-block-result={block.id} data-block-status={block.status} data-block-suspect={validity.suspect ? 'yes' : 'no'}>
        <p className="note">
          {localTime(block.startedAt)} · {num(cmPer360(block.declaredDpi, block.sensitivity, block.mYaw), 2)} cm/360 (beyan edilen DPI’a göre:{' '}
          {block.declaredDpi}) · m_yaw {block.mYaw}. Deneme bloğu puan vermez; aşağıdakiler ham ölçümlerin özetidir.
        </p>
        {validity.reasons.length > 0 ? (
          <ul className="checks">
            {validity.reasons.map((reason) => (
              <li key={reason} data-suspect-reason={reason}>
                <Pill state={reason === 'timestamp-check' ? 'fail' : 'warn'} />
                <span>{reasonText(reason, block)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {validity.canGoFaster ? <p className="banner banner-pass">Her atış isabet. Blok geçerli; daha hızlı deneyebilirsin.</p> : null}

        {block.flick.length > 0 ? (
          <>
            <h3>B. Flick</h3>
            <table data-flick-table>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Koşul</th>
                  <th>Uzaklık</th>
                  <th>Hedef çapı</th>
                  <th>İsabet</th>
                  <th>Medyan hareket süresi</th>
                  <th>Medyan tepki süresi</th>
                </tr>
              </thead>
              <tbody>
                {summary.flick.conditions.map((c) => (
                  <tr key={c.conditionId}>
                    <td style={{ textAlign: 'left' }}>{c.label}</td>
                    <td>
                      {c.minDeg}–{c.maxDeg}°
                    </td>
                    <td>{c.diameterDeg}°</td>
                    <td>
                      {c.hits} / {c.trials}
                    </td>
                    <td>{ms(c.medianMovementMs)}</td>
                    <td>{ms(c.medianReactionMs)}</td>
                  </tr>
                ))}
                <tr>
                  <td style={{ textAlign: 'left' }}>
                    <strong>Toplam</strong>
                  </td>
                  <td />
                  <td />
                  <td data-flick-total>
                    {summary.flick.hits} / {summary.flick.trials} ({pct(summary.flick.hitRate)})
                  </td>
                  <td>{ms(summary.flick.medianMovementMs)}</td>
                  <td>{ms(summary.flick.medianReactionMs)}</td>
                </tr>
              </tbody>
            </table>
            <p className="note" data-flick-note>
              Sayılan deneme {summary.flick.trials} / {summary.flick.planned}; atılan {withReasons(summary.flick.discarded, summary.flick.discardedBy)}. En kısa
              tepki süresi {ms(summary.flick.minReactionMs)}. Hedef belirirken el hareket hâlindeydi (kalkış daha belirsiz): {summary.flick.noisy} /{' '}
              {summary.flick.trials} deneme ({pct(summary.flick.noisyFraction)}); bunlar sayılır. Isınma: {summary.warmup.hits} / {summary.warmup.trials} isabet
              (puansız), atılan {withReasons(summary.warmup.discarded, summary.warmup.discardedBy)}.
            </p>
          </>
        ) : null}

        {block.tracking.length > 0 ? (
          <>
            <h3>C. Takip</h3>
            <table data-track-table>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Tur</th>
                  <th>Kararlı izleme hatası</th>
                  <th>Tüm turun hatası (bilgi)</th>
                  <th>Hedef üstünde kalma (bilgi)</th>
                </tr>
              </thead>
              <tbody>
                {summary.tracking.rounds.map((round) => (
                  <tr key={round.round}>
                    <td style={{ textAlign: 'left' }}>{round.round + 1}</td>
                    <td>{num(round.steadyErrorDeg, 2)}°</td>
                    <td>{num(round.meanErrorDeg, 2)}°</td>
                    <td>{pct(round.onTargetFraction)}</td>
                  </tr>
                ))}
                <tr>
                  <td style={{ textAlign: 'left' }}>
                    <strong>Toplam</strong>
                  </td>
                  <td data-track-steady>{num(summary.tracking.steadyErrorDeg, 2)}°</td>
                  <td>{num(summary.tracking.meanErrorDeg, 2)}°</td>
                  <td>{pct(summary.tracking.onTargetFraction)}</td>
                </tr>
              </tbody>
            </table>
            <p className="note">
              Kararlı izleme: hedef yön değiştirdikten {TASKS.TRACK_SETTLE_MS} ms sonrası; ölçülen sürenin {pct(summary.tracking.steadyTimeShare)} kadarı. Yön
              değişiminden sonraki ilk {TASKS.TRACK_SETTLE_MS} ms toplam hatanın {pct(summary.tracking.reversalErrorShare)} kadarını topladı.
            </p>
          </>
        ) : null}

        {block.turns.length > 0 ? (
          <>
            <h3>D. Geniş dönüş</h3>
            <table data-turn-table>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Açı</th>
                  <th>Deneme</th>
                  <th>Medyan süre (hedef → isabet)</th>
                  <th>Kalkış → isabet (bilgi)</th>
                </tr>
              </thead>
              <tbody>
                {summary.turns.byAngle.map((a) => (
                  <tr key={a.angleDeg}>
                    <td style={{ textAlign: 'left' }}>{a.angleDeg}°</td>
                    <td>{a.trials}</td>
                    <td>{ms(a.medianTotalMs)}</td>
                    <td>{ms(a.medianTurnMs)}</td>
                  </tr>
                ))}
                <tr>
                  <td style={{ textAlign: 'left' }}>
                    <strong>Toplam</strong>
                  </td>
                  <td>
                    {summary.turns.trials} / {summary.turns.planned}
                  </td>
                  <td data-turn-total>{ms(summary.turns.medianTotalMs)}</td>
                  <td>{ms(summary.turns.medianTurnMs)}</td>
                </tr>
              </tbody>
            </table>
            <p className="note">
              Süre hedefin belirmesinden isabete kadardır; mouse’u kaldırıp yer açmak için geçen zaman da içindedir (medyan kalkış {ms(summary.turns.medianLaunchMs)}
              ). Iska atış: {summary.turns.misses}; atılan deneme: {withReasons(summary.turns.discarded, summary.turns.discardedBy)}.
            </p>
          </>
        ) : null}

        <h3>Teknik kayıt</h3>
        <dl className="facts facts-wide">
          <dt>Süre</dt>
          <dd>{num((block.endedT - block.startedT) / 1000, 0)} s</dd>
          <dt>Kare düzeni</dt>
          <dd>
            {block.frames
              ? `${block.frames.hz} Hz; geç kare ${pct(block.frames.lateFraction, 2)} (${block.frames.lateFrames} / ${block.frames.frames}); en uzun kare ${block.frames.maxMs} ms`
              : 'ölçülemedi'}
          </dd>
          <dt>Zaman damgası denetimi</dt>
          <dd>
            {block.timestampCheck
              ? `${block.timestampCheck.pass ? 'Geçti.' : 'Geçmedi.'} ${timestampText(block.timestampCheck)}${block.warmupExtensions > 0 ? ` Isınma ${block.warmupExtensions} kez uzatıldı.` : ''}`
              : 'yapılmadı'}
          </dd>
          <dt>Atış sonuçlandırma</dt>
          <dd>
            {RESOLUTION_TEXT[block.shotResolution]}. Sırası bozuk hareketle gelen atış: {outOfOrder} / {shots.length}.
          </dd>
          <dt>Olay bütünlüğü</dt>
          <dd>
            {block.input.mainEvents} ana olay; alt toplamı tutmayan {block.input.mismatches}, tam sayı olmayan {block.input.nonInteger}, sıçrama {block.input.jumps}.
          </dd>
          <dt>İşaretli denemeler</dt>
          <dd>
            geç kare {flagCount('late-frame')}, sıçrama {flagCount('jump')}, olay sırası {flagCount('event-order')}
          </dd>
          <dt>Ham veri</dt>
          <dd>
            {block.eventCount} mouse olayı ve tüm denemeler bu tarayıcıda kayıtlı. Tohum {block.seed}.{' '}
            {(block.movementStartRule ?? 1) === 1
              ? `Hareket başlangıcı eski tanımla bulundu (kesintisiz sayım dizisi, eşik ${num(block.moveGateCounts ?? 0, 1)} sayım); bu blokta “erken hareket” sayıları güvenilir değil.`
              : 'Hareket başlangıcı kalkış tanımıyla bulundu (kural 2).'}
            {block.test === true ? ' Bu bir test bloğu.' : ''}
          </dd>
          <dt>Atılan denemeler</dt>
          <dd data-discards>
            Puanlı {summary.discards.planned} denemeye karşı {withReasons(summary.discards.discarded, summary.discards.by)}; sınır {pct(TASKS.MAX_DISCARD_FRACTION)} (
            {Math.floor(TASKS.MAX_DISCARD_FRACTION * (PLANNED.flick + PLANNED.turns))} deneme).
          </dd>
        </dl>
        <div className="actions">
          <CopyButton label="Blok raporunu kopyala" text={() => JSON.stringify(buildBlockReport(block, isoNow()), null, 1)} />
          <button type="button" data-export-raw onClick={exportRaw}>
            Ham bloğu dosyaya aktar
          </button>
          {exportNote ? (
            <span className="message" data-export-note>
              {exportNote}
            </span>
          ) : null}
        </div>
        <p className="note">
          Rapor özetleri ve deneme satırlarını taşır. Ham blok dosyası buna ek olarak bütün mouse olaylarını ve takip örneklerini içerir; tarayıcının indirilenler
          klasörüne yazılır, hiçbir yere gönderilmez.
        </p>
      </div>
    </Card>
  );
}

export function PracticeScreen({ profile, env, runner, blocks, testMode, onPatch, onOpenCalibration }: PracticeScreenProps): ReactNode {
  const { settings, calibration } = profile;
  const busy = useRunnerBusy(runner);
  const status = useMemo(() => requiredStatus(evaluateChecks(calibration, env)), [calibration, env]);
  const [sensText, setSensText] = useState(String(startingSensitivity(settings)));
  const [message, setMessage] = useState<string | null>(null);
  const [list, setList] = useState<BlockRecord[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    blocks.listForProfile(profile.id, testMode).then(
      (found) => {
        if (cancelled) return;
        // The blocks of a search session are shown on the session screen.
        const own = found.filter((block) => block.kind !== 'session');
        setList(own);
        setSelectedId(own[0]?.id ?? null);
      },
      (error: unknown) => {
        if (!cancelled) setMessage(`Kayıtlı bloklar okunamadı: ${errorText(error)}`);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [blocks, profile.id, testMode]);

  const sens = parseNumber(sensText);
  const valid = sens >= SETUP.SENSITIVITY_RANGE[0] && sens <= SETUP.SENSITIVITY_RANGE[1];
  // Shots are resolved at event time only when the click-while-moving test passed (spec section 7).
  const resolution: ShotResolution = calibration.clickOrder?.summary.verdict === 'pass' ? 'event' : 'timestamp';
  const selected = list?.find((b) => b.id === selectedId) ?? null;

  const start = (): void => {
    if (!valid || !status.ready) return;
    setMessage(null);
    const startedAt = isoNow();
    const conversion = { sensitivity: sens, mYaw: settings.mYaw };
    const step = new BlockStep({
      seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
      conversion,
      resolution,
      // A practice block stands alone, so it is the first block of its own session.
      checkTimestamps: true,
    });
    void runner.start(step, conversion).then(async (outcome) => {
      if (outcome.status === 'no-raw-input') {
        setMessage(`Tarayıcı ham girdi vermedi (${outcome.detail}). Blok başlatılmadı. Uygulamayı Chrome ile aç.`);
        void onPatch((c) => ({ ...c, rawLockFailure: { at: isoNow(), detail: outcome.detail } }));
        return;
      }
      const result = outcome.status === 'completed' ? outcome.result : (outcome.partial ?? null);
      if (outcome.status === 'aborted') {
        setMessage(`${ABORT_TEXT[outcome.reason]} ${result ? 'O ana kadarki kayıt “şüpheli” işaretiyle saklandı.' : 'Kayıt tutulmadı.'}`);
      }
      if (!result) return;
      const { record, events } = makeBlockRecord(result, {
        id: crypto.randomUUID(),
        profileId: profile.id,
        startedAt,
        endedAt: isoNow(),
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
      });
      try {
        await blocks.save(record, events);
        setList((old) => [record, ...(old ?? [])]);
        setSelectedId(record.id);
      } catch (error) {
        setMessage(`Blok kaydedilemedi: ${errorText(error)}`);
      }
    });
  };

  const flickTrials = TASKS.FLICK_CONDITIONS.length * TASKS.FLICK_TRIALS_PER_CONDITION;
  return (
    <div className="screen">
      <Card title="Deneme bloğu">
        {testMode ? (
          <p className="banner banner-warn" data-test-mode>
            Test kipi (adres ?test-hooks ile açıldı): bu sayfada kaydedilen bloklar test bloğu olarak işaretlenir ve normal açılan sayfada sonuçlar arasında
            görünmez.
          </p>
        ) : null}
        <p>
          Tek bir sens ile bir blok: görev akışını denemek içindir, puan vermez. Testler serbest elle, kendi tutuşunla yapılır; dayama, cetvel ya da sabit mesafe
          yoktur. Blok yaklaşık 2.5 dakika sürer; her görevden önce ekranda yönergesi çıkar ve tıklayınca başlar.
        </p>
        <ol className="steps">
          <li>
            <strong>A. Isınma:</strong> {TASKS.WARMUP_TRIALS} flick hedefi, puansız. Zaman damgası denetimi bu sırada yeniden yapılır; geçmezse puanlı deneme başlamaz.
          </li>
          <li>
            <strong>B. Flick:</strong> {flickTrials} deneme. Mavi noktaya tıkla, hedef belirince git ve tek atış yap.
          </li>
          <li>
            <strong>C. Takip:</strong> {TASKS.TRACK_ROUNDS} tur × {TASKS.TRACK_ROUND_MS / 1000} saniye. Nişangâhı hareket eden hedefin üstünde tut.
          </li>
          <li>
            <strong>D. Geniş dönüş:</strong> {TASKS.TURN_ANGLES_DEG.length * 2} deneme. Okun gösterdiği yöne dön ve hedefi vur.
          </li>
        </ol>
        {status.ready ? null : (
          <p className="banner banner-warn" data-practice-blocked>
            Blok başlamadan önce kalibrasyonun zorunlu maddeleri gerekli. Eksik: {status.blocking.map((c) => c.label).join(', ')}.{' '}
            <button type="button" className="button-small" onClick={onOpenCalibration}>
              Kalibrasyona git
            </button>
          </p>
        )}
        <div className="grid">
          <Field
            label="Sens"
            error={valid ? null : `${SETUP.SENSITIVITY_RANGE[0]} ile ${SETUP.SENSITIVITY_RANGE[1]} arasında bir sayı gir.`}
            hint={`m_yaw ${settings.mYaw}`}
          >
            <input type="text" inputMode="decimal" value={sensText} onChange={(e) => setSensText(e.target.value)} />
          </Field>
        </div>
        {valid ? (
          <p className="note">
            {num(cmPer360(settings.declaredDpi, sens, settings.mYaw), 2)} cm/360 (beyan edilen DPI’a göre: {settings.declaredDpi}). Atışlar{' '}
            {RESOLUTION_TEXT[resolution]} sonuçlandırılır.
          </p>
        ) : null}
        <div className="actions">
          <button type="button" className="button-primary" disabled={busy || !valid || !status.ready} onClick={start}>
            Deneme bloğunu başlat
          </button>
          {message ? (
            <span className="message" data-practice-message>
              {message}
            </span>
          ) : null}
        </div>
        <p className="note">Çıkmak için Esc. Yarıda bırakılan blok “şüpheli” olarak saklanır; istediğin kadar yineleyebilirsin.</p>
      </Card>

      {list && list.length > 1 ? (
        <Card title="Kayıtlı deneme blokları">
          <div className="grid">
            <Field label="Gösterilen blok" hint={`${list.length} blok kayıtlı. Bloklar yalnızca profil silinirse silinir.`}>
              <select value={selectedId ?? ''} onChange={(e) => setSelectedId(e.target.value)}>
                {list.map((b) => (
                  <option key={b.id} value={b.id}>
                    {localTime(b.startedAt)} · sens {b.sensitivity} · {blockLabel(b)}
                    {b.test === true ? ' · test' : ''}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Card>
      ) : null}

      {selected ? <BlockResult key={selected.id} block={selected} blocks={blocks} /> : null}
    </div>
  );
}
