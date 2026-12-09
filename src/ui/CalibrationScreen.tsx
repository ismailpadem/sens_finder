/** Calibration and diagnostics screen (spec section 9). */
import { useMemo, useState, type ReactNode } from 'react';
import type { EnvironmentInfo } from '../app/environment';
import type { Runner, StepOutcome } from '../app/runner';
import { evaluateChecks, requiredStatus, type CheckItem, type CheckState } from '../calibration/checks';
import { buildReport } from '../calibration/report';
import { ClickStep, MotionStep, StrokeStep, TurnStep } from '../calibration/steps';
import type { CalibrationRecord } from '../calibration/types';
import { CALIBRATION, SETUP } from '../config';
import {
  describeStroke,
  sensFor360,
  summarizeAccel,
  summarizeDpi,
  summarizeTurns,
} from '../core/calibration';
import type { AimConversion } from '../core/input';
import { startingSensitivity, type Profile } from '../storage/profiles';
import { Card, Command, CopyButton, Field, num, parseNumber, Pill } from './parts';
import { useRunnerBusy } from './StageHost';

type StepId = 'motion' | 'dpi' | 'turn' | 'accel' | 'click';

export interface CalibrationScreenProps {
  profile: Profile;
  env: EnvironmentInfo;
  runner: Runner;
  onPatch: (patch: (calibration: CalibrationRecord) => CalibrationRecord) => Promise<void>;
}

const isoNow = (): string => new Date().toISOString();

/** The state of a card: the worst of the checks that belong to it. */
function worst(checks: readonly CheckItem[], ids: readonly string[]): CheckState {
  const states = checks.filter((c) => ids.includes(c.id)).map((c) => c.state);
  if (states.includes('fail')) return 'fail';
  if (states.includes('warn')) return 'warn';
  if (states.includes('inconclusive')) return 'inconclusive';
  if (states.length > 0 && states.every((s) => s === 'pass')) return 'pass';
  return 'pending';
}

/** Pill of an optional card: says "optional" until something was measured. */
function optionalPill(state: CheckState): { state: CheckState; stateText?: string } {
  return state === 'pending' ? { state, stateText: 'İsteğe bağlı' } : { state };
}

function SummaryList({ checks }: { checks: readonly CheckItem[] }): ReactNode {
  return (
    <ul className="checks">
      {checks.map((c) => (
        <li key={c.id} data-summary-check={c.id} data-state={c.state}>
          <Pill state={c.state} />
          <span>
            <strong>{c.label}:</strong> {c.detail}
          </span>
        </li>
      ))}
    </ul>
  );
}

function CheckLines({ checks, ids }: { checks: readonly CheckItem[]; ids: readonly string[] }): ReactNode {
  return (
    <ul className="checks">
      {checks
        .filter((c) => ids.includes(c.id) && c.state !== 'pending')
        .map((c) => (
          <li key={c.id} data-check={c.id} data-state={c.state}>
            <Pill state={c.state} />
            <span>
              <strong>{c.label}:</strong> {c.detail}
            </span>
          </li>
        ))}
    </ul>
  );
}

