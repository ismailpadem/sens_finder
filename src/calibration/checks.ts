/**
 * The calibration results read against the acceptance criteria (spec sections 9 and 16).
 * One list feeds both the screen and the copied report. Texts are Turkish (spec rule 7).
 *
 * Required checks are done freehand and decide whether tests may start. The stop-to-stop
 * checks (DPI, 360°, acceleration) are optional: they never block anything, and they are
 * only called "pass" when the strokes behind them were repeatable.
 */
import { isIntegratedIntelGpu, isSoftwareGpu, type EnvironmentInfo } from '../app/environment';
import { CALIBRATION, FRAMES, TIMESTAMP_CHECK } from '../config';
import { summarizeAccel } from '../core/calibration';
import type { CalibrationRecord } from './types';

/**
 * 'inconclusive': something was measured, but the data cannot carry a verdict.
 * 'pending': not measured.
 */
export type CheckState = 'pass' | 'warn' | 'fail' | 'pending' | 'inconclusive';

export interface CheckItem {
  id: string;
  label: string;
  state: CheckState;
  detail: string;
  /** False for the optional stop-to-stop checks. */
  required: boolean;
}

/** The checks that must be measured before a test may start. All of them are done freehand. */
export const REQUIRED_CHECK_IDS: readonly string[] = [
  'raw-input',
  'timestamps',
  'event-integrity',
  'refresh-rate',
  'frame-pacing',
  'isolation',
  'gpu',
  'click-order',
];

const pct = (fraction: number, decimals = 1): string => `%${(fraction * 100).toFixed(decimals)}`;
const signedPct = (fraction: number): string => `${fraction >= 0 ? '+' : '−'}%${Math.abs(fraction * 100).toFixed(1)}`;
const NOT_MEASURED = 'Henüz ölçülmedi.';
const NOT_DONE_OPTIONAL = 'Yapılmadı (isteğe bağlı).';

