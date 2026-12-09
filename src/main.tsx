import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createServices } from './app/services';
import './styles.css';
import { App } from './ui/App';

const container = document.getElementById('app');
if (!container) throw new Error('missing #app element');
const root = createRoot(container);

createServices().then(
  (services) => {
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
