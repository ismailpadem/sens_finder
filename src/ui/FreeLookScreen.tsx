/** Free-look mode: the scene with a chosen sensitivity, nothing measured. */
import { useState, type ReactNode } from 'react';
import type { Runner } from '../app/runner';
import { FreeLookStep } from '../calibration/steps';
import { SETUP } from '../config';
import { cmPer360, countsPer360 } from '../core/math';
import { effectiveDpi, startingSensitivity, type Profile } from '../storage/profiles';
import { Card, Field, num, parseNumber } from './parts';
import { useRunnerBusy } from './StageHost';

export function FreeLookScreen({ profile, runner }: { profile: Profile; runner: Runner }): ReactNode {
  const { settings } = profile;
  const busy = useRunnerBusy(runner);
  const [sensText, setSensText] = useState(String(startingSensitivity(settings)));
  const [message, setMessage] = useState<string | null>(null);

  const sens = parseNumber(sensText);
  const valid = sens >= SETUP.SENSITIVITY_RANGE[0] && sens <= SETUP.SENSITIVITY_RANGE[1];
  const dpi = effectiveDpi(profile);

  const start = (): void => {
    if (!valid) return;
    setMessage(null);
    const step = new FreeLookStep(sens, settings.mYaw);
    void runner.start(step, { sensitivity: sens, mYaw: settings.mYaw }).then((outcome) => {
      if (outcome.status === 'no-raw-input') {
        setMessage(`Tarayıcı ham girdi vermedi (${outcome.detail}). Uygulamayı Chrome ile aç.`);
      }
    });
  };

  return (
    <div className="screen">
      <Card title="Serbest bakış">
        <p>
          Sahnede, seçtiğin sens ile serbestçe bak. Mouse sayımları CS2’deki formülle dönüşe çevrilir: yatay derece = sayım × sens × m_yaw, dikey derece = sayım
          × sens × 0.022. Ölçüm yapılmaz; çıkmak için Esc’e bas.
        </p>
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
            {num(cmPer360(dpi, sens, settings.mYaw), 2)} cm/360 ({num(dpi, 0)} DPI ile), 360° = {num(countsPer360(sens, settings.mYaw), 1)} sayım.
          </p>
        ) : null}
        <div className="actions">
          <button type="button" className="button-primary" disabled={busy || !valid} onClick={start}>
            Başlat
          </button>
          {message ? <span className="message">{message}</span> : null}
        </div>
      </Card>
    </div>
  );
}
