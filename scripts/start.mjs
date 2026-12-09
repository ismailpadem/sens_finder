// Baslat.bat runs this: build the app if needed, serve the built version on 127.0.0.1
// with the isolation headers, and open it in Chrome. Nothing here talks to the network
// beyond this machine. Messages are Turkish; they are what the user sees.
//
//   node scripts/start.mjs [--no-open]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome, openChrome } from './chrome-path.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const noOpen = process.argv.includes('--no-open');
// The address is fixed: the browser keeps profiles and results per address, so a different port would show an empty app.
const PORT = 4173;
const ADDRESS = `http://127.0.0.1:${PORT}/`;
const APP_MARKER = '<title>CS2 Sens Bulucu</title>';

function fail(message) {
  console.error(`\nHATA: ${message}\n`);
  process.exit(1);
}

/** Newest modification time below a path, in ms. */
function newest(path) {
  if (!existsSync(path)) return 0;
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let latest = 0;
  for (const name of readdirSync(path)) latest = Math.max(latest, newest(join(path, name)));
  return latest;
}

function runNode(label, args) {
  console.log(`> ${label}`);
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) fail(`"${label}" başarısız oldu. Yukarıdaki çıktıya bak.`);
}

// 1. Chrome, and only Chrome.
const chromePath = findChrome();
if (!chromePath && !noOpen) {
  fail('Google Chrome bulunamadı. Uygulama yalnızca Chrome ile ölçüm yapar; başka tarayıcı açılmaz. Chrome’u kurup yeniden dene.');
}

// 2. Dependencies. Installing them needs the internet once; after that everything is local.
if (!existsSync(join(root, 'node_modules', 'vite'))) {
  fail('Bağımlılıklar kurulu değil. Bu klasörde bir kez "npm install" çalıştır (internet gerekir), sonra yeniden dene.');
}

// 3. Is the app already being served? Then just open it again.
let alreadyRunning = false;
try {
  const response = await fetch(ADDRESS, { signal: AbortSignal.timeout(1500) });
  const body = await response.text();
  if (!body.includes(APP_MARKER)) {
    fail(`${PORT} numaralı port başka bir program tarafından kullanılıyor. O programı kapatıp yeniden dene.`);
  }
  alreadyRunning = true;
} catch {
  alreadyRunning = false;
}

if (alreadyRunning) {
  console.log(`Uygulama zaten çalışıyor: ${ADDRESS}`);
  if (!noOpen) openChrome(chromePath, ADDRESS);
  process.exit(0);
}

// 4. Build when the sources are newer than the build.
const builtAt = newest(join(root, 'dist', 'index.html'));
const sourcesAt = Math.max(
  newest(join(root, 'src')),
  newest(join(root, 'index.html')),
  newest(join(root, 'package.json')),
  newest(join(root, 'vite.config.ts')),
  newest(join(root, 'tsconfig.json')),
);
if (builtAt === 0 || sourcesAt > builtAt) {
  console.log('Uygulama derleniyor…');
  runNode('tür denetimi', [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit']);
  runNode('derleme', [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build']);
  runNode('dış kaynak taraması', [join(root, 'scripts', 'check-dist.mjs')]);
}

// 5. Serve the built version. Host, port and headers come from vite.config.ts.
const { preview } = await import('vite');
let server;
try {
  server = await preview({ root, preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
} catch (error) {
  fail(`Sunucu başlatılamadı: ${error instanceof Error ? error.message : String(error)}`);
}

// 6. The measurements depend on these headers; refuse to go on without them.
const probe = await fetch(ADDRESS);
const missing = ['cross-origin-opener-policy', 'cross-origin-embedder-policy', 'content-security-policy'].filter(
  (name) => !probe.headers.get(name),
);
if (missing.length > 0) {
  await server.close();
  fail(`Sunucu şu başlıkları göndermiyor: ${missing.join(', ')}. vite.config.ts dosyasını kontrol et.`);
}

console.log(`\nCS2 Sens Bulucu çalışıyor: ${ADDRESS}`);
console.log('Yalnızca bu bilgisayardan erişilir (127.0.0.1). Kapatmak için bu pencereyi kapat ya da Ctrl+C’ye bas.\n');
if (!noOpen) openChrome(chromePath, ADDRESS);

const stop = () => {
  void server.close().finally(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
