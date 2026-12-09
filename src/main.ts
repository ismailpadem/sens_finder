// Phase 1 placeholder: the real interface arrives in phase 2.
// It shows that the build works and that the page is cross-origin isolated.
import { CS2 } from './config';
import { cmPer360, countsPer360, edpi } from './core/math';

const app = document.getElementById('app');
if (app) {
  const dpi = 800;
  const sens = 1.0;
  const lines = [
    'CS2 Sens Bulucu — çekirdek matematik hazır (Faz 1).',
    `Örnek: ${dpi} DPI, sens ${sens} → eDPI ${edpi(dpi, sens)}, ` +
      `${cmPer360(dpi, sens).toFixed(2)} cm/360, 360° = ${countsPer360(sens).toFixed(1)} sayım ` +
      `(m_yaw ${CS2.M_YAW_DEFAULT}).`,
    `crossOriginIsolated: ${self.crossOriginIsolated ? 'evet' : 'hayır'}`,
  ];
  const pre = document.createElement('pre');
  pre.textContent = lines.join('\n');
  app.append(pre);
}
