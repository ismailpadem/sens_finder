// Development check: drives the whole setup and calibration flow in a headless Chrome.
//
//   node scripts/smoke.mjs [url] [screenshot-dir] [--real-lock]
//
// The app must already be served (npm run dev, or Baslat.bat --no-open for the built version).
// A throwaway browser profile is used; nothing touches the real Chrome profile.
//
// The pointer lock is simulated: a script injected by this harness (not part of the app)
// replaces requestPointerLock and delivers synthetic pointer events. A real raw lock is not
// used for the flow, because headless Chrome then receives the movement of the physical
// mouse and mixes it into the test. Fullscreen is real. So this run exercises the screens,
// the step logic, the storage and the headers, not the browser's input path.
//
// --real-lock adds one short check with the real API: a single click must give both the raw
// pointer lock and fullscreen. Keep the physical mouse still while it runs.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findChrome } from './chrome-path.mjs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const realLock = process.argv.includes('--real-lock');
const url = args[0] ?? 'http://127.0.0.1:4173/';
const shotDir = args[1] ?? null;
const DEBUG_PORT = 9333;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

const chromePath = findChrome();
if (!chromePath) {
  console.error('smoke: Chrome not found.');
  process.exit(1);
}
try {
  await fetch(url);
} catch {
  console.error(`smoke: nothing answers at ${url}. Start the app first (npm run dev or npm run preview).`);
  process.exit(1);
}

const profileDir = mkdtempSync(join(tmpdir(), 'sens-bulucu-smoke-'));
const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1920,1080',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let targets = null;
for (let i = 0; i < 100 && !targets; i++) {
  await sleep(100);
  try {
    targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
  } catch {
    targets = null;
  }
}
if (!targets) {
  chrome.kill();
  console.error('smoke: Chrome did not open its debugging port.');
  process.exit(1);
}

const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});
let nextId = 1;
const pending = new Map();
const pageErrors = [];
const blockedRequests = [];
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    pageErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    pageErrors.push(message.params.args.map((a) => a.value ?? a.description).join(' '));
  }
  if (message.method === 'Network.requestWillBeSent') {
    const requested = message.params.request.url;
    if (!requested.startsWith(new URL(url).origin) && !requested.startsWith('data:') && !requested.startsWith('blob:')) {
      blockedRequests.push(requested);
    }
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};

let shotIndex = 0;
const shot = async (name) => {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shotDir, `${String(++shotIndex).padStart(2, '0')}-${name}.png`), Buffer.from(r.data, 'base64'));
};

/* ---------------------------------------------------------------- page helpers */

/**
 * Injected before the app loads. Stands in for the browser's pointer lock and for the mouse:
 * main pointermove events carry sub-events 1 ms apart, the way Chrome delivered a 1000 Hz
 * mouse in phase 0, or all on one coarse timestamp, the way Firefox did.
 */
