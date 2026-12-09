/** Setup screen (spec section 10): what the app has to know before it can measure. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DISPLAY, SETUP } from '../config';
import { ASPECT_MODES, cameraAspect, type AspectMode } from '../core/aspect';
import { cmPer360, countsPer360, edpi, horizontalFovDeg } from '../core/math';
import {
  carriedSensitivity,
  defaultSettings,
  hasMeasurements,
  identityChanged,
  startingSensitivity,
  validateSettings,
  type Profile,
  type ProfileSettings,
  type SettingsField,
  type SettingsProblem,
} from '../storage/profiles';
import { Card, Field, num, parseNumber } from './parts';

const ASPECT_LABEL: Record<AspectMode, string> = {
  '4:3-stretched': '4:3 esnetilmiş',
  '4:3-bars': '4:3 siyah bantlı',
  '16:10': '16:10',
  '16:9': '16:9 doğal',
};

/** Numbers are edited as text so that half-typed values are not thrown away. */
interface Draft {
  mouseName: string;
  mousepadName: string;
  declaredDpi: string;
  currentSensitivity: string;
  mYaw: string;
  zoomSensitivityRatio: string;
  aspectMode: AspectMode;
  /** "WIDTHxHEIGHT", or "native". */
  internalResolution: string;
  mousepadWidthCm: string;
  crosshairLength: string;
  crosshairGap: string;
  crosshairThickness: string;
  crosshairColor: string;
  crosshairDot: boolean;
}

function toDraft(s: ProfileSettings): Draft {
  return {
    mouseName: s.mouseName,
    mousepadName: s.mousepadName,
    declaredDpi: String(s.declaredDpi),
    currentSensitivity: s.currentSensitivity === null ? '' : String(s.currentSensitivity),
    mYaw: String(s.mYaw),
    zoomSensitivityRatio: String(s.zoomSensitivityRatio),
    aspectMode: s.aspectMode,
    internalResolution: s.internalResolution ? `${s.internalResolution[0]}x${s.internalResolution[1]}` : 'native',
    mousepadWidthCm: String(s.mousepadWidthCm),
    crosshairLength: String(s.crosshair.length),
    crosshairGap: String(s.crosshair.gap),
    crosshairThickness: String(s.crosshair.thickness),
    crosshairColor: s.crosshair.color,
    crosshairDot: s.crosshair.dot,
  };
}

function fromDraft(d: Draft): ProfileSettings {
  const resolution = d.internalResolution.split('x').map(Number);
  return {
    mouseName: d.mouseName.trim(),
    mousepadName: d.mousepadName.trim(),
    declaredDpi: parseNumber(d.declaredDpi),
    currentSensitivity: d.currentSensitivity.trim() === '' ? null : parseNumber(d.currentSensitivity),
    mYaw: parseNumber(d.mYaw),
    zoomSensitivityRatio: parseNumber(d.zoomSensitivityRatio),
    aspectMode: d.aspectMode,
    internalResolution:
      resolution.length === 2 && resolution.every((n) => Number.isInteger(n) && n > 0)
        ? [resolution[0]!, resolution[1]!]
        : null,
    mousepadWidthCm: parseNumber(d.mousepadWidthCm),
    crosshair: {
      length: parseNumber(d.crosshairLength),
      gap: parseNumber(d.crosshairGap),
      thickness: parseNumber(d.crosshairThickness),
      color: d.crosshairColor,
      dot: d.crosshairDot,
    },
  };
}

function problemText(problem: SettingsProblem | undefined): string | null {
  if (!problem) return null;
  if (problem.kind === 'required') return 'Bu alan gerekli.';
  return problem.range ? `${problem.range[0]} ile ${problem.range[1]} arasında bir sayı gir.` : 'Geçersiz değer.';
}