export function CalibrationScreen({ profile, env, runner, onPatch }: CalibrationScreenProps): ReactNode {
  const { settings, calibration } = profile;
  const busy = useRunnerBusy(runner);
  const checks = useMemo(() => evaluateChecks(calibration, env), [calibration, env]);
  const [messages, setMessages] = useState<Partial<Record<StepId, string>>>({});
  const [distanceText, setDistanceText] = useState(calibration.stopDistanceCm === null ? '' : String(calibration.stopDistanceCm));
  const [cs2Returned, setCs2Returned] = useState<'yes' | 'no' | ''>(
    calibration.turn?.cs2 ? (calibration.turn.cs2.returned ? 'yes' : 'no') : '',
  );
  const [cs2Residual, setCs2Residual] = useState(
    calibration.turn?.cs2?.residualDeg === null || calibration.turn?.cs2 === null || calibration.turn === null
      ? ''
      : String(calibration.turn.cs2.residualDeg),
  );
  const [cs2Note, setCs2Note] = useState(calibration.turn?.cs2?.note ?? '');
  const [cs2Saved, setCs2Saved] = useState(false);

  const ownSens = startingSensitivity(settings);
  const ownConversion: AimConversion = { sensitivity: ownSens, mYaw: settings.mYaw };
  const say = (id: StepId, text: string | null): void => setMessages((m) => ({ ...m, [id]: text ?? undefined }));

  /** Common handling of how a step ended. Returns the result when there is one to store. */
  const settle = <R,>(id: StepId, outcome: StepOutcome<R>): R | null => {
    if (outcome.status === 'no-raw-input') {
      say(id, `Tarayıcı ham girdi vermedi (${outcome.detail}). Test başlatılmadı. Uygulamayı Chrome ile aç.`);
      void onPatch((c) => ({ ...c, rawLockFailure: { at: isoNow(), detail: outcome.detail } }));
      return null;
    }
    // Input flowed, so a raw lock was granted: an earlier refusal no longer describes this browser.
    const began = outcome.status === 'completed' || outcome.began;
    if (began) void onPatch((c) => (c.rawLockFailure ? { ...c, rawLockFailure: null } : c));
    if (outcome.status === 'completed') {
      say(id, null);
      return outcome.result;
    }
    const why: Record<typeof outcome.reason, string> = {
      busy: 'Başka bir test çalışıyor.',
      cancelled: 'Test başlamadan iptal edildi.',
      'lock-lost': 'Test yarıda kesildi (Esc ya da pencere değişimi). Sonuç kaydedilmedi.',
      'fullscreen-lost': 'Tam ekrandan çıkıldı. Sonuç kaydedilmedi.',
      'no-data': 'Yeterli veri toplanamadı. Testi yinele.',
    };
    say(id, why[outcome.reason]);
    return null;
  };

  const runMotion = (): void => {
    const step = new MotionStep({
      rawLock: true,
      crossOriginIsolated: env.crossOriginIsolated,
      clockStepMs: env.clockStepMs,
      isoNow,
    });
    void runner.start(step, ownConversion).then((outcome) => {
      const result = settle('motion', outcome);
      if (result) void onPatch((c) => ({ ...c, motion: result }));
    });
  };

  const distance = parseNumber(distanceText);
  const distanceValid = distance >= SETUP.STOP_DISTANCE_CM_RANGE[0] && distance <= SETUP.STOP_DISTANCE_CM_RANGE[1];

  const runDpi = (): void => {
    if (!distanceValid) {
      say('dpi', `Önce iki dayama arasındaki yolu gir (${SETUP.STOP_DISTANCE_CM_RANGE[0]}–${SETUP.STOP_DISTANCE_CM_RANGE[1]} cm).`);
      return;
    }
    const step = new StrokeStep(
      'dpi',
      'Gerçek DPI (dayama testi)',
      [
        {
          label: '',
          count: CALIBRATION.DPI_REPEATS,
          instruction: 'Mouse’u dayamaya yasla, sol tuşu basılı tut, öteki dayamaya kaydır, bırak. Sonraki tekrarda geri kaydır.',
          spreadLimit: CALIBRATION.MAX_REPEAT_SPREAD,
        },
      ],
      (stroke) => {
        const d = describeStroke(stroke, distance);
        return `${num(d.net, 0)} sayım · ${num(d.dpi, 0)} DPI · eğiklik ${num(d.rotationDeg, 1)}°`;
      },
    );
    void runner.start(step, ownConversion).then((outcome) => {
      const result = settle('dpi', outcome);
      if (!result) return;
      const summary = summarizeDpi(result.phases[0] ?? [], distance, settings.declaredDpi);
      void onPatch((c) => ({
        ...c,
        stopDistanceCm: distance,
        dpi: { measuredAt: isoNow(), summary, ignoredStrokes: result.ignored, jumps: result.jumps },
        // The 360° sensitivity is derived from this measurement; an older one no longer applies.
        turn: null,
      }));
      setCs2Returned('');
      setCs2Residual('');
      setCs2Note('');
    });
  };

  const dpi = calibration.dpi;
  const sens360 = dpi ? sensFor360(dpi.summary.meanAbsDx, settings.mYaw) : null;

  const runTurn = (): void => {
    if (!dpi || sens360 === null) return;
    const step = new TurnStep();
    void runner.start(step, { sensitivity: sens360, mYaw: settings.mYaw }).then((outcome) => {
      const result = settle('turn', outcome);
      if (!result) return;
      void onPatch((c) => ({
        ...c,
        turn: {
          measuredAt: isoNow(),
          sens360,
          mYaw: settings.mYaw,
          meanAbsDx: dpi.summary.meanAbsDx,
          yawsDeg: result.yawsDeg,
          summary: summarizeTurns(sens360, result.yawsDeg),
          cs2: c.turn && c.turn.sens360 === sens360 && c.turn.mYaw === settings.mYaw ? c.turn.cs2 : null,
        },
      }));
    });
  };

  const saveCs2 = (): void => {
    if (cs2Returned === '') return;
    const residual = cs2Residual.trim() === '' ? null : parseNumber(cs2Residual);
    void onPatch((c) =>
      c.turn
        ? {
            ...c,
            turn: {
              ...c.turn,
              cs2: {
                recordedAt: isoNow(),
                returned: cs2Returned === 'yes',
                residualDeg: residual !== null && Number.isFinite(residual) ? residual : null,
                note: cs2Note.trim(),
              },
            },
          }
        : c,
    ).then(() => setCs2Saved(true));
  };

  const runAccel = (): void => {
    const n = CALIBRATION.ACCEL_REPEATS_PER_SPEED;
    const step = new StrokeStep(
      'accel',
      'İvme kontrolü',
      [
        {
          label: 'Yavaş',
          count: n,
          instruction: 'Sol tuş basılıyken bir dayamadan ötekine YAVAŞ kaydır (3–4 saniye).',
          spreadLimit: CALIBRATION.ACCEL_MAX_GROUP_SPREAD,
        },
        {
          label: 'Hızlı',
          count: n,
          instruction: 'Şimdi aynı yolu HIZLI kaydır (yarım saniyeden kısa).',
          spreadLimit: CALIBRATION.ACCEL_MAX_GROUP_SPREAD,
        },
      ],
      (stroke) => `${num(Math.hypot(stroke.dx, stroke.dy), 0)} sayım · ${num(stroke.durationMs / 1000, 2)} s`,
    );
    void runner.start(step, ownConversion).then((outcome) => {
      const result = settle('accel', outcome);
      if (!result) return;
      const slow = result.phases[0] ?? [];
      const fast = result.phases[1] ?? [];
      void onPatch((c) => ({ ...c, accel: { measuredAt: isoNow(), slow, fast, summary: summarizeAccel(slow, fast) } }));
    });
  };

  const runClick = (): void => {
    const step = new ClickStep();
    void runner.start(step, ownConversion).then((outcome) => {
      const result = settle('click', outcome);
      if (result) void onPatch((c) => ({ ...c, clickOrder: { measuredAt: isoNow(), ...result } }));
    });
  };

  const motion = calibration.motion;
  const turn = calibration.turn;
  const accel = calibration.accel;
  const click = calibration.clickOrder;
  const restoreCommand = settings.currentSensitivity === null ? null : `sensitivity ${settings.currentSensitivity}`;
  const status = requiredStatus(checks);
  const required = checks.filter((c) => c.required);
  const optional = checks.filter((c) => !c.required);
  const dpiInconsistent = dpi ? dpi.summary.warnings.includes('spread') : false;
  const accelNow = accel ? summarizeAccel(accel.slow, accel.fast) : null;

  return (
    <div className="screen">
      <Card title="Özet">
        <p className="note">
          Testler tam ekranda, fare kilitliyken çalışır. Her test kendiliğinden biter; yarıda bırakmak için Esc’e bas. CS2 bu sırada kapalı olsun.
        </p>
        <h3>Zorunlu denetimler</h3>
        <p className="note">Serbest hareketle yapılır: 1. ve 2. adım. Bunlar tamamlanmadan puanlı test başlamaz.</p>
        <SummaryList checks={required} />
        <p className={status.ready ? 'banner banner-pass' : 'banner banner-warn'} data-required-ready={status.ready ? 'yes' : 'no'}>
          {status.passed} / {status.total} zorunlu madde geçti.{' '}
          {status.ready
            ? 'Testler başlayabilir.'
            : `Testlerin başlaması için eksik: ${status.blocking.map((c) => c.label).join(', ')}.`}
        </p>
        <h3>İsteğe bağlı ölçümler</h3>
        <p className="note">
          İki dayama arasında kaydırma ister. Hiçbir şeyi engellemez; tekrarlar tutarlı değilse sonuç “belirsiz” yazılır, “geçti” yazılmaz.
        </p>
        <SummaryList checks={optional} />
        <p className="note">
          <strong>CS2 ile eşleşmenin dayanağı:</strong> mouse sayımları ham ve ölçeklenmeden geliyor (zorunlu denetimler) ve sayım → derece formülü birim
          testleriyle doğrulanmış durumda. Uygulama ile CS2 arasında güvenilir bir fiziksel karşılaştırma zorunlu değildir; 5. adım bunu gayriresmî olarak
          dener. cm/360 değerleri beyan edilen DPI’a göre hesaplanır.
        </p>
        <div className="actions">
          <CopyButton label="Raporu kopyala" text={() => JSON.stringify(buildReport(profile, env, isoNow()), null, 2)} />
          <span className="caption">Tüm tanılama sonuçlarını JSON olarak panoya kopyalar.</span>
        </div>
      </Card>

      <Card title="1. Ham girdi ve zaman damgası kontrolü" state={worst(checks, ['raw-input', 'timestamps', 'event-integrity', 'frame-pacing'])}>
        <p>
          Başlat’a bas. Ekran tam ekrana geçince mouse’u {CALIBRATION.MOTION_TEST_MS / 1000} saniye boyunca durmadan, hızlı daireler çizerek hareket
          ettir. Aynı ölçüm polling rate’i, yenileme hızını ve kare sürelerini de verir.
        </p>
        <div className="actions">
          <button type="button" className="button-primary" disabled={busy} onClick={runMotion}>
            {motion ? 'Yeniden ölç' : 'Başlat'}
          </button>
          {messages.motion ? <span className="message">{messages.motion}</span> : null}
        </div>
        <CheckLines checks={checks} ids={['raw-input', 'timestamps', 'event-integrity', 'frame-pacing']} />
      </Card>

      <Card title="2. Olay sırası testi (hareket halinde tıklama)" state={worst(checks, ['click-order'])}>
        <p>
          Mouse’u durdurmadan daireler çizerken yaklaşık {CALIBRATION.CLICK_TEST_CLICKS} kez tıkla. Test, tıklama işlendiği anda damgası daha eski olan tüm
          hareketlerin teslim edilmiş olup olmadığına bakar; atış anındaki bakış yönü buna bağlıdır.
        </p>
        <div className="actions">
          <button type="button" className="button-primary" disabled={busy} onClick={runClick}>
            {click ? 'Yeniden ölç' : 'Başlat'}
          </button>
          {messages.click ? <span className="message">{messages.click}</span> : null}
        </div>
        {click ? (
          <>
            <dl className="facts facts-wide">
              <dt>Tıklama</dt>
              <dd>
                {click.summary.clicks} (hareket halinde {click.summary.movingClicks})
              </dd>
              <dt>(a) Son hareket ile tıklama arası boşluk</dt>
              <dd>
                medyan {num(click.summary.gapBeforeMedianMs, 3)} ms, en çok {num(click.summary.gapBeforeMaxMs, 3)} ms
              </dd>
              <dt>(b) Tıklamadan sonra gelen eski hareketler</dt>
              <dd>
                {click.summary.totalLateEvents} alt hareket, {num(click.summary.totalLateCounts, 0)} sayım ({click.summary.clicksWithLate} tıklamada)
              </dd>
              <dt>(c) Tıklama damgası ile işleyici arası fark</dt>
              <dd>
                medyan {num(click.summary.lagMedianMs, 3)} ms, en çok {num(click.summary.lagMaxMs, 3)} ms
              </dd>
            </dl>
            <CheckLines checks={checks} ids={['click-order']} />
          </>
        ) : null}
      </Card>

      <Card title="3. Bilgi paneli" state={worst(checks, ['refresh-rate', 'isolation', 'gpu'])}>
        <dl className="facts facts-wide">
          <dt>Olay hızı (polling rate)</dt>
          <dd>{motion ? `${num(motion.reportRateHz, 0)} olay/s; medyan aralık ${num(motion.medianSubIntervalMs, 3)} ms` : 'ölçülmedi'}</dd>
          <dt>Ana olay hızı</dt>
          <dd>{motion ? `${num(motion.mainEventsPerSec, 0)} olay/s (${motion.mainEvents} ana, ${motion.subEvents} alt hareket)` : 'ölçülmedi'}</dd>
          <dt>Ölçülen yenileme hızı</dt>
          <dd>{motion?.frames ? `${num(motion.frames.hz, 2)} Hz; medyan kare ${num(motion.frames.medianMs, 3)} ms, %99’luk ${num(motion.frames.p99Ms, 2)} ms` : 'ölçülmedi'}</dd>
          <dt>Zaman damgası çözünürlüğü</dt>
          <dd>
            {motion
              ? motion.timestampGridMs === null
                ? 'veri yetersiz'
                : motion.timestampGridMs === 0
                  ? '1 µs’den ince'
                  : `${motion.timestampGridMs} ms (olay damgaları)`
              : 'ölçülmedi'}
            ; saat adımı {env.clockStepMs === null ? 'bilinmiyor' : `${env.clockStepMs} ms`}
          </dd>
          <dt>crossOriginIsolated</dt>
          <dd>{env.crossOriginIsolated ? 'evet' : 'hayır'}</dd>
          <dt>Tarayıcının kullandığı ekran kartı</dt>
          <dd>{env.gpu?.renderer ?? 'bilinmiyor'}</dd>
        </dl>
        <CheckLines checks={checks} ids={['refresh-rate', 'isolation', 'gpu']} />
      </Card>

      <div className="section-title">
        <h2>İsteğe bağlı: dayamalı ölçümler</h2>
        <p className="note">
          Aşağıdaki üç adım iki sabit dayama ve cetvel ister. Yapılmaları gerekmez; sonuçları hiçbir testi engellemez ve hiçbir hesaba girmez. Puanlı
          testlerde dayama, cetvel ya da sabit mesafe yoktur.
        </p>
      </div>

      <Card title="4. Gerçek DPI (dayama testi)" {...optionalPill(worst(checks, ['dpi', 'dpi-repeatability', 'mouse-rotation']))}>
        <p>
          Mousepad’e, sığan en uzun düz yolu verecek şekilde iki sabit dayama koy (kitap, kutu). Mouse’un bir dayamadan ötekine kat ettiği yolu cetvelle
          bir kez ölç: mouse’un aynı kenarının iki uçtaki konumu arasındaki mesafe. Sonra sol tuş basılıyken mouse’u bir dayamadan ötekine kaydır;{' '}
          {CALIBRATION.DPI_REPEATS} tekrar yapılır. Sonuç yalnızca bilgi içindir: cm/360 her durumda beyan edilen DPI’a göre hesaplanır.
        </p>
        <div className="grid">
          <Field
            label="İki dayama arasında mouse’un kat ettiği yol (cm)"
            error={distanceText.trim() !== '' && !distanceValid ? `${SETUP.STOP_DISTANCE_CM_RANGE[0]} ile ${SETUP.STOP_DISTANCE_CM_RANGE[1]} arasında bir sayı gir.` : null}
          >
            <input type="text" inputMode="decimal" value={distanceText} onChange={(e) => setDistanceText(e.target.value)} />
          </Field>
        </div>
        <div className="actions">
          <button type="button" disabled={busy} onClick={runDpi}>
            {dpi ? 'Yeniden ölç' : 'Başlat'}
          </button>
          {messages.dpi ? <span className="message">{messages.dpi}</span> : null}
        </div>
        {dpi ? (
          <>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Σdx</th>
                  <th>Σdy</th>
                  <th>Net sayım</th>
                  <th>DPI</th>
                  <th>Eğiklik</th>
                  <th>Süre</th>
                </tr>
              </thead>
              <tbody>
                {dpi.summary.strokes.map((s, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{num(s.dx, 0)}</td>
                    <td>{num(s.dy, 0)}</td>
                    <td>{num(s.net, 1)}</td>
                    <td>{num(s.dpi, 1)}</td>
                    <td>{num(s.rotationDeg, 2)}°</td>
                    <td>{num(s.durationMs / 1000, 2)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">
              Yol {num(dpi.summary.distanceCm, 2)} cm. Ortalama {num(dpi.summary.meanDpi, 1)} DPI; yatay sayım ortalaması |Σdx| ={' '}
              {num(dpi.summary.meanAbsDx, 1)}. DPI net yer değiştirmeden hesaplanır: √(Σdx² + Σdy²) / (yol / 2.54). Eğiklik artı ise mouse saat yönünde dönük
              tutuluyor.
              {dpi.ignoredStrokes > 0 ? ` ${dpi.ignoredStrokes} kısa basış sayılmadı.` : ''}
              {dpi.jumps > 0 ? ` ${dpi.jumps} olayda sıçrama görüldü.` : ''}
            </p>
            <CheckLines checks={checks} ids={['dpi', 'dpi-repeatability', 'mouse-rotation']} />
            {dpiInconsistent ? (
              <p className="banner banner-warn">
                Kaydırmalar aynı yolu kat etmedi; ortalama tesadüfen beyan edilen değere yakın çıksa bile bu bir DPI ölçümü değildir. Olası nedenler: dayamalar
                kaydı ya da paralel değildi, mouse her seferinde dayamaya değmedi, yol düz değildi.
              </p>
            ) : null}
            {!dpiInconsistent && dpi.summary.verdict.code === 'unit-error' ? (
              <p className="banner banner-fail">
                Olası nedenler: yol inç olarak girildi ya da yanlış ölçüldü; mouse yazılımındaki DPI kademesi beyan edilenden farklı; ham girdi verilmediği
                için Windows işaretçi hızı sayımları ölçekliyor (bu durumda oran 0.5, 0.75, 1.5 gibi sabit bir değer olur).
              </p>
            ) : null}
          </>
        ) : null}
      </Card>

      <Card title="5. 360° karşılaştırması (aynı iki dayamayla, gayriresmî)" {...optionalPill(worst(checks, ['turn-app', 'turn-cs2']))}>
        {!dpi || sens360 === null ? (
          <p className="note">Bu adım dayama testindeki yatay sayımı kullanır; önce 4. adım yapılmalıdır.</p>
        ) : (
          <>
            <p>
              İki dayama arasındaki hareketin tam 360° etmesi için gereken sens: <strong>{sens360}</strong> (360 / ({num(dpi.summary.meanAbsDx, 1)} ×{' '}
              {settings.mYaw})).
            </p>
            <p className="note">
              Bu karşılaştırma gayriresmîdir. İşaret ve nişangâh ekranda göründüğü için kaydırma kolayca gözle bitirilir; o zaman ölçülen şey dayama değil
              gözdür. Anlamlı olması için gözünü ekrana değil mouse’a ver ve mouse öteki dayamaya değdiğinde bırak.
              {dpiInconsistent ? ' Dayama testindeki kaydırmalar tutarsız olduğu için bu sens de güvenilir bir 360° karşılığı değil.' : ''}
            </p>
            <h3>Uygulamada</h3>
            <p>
              Sahnede turuncu bir işaret durur. Sol tuşa basınca bakış işarete alınır; tuş basılıyken mouse’u bir dayamadan ötekine kaydırıp bırak. Nişangâh
              işarete geri dönmelidir. {CALIBRATION.TURN_REPEATS} tekrar yapılır.
            </p>
            <div className="actions">
              <button type="button" disabled={busy} onClick={runTurn}>
                {turn ? 'Yeniden dene' : 'Uygulamada dene'}
              </button>
              {messages.turn ? <span className="message">{messages.turn}</span> : null}
            </div>
            {turn ? (
              <>
                <p className="note">
                  Dönüşler: {turn.yawsDeg.map((y) => `${num(Math.abs(y), 1)}°`).join(', ')}. Kalan açılar:{' '}
                  {turn.summary.residualsDeg.map((r) => `${r >= 0 ? '+' : '−'}${num(Math.abs(r), 1)}°`).join(', ')}.
                </p>
                <CheckLines checks={checks} ids={['turn-app']} />
              </>
            ) : null}

            <h3>CS2’de</h3>
            <ol className="steps">
              <li>
                Önce buradaki denemeyi bitir, sonra CS2’yi aç. Uygulama CS2’ye dokunmaz; komutu konsola elle yaz:{' '}
                <Command text={`sensitivity ${sens360.toFixed(Math.max(CALIBRATION.SENS360_DECIMALS, 4))}`} />
              </li>
              <li>
                <code>m_yaw</code> değerin burada girdiğinle aynı olmalı: <Command text={`m_yaw ${settings.mYaw}`} />
              </li>
              <li>Nişangâhı sabit bir noktaya getir, mouse’u dayamaya yasla ve öteki dayamaya kaydır. Nişangâh aynı noktaya dönmelidir (tam turun %3’ü, yaklaşık 11° içinde).</li>
              <li>
                Testten sonra kendi sens’ini geri yaz:{' '}
                {restoreCommand ? <Command text={restoreCommand} /> : <strong>sensitivity &lt;kendi değerin&gt; (kurulumda mevcut sens girilmedi)</strong>}
              </li>
            </ol>
            {turn ? (
              <div className="grid">
                <Field label="CS2’de nişangâh başlangıç noktasına döndü mü?">
                  <select
                    value={cs2Returned}
                    onChange={(e) => {
                      setCs2Saved(false);
                      setCs2Returned(e.target.value as 'yes' | 'no' | '');
                    }}
                  >
                    <option value="">Seç…</option>
                    <option value="yes">Evet, yaklaşık 11° içinde</option>
                    <option value="no">Hayır</option>
                  </select>
                </Field>
                <Field label="Tahmini sapma (°, isteğe bağlı)">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={cs2Residual}
                    onChange={(e) => {
                      setCs2Saved(false);
                      setCs2Residual(e.target.value);
                    }}
                  />
                </Field>
                <Field label="Not (isteğe bağlı)">
                  <input
                    type="text"
                    value={cs2Note}
                    onChange={(e) => {
                      setCs2Saved(false);
                      setCs2Note(e.target.value);
                    }}
                  />
                </Field>
                <div className="actions">
                  <button type="button" disabled={cs2Returned === ''} onClick={saveCs2}>
                    CS2 sonucunu kaydet
                  </button>
                  {cs2Saved ? <span className="saved">Kaydedildi.</span> : null}
                </div>
              </div>
            ) : (
              <p className="note">CS2 sonucunu kaydetmek için önce uygulamadaki denemeyi yap.</p>
            )}
            <p className="note">CS2’de gördüğünü oyunu kapattıktan sonra buraya elle kaydedersin; uygulama oyundan veri okumaz.</p>
            <CheckLines checks={checks} ids={['turn-cs2']} />
            <p className="banner banner-warn">
              Unutma: CS2’den çıkmadan önce kendi sens’ini geri yaz{restoreCommand ? ` (${restoreCommand})` : ''}.
            </p>
          </>
        )}
      </Card>

      <Card title="6. İvme kontrolü" {...optionalPill(worst(checks, ['acceleration']))}>
        <p>
          Aynı iki dayama arasında {CALIBRATION.ACCEL_REPEATS_PER_SPEED} kez yavaş, {CALIBRATION.ACCEL_REPEATS_PER_SPEED} kez hızlı kaydır (sol tuş basılı). İvme
          yoksa iki hızda da aynı sayım gelir. Önce her hızın kendi içindeki dağılıma bakılır; kaydırmalar birbirini tutmuyorsa ortalamalar karşılaştırılmaz.
        </p>
        <div className="actions">
          <button type="button" disabled={busy} onClick={runAccel}>
            {accel ? 'Yeniden ölç' : 'Başlat'}
          </button>
          {messages.accel ? <span className="message">{messages.accel}</span> : null}
        </div>
        {accel && accelNow ? (
          <>
            <p className="note">
              Yavaş: {accel.slow.map((s) => `${num(Math.hypot(s.dx, s.dy), 0)} (${num(s.durationMs / 1000, 2)} s)`).join(', ')}; grup içi dağılım %
              {num(accelNow.slowSpread * 100, 1)}. Hızlı:{' '}
              {accel.fast.map((s) => `${num(Math.hypot(s.dx, s.dy), 0)} (${num(s.durationMs / 1000, 2)} s)`).join(', ')}; grup içi dağılım %
              {num(accelNow.fastSpread * 100, 1)}.
            </p>
            <CheckLines checks={checks} ids={['acceleration']} />
          </>
        ) : null}
      </Card>
    </div>
  );
}