const SIMULATION = `(() => {
  let locked = null;
  let held = false;
  const changed = () => document.dispatchEvent(new Event('pointerlockchange'));
  const sim = { lockMode: 'grant', stamps: 'distinct', requests: [] };
  Element.prototype.requestPointerLock = function (options) {
    sim.requests.push(options ?? null);
    if (sim.lockMode === 'unsupported') {
      return Promise.reject(new DOMException('raw input is not available (simulated)', 'NotSupportedError'));
    }
    locked = this;
    queueMicrotask(changed);
    return Promise.resolve();
  };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
  Document.prototype.exitPointerLock = function () {
    if (!locked) return;
    locked = null;
    changed();
  };
  const stamped = (event, t) => Object.defineProperty(event, 'timeStamp', { value: t });
  const base = { pointerId: 1, pointerType: 'mouse', bubbles: true };
  sim.emit = (dx, dy, parts = 4) => {
    if (!locked) return;
    const now = performance.now();
    const subs = [];
    for (let i = 0; i < parts; i++) {
      const sx = Math.round((dx * (i + 1)) / parts) - Math.round((dx * i) / parts);
      const sy = Math.round((dy * (i + 1)) / parts) - Math.round((dy * i) / parts);
      const t = sim.stamps === 'stacked' ? Math.floor(now / 15.625) * 15.625 : now - (parts - 1 - i);
      subs.push(stamped(new PointerEvent('pointermove', { ...base, button: -1, buttons: held ? 1 : 0, movementX: sx, movementY: sy }), t));
    }
    const main = new PointerEvent('pointermove', { ...base, button: -1, buttons: held ? 1 : 0, movementX: dx, movementY: dy, coalescedEvents: subs });
    locked.dispatchEvent(stamped(main, subs[subs.length - 1].timeStamp));
  };
  sim.button = (type) => {
    if (!locked) return;
    held = type === 'down';
    locked.dispatchEvent(new PointerEvent(type === 'down' ? 'pointerdown' : 'pointerup', { ...base, button: 0, buttons: held ? 1 : 0 }));
  };
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  /** Circles for a while, one main event per frame. */
  sim.circles = async (ms) => {
    const start = performance.now();
    for (let i = 0; performance.now() - start < ms && locked; i++) {
      await frame();
      sim.emit(Math.round(40 * Math.cos(i / 9)), Math.round(40 * Math.sin(i / 9)));
    }
  };
  /** One stop-to-stop stroke: hold, move exactly (dx, dy) over the given number of frames, release. */
  sim.stroke = async (dx, dy, frames) => {
    await frame();
    sim.button('down');
    for (let i = 0; i < frames; i++) {
      await frame();
      sim.emit(Math.round((dx * (i + 1)) / frames) - Math.round((dx * i) / frames), Math.round((dy * (i + 1)) / frames) - Math.round((dy * i) / frames));
    }
    await frame();
    sim.button('up');
    for (let i = 0; i < 12; i++) await frame();
  };
  /**
   * Clicks while moving. In order: the click comes on a frame of its own, after the movements
   * stamped before it. Out of order: the click is delivered before movements that carry older
   * timestamps, which is the fault the test looks for.
   */
  sim.clicks = async (count, outOfOrder = false) => {
    for (let n = 0; n < count && locked; n++) {
      for (let i = 0; i < 8; i++) {
        await frame();
        sim.emit(9, i % 2 === 0 ? 5 : -5);
      }
      await frame();
      sim.button('down');
      if (outOfOrder) sim.emit(8, 3);
      sim.button('up');
    }
    for (let i = 0; i < 90 && locked; i++) {
      await frame();
      sim.emit(7, i % 2 === 0 ? 4 : -4);
    }
  };
  window.__sim = sim;
})()`;

const sim = (call) => evaluate(`window.__sim.${call}`);

/** Trusted click on the n-th enabled button with this exact text inside the card whose title starts with cardTitle. */
const clickButton = async (text, cardTitle = null) => {
  const position = await evaluate(`(() => {
    const scope = ${JSON.stringify(cardTitle)} === null ? document
      : [...document.querySelectorAll('.card')].find((c) => c.querySelector('h2').textContent.startsWith(${JSON.stringify(cardTitle)}));
    if (!scope) return null;
    const button = [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && !b.disabled);
    if (!button) return null;
    button.scrollIntoView({ block: 'center' });
    const r = button.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!position) throw new Error(`button "${text}" not found${cardTitle ? ` in card "${cardTitle}"` : ''}`);
  // A real click: fullscreen needs a user gesture.
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: position.x, y: position.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: position.x, y: position.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: position.x, y: position.y, button: 'left', buttons: 0, clickCount: 1 });
};

const typeInto = async (label, text) => {
  const found = await evaluate(`(() => {
    const field = [...document.querySelectorAll('label.field')].find((l) => l.querySelector('.field-label').textContent.startsWith(${JSON.stringify(label)}));
    const input = field?.querySelector('input');
    if (!input) return false;
    input.scrollIntoView({ block: 'center' });
    input.focus();
    input.select();
    return true;
  })()`);
  if (!found) throw new Error(`field "${label}" not found`);
  await send('Input.insertText', { text });
};

const selectOption = (label, value) =>
  evaluate(`(() => {
    const field = [...document.querySelectorAll('label.field')].find((l) => l.querySelector('.field-label').textContent.startsWith(${JSON.stringify(label)}));
    const select = field.querySelector('select');
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(select, ${JSON.stringify(value)});
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return select.value;
  })()`);

const stageState = () =>
  evaluate(`({
    locked: document.pointerLockElement === document.querySelector('canvas'),
    fullscreen: document.fullscreenElement === document.querySelector('.stage'),
    hud: document.querySelector('.stage-hud').innerText,
    canvas: (() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { buffer: [c.width, c.height], css: [Math.round(r.width), Math.round(r.height)] }; })(),
  })`);

const waitFor = async (what, predicate, timeoutMs = 8000) => {
  const start = Date.now();
  for (;;) {
    const state = await stageState();
    if (predicate(state)) return state;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}: ${JSON.stringify(state)}`);
    await sleep(50);
  }
};
const waitRunning = () => waitFor('the step to start', (s) => s.locked && s.fullscreen && s.hud.includes('Esc'));
const waitIdle = (timeoutMs) => waitFor('the step to end', (s) => !s.locked && !s.fullscreen && s.hud.trim() === '', timeoutMs);