export interface SetupScreenProps {
  /** The profile being edited; null for a new one. */
  profile: Profile | null;
  /** For a new profile: the settings of the profile it follows, whose hand speed is carried over. */
  basis: ProfileSettings | null;
  /** Result of the last save; shown while the form is unchanged. */
  notice: string | null;
  onPreview: (settings: ProfileSettings | null) => void;
  onSave: (settings: ProfileSettings) => Promise<void>;
  /** Present when a new profile is being drafted while another exists. */
  onCancelNew: (() => void) | null;
  onContinue: () => void;
}

export function SetupScreen({ profile, basis, notice, onPreview, onSave, onCancelNew, onContinue }: SetupScreenProps): ReactNode {
  // Saving with another DPI opens a new profile when this one holds measurements. The new
  // profile is offered the sensitivity that keeps the hand speed: old sens × old DPI ÷ new DPI.
  const carryFrom = profile === null ? basis : hasMeasurements(profile) ? profile.settings : null;
  const proposalFor = (dpiText: string): number | null => {
    if (!carryFrom) return null;
    const dpi = parseNumber(dpiText);
    if (profile !== null && dpi === profile.settings.declaredDpi) return null;
    return carriedSensitivity(carryFrom, dpi);
  };
  const ownSensText = profile ? toDraft(profile.settings).currentSensitivity : '';

  const [draft, setDraft] = useState<Draft>(() => {
    const initial = toDraft(profile?.settings ?? defaultSettings());
    const proposal = proposalFor(initial.declaredDpi);
    return proposal === null ? initial : { ...initial, currentSensitivity: String(proposal) };
  });
  /** True once the sensitivity was typed by hand; the proposal then no longer overwrites it. */
  const [sensTouched, setSensTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const settings = useMemo(() => fromDraft(draft), [draft]);
  const problems = useMemo(() => validateSettings(settings), [settings]);
  const problemOf = (field: SettingsField): string | null =>
    submitted ? problemText(problems.find((p) => p.field === field)) : null;

  const viewValid = !problems.some((p) => p.field === 'crosshair' || p.field === 'aspectMode');
  useEffect(() => {
    onPreview(viewValid ? settings : null);
  }, [onPreview, settings, viewValid]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]): void => {
    setDraft((d) => ({ ...d, [key]: value }));
  };
  const setDpi = (text: string): void => {
    setDraft((d) => {
      if (sensTouched) return { ...d, declaredDpi: text };
      const proposal = proposalFor(text);
      return { ...d, declaredDpi: text, currentSensitivity: proposal === null ? ownSensText : String(proposal) };
    });
  };
  const carried = sensTouched ? null : proposalFor(draft.declaredDpi);

  const opensNewProfile = profile !== null && identityChanged(profile.settings, settings) && hasMeasurements(profile);
  const dirty = profile === null || JSON.stringify(profile.settings) !== JSON.stringify(settings);

  const submit = (): void => {
    setSubmitted(true);
    if (problems.length > 0) return;
    void onSave(settings).then(() => setSubmitted(false));
  };

  // Derived numbers, shown only when the inputs they need are valid.
  const numbersValid = !problems.some((p) => ['declaredDpi', 'currentSensitivity', 'mYaw', 'mousepadWidthCm'].includes(p.field));
  const startSens = numbersValid ? startingSensitivity(settings) : null;
  const cm = startSens !== null ? cmPer360(settings.declaredDpi, startSens, settings.mYaw) : null;
  const screenAspect = window.screen.width / window.screen.height;
  const is43 = draft.aspectMode === '4:3-stretched' || draft.aspectMode === '4:3-bars';

  return (
    <div className="screen">
      <Card title="Donanım">
        <p className="note">
          Sonuçlar yalnızca aynı mouse, mousepad, DPI ve en boy modu için geçerlidir. Bunlardan biri değişirse yeni profil açılır.
        </p>
        <div className="grid">
          <Field label="Mouse" error={problemOf('mouseName')} hint="Profilleri ayırt etmek için; örneğin model adı.">
            <input type="text" value={draft.mouseName} onChange={(e) => set('mouseName', e.target.value)} />
          </Field>
          <Field label="Mousepad" error={problemOf('mousepadName')}>
            <input type="text" value={draft.mousepadName} onChange={(e) => set('mousepadName', e.target.value)} />
          </Field>
          <Field label="Mouse DPI" error={problemOf('declaredDpi')} hint="Mouse yazılımında ayarlı değer. cm/360 bu değere göre hesaplanır.">
            <input type="text" inputMode="decimal" value={draft.declaredDpi} onChange={(e) => setDpi(e.target.value)} />
          </Field>
          <Field label="Mousepad’in kullanılabilir genişliği (cm)" error={problemOf('mousepadWidthCm')}>
            <input type="text" inputMode="decimal" value={draft.mousepadWidthCm} onChange={(e) => set('mousepadWidthCm', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="CS2 ayarları">
        <div className="grid">
          <Field
            label="Mevcut CS2 sens"
            error={problemOf('currentSensitivity')}
            hint={
              carried !== null && carryFrom
                ? `Önceki profilden aynı el hızıyla taşındı: ${carryFrom.currentSensitivity} × ${carryFrom.declaredDpi} ÷ ${settings.declaredDpi} = ${carried}. Değiştirebilirsin.`
                : `Boş bırakılırsa başlangıç noktası eDPI ${SETUP.DEFAULT_EDPI} karşılığıdır.`
            }
          >
            <input
              type="text"
              inputMode="decimal"
              placeholder="örneğin 1.2"
              value={draft.currentSensitivity}
              onChange={(e) => {
                setSensTouched(true);
                set('currentSensitivity', e.target.value);
              }}
            />
          </Field>
          <Field label="m_yaw" error={problemOf('mYaw')} hint="Varsayılan 0.022. 4:3 esnetilmişte bazı oyuncular 0.0165 kullanır.">
            <input type="text" inputMode="decimal" value={draft.mYaw} onChange={(e) => set('mYaw', e.target.value)} />
          </Field>
          <Field label="zoom_sensitivity_ratio" error={problemOf('zoomSensitivityRatio')} hint="Varsayılan 1.0.">
            <input
              type="text"
              inputMode="decimal"
              value={draft.zoomSensitivityRatio}
              onChange={(e) => set('zoomSensitivityRatio', e.target.value)}
            />
          </Field>
        </div>
      </Card>

      <Card title="Görüntü">
        <div className="grid">
          <Field label="En boy modu" error={problemOf('aspectMode')}>
            <select value={draft.aspectMode} onChange={(e) => set('aspectMode', e.target.value as AspectMode)}>
              {ASPECT_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {ASPECT_LABEL[mode]}
                </option>
              ))}
            </select>
          </Field>
          {is43 ? (
            <Field label="İç çözünürlük" hint="CS2’de oynadığın çözünürlük.">
              <select value={draft.internalResolution} onChange={(e) => set('internalResolution', e.target.value)}>
                {DISPLAY.INTERNAL_RESOLUTIONS.map(([w, h]) => (
                  <option key={`${w}x${h}`} value={`${w}x${h}`}>
                    {w}×{h}
                  </option>
                ))}
                <option value="native">Ekranın kendi çözünürlüğü</option>
              </select>
            </Field>
          ) : null}
        </div>
        <p className="note">
          Yatay görüş açısı {num(horizontalFovDeg(cameraAspect(draft.aspectMode)), 2)}°, dikey 73.74°.
          {draft.aspectMode === '4:3-stretched'
            ? ` Görüntü bu ekranda yatayda ${num(screenAspect / (4 / 3), 3)} kat esner: dönüş miktarı değişmez ama ekranda yatay hareket daha hızlı görünür.`
            : ''}
        </p>
      </Card>

      <Card title="Nişangâh">
        <div className="grid grid-narrow">
          <Field label="Uzunluk">
            <input type="text" inputMode="decimal" value={draft.crosshairLength} onChange={(e) => set('crosshairLength', e.target.value)} />
          </Field>
          <Field label="Boşluk">
            <input type="text" inputMode="decimal" value={draft.crosshairGap} onChange={(e) => set('crosshairGap', e.target.value)} />
          </Field>
          <Field label="Kalınlık">
            <input type="text" inputMode="decimal" value={draft.crosshairThickness} onChange={(e) => set('crosshairThickness', e.target.value)} />
          </Field>
          <Field label="Renk">
            <input type="color" value={draft.crosshairColor} onChange={(e) => set('crosshairColor', e.target.value)} />
          </Field>
          <label className="check">
            <input type="checkbox" checked={draft.crosshairDot} onChange={(e) => set('crosshairDot', e.target.checked)} />
            Ortada nokta
          </label>
        </div>
        {submitted && problemOf('crosshair') ? (
          <p className="field-message">
            Uzunluk {SETUP.CROSSHAIR_LENGTH_RANGE.join('–')}, boşluk {SETUP.CROSSHAIR_GAP_RANGE.join('–')}, kalınlık{' '}
            {SETUP.CROSSHAIR_THICKNESS_RANGE.join('–')} olmalı.
          </p>
        ) : null}
        <p className="note">
          Ölçüler {DISPLAY.CROSSHAIR_REFERENCE_HEIGHT} piksel yüksekliğindeki görüntüye göre pikseldir. Nişangâh sahneyle aynı tuvale çizilir;
          esnetilmiş modda o da eser.
        </p>
      </Card>

      {startSens !== null && cm !== null ? (
        <Card title="Bu ayarların karşılığı">
          <dl className="facts facts-wide">
            <dt>Başlangıç sens’i</dt>
            <dd>
              {num(startSens, 4)} {settings.currentSensitivity === null ? `(eDPI ${SETUP.DEFAULT_EDPI} karşılığı)` : '(mevcut sens)'}
            </dd>
            <dt>eDPI</dt>
            <dd>{num(edpi(settings.declaredDpi, startSens), 0)}</dd>
            <dt>cm/360</dt>
            <dd>
              {num(cm, 2)} cm (beyan edilen DPI’a göre: {settings.declaredDpi})
            </dd>
            <dt>360° için sayım</dt>
            <dd>{num(countsPer360(startSens, settings.mYaw), 1)}</dd>
            <dt>180° dönüş</dt>
            <dd>
              {num(cm / 2, 1)} cm; mousepad genişliğinin %{num((cm / 2 / settings.mousepadWidthCm) * 100, 0)}’i
              {cm / 2 > settings.mousepadWidthCm * 0.6 ? ' (%60’ı aşıyor)' : ''}
            </dd>
          </dl>
        </Card>
      ) : null}

      <div className="actions">
        {opensNewProfile ? (
          <p className="banner banner-warn">
            Mouse, mousepad, DPI ya da en boy modu değişti. Mevcut profilin ölçümleri eski donanıma ait olduğu için yeni bir profil açılacak; eski profil
            ve oturumları silinmez.
          </p>
        ) : null}
        {submitted && problems.length > 0 ? <p className="banner banner-fail">Kaydetmeden önce işaretli alanları düzelt.</p> : null}
        <button type="button" className="button-primary" disabled={!dirty} onClick={submit}>
          {profile === null ? 'Profili oluştur' : opensNewProfile ? 'Yeni profil olarak kaydet' : 'Kaydet'}
        </button>
        {onCancelNew ? (
          <button type="button" onClick={onCancelNew}>
            Vazgeç
          </button>
        ) : null}
        {profile !== null && !dirty ? (
          <button type="button" onClick={onContinue}>
            Kalibrasyona geç
          </button>
        ) : null}
        {notice && !dirty ? <span className="saved">{notice}</span> : null}
      </div>
    </div>
  );
}
