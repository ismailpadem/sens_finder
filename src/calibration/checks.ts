/**
 * The calibration results read against the acceptance criteria (spec sections 9 and 16).
 * One list feeds both the screen and the copied report. Texts are Turkish (spec rule 7).
 */
import { isIntegratedIntelGpu, isSoftwareGpu, type EnvironmentInfo } from '../app/environment';
import { CALIBRATION, FRAMES, TIMESTAMP_CHECK } from '../config';
import type { CalibrationRecord } from './types';

export type CheckState = 'pass' | 'warn' | 'fail' | 'pending';

export interface CheckItem {
  id: string;
  label: string;
  state: CheckState;
  detail: string;
}

const pct = (fraction: number, decimals = 1): string => `%${(fraction * 100).toFixed(decimals)}`;
const signedPct = (fraction: number): string => `${fraction >= 0 ? '+' : '−'}%${Math.abs(fraction * 100).toFixed(1)}`;
const NOT_MEASURED = 'Henüz ölçülmedi.';

export function evaluateChecks(calibration: CalibrationRecord, env: EnvironmentInfo): CheckItem[] {
  const items: CheckItem[] = [];
  const add = (id: string, label: string, state: CheckState, detail: string): void => {
    items.push({ id, label, state, detail });
  };
  const { motion, dpi, turn, accel, clickOrder, rawLockFailure } = calibration;

  // 1. Raw input and timestamps.
  if (rawLockFailure) {
    add('raw-input', 'Ham girdi', 'fail', `Tarayıcı ham kilit vermedi (${rawLockFailure.detail}). Chrome ile aç.`);
    add('timestamps', 'Zaman damgası denetimi', 'pending', NOT_MEASURED);
  } else if (!motion) {
    add('raw-input', 'Ham girdi', 'pending', NOT_MEASURED);
    add('timestamps', 'Zaman damgası denetimi', 'pending', NOT_MEASURED);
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

  // 6. Display and timer.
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

  // 2. DPI.
  if (!dpi) add('dpi', 'Gerçek DPI', 'pending', NOT_MEASURED);
  else {
    const s = dpi.summary;
    const v = s.verdict;
    const measured = `Ölçülen ${s.meanDpi.toFixed(0)} DPI`;
    if (v.code === 'no-reference') add('dpi', 'Gerçek DPI', 'warn', `${measured}; beyan edilen DPI yok.`);
    else if (v.code === 'normal') add('dpi', 'Gerçek DPI', 'pass', `${measured}, beyan edilen ${s.declaredDpi}: sapma ${signedPct(v.deviation)} (±${pct(CALIBRATION.DPI_TOLERANCE, 0)} içinde).`);
    else if (v.code === 'unit-error') add('dpi', 'Gerçek DPI', 'fail', `${measured}, beyan edilen ${s.declaredDpi}: oran ${v.factor.toFixed(3)} katına yakın. Birim ya da ölçekleme hatası olabilir.`);
    else add('dpi', 'Gerçek DPI', 'fail', `${measured}, beyan edilen ${s.declaredDpi}: sapma ${signedPct(v.deviation)}, ±${pct(CALIBRATION.DPI_TOLERANCE, 0)} dışında.`);
    add(
      'dpi-repeatability',
      'DPI tekrarlanabilirliği',
      s.warnings.includes('spread') ? 'warn' : 'pass',
      `Tekrarlar arası fark ${pct(s.spread, 2)} (sınır ${pct(CALIBRATION.MAX_REPEAT_SPREAD)})${s.warnings.includes('spread') ? ': ölçümü yinele' : ''}.`,
    );
    add(
      'mouse-rotation',
      'Mouse’un eğikliği',
      s.warnings.includes('tilt') ? 'warn' : 'pass',
      `Ortalama ${s.meanRotationDeg.toFixed(1)}°, en çok ${s.maxAbsRotationDeg.toFixed(1)}° (uyarı sınırı ${CALIBRATION.TILT_WARN_DEG}°).`,
    );
  }

  // 3. 360° check.
  if (!turn) {
    add('turn-app', '360° doğrulaması (uygulama)', 'pending', NOT_MEASURED);
    add('turn-cs2', '360° doğrulaması (CS2)', 'pending', 'Henüz kaydedilmedi.');
  } else {
    const s = turn.summary;
    add(
      'turn-app',
      '360° doğrulaması (uygulama)',
      s.pass ? 'pass' : 'fail',
      `sens ${turn.sens360} ile en büyük sapma ${s.maxAbsResidualDeg.toFixed(1)}° (sınır ${s.toleranceDeg.toFixed(1)}°).`,
    );
    if (!turn.cs2) add('turn-cs2', '360° doğrulaması (CS2)', 'pending', 'Henüz kaydedilmedi.');
    else {
      const residual = turn.cs2.residualDeg === null ? '' : ` Tahmini sapma ${turn.cs2.residualDeg}°.`;
      add('turn-cs2', '360° doğrulaması (CS2)', turn.cs2.returned ? 'pass' : 'fail', `${turn.cs2.returned ? 'Nişangâh başlangıç noktasına döndü.' : 'Nişangâh başlangıç noktasına dönmedi.'}${residual}`);
    }
  }

  // 4. Acceleration.
  if (!accel) add('acceleration', 'İvme kontrolü', 'pending', NOT_MEASURED);
  else {
    const s = accel.summary;
    const numbers = `Hızlı ve yavaş kaydırma arasındaki sayım farkı ${signedPct(s.difference)} (sınır ${pct(CALIBRATION.ACCEL_MAX_DIFF, 0)}); hız oranı ${s.speedRatio.toFixed(1)}×.`;
    if (s.accelerationSuspected) add('acceleration', 'İvme kontrolü', 'warn', `${numbers} Mouse yazılımında ivme açık olabilir.`);
    else if (s.speedsTooClose) add('acceleration', 'İvme kontrolü', 'warn', `${numbers} Hızlı kaydırmalar yeterince hızlı değildi; sonuç az şey söylüyor.`);
    else add('acceleration', 'İvme kontrolü', 'pass', numbers);
  }

  // 5. Event order.
  if (!clickOrder) add('click-order', 'Olay sırası', 'pending', NOT_MEASURED);
  else {
    const s = clickOrder.summary;
    if (s.verdict === 'pass') {
      add('click-order', 'Olay sırası', 'pass', `${s.movingClicks} tıklamanın hiçbirinde, damgası tıklamadan eski bir hareket tıklamadan sonra gelmedi.`);
    } else if (s.verdict === 'insufficient') {
      add('click-order', 'Olay sırası', 'warn', `Yalnızca ${s.movingClicks} tıklama hareket halindeydi (en az ${CALIBRATION.CLICK_MIN_MOVING} gerekir). Testi yinele.`);
    } else {
      add('click-order', 'Olay sırası', 'fail', `${s.clicksWithLate} tıklamada ${s.totalLateEvents} eski hareket tıklamadan sonra geldi (en çok ${s.maxLateAgeMs} ms eski); ${s.clicksWithEarly} tıklamada ${s.totalEarlyEvents} yeni hareket önce geldi. Atışlar damgaya göre sonuçlandırılacak.`);
    }
  }

  return items;
}