export function evaluateChecks(calibration: CalibrationRecord, env: EnvironmentInfo): CheckItem[] {
  const items: CheckItem[] = [];
  const add = (id: string, label: string, state: CheckState, detail: string): void => {
    items.push({ id, label, state, detail, required: REQUIRED_CHECK_IDS.includes(id) });
  };
  const { motion, dpi, turn, accel, clickOrder, rawLockFailure } = calibration;

  // Raw input and timestamps.
  if (rawLockFailure) {
    add('raw-input', 'Ham girdi', 'fail', `Tarayıcı ham kilit vermedi (${rawLockFailure.detail}). Chrome ile aç.`);
    add('timestamps', 'Zaman damgası denetimi', 'pending', NOT_MEASURED);
    add('event-integrity', 'Olay bütünlüğü', 'pending', NOT_MEASURED);
  } else if (!motion) {
    add('raw-input', 'Ham girdi', 'pending', NOT_MEASURED);
    add('timestamps', 'Zaman damgası denetimi', 'pending', NOT_MEASURED);
    add('event-integrity', 'Olay bütünlüğü', 'pending', NOT_MEASURED);
  } else {
    add(
      'raw-input',
      'Ham girdi',
      motion.rawLock ? 'pass' : 'fail',
      motion.rawLock ? 'Kilit ham modda verildi.' : 'Ham kilit verilmedi. Chrome ile aç.',
    );
    const t = motion.timestamps;
    if (!t.sufficient) {
      add('timestamps', 'Zaman damgası denetimi', 'fail', `Veri yetersiz: ${t.moveEvents} hareket olayı (en az ${TIMESTAMP_CHECK.MIN_MOVE_EVENTS} gerekir). Testi yinele ve durmadan hareket ettir.`);
    } else {
      const distinct = t.distinct.applicable
        ? `Ayrıklık: aynı damgalı olay oranı ${pct(t.distinct.stackedFraction ?? 0)} (sınır ${pct(t.distinct.limit, 0)}).`
        : `Ayrıklık uygulanmadı: yalnızca ${t.distinct.multiEvents} olay iki ya da daha fazla alt hareket taşıdı (polling rate kare hızını geçmiyor).`;
      const fresh = `Güncellik: medyan fark ${t.fresh.medianLagMs ?? '—'} ms (sınır ${t.fresh.limitMs} ms).`;
      add('timestamps', 'Zaman damgası denetimi', t.pass ? 'pass' : 'fail', `${distinct} ${fresh}${t.pass ? '' : ' Chrome ile aç.'}`);
    }
    if (motion.subSumMismatches > 0 || motion.nonIntegerEvents > 0 || motion.jumps > 0) {
      const parts: string[] = [];
      if (motion.subSumMismatches > 0) parts.push(`${motion.subSumMismatches} olayda alt hareketlerin toplamı ana olayla eşleşmedi (bu olaylarda yalnızca ana olay kullanıldı)`);
      if (motion.nonIntegerEvents > 0) parts.push(`${motion.nonIntegerEvents} olayda sayım tam sayı değildi (ölçekleme belirtisi)`);
      if (motion.jumps > 0) parts.push(`${motion.jumps} olayda sıçrama görüldü`);
      add('event-integrity', 'Olay bütünlüğü', 'warn', `${parts.join('; ')}.`);
    } else {
      add('event-integrity', 'Olay bütünlüğü', 'pass', 'Alt hareketlerin toplamı her olayda ana olayla eşleşti; sayımlar tam sayı.');
    }
  }

  // Display and timer.
  if (!motion || !motion.frames) {
    add('refresh-rate', 'Yenileme hızı', 'pending', NOT_MEASURED);
    add('frame-pacing', 'Kare süreleri', 'pending', NOT_MEASURED);
  } else {
    const f = motion.frames;
    add(
      'refresh-rate',
      'Yenileme hızı',
      f.hz >= FRAMES.MIN_REFRESH_HZ ? 'pass' : 'warn',
      `${f.hz.toFixed(1)} Hz (tam ekranda, ham kilit açıkken ölçüldü)${f.hz >= FRAMES.MIN_REFRESH_HZ ? '' : `: ${FRAMES.MIN_REFRESH_HZ} Hz altında`}.`,
    );
    add(
      'frame-pacing',
      'Kare süreleri',
      f.onTime ? 'pass' : 'fail',
      `${f.frames} karenin ${f.lateFrames} tanesi (${pct(f.lateFraction, 2)}) medyanın ${FRAMES.LATE_FACTOR} katını aştı (sınır ${pct(FRAMES.MAX_LATE_FRACTION, 0)}). En uzun kare ${f.maxMs} ms.`,
    );
  }
  add(
    'isolation',
    'crossOriginIsolated',
    env.crossOriginIsolated ? 'pass' : 'warn',
    env.crossOriginIsolated
      ? 'Sayfa izole çalışıyor; zamanlayıcı en ince çözünürlükte.'
      : 'Sayfa izole değil: zamanlayıcı çözünürlüğü düşük. Uygulamayı Baslat.bat ile aç.',
  );
  if (!env.gpu) add('gpu', 'Ekran kartı', 'warn', 'Tarayıcı ekran kartı adını vermedi.');
  else if (isSoftwareGpu(env.gpu.renderer)) add('gpu', 'Ekran kartı', 'warn', `${env.gpu.renderer}: yazılımla çizim. Chrome’da donanım hızlandırma kapalı olabilir.`);
  else if (isIntegratedIntelGpu(env.gpu.renderer)) add('gpu', 'Ekran kartı', 'warn', `${env.gpu.renderer}: tarayıcı tümleşik Intel kartı kullanıyor.`);
  else add('gpu', 'Ekran kartı', 'pass', env.gpu.renderer);

  // Event order.
  if (!clickOrder) add('click-order', 'Olay sırası', 'pending', NOT_MEASURED);
  else {
    const s = clickOrder.summary;
    if (s.verdict === 'pass') {
      add('click-order', 'Olay sırası', 'pass', `${s.movingClicks} tıklamanın hiçbirinde, damgası tıklamadan eski bir hareket tıklamadan sonra gelmedi.`);
    } else if (s.verdict === 'insufficient') {
      // Not a valid measurement: it blocks like a missing one.
      add('click-order', 'Olay sırası', 'fail', `Geçerli ölçüm yok: yalnızca ${s.movingClicks} tıklama hareket halindeydi (en az ${CALIBRATION.CLICK_MIN_MOVING} gerekir). Testi yinele.`);
    } else {
      // A real finding with a remedy (spec section 7): shots are then resolved by timestamp, so it does not block.
      add('click-order', 'Olay sırası', 'warn', `${s.clicksWithLate} tıklamada ${s.totalLateEvents} eski hareket tıklamadan sonra geldi (en çok ${s.maxLateAgeMs} ms eski); ${s.clicksWithEarly} tıklamada ${s.totalEarlyEvents} yeni hareket önce geldi. Atışlar damgaya göre sonuçlandırılır.`);
    }
  }

  // Optional: DPI between two stops.
  if (!dpi) {
    add('dpi', 'Gerçek DPI', 'pending', NOT_DONE_OPTIONAL);
  } else {
    const s = dpi.summary;
    const v = s.verdict;
    const measured = `Ölçülen ${s.meanDpi.toFixed(0)} DPI`;
    const inconsistent = s.warnings.includes('spread');
    if (inconsistent) {
      // An average of strokes that disagree is not a measurement, however close it lands.
      const values = s.strokes.map((k) => k.dpi);
      add(
        'dpi',
        'Gerçek DPI',
        'inconclusive',
        `Tekrarlar tutarsız: tekil değerler ${Math.min(...values).toFixed(0)}–${Math.max(...values).toFixed(0)} DPI. Ortalama (${s.meanDpi.toFixed(0)}) bir ölçüm sayılmaz.`,
      );
    } else if (v.code === 'no-reference') add('dpi', 'Gerçek DPI', 'warn', `${measured}; beyan edilen DPI yok.`);
    else if (v.code === 'normal') add('dpi', 'Gerçek DPI', 'pass', `${measured}, beyan edilen ${s.declaredDpi}: sapma ${signedPct(v.deviation)} (±${pct(CALIBRATION.DPI_TOLERANCE, 0)} içinde).`);
    else if (v.code === 'unit-error') add('dpi', 'Gerçek DPI', 'fail', `${measured}, beyan edilen ${s.declaredDpi}: oran ${v.factor.toFixed(3)} katına yakın. Birim ya da ölçekleme hatası olabilir.`);
    else add('dpi', 'Gerçek DPI', 'fail', `${measured}, beyan edilen ${s.declaredDpi}: sapma ${signedPct(v.deviation)}, ±${pct(CALIBRATION.DPI_TOLERANCE, 0)} dışında.`);
    add(
      'dpi-repeatability',
      'DPI tekrarlanabilirliği',
      inconsistent ? 'warn' : 'pass',
      `Tekrarlar arası fark ${pct(s.spread, 2)} (sınır ${pct(CALIBRATION.MAX_REPEAT_SPREAD)})${inconsistent ? ': kaydırmalar aynı yolu kat etmedi' : ''}.`,
    );
    add(
      'mouse-rotation',
      'Mouse’un eğikliği',
      s.warnings.includes('tilt') ? 'warn' : 'pass',
      `Ortalama ${s.meanRotationDeg.toFixed(1)}°, en çok ${s.maxAbsRotationDeg.toFixed(1)}° (uyarı sınırı ${CALIBRATION.TILT_WARN_DEG}°).`,
    );
  }

  // Optional: 360° check. The marker is on screen, so the stroke can be ended by eye; a
  // residual inside the tolerance therefore proves nothing and is never called a pass.
  if (!turn) {
    add('turn-app', '360° doğrulaması (uygulama)', 'pending', NOT_DONE_OPTIONAL);
    add('turn-cs2', '360° doğrulaması (CS2)', 'pending', NOT_DONE_OPTIONAL);
  } else {
    const s = turn.summary;
    const numbers = `sens ${turn.sens360} ile en büyük sapma ${s.maxAbsResidualDeg.toFixed(1)}° (sınır ${s.toleranceDeg.toFixed(1)}°).`;
    add(
      'turn-app',
      '360° doğrulaması (uygulama)',
      s.pass ? 'inconclusive' : 'warn',
      s.pass
        ? `Gayriresmî: ${numbers} İşaret ekranda göründüğü için kaydırma gözle bitirilebilir; bu sayı dayamayı değil gözü ölçebilir.`
        : `Gayriresmî: ${numbers} Kaydırma, dayama testindeki yolla aynı değildi.`,
    );
    if (!turn.cs2) add('turn-cs2', '360° doğrulaması (CS2)', 'pending', 'Kaydedilmedi (isteğe bağlı).');
    else {
      const residual = turn.cs2.residualDeg === null ? '' : ` Tahmini sapma ${turn.cs2.residualDeg}°.`;
      add(
        'turn-cs2',
        '360° doğrulaması (CS2)',
        turn.cs2.returned ? 'inconclusive' : 'warn',
        `Gayriresmî: ${turn.cs2.returned ? 'nişangâh başlangıç noktasına döndü' : 'nişangâh başlangıç noktasına dönmedi'}.${residual} Elle kaydedildi; kaydırma oyunda da gözle bitirilebilir.`,
      );
    }
  }

  // Optional: acceleration. Recomputed from the strokes, so older records follow the current rule.
  if (!accel) add('acceleration', 'İvme kontrolü', 'pending', NOT_DONE_OPTIONAL);
  else {
    const s = summarizeAccel(accel.slow, accel.fast);
    const spreads = `Grup içi dağılım: yavaşta ${pct(s.slowSpread)}, hızlıda ${pct(s.fastSpread)} (sınır ${pct(CALIBRATION.ACCEL_MAX_GROUP_SPREAD, 0)}).`;
    const numbers = `Hızlı ve yavaş kaydırma arasındaki sayım farkı ${signedPct(s.difference)} (sınır ${pct(CALIBRATION.ACCEL_MAX_DIFF, 0)}); hız oranı ${s.speedRatio.toFixed(1)}×.`;
    if (s.inconclusive) add('acceleration', 'İvme kontrolü', 'inconclusive', `Belirsiz. ${spreads} Kaydırmalar aynı yolu kat etmediği için ortalamalar karşılaştırılmadı.`);
    else if (s.accelerationSuspected) add('acceleration', 'İvme kontrolü', 'warn', `${numbers} ${spreads} Mouse yazılımında ivme açık olabilir.`);
    else if (s.speedsTooClose) add('acceleration', 'İvme kontrolü', 'warn', `${numbers} ${spreads} Hızlı kaydırmalar yeterince hızlı değildi; sonuç az şey söylüyor.`);
    else add('acceleration', 'İvme kontrolü', 'pass', `${numbers} ${spreads}`);
  }

  return items;
}

export interface RequiredStatus {
  passed: number;
  total: number;
  /** Required checks that keep tests from starting: not measured yet, or failed. Warnings do not block. */
  blocking: CheckItem[];
  ready: boolean;
}

/** Whether the required checks allow tests to start. The optional checks play no part. */
export function requiredStatus(checks: readonly CheckItem[]): RequiredStatus {
  const required = checks.filter((c) => c.required);
  const blocking = required.filter((c) => c.state === 'fail' || c.state === 'pending');
  return {
    passed: required.filter((c) => c.state === 'pass').length,
    total: required.length,
    blocking,
    ready: blocking.length === 0,
  };
}
