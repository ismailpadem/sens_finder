import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createServices } from './app/services';
import './styles.css';
import { App } from './ui/App';

const container = document.getElementById('app');
if (!container) throw new Error('missing #app element');
const root = createRoot(container);

const onStorageBlocked = (): void => {
  root.render(
    <div className="fatal">
      <h1>CS2 Sens Bulucu başka bir sekmede açık</h1>
      <p>
        Depolama yeni sürüme geçirilecek, ama uygulamanın önceki sürümü başka bir sekmede açık duruyor. O sekmeyi kapat; bu sayfa kendiliğinden devam eder.
        Kayıtlı profil ve ölçümler yerinde kalır.
      </p>
    </div>,
  );
};

// Only for the development check (scripts/smoke.mjs): its simulated player has to know where the targets are.
const testMode = new URLSearchParams(window.location.search).has('test-hooks');

createServices(onStorageBlocked, testMode).then(
  (services) => {
    if (testMode) (window as unknown as { __services?: typeof services }).__services = services;
    root.render(
      <StrictMode>
        <App services={services} />
      </StrictMode>,
    );
  },
  (error: unknown) => {
    const detail = error instanceof Error ? error.message : String(error);
    root.render(
      <div className="fatal">
        <h1>CS2 Sens Bulucu başlatılamadı</h1>
        <p>Tarayıcı WebGL ya da yerel depolamayı (IndexedDB) açamadı. Uygulamayı Chrome ile, Baslat.bat üzerinden aç.</p>
        <pre>{detail}</pre>
      </div>,
    );
  },
);