const checkStates = () =>
  evaluate(`Object.fromEntries([...document.querySelectorAll('[data-summary-check]')].map((li) => [li.dataset.summaryCheck, li.dataset.state]))`);
const cardText = (title) =>
  evaluate(`([...document.querySelectorAll('.card')].find((c) => c.querySelector('h2').textContent.startsWith(${JSON.stringify(title)}))?.innerText ?? '')`);

/* ------------------------------------------------------------------------ run */

const STOP_CM = 30;
const DPI = 1600;
const STROKE_COUNTS = Math.round((DPI * STOP_CM) / 2.54); // 18898
const lineOf = (text, marker) => text.split('\n').find((l) => l.includes(marker)) ?? '';

async function createProfile() {
  await typeInto('Mouse', 'Smoke Mouse');
  await typeInto('Mousepad', 'Smoke Pad');
  await typeInto('Mouse DPI', String(DPI));
  await typeInto('Mevcut CS2 sens', '1.1');
  await clickButton('Profili oluştur');
  await sleep(400);
}

try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  // A 1920×1080 display, and a page that believes it has focus.
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, screenWidth: 1920, screenHeight: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.bringToFront');
  await send('Browser.grantPermissions', { origin: new URL(url).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });

  if (realLock) {
    // The real API, briefly: one click must give both the raw lock and fullscreen.
    await send('Page.navigate', { url });
    await sleep(2000);
    await createProfile();
    await clickButton('Serbest bakış');
    await sleep(300);
    await clickButton('Başlat');
    const real = await waitRunning();
    check('real API: one click gives a raw pointer lock and fullscreen', real.locked && real.fullscreen);
    await evaluate('document.exitPointerLock()');
    await waitIdle(4000);
    await evaluate(`void indexedDB.deleteDatabase('sens-bulucu')`);
  }

  const simulation = await send('Page.addScriptToEvaluateOnNewDocument', { source: SIMULATION });
  await send('Page.navigate', { url });
  await sleep(2000);

  check('page is cross-origin isolated', await evaluate('crossOriginIsolated === true'));
  check('first start shows the setup screen', (await evaluate('document.body.innerText')).includes('Profili oluştur'));
  await shot('setup-empty');

  // Setup: an invalid form is refused, a valid one creates the profile.
  await clickButton('Profili oluştur');
  await sleep(200);
  check('an incomplete form is not saved', (await evaluate('document.body.innerText')).includes('Kaydetmeden önce işaretli alanları düzelt'));
  await typeInto('Mouse', 'Smoke Mouse');
  await sleep(200);
  const stretched = await stageState();
  check('4:3 stretched preview renders a 1280×960 buffer', stretched.canvas.buffer.join('x') === '1280x960', JSON.stringify(stretched.canvas));
  await selectOption('En boy modu', '16:9');
  await sleep(200);
  check('16:9 preview renders a 1920×1080 buffer', (await stageState()).canvas.buffer.join('x') === '1920x1080');
  await selectOption('En boy modu', '16:10');
  await sleep(200);
  check('16:10 preview renders a 1728×1080 buffer', (await stageState()).canvas.buffer.join('x') === '1728x1080');
  await selectOption('En boy modu', '4:3-bars');
  await sleep(200);
  const bars = await stageState();
  check('4:3 with bars is a 4:3 picture inside the stage', Math.abs(bars.canvas.css[0] / bars.canvas.css[1] - 4 / 3) < 0.01, JSON.stringify(bars.canvas));
  await shot('setup-bars');
  await selectOption('En boy modu', '4:3-stretched');
  await createProfile();
  check('profile is created', (await evaluate('document.body.innerText')).includes('Yeni profil açıldı'));
  await shot('setup-saved');
  await clickButton('Kalibrasyona geç');
  await sleep(300);
  check('calibration starts with everything pending', Object.values(await checkStates()).filter((s) => s === 'pending').length >= 8);

  // A browser without raw input: nothing starts, and the screen says why.
  await evaluate(`window.__sim.lockMode = 'unsupported'`);
  await clickButton('Başlat', '1.');
  await waitIdle(4000);
  await sleep(300);
  let states = await checkStates();
  check('without raw input the test does not start', states['raw-input'] === 'fail' && (await cardText('1.')).includes('Chrome ile aç'), lineOf(await cardText('1.'), 'ham girdi vermedi'));
  await evaluate(`window.__sim.lockMode = 'grant'`);

  // Step 1 with coarse, stacked timestamps (what Firefox gave in phase 0): the check must fail.
  await evaluate(`window.__sim.stamps = 'stacked'`);
  await clickButton('Başlat', '1.');
  const running = await waitRunning();
  check('the app asks for unadjusted movement', await evaluate(`window.__sim.requests.every((o) => o && o.unadjustedMovement === true)`));
  await sleep(300);
  const full = await stageState();
  check('fullscreen stretches the 1280×960 buffer over the whole screen', running.fullscreen && full.canvas.css.join('x') === '1920x1080' && full.canvas.buffer.join('x') === '1280x960', JSON.stringify(full.canvas));
  await sim('circles(9000)');
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  check('stacked timestamps fail the timestamp check', states['timestamps'] === 'fail' && states['raw-input'] === 'pass', lineOf(await cardText('1.'), 'Zaman damgası denetimi:'));
  await shot('motion-stacked');

  // Step 1 again with distinct timestamps: the check passes.
  await evaluate(`window.__sim.stamps = 'distinct'`);
  await clickButton('Yeniden ölç', '1.');
  await waitRunning();
  const circling = sim('circles(9000)');
  await sleep(1500);
  await shot('motion-running');
  await circling;
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  check('distinct timestamps pass the timestamp check', states['timestamps'] === 'pass', lineOf(await cardText('1.'), 'Zaman damgası denetimi:'));
  check('sub-events add up to the main events', states['event-integrity'] === 'pass');
  check('frame pacing is measured', ['pass', 'fail'].includes(states['frame-pacing']), lineOf(await cardText('1.'), 'Kare süreleri:'));
  const info = await cardText('6.');
  const rate = Number(/([\d.]+) olay\/s; medyan aralık/.exec(info)?.[1]);
  check('report rate is read from the sub-events', Math.abs(rate - 1000) < 60, lineOf(info, 'medyan aralık'));

  // Step 2: DPI between two stops.
  await clickButton('Başlat', '2.');
  await sleep(200);
  check('the DPI test asks for the distance first', (await cardText('2.')).includes('Önce iki dayama arasındaki yolu gir'));
  await typeInto('İki dayama arasında', String(STOP_CM));
  await clickButton('Başlat', '2.');
  await waitRunning();
  for (let i = 0; i < 5; i++) {
    const direction = i % 2 === 0 ? 1 : -1;
    await sim(`stroke(${direction * STROKE_COUNTS}, ${direction * -300}, 150)`);
    if (i === 1) await shot('dpi-running');
  }
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  const dpiCard = await cardText('2.');
  const measured = Number(/Ortalama ([\d.]+) DPI/.exec(dpiCard)?.[1]);
  check('DPI test: five strokes give 1600 DPI', Math.abs(measured - 1600.2) < 0.15, `measured ${measured}`);
  check('DPI test: verdict, repeatability and rotation pass', states['dpi'] === 'pass' && states['dpi-repeatability'] === 'pass' && states['mouse-rotation'] === 'pass', lineOf(dpiCard, 'Gerçek DPI:'));
  check('DPI test: shows the rotation of the mouse', dpiCard.includes('0.91°'));
  await shot('dpi-result');

  // Step 3: 360° check with the sensitivity derived from the strokes.
  const sens360 = Number(/gereken sens: ([\d.]+)/.exec(await cardText('3.'))?.[1]);
  check('360° check: sensitivity is derived from the strokes', sens360 === 0.8659, `sens360 ${sens360}`);
  await clickButton('Uygulamada dene', '3.');
  await waitRunning();
  for (let i = 0; i < 3; i++) {
    await sim(`stroke(${(i % 2 === 0 ? 1 : -1) * STROKE_COUNTS}, 0, 150)`);
    if (i === 0) await shot('turn-after-first-stroke');
  }
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  const turnCard = await cardText('3.');
  check('360° check: the crosshair returns to the marker', states['turn-app'] === 'pass', lineOf(turnCard, 'Kalan açılar'));
  check('360° check: shows the CS2 command with four decimals', turnCard.includes('sensitivity 0.8659'));
  check('360° check: reminds to restore the own sensitivity', turnCard.includes('sensitivity 1.1'));
  await selectOption('CS2’de nişangâh', 'yes');
  await typeInto('Tahmini sapma', '4');
  await clickButton('CS2 sonucunu kaydet', '3.');
  await sleep(300);
  check('360° check: the CS2 result is recorded by hand', (await checkStates())['turn-cs2'] === 'pass');

  // A stroke that is 10% short must fail the 360° check.
  await clickButton('Yeniden dene', '3.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${Math.round(STROKE_COUNTS * 0.9)}, 0, 120)`);
  await waitIdle(4000);
  await sleep(300);
  check('360° check: a turn that is 36° short fails', (await checkStates())['turn-app'] === 'fail', lineOf(await cardText('3.'), 'Kalan açılar'));
  await clickButton('Yeniden dene', '3.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${STROKE_COUNTS}, 0, 120)`);
  await waitIdle(4000);
  await sleep(300);
  await shot('turn-result');

  // Step 4: acceleration. Same counts slow and fast pass; 5% more counts when fast warn.
  await clickButton('Başlat', '4.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${(i % 2 === 0 ? 1 : -1) * STROKE_COUNTS}, 0, 400)`);
  for (let i = 0; i < 3; i++) await sim(`stroke(${(i % 2 === 0 ? -1 : 1) * STROKE_COUNTS}, 0, 60)`);
  await waitIdle(4000);
  await sleep(300);
  check('acceleration check: equal counts pass', (await checkStates())['acceleration'] === 'pass', lineOf(await cardText('4.'), 'İvme kontrolü:'));
  await clickButton('Yeniden ölç', '4.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${STROKE_COUNTS}, 0, 400)`);
  for (let i = 0; i < 3; i++) await sim(`stroke(${Math.round(STROKE_COUNTS * 1.05)}, 0, 60)`);
  await waitIdle(4000);
  await sleep(300);
  check('acceleration check: 5% more counts when fast warn', (await checkStates())['acceleration'] === 'warn', lineOf(await cardText('4.'), 'İvme kontrolü:'));

  // Step 5: clicks while moving.
  await clickButton('Başlat', '5.');
  await waitRunning();
  await sim('clicks(30, true)');
  await waitIdle(4000);
  await sleep(300);
  check('click-order test: older movements delivered after the click fail', (await checkStates())['click-order'] === 'fail', lineOf(await cardText('5.'), 'Olay sırası:'));
  await clickButton('Yeniden ölç', '5.');
  await waitRunning();
  await sim('clicks(30)');
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  check('click-order test: clicks delivered in order pass', states['click-order'] === 'pass', lineOf(await cardText('5.'), 'Olay sırası:'));
  await shot('calibration-done');

  // Report.
  await clickButton('Raporu kopyala');
  await sleep(400);
  const report = JSON.parse(await evaluate('navigator.clipboard.readText()'));
  check('report is JSON with every section', ['environment', 'profile', 'checks', 'calibration', 'thresholds'].every((k) => k in report));
  check('report holds all five measurements', ['motion', 'dpi', 'turn', 'accel', 'clickOrder'].every((k) => report.calibration[k] !== null));
  check('report names the graphics card and isolation', typeof report.environment.gpu?.renderer === 'string' && report.environment.crossOriginIsolated === true);

  // Losing the lock ends a step without a result.
  await clickButton('Yeniden ölç', '1.');
  await waitRunning();
  await evaluate('document.exitPointerLock()');
  await waitIdle(4000);
  await sleep(200);
  check('losing the lock ends the step and says so', (await cardText('1.')).includes('Test yarıda kesildi'));

  // Persistence: reload and find everything again.
  await send('Page.reload');
  await sleep(2000);
  await clickButton('Kalibrasyon');
  await sleep(400);
  states = await checkStates();
  check('profile and calibration survive a reload', states['dpi'] === 'pass' && states['turn-app'] === 'pass' && states['turn-cs2'] === 'pass' && states['click-order'] === 'pass');

  // Changing m_yaw keeps the profile but drops the 360° result, which was computed for the old value.
  await clickButton('Kurulum');
  await sleep(300);
  await typeInto('m_yaw', '0.0165');
  await clickButton('Kaydet');
  await sleep(400);
  await clickButton('Kalibrasyon');
  await sleep(400);
  states = await checkStates();
  check('a new m_yaw drops the 360° result and keeps the DPI', states['turn-app'] === 'pending' && states['dpi'] === 'pass');

  // A hardware change opens a new profile and leaves the old one alone.
  await clickButton('Kurulum');
  await sleep(300);
  await typeInto('Mousepad', 'Other Pad');
  await sleep(200);
  check('a hardware change announces a new profile', (await evaluate('document.body.innerText')).includes('yeni bir profil açılacak'));
  await clickButton('Yeni profil olarak kaydet');
  await sleep(400);
  const options = await evaluate(`[...document.querySelector('select[aria-label="Profil"]').options].map((o) => o.textContent)`);
  check('both profiles exist afterwards', options.length === 2, options.join(' | '));
  await clickButton('Kalibrasyona geç');
  await sleep(300);
  check('the new profile starts without measurements', Object.values(await checkStates()).filter((s) => s === 'pending').length >= 8);

  // Free look.
  await clickButton('Serbest bakış');
  await sleep(300);
  await clickButton('Başlat');
  await waitRunning();
  const turns = 16400; // at sens 1.1 and m_yaw 0.0165 this is 297.66°
  await evaluate(`(async () => { for (let i = 0; i < 100; i++) { await new Promise(requestAnimationFrame); window.__sim.emit(${turns / 100}, 0); } })()`);
  await sleep(300);
  const look = await stageState();
  const yaw = Number(/toplam ([\d.]+)°/.exec(look.hud)?.[1]);
  check('free look turns by counts × sens × m_yaw', Math.abs(yaw - turns * 1.1 * 0.0165) < 0.2, `yaw ${yaw}`);
  await shot('free-look');
  await evaluate('document.exitPointerLock()');
  await waitIdle(4000);

  check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
  check('nothing requested from outside the app', blockedRequests.length === 0, blockedRequests.join(' | '));
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: simulation.identifier });
} catch (error) {
  check('smoke run completed', false, error instanceof Error ? error.message : String(error));
  await shot('failure').catch(() => undefined);
} finally {
  await send('Browser.close').catch(() => undefined);
  chrome.kill();
  await sleep(500);
  try {
    rmSync(profileDir, { recursive: true, force: true });
  } catch {
    // Chrome may still hold a file for a moment; the folder is in the temp directory anyway.
  }
}

console.log(failures.length === 0 ? 'smoke: all checks passed.' : `smoke: ${failures.length} check(s) failed.`);
process.exit(failures.length === 0 ? 0 : 1);
