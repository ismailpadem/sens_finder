// Development check: drives the setup, the calibration, a practice block, a search session and the result,
// history and verification screens in a headless Chrome.
// With the session it takes about twenty minutes: the blocks are played in real time.
//
//   node scripts/smoke.mjs [url] [screenshot-dir] [--real-lock --user-approved]
//
// The app must already be served (npm run dev, or Baslat.bat --no-open for the built version).
// A throwaway browser profile is used; nothing touches the real Chrome profile.
//
// The run refuses to start while cs2.exe is in the process list (spec section 18). Only the
// list of process names is read.
//
// The pointer lock is simulated: a script injected by this harness (not part of the app)
// replaces requestPointerLock and delivers synthetic pointer events. A real raw lock is not
// used for the flow, because headless Chrome then receives the movement of the physical
// mouse and mixes it into the test. Fullscreen is real. So this run exercises the screens,
// the step logic, the storage and the headers, not the browser's input path.
//
// The practice block is played by a simulated player, also part of this harness. To know where
// the targets are it reads the app's own objects, which the app hands out only when the page
// is opened with ?test-hooks.
//
// --real-lock adds one short check with the real API: a single click must give both the raw
// pointer lock and fullscreen. While it runs, the headless browser reads the physical mouse,
// so it is used only when the user has said so and CS2 is closed; it needs --user-approved too.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findChrome } from './chrome-path.mjs';
import { endToEndBlocker } from './process-guard.mjs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const realLock = process.argv.includes('--real-lock');

const blocker = endToEndBlocker();
if (blocker) {
  console.error(`smoke: not started. ${blocker}`);
  process.exit(3);
}
if (realLock && !process.argv.includes('--user-approved')) {
  console.error('smoke: --real-lock reads the physical mouse. It runs only when the user has asked for it: add --user-approved.');
  process.exit(3);
}
const url = args[0] ?? 'http://127.0.0.1:4173/';
const pageUrl = `${url}${url.includes('?') ? '&' : '?'}test-hooks`;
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
const dialogs = [];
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
  if (message.method === 'Page.javascriptDialogOpening') {
    // The dialogs are confirmations before something is deleted: a profile, a session, a verification record.
    dialogs.push(message.params.message);
    void send('Page.handleJavaScriptDialog', { accept: true });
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
  /** One main event with a single sub-event and a chosen timestamp. */
  sim.emitStamped = (dx, dy, t) => {
    if (!locked) return;
    const sub = stamped(new PointerEvent('pointermove', { ...base, button: -1, buttons: held ? 1 : 0, movementX: dx, movementY: dy }), t);
    const main = new PointerEvent('pointermove', { ...base, button: -1, buttons: held ? 1 : 0, movementX: dx, movementY: dy, coalescedEvents: [sub] });
    locked.dispatchEvent(stamped(main, t));
  };

  /** Text that stands in the middle of the stage right now. */
  const centreText = () => {
    const w = innerWidth, h = innerHeight;
    return [...document.querySelectorAll('.stage-hud *')].some((el) => {
      if (el.children.length > 0 || el.textContent.trim() === '') return false;
      const r = el.getBoundingClientRect();
      return r.right > w * 0.3 && r.left < w * 0.7 && r.bottom > h * 0.3 && r.top < h * 0.7;
    });
  };

  /**
   * A simple player for a block. It reads from the app where the targets are, clicks the
   * instruction cards away, goes to the start point and clicks it, waits for the target, goes
   * there and shoots; it follows the tracking target.
   *
   * @param options.sens, options.mYaw  the conversion of the block, to turn angles into counts
   * @param options.follow    read the conversion from the app instead: a session changes it from block to block
   * @param options.until     stop when the progress line at the edge of the stage starts with this text
   * @param options.lateShots deliver the last piece of every movement after the click, with an older
   *                          timestamp: the fault the click-while-moving test looks for
   */
  sim.play = async (options) => {
    const { runner, recorder } = window.__services;
    const aim = recorder.core.aim;
    const yawPer = () => (options.follow ? aim.yawDegPerCount : options.sens * options.mYaw);
    const pitchPer = () => (options.follow ? aim.pitchDegPerCount : options.sens * 0.022);
    const stats = { trialFrames: 0, centreTextFrames: 0, arrowFrames: 0, cards: [], cardTexts: [], edges: [], edgeShapes: [], stoppedAt: null };
    sim.playStats = stats;
    const shapes = new Set();
    const countsTo = (d) => ({ dx: Math.round((d.yawDeg - aim.yawDeg) / yawPer()), dy: Math.round(-(d.pitchDeg - aim.pitchDeg) / pitchPer()) });
    /** Moves towards d by at most cap counts on the longer axis; true when the crosshair is on it afterwards. */
    const stepToward = (d, cap) => {
      const { dx, dy } = countsTo(d);
      if (dx === 0 && dy === 0) return true;
      const scale = Math.min(1, cap / Math.max(Math.abs(dx), Math.abs(dy)));
      sim.emit(scale === 1 ? dx : Math.round(dx * scale), scale === 1 ? dy : Math.round(dy * scale));
      return scale === 1;
    };
    const click = () => {
      sim.button('down');
      sim.button('up');
    };
    let seenAt = null;
    let cardSince = null;
    let cardClicked = false;
    let cardTitle = null;
    let moved = false;
    while (locked) {
      await frame();
      if (!locked) break;
      const card = document.querySelector('.stage-card');
      const edge = document.querySelector('.stage-edge')?.firstElementChild?.textContent ?? '';
      const scene = runner.currentScene();
      if (scene && (scene.targets.length > 0 || scene.arrow !== 0)) {
        stats.trialFrames++;
        if (centreText()) stats.centreTextFrames++;
        if (scene.arrow !== 0) stats.arrowFrames++;
      }
      if (edge && stats.edges[stats.edges.length - 1] !== edge.split(' · ')[0]) stats.edges.push(edge.split(' · ')[0]);
      // Everything the edge of the stage ever said, with the counters taken out.
      if (edge) {
        const shape = (document.querySelector('.stage-edge')?.textContent ?? '').replace(/\\d+/g, '#');
        if (!shapes.has(shape)) {
          shapes.add(shape);
          stats.edgeShapes.push(shape);
        }
      }
      if (options.until && edge.startsWith(options.until)) {
        stats.stoppedAt = edge;
        break;
      }
      if (card) {
        seenAt = null;
        const title = card.querySelector('.stage-panel-title').firstElementChild.textContent;
        // One card can follow another directly: the rest between two blocks, then the first card of the next block.
        if (title !== cardTitle) {
          cardTitle = title;
          cardSince = null;
          cardClicked = false;
        }
        // Once clicked, the card is still in the page until the next frame is drawn.
        if (cardClicked) continue;
        if (cardSince === null) {
          cardSince = performance.now();
          stats.cards.push(title);
          stats.cardTexts.push(card.innerText);
        }
        if (performance.now() - cardSince > 900) {
          click();
          cardClicked = true;
        }
        continue;
      }
      cardSince = null;
      cardClicked = false;
      cardTitle = null;
      if (!scene) continue;
      const start = scene.targets.find((t) => t.kind === 'start');
      const target = scene.targets.find((t) => t.kind === 'target');
      if (start) {
        seenAt = null;
        moved = false;
        if (stepToward(start, 25)) click();
      } else if (target && edge.startsWith('C')) {
        const { dx, dy } = countsTo(target);
        if (dx !== 0 || dy !== 0) sim.emit(dx, dy);
      } else if (target) {
        if (seenAt === null) seenAt = performance.now();
        if (performance.now() - seenAt < 160) continue;
        const cap = edge.startsWith('D') ? 140 : 25;
        const { dx, dy } = countsTo(target);
        const last = Math.max(Math.abs(dx), Math.abs(dy)) <= cap;
        if (options.lateShots && last && moved) {
          // The click is handled first; the rest of the movement arrives after it although it is older.
          const t = performance.now();
          sim.button('down');
          sim.emitStamped(dx, dy, t - 0.5);
          sim.button('up');
          seenAt = null;
        } else if (options.lateShots && last) {
          // Part of the way now, so that there is a movement before the click at all.
          sim.emit(Math.trunc(dx / 2), Math.trunc(dy / 2));
          moved = true;
        } else if (stepToward(target, cap)) {
          click();
          seenAt = null;
        } else {
          moved = true;
        }
      }
    }
    return stats;
  };
  window.__sim = sim;
})()`;

const sim = (call) => evaluate(`window.__sim.${call}`);

/**
 * The player for a whole session. It is started and then asked every two seconds how far it
 * is, instead of being awaited in one call of twenty minutes: a player that is stuck ends this
 * part of the run with what the stage showed, and the log says which block is being played.
 *
 * @param options the options of sim.play, as source text
 */
const playWatched = async (options, { totalMs = 40 * 60000, stallMs = 120000 } = {}) => {
  await evaluate(`void (window.__play = { done: false, stats: null, error: null }, window.__sim.play(${options}).then(
    (stats) => { window.__play.stats = stats; window.__play.done = true; },
    (error) => { window.__play.error = String(error?.stack ?? error); window.__play.done = true; },
  ))`);
  const start = Date.now();
  let seen = '';
  let seenAt = start;
  let named = '';
  for (;;) {
    await sleep(2000);
    const state = await evaluate(`({
      done: window.__play.done,
      error: window.__play.error,
      edge: document.querySelector('.stage-edge')?.textContent ?? '',
      card: document.querySelector('.stage-card .stage-panel-title')?.textContent ?? '',
      locked: document.pointerLockElement !== null,
    })`);
    if (state.done) {
      if (state.error) throw new Error(`the player failed: ${state.error}`);
      return evaluate('window.__play.stats');
    }
    const now = `${state.edge} | ${state.card}`;
    if (now !== seen) {
      seen = now;
      seenAt = Date.now();
    }
    const block = /Blok \d+ \/ \d+/.exec(state.edge)?.[0] ?? '';
    if (block !== '' && block !== named) {
      named = block;
      console.log(`     … ${block} (${Math.round((Date.now() - start) / 1000)} s)`);
    }
    if (Date.now() - seenAt > stallMs) {
      throw new Error(`the player is stuck: nothing changed for ${stallMs / 1000} s at "${state.edge}" (card "${state.card}", locked ${state.locked})`);
    }
    if (Date.now() - start > totalMs) throw new Error(`the player did not finish within ${totalMs / 60000} min; it is at "${state.edge}"`);
  }
};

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

const fieldValue = (label) =>
  evaluate(`(() => {
    const field = [...document.querySelectorAll('label.field')].find((l) => l.querySelector('.field-label').textContent.startsWith(${JSON.stringify(label)}));
    return field?.querySelector('input')?.value ?? null;
  })()`);
const requiredReady = () => evaluate(`document.querySelector('[data-required-ready]')?.dataset.requiredReady ?? null`);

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

const blockResult = () =>
  evaluate(`(() => {
    const el = document.querySelector('[data-block-result]');
    if (!el) return null;
    return {
      status: el.dataset.blockStatus,
      suspect: el.dataset.blockSuspect,
      reasons: [...el.querySelectorAll('[data-suspect-reason]')].map((li) => li.dataset.suspectReason),
      text: el.innerText,
      flickTotal: el.querySelector('[data-flick-total]')?.innerText ?? null,
      trackRows: el.querySelectorAll('[data-track-table] tbody tr').length,
      turnText: el.querySelector('[data-turn-table]')?.innerText ?? null,
    };
  })()`);
const practiceMessage = () => evaluate(`document.querySelector('[data-practice-message]')?.innerText ?? ''`);
/** Records in the block stores and the session store, read straight from IndexedDB. */
const storedBlocks = () =>
  evaluate(`new Promise((resolve, reject) => {
    const open = indexedDB.open('sens-bulucu');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['blocks', 'blockEvents', 'sessions', 'profiles']);
      const blocks = tx.objectStore('blocks').getAll();
      const events = tx.objectStore('blockEvents').getAll();
      const sessions = tx.objectStore('sessions').getAll();
      const profiles = tx.objectStore('profiles').getAll();
      tx.oncomplete = () => {
        db.close();
        resolve({
          version: db.version,
          blocks: blocks.result.map((b) => ({
            id: b.id, status: b.status, eventCount: b.eventCount, flick: b.flick.length, profileId: b.profileId, test: b.test, format: b.format, rule: b.movementStartRule,
            kind: b.kind, sessionId: b.sessionId, sessionOrder: b.sessionOrder ?? null, sensitivity: b.sensitivity, timestampCheck: b.timestampCheck !== null,
          })),
          events: events.result.map((e) => ({ t: e.t.length, dx: e.dx.constructor.name })),
          sessions: sessions.result
            .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1))
            .map((s) => ({
              id: s.id, status: s.status, s0: s.s0, target: s.target, planned: s.planned, blockIds: s.blockIds, test: s.test, profileId: s.profileId,
              excluded: s.excluded === true, imported: typeof s.importedAt === 'string',
            })),
          profiles: profiles.result.map((p) => ({
            id: p.id,
            weights: p.weights ?? null,
            verifications: (p.verifications ?? []).map((run) => ({ sensA: run.sensA, sensB: run.sensB, matches: run.matches })),
          })),
        });
      };
    };
  })`);
/** The session card and the answer card of the session screen, as far as they are shown. */
const sessionView = () =>
  evaluate(`(() => {
    const el = document.querySelector('[data-session-result]');
    const answer = document.querySelector('[data-estimate-verdict]');
    return {
      session: el === null ? null : {
        id: el.dataset.sessionResult,
        status: el.dataset.sessionStatus,
        rows: [...el.querySelectorAll('[data-session-row]')].map((tr) => ({ order: Number(tr.dataset.sessionRow), sens: Number(tr.dataset.rowSens), text: tr.innerText.replace(/\\s+/g, ' ') })),
        text: el.innerText,
        relativeRows: el.querySelectorAll('[data-relative-table] tbody tr').length,
      },
      verdict: answer?.dataset.estimateVerdict ?? null,
      headline: answer?.querySelector('[data-estimate-headline]')?.innerText ?? null,
      subScores: [...document.querySelectorAll('[data-subscore]')].map((tr) => tr.innerText.replace(/\\s+/g, ' ')),
      message: document.querySelector('[data-session-message]')?.innerText ?? '',
      listed: [...document.querySelectorAll('.card select option')].map((o) => o.textContent),
    };
  })()`);
const waitEdge = async (prefix, timeoutMs = 120000) => {
  const start = Date.now();
  for (;;) {
    const edge = await evaluate(`document.querySelector('.stage-edge')?.firstElementChild?.textContent ?? ''`);
    if (edge.startsWith(prefix)) return edge;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for the stage to show "${prefix}" (it shows "${edge}")`);
    await sleep(60);
  }
};

const checkStates = () =>
  evaluate(`Object.fromEntries([...document.querySelectorAll('[data-summary-check]')].map((li) => [li.dataset.summaryCheck, li.dataset.state]))`);
const cardText = (title) =>
  evaluate(`([...document.querySelectorAll('.card')].find((c) => c.querySelector('h2').textContent.startsWith(${JSON.stringify(title)}))?.innerText ?? '')`);

/** Trusted click in the middle of the element the selector finds (the n-th one with `index`). */
const clickSelector = async (selector, index = 0) => {
  const position = await evaluate(`(() => {
    const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
    if (!el || el.disabled) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!position) throw new Error(`element "${selector}" [${index}] not found or disabled`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: position.x, y: position.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: position.x, y: position.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: position.x, y: position.y, button: 'left', buttons: 0, clickCount: 1 });
};

/** Replaces what stands in the input the selector finds. */
const typeSelector = async (selector, text, index = 0) => {
  const found = await evaluate(`(() => {
    const input = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
    if (!input) return false;
    input.scrollIntoView({ block: 'center' });
    input.focus();
    input.select();
    return true;
  })()`);
  if (!found) throw new Error(`input "${selector}" [${index}] not found`);
  await send('Input.insertText', { text });
};

const waitPage = async (what, expression, timeoutMs = 15000) => {
  const start = Date.now();
  for (;;) {
    if (await evaluate(expression)) return;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
};

/** The result screen: the answer, the graphs, the tables and the weights, as far as they are shown. */
const resultView = () =>
  evaluate(`(() => {
    const screen = document.querySelector('[data-result-screen]');
    if (!screen) return null;
    const answer = screen.querySelector('[data-result-verdict]');
    const main = screen.querySelector('[data-chart="main"]');
    const flat = (el) => el.innerText.replace(/\\s+/g, ' ').trim();
    return {
      verdict: answer?.dataset.resultVerdict ?? null,
      headline: answer?.querySelector('[data-result-headline]')?.innerText ?? null,
      hero: answer?.querySelector('[data-result-hero]')?.dataset.resultHero ?? null,
      commands: [...(answer?.querySelectorAll('code') ?? [])].map((c) => c.textContent),
      equivalents: [...screen.querySelectorAll('[data-equivalents] tbody tr')].map(flat),
      main: main === null ? null : {
        points: main.querySelectorAll('[data-chart-point]').length,
        lines: main.querySelectorAll('[data-chart-line]').length,
        bands: main.querySelectorAll('[data-chart-band]').length,
        markers: [...main.querySelectorAll('[data-chart-marker]')].map((m) => m.dataset.chartMarker),
        width: Math.round(main.getBoundingClientRect().width),
      },
      // The marks of the legend next to the marks of the graph: [legend, graph] paint of each.
      legend: (() => {
        const key = screen.querySelector('.chart-legend');
        if (main === null || key === null) return null;
        const paint = (el, property) => (el ? getComputedStyle(el)[property] : null);
        return {
          line: [paint(key.querySelector('.chart-line'), 'stroke'), paint(main.querySelector('[data-chart-line]'), 'stroke')],
          point: [paint(key.querySelector('.chart-point'), 'fill'), paint(main.querySelector('[data-chart-point]'), 'fill')],
          band: [paint(key.querySelector('.chart-band'), 'fill'), paint(main.querySelector('[data-chart-band]'), 'fill')],
        };
      })(),
      subCharts: [...screen.querySelectorAll('[data-subscore-chart]')].map((el) => ({
        name: el.dataset.subscoreChart,
        title: el.querySelector('h4')?.textContent ?? '',
        points: el.querySelectorAll('[data-chart-point]').length,
        lines: el.querySelectorAll('[data-chart-line]').length,
      })),
      subRows: screen.querySelectorAll('[data-subscore-table] tbody tr').length,
      answerText: answer?.innerText.replace(/\\s+/g, ' ') ?? '',
      inflation: [...screen.querySelectorAll('[data-subscore-inflation]')].map((td) => td.textContent),
      blockRows: screen.querySelectorAll('[data-block-table] tbody tr').length,
      excluded: screen.querySelector('[data-result-excluded]') !== null,
      empty: screen.querySelector('[data-result-empty]')?.innerText ?? null,
      weights: [...screen.querySelectorAll('[data-weight]')].map((input) => input.value),
      weightNote: screen.querySelector('[data-weights-note]')?.innerText ?? '',
      preview: screen.querySelector('[data-weight-preview]')?.innerText ?? '',
    };
  })()`);

/** The history screen: the sessions, the estimate after each, and what the last action said. */
const historyView = () =>
  evaluate(`(() => {
    const screen = document.querySelector('[data-history-screen]');
    if (!screen) return null;
    return {
      rows: [...screen.querySelectorAll('[data-history-row]')].map((tr) => ({ id: tr.dataset.historyRow, included: tr.dataset.historyIncluded === 'true', text: tr.innerText.replace(/\\s+/g, ' ').trim() })),
      progress: [...screen.querySelectorAll('[data-progress-row]')].map((tr) => ({ number: Number(tr.dataset.progressRow), verdict: tr.dataset.progressVerdict })),
      chart: screen.querySelector('[data-chart="progress"]') !== null,
      note: screen.querySelector('[data-history-note]')?.innerText ?? '',
      imported: [...screen.querySelectorAll('[data-history-imported] li')].map((li) => li.innerText),
      empty: screen.querySelector('[data-history-empty]') !== null,
    };
  })()`);

/* ------------------------------------------------------------------------ run */

const STOP_CM = 30;
const DPI = 1600;
const SENS = 1.1;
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
    await send('Page.navigate', { url: pageUrl });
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
  await send('Page.navigate', { url: pageUrl });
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

  // Without the required checks a practice block cannot be started.
  await clickButton('Deneme bloğu');
  await sleep(300);
  check(
    'the practice block is locked until the required checks are done',
    (await evaluate(`document.querySelector('[data-practice-blocked]') !== null && [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Deneme bloğunu başlat').disabled`)) === true,
  );
  await clickButton('Kalibrasyon');
  await sleep(300);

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
  const info = await cardText('3.');
  const rate = Number(/([\d.]+) olay\/s; medyan aralık/.exec(info)?.[1]);
  check('report rate is read from the sub-events', Math.abs(rate - 1000) < 60, lineOf(info, 'medyan aralık'));
  check('tests stay blocked until the click test is done', (await requiredReady()) === 'no', lineOf(await cardText('Özet'), 'zorunlu madde'));

  // Step 2: clicks while moving. Required, freehand.
  await clickButton('Başlat', '2.');
  await waitRunning();
  await sim('clicks(30, true)');
  await waitIdle(4000);
  await sleep(300);
  check(
    'click-order test: older movements delivered after the click are found, and shots fall back to timestamps',
    (await checkStates())['click-order'] === 'warn' && (await cardText('2.')).includes('damgaya göre'),
    lineOf(await cardText('2.'), 'Olay sırası:'),
  );

  // With that result shots are resolved by timestamp. A player whose last piece of movement
  // arrives after the click, but is older, must still hit.
  await clickButton('Deneme bloğu');
  await sleep(300);
  check('after a failed click-order test the practice block resolves shots by timestamp', (await cardText('Deneme bloğu')).includes('zaman damgasına göre'));
  await clickButton('Deneme bloğunu başlat');
  await waitRunning();
  const late = await sim(`play({ sens: ${SENS}, mYaw: 0.022, lateShots: true, until: 'B · Flick · 4' })`);
  await evaluate('document.exitPointerLock()');
  await waitIdle(4000);
  await sleep(500);
  let block = await blockResult();
  const lateShots = /Sırası bozuk hareketle gelen atış: (\d+) \/ (\d+)/.exec(block?.text ?? '');
  check(
    'shots whose last movement arrived late still hit when resolved by timestamp',
    block !== null && block.text.includes('Isınma: 10 / 10 isabet') && lateShots !== null && Number(lateShots[1]) >= 13 && lateShots[1] === lateShots[2],
    `${lineOf(block?.text ?? '', 'Isınma:')} | ${lateShots?.[0] ?? ''} | stopped at ${late.stoppedAt}`,
  );
  check(
    'a block left with Esc is kept and marked as aborted',
    block !== null && block.status === 'aborted' && block.reasons.includes('lock-lost') && (await practiceMessage()).includes('yarıda kesildi') && (await practiceMessage()).includes('şüpheli'),
    await practiceMessage(),
  );
  await shot('block-aborted');
  await clickButton('Kalibrasyon');
  await sleep(300);

  await clickButton('Yeniden ölç', '2.');
  await waitRunning();
  await sim('clicks(30)');
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  check('click-order test: clicks delivered in order pass', states['click-order'] === 'pass', lineOf(await cardText('2.'), 'Olay sırası:'));
  check(
    'the required checks alone let tests start; the optional ones are only a note',
    (await requiredReady()) === 'yes' && ['dpi', 'turn-app', 'turn-cs2', 'acceleration'].every((id) => states[id] === 'pending'),
    lineOf(await cardText('Özet'), 'zorunlu madde'),
  );
  await shot('required-done');

  // Practice block. First with stacked timestamps: the warm-up's own check must stop it.
  await clickButton('Deneme bloğu');
  await sleep(300);
  check('after a passed click-order test the practice block resolves shots at event time', (await cardText('Deneme bloğu')).includes('olay anında'));
  await evaluate(`window.__sim.stamps = 'stacked'`);
  await clickButton('Deneme bloğunu başlat');
  await waitRunning();
  await sim(`play({ sens: ${SENS}, mYaw: 0.022 })`);
  await waitIdle(4000);
  await sleep(500);
  block = await blockResult();
  check(
    'stacked timestamps in the warm-up end the block before any scored trial',
    block !== null && block.status === 'timestamp-failed' && block.flickTotal === null && block.text.includes('Chrome ile aç') && block.reasons.includes('timestamp-check'),
    lineOf(block?.text ?? '', 'Zaman damgası denetimi geçmedi'),
  );
  await shot('block-timestamp-failed');
  await evaluate(`window.__sim.stamps = 'distinct'`);

  // The whole block: A, B, C, D.
  await clickButton('Deneme bloğunu başlat');
  await waitRunning();
  await shot('block-card');
  const playing = sim(`play({ sens: ${SENS}, mYaw: 0.022 })`);
  await waitEdge('B · Flick · 5');
  const edge = await evaluate(`(() => {
    const e = document.querySelector('.stage-edge');
    const r = e.getBoundingClientRect();
    return { card: document.querySelector('.stage-card') !== null, right: r.right / innerWidth, bottom: r.bottom / innerHeight, font: parseFloat(getComputedStyle(e).fontSize), text: e.innerText };
  })()`);
  check(
    'during a scored trial the only text is a small progress line in the corner',
    !edge.card && edge.right < 0.3 && edge.bottom < 0.15 && edge.font <= 14,
    JSON.stringify(edge),
  );
  await shot('block-flick');
  await waitEdge('C · Takip 1');
  await sleep(2500);
  await shot('block-tracking');
  await waitEdge('D · Geniş dönüş');
  for (let i = 0; i < 80; i++) {
    if (await evaluate('window.__services.runner.currentScene()?.arrow !== 0 && window.__services.runner.currentScene() !== null')) break;
    await sleep(40);
  }
  await shot('block-turn-arrow');
  const stats = await playing;
  await waitIdle(8000);
  await sleep(600);
  check(
    'the block runs A, B, C, D with an instruction card before each task',
    stats.cards.join(' | ') === 'A. Isınma | B. Flick | C. Takip | C. Takip | C. Takip | D. Geniş dönüş' && stats.edges.join(' | ') === 'A | B | C | D',
    `${stats.cards.join(' | ')} / ${stats.edges.join(' | ')}`,
  );
  check('no text stands in the middle of the stage while a target is shown', stats.trialFrames > 3000 && stats.centreTextFrames === 0, `${stats.centreTextFrames} of ${stats.trialFrames} frames`);
  check('the wide-turn task shows its direction arrow', stats.arrowFrames > 20, `${stats.arrowFrames} frames`);
  block = await blockResult();
  check(
    'the block is completed: 36 flick trials, 3 tracking rounds, 6 turns',
    block !== null && block.status === 'completed' && (block.flickTotal ?? '').startsWith('36 / 36') && block.trackRows === 4 && (block.turnText ?? '').includes('6 / 6'),
    `${block?.status} | flick ${block?.flickTotal} | ${lineOf(block?.turnText ?? '', 'Toplam')}`,
  );
  // Headless Chrome draws with a software rasterizer, so late frames are the one flag this run may carry.
  check('a block in which every shot hits is not flagged for its hit rate', block !== null && block.reasons.every((r) => r === 'late-frames'), JSON.stringify(block?.reasons));
  check('the timestamp check of the warm-up passed', (block?.text ?? '').includes('Zaman damgası denetimi\nGeçti.') || /Zaman damgası denetimi\s+Geçti\./.test(block?.text ?? ''), lineOf(block?.text ?? '', 'Ayrıklık'));
  await shot('block-result');
  check(
    'the wide-turn card asks to bring the mouse back to the middle of the pad before every trial',
    (stats.cardTexts.find((t) => t.includes('Geniş dönüş')) ?? '').includes('mousepad’in ortasına al'),
    (stats.cardTexts.find((t) => t.includes('Geniş dönüş')) ?? '').replace(/\s+/g, ' ').slice(0, 160),
  );
  check(
    'the result counts the discarded trials against the limit of 15% of the planned ones',
    block !== null && /Puanlı 42 denemeye karşı \d+/.test(block.text) && block.text.includes('sınır %15 (6 deneme)'),
    lineOf(block?.text ?? '', 'Puanlı 42'),
  );
  check('the result names the rule the movement start was found with', (block?.text ?? '').includes('kalkış tanımıyla bulundu (kural 2)'));
  check(
    'a page opened with ?test-hooks says that its blocks are test blocks',
    (await evaluate(`document.querySelector('[data-test-mode]') !== null`)) && (block?.text ?? '').includes('Bu bir test bloğu.'),
  );

  await clickButton('Blok raporunu kopyala');
  await sleep(400);
  const blockReport = JSON.parse(await evaluate('navigator.clipboard.readText()'));
  check(
    'the block report is JSON with one row per trial',
    blockReport.reportKind === 'block' && blockReport.flick.length === 36 && blockReport.tracking.length === 3 && blockReport.turns.length === 6 && blockReport.block.sensitivity === SENS && blockReport.block.shotResolution === 'event',
    `flick ${blockReport.flick?.length}, tracking ${blockReport.tracking?.length}, turns ${blockReport.turns?.length}`,
  );
  check(
    'every flick row carries reaction time, movement time and the signed error',
    blockReport.flick.every((t) => t.reactionMs >= 100 && t.movementMs > 0 && typeof t.shot.alongDeg === 'number' && t.shot.lateEvents === 0),
    JSON.stringify(blockReport.flick[0]),
  );
  check(
    'every flick row also carries the time from the target to the shot and how the launch was found',
    blockReport.block.movementStartRule === 2 &&
      blockReport.block.test === true &&
      blockReport.flick.every((t) => Math.abs(t.totalMs - (t.reactionMs + t.movementMs)) < 0.25 && t.launch !== null && t.launch.footMs <= t.launch.anchorMs),
    JSON.stringify(blockReport.flick[0]?.launch),
  );
  let stored = await storedBlocks();
  check(
    'blocks are stored with their mouse events, as 16-bit counts',
    stored.version === 3 && stored.blocks.length === 3 && stored.events.length === 3 && stored.events.every((e, i) => e.dx === 'Int16Array' && e.t > 0) && stored.blocks.some((b) => b.status === 'completed' && b.flick >= 36),
    JSON.stringify(stored),
  );
  check(
    'blocks recorded on the ?test-hooks page are marked as test blocks',
    stored.blocks.every((b) => b.test === true && b.format === 3 && b.rule === 2 && b.kind === 'practice' && b.sessionId === null),
    JSON.stringify(stored.blocks.map((b) => [b.test, b.format, b.rule])),
  );

  // "Ham bloğu dosyaya aktar": the browser's own download, into a folder of this run.
  const downloadDir = mkdtempSync(join(tmpdir(), 'sens-bulucu-indirme-'));
  let downloadsSet = false;
  for (const method of ['Browser.setDownloadBehavior', 'Page.setDownloadBehavior']) {
    try {
      await send(method, { behavior: 'allow', downloadPath: downloadDir });
      downloadsSet = true;
      break;
    } catch {
      // The other spelling of the same command.
    }
  }
  check('the download folder of this run can be set', downloadsSet);
  if (downloadsSet) {
    await clickButton('Ham bloğu dosyaya aktar');
    let exportedName = null;
    for (let i = 0; i < 100 && exportedName === null; i++) {
      await sleep(100);
      exportedName = readdirSync(downloadDir).find((name) => name.endsWith('.json')) ?? null;
    }
    await sleep(300);
    const exported = exportedName === null ? null : JSON.parse(readFileSync(join(downloadDir, exportedName), 'utf8'));
    const completed = stored.blocks.find((b) => b.status === 'completed');
    check(
      'the raw export is a local file named after the block',
      exportedName !== null && /^cs2-sens-blok-\d{8}-\d{6}-sens1\.1\.json$/.test(exportedName),
      String(exportedName),
    );
    check(
      'the raw export holds the block and every one of its mouse events',
      exported !== null &&
        exported.exportKind === 'block-raw' &&
        exported.block.id === completed?.id &&
        exported.events.count === completed?.eventCount &&
        exported.events.t.length === exported.events.count &&
        exported.events.dx.length === exported.events.count &&
        exported.events.dy.length === exported.events.count &&
        exported.events.t.every((t, i, all) => i === 0 || t >= all[i - 1] - 50) &&
        exported.block.flick.length >= 36 &&
        exported.block.flick.every((t) => t.launch !== undefined) &&
        exported.block.tracking.length === 3 &&
        exported.block.tracking.every((round) => round.samples.t.length > 100 && round.samples.aimYawDeg.length === round.samples.t.length),
      exported === null ? 'no file' : `${exported.events.count} events, ${exported.block.flick.length} flick rows, ${exported.block.tracking.map((round) => round.samples.t.length).join('/')} tracking samples`,
    );
    const exportNote = await evaluate(`document.querySelector('[data-export-note]')?.innerText ?? ''`);
    check('the page says which file was written', exportedName !== null && exportNote.includes(exportedName), exportNote);
  }

  // A search session (spec section 13): seven blocks, each at a sensitivity the stage never names.
  // A failure in here is reported and the run goes on with the checks that follow.
  let sessionBlocks = 0;
  try {
    await clickButton('Oturum');
    await sleep(600);
    let view = await sessionView();
    const s0Field = await evaluate(`document.querySelector('[data-session-s0]')?.value ?? null`);
    check(
      'the session screen offers the current sensitivity as S0 and has no result before the first session',
      s0Field === String(SENS) && view.session === null && view.verdict === null && (await evaluate(`document.querySelector('[data-test-mode]') !== null`)),
      `S0 field ${s0Field}`,
    );
    await clickButton('Oturumu başlat');
    await waitRunning();
    await shot('session-first-card');
    const sessionStats = await playWatched('{ follow: true }');
    await waitIdle(8000);
    await sleep(2500);
    const blockCards = 'A. Isınma | B. Flick | C. Takip | C. Takip | C. Takip | D. Geniş dönüş';
    check('the session runs seven blocks with a rest between them', sessionStats.cards.join(' | ') === Array(7).fill(blockCards).join(' | Mola | '), sessionStats.cards.join(' | '));
    view = await sessionView();
    stored = await storedBlocks();
    const played = stored.sessions[0] ?? null;
    const own = stored.blocks.filter((b) => b.kind === 'session').sort((a, b) => a.sessionOrder - b.sessionOrder);
    sessionBlocks = own.length;
    const round3 = (v) => Math.round(v * 1000) / 1000;
    check(
      'the session is completed: S0 first, third and last, its two neighbours second and fourth, no other value twice',
      view.session !== null &&
        view.session.status === 'completed' &&
        view.session.rows.length === 7 &&
        played !== null &&
        played.status === 'completed' &&
        played.planned.length === 7 &&
        played.planned[0] === SENS &&
        played.planned[2] === SENS &&
        played.planned[6] === SENS &&
        JSON.stringify([played.planned[1], played.planned[3]].sort((a, b) => a - b)) === JSON.stringify([round3(SENS / 1.35), round3(SENS * 1.35)]) &&
        new Set(played.planned).size === 5,
      JSON.stringify(played?.planned),
    );
    check(
      'once the session is over the result reveals the sensitivity of every block',
      view.session !== null && played !== null && view.session.rows.every((row, i) => row.order === i && row.sens === played.planned[i]),
      (view.session?.rows ?? []).map((row) => row.sens).join(' '),
    );
    const said = [...sessionStats.cardTexts, ...sessionStats.edgeShapes].join('\n');
    const hidden = played === null ? [] : played.planned.filter((v) => v !== SENS).map(String);
    check(
      'blind test: the stage names the block and never the sensitivity',
      played !== null &&
        !/sens|çarpan|cm\/360/i.test(said) &&
        hidden.every((v) => !said.includes(v)) &&
        [1, 2, 3, 4, 5, 6, 7].every((k) => said.includes(`Blok ${k} / 7`)) &&
        sessionStats.edgeShapes.length > 0 &&
        sessionStats.edgeShapes.every((shape) => shape.includes('Blok # / #')),
      sessionStats.edgeShapes.slice(0, 4).join(' | '),
    );
    check('no text stands in the middle of the stage while a target of the session is shown', sessionStats.trialFrames > 15000 && sessionStats.centreTextFrames === 0, `${sessionStats.centreTextFrames} of ${sessionStats.trialFrames} frames`);
    check(
      'every block of the session is stored under it with its own mouse events; only the first one checks the timestamps',
      played !== null &&
        own.length === 7 &&
        played.blockIds.join() === own.map((b) => b.id).join() &&
        own.every((b, i) => b.sessionId === played.id && b.sensitivity === played.planned[i] && b.status === 'completed' && b.flick >= 36 && b.test === true && b.format === 3 && b.timestampCheck === (i === 0)) &&
        stored.blocks.length === 10 &&
        stored.events.length === 10 &&
        played.test === true &&
        played.target === null,
      JSON.stringify(own.map((b) => [b.sessionOrder, b.sensitivity, b.status, b.eventCount])),
    );
    // Headless Chrome may draw late frames; a block marked for them is not scored, and then there may be too few for a curve.
    const unscored = (view.session?.rows ?? []).filter((row) => row.text.includes('puanlanmadı')).length;
    check(
      'the answer is computed from the session, with every sub-score fitted on its own',
      unscored === 0 ? ['keep', 'change', 'extend-up', 'extend-down'].includes(view.verdict) && view.subScores.length === 4 : view.verdict !== null,
      `${view.verdict}: ${view.headline} (${unscored} block(s) not scored) | ${view.subScores.join(' | ')}`,
    );
    check(
      'the session card shows the scores of every block and warns that one session can be off',
      // The heading of the second table is drawn in capitals, so the table is looked for, not its heading.
      view.session !== null && view.session.relativeRows === 7 && (await cardText('Sonuç')).includes(unscored === 0 ? 'Tek oturumun sonucu' : 'Tarayıcı testi'),
      `${view.session?.relativeRows} rows relative to the session mean | ${(view.session?.rows[0]?.text ?? '').slice(0, 120)}`,
    );
    await shot('session-result');

    await clickButton('Oturum raporunu kopyala');
    await sleep(500);
    const sessionReport = JSON.parse(await evaluate('navigator.clipboard.readText()'));
    check(
      'the session report is JSON with one row per block and the answer',
      sessionReport.reportKind === 'session' && sessionReport.sessions.length === 1 && sessionReport.sessions[0].blocks.length === 7 && sessionReport.sessions[0].plannedBlocks === 7 && sessionReport.estimate.verdict === view.verdict && sessionReport.sessions[0].blocks.every((b) => b.diagnostics !== null),
      `${sessionReport.sessions?.[0]?.blocks?.length} blocks, verdict ${sessionReport.estimate?.verdict}`,
    );
    // S0 was played three times: with all of them scored the trend of the session is fitted with its curvature.
    const trendFit = sessionReport.estimate?.fit?.sessions?.[0] ?? null;
    const s0Scored = sessionReport.sessions[0].blocks.filter((b) => b.sensitivity === SENS && b.used).length;
    check(
      'a session with three scored blocks at S0 is fitted with a curved trend around its middle block',
      s0Scored === 3 ? trendFit !== null && typeof trendFit.q === 'number' && trendFit.centre === 3 && sessionReport.estimate.fit.parameters === 5 : trendFit === null || trendFit.q === undefined,
      `${s0Scored} scored block(s) at S0 | ${JSON.stringify(trendFit)}`,
    );

    if (downloadsSet) {
      await clickButton('Oturumu dosyaya aktar');
      let sessionFile = null;
      for (let i = 0; i < 200 && sessionFile === null; i++) {
        await sleep(100);
        sessionFile = readdirSync(downloadDir).find((name) => name.startsWith('cs2-sens-oturum-') && name.endsWith('.json')) ?? null;
      }
      await sleep(1000);
      const exportedSession = sessionFile === null ? null : JSON.parse(readFileSync(join(downloadDir, sessionFile), 'utf8'));
      check(
        'the session export is one local file with the seven blocks and every one of their mouse events',
        sessionFile !== null &&
          /^cs2-sens-oturum-\d{8}-\d{6}-sens1\.1\.json$/.test(sessionFile) &&
          exportedSession.exportKind === 'session-raw' &&
          exportedSession.session.id === played?.id &&
          exportedSession.blocks.length === 7 &&
          exportedSession.blocks.every((part, i) => part.block.id === own[i].id && part.events.count === own[i].eventCount && part.events.t.length === part.events.count && part.block.tracking.length === 3),
        sessionFile === null ? 'no file' : `${sessionFile}: ${exportedSession.blocks.map((part) => part.events.count).join(' / ')} events`,
      );
      const sessionNote = await evaluate(`document.querySelector('[data-session-export-note]')?.innerText ?? ''`);
      check('the page says which session file was written', sessionFile !== null && sessionNote.includes(sessionFile), sessionNote);
    }

    // The number of a block opens that block's own result card.
    await clickButton('2', 'Oturum ·');
    await sleep(700);
    block = await blockResult();
    check(
      'a block of the session can be opened: its own result card, at its own sensitivity',
      block !== null && block.status === 'completed' && (block.flickTotal ?? '').startsWith('36 / 36') && played !== null && (await cardText('Blok sonucu')).includes(`sens ${played.planned[1]}`),
      `${block?.status} | flick ${block?.flickTotal}`,
    );

    // A second session, left in the flick task of its second block: what was played is kept.
    await clickButton('Oturumu başlat');
    await waitRunning();
    const cutStats = await playWatched(`{ follow: true, until: 'B · Flick · Blok 2 / 7 · 5' }`, { totalMs: 10 * 60000 });
    await evaluate('document.exitPointerLock()');
    await waitIdle(8000);
    await sleep(2500);
    view = await sessionView();
    stored = await storedBlocks();
    const cut = stored.sessions[1] ?? null;
    const cutBlocks = cut === null ? [] : stored.blocks.filter((b) => b.sessionId === cut.id).sort((a, b) => a.sessionOrder - b.sessionOrder);
    sessionBlocks += cutBlocks.length;
    check(
      'a session that is left keeps its finished block and the unfinished one as far as it got',
      cutStats.stoppedAt !== null &&
        cut !== null &&
        cut.status === 'aborted' &&
        cut.planned.length === 4 &&
        cut.planned[0] === SENS &&
        cut.planned[2] === SENS &&
        cut.blockIds.length === 2 &&
        cutBlocks.map((b) => b.status).join() === 'completed,aborted' &&
        view.message.includes('Oturum yarıda kesildi') &&
        view.message.includes('2 blok saklandı'),
      `${cut?.status} ${JSON.stringify(cut?.planned)} | ${view.message}`,
    );
    check(
      'the session that was left is shown with its unfinished block marked as not scored, and both sessions are listed',
      view.session !== null && view.session.id === cut?.id && view.session.status === 'aborted' && view.session.rows.length === 2 && view.session.rows[1].text.includes('puanlanmadı') && view.listed.length === 2,
      `${view.session?.rows.map((row) => row.text.slice(-40)).join(' | ')} / ${view.listed.join(' | ')}`,
    );
    // The second session is planned around the estimate of the first, when the first gave one.
    check(
      'a later session is planned around the estimate so far',
      cut !== null && (cut.target === null ? unscored > 0 || view.verdict === 'insufficient' : typeof cut.target === 'number' && cut.target > 0),
      `T = ${cut?.target}`,
    );
    await shot('session-aborted');
  } catch (error) {
    check('session flow completed', false, error instanceof Error ? error.message : String(error));
    await shot('session-failure').catch(() => undefined);
    // Whatever state the session was left in, the checks that follow need an idle stage.
    await evaluate('document.exitPointerLock()').catch(() => undefined);
    await sleep(1500);
    stored = await storedBlocks();
    sessionBlocks = stored.blocks.filter((b) => b.kind === 'session').length;
  }
  // The result, history and verification screens (spec section 14), with the two sessions just played.
  // As above: a failure in here is reported and the run goes on.
  try {
    const answerOnSession = (await sessionView()).verdict;
    await clickSelector('[data-tab="result"]');
    await waitPage('the result screen', `document.querySelector('[data-result-screen] [data-result-verdict]') !== null`);
    await sleep(600);
    let result = await resultView();
    const curved = ['keep', 'change', 'extend-up', 'extend-down'].includes(result.verdict);
    check('the result screen gives the answer of the session screen', result.verdict !== null && result.verdict === answerOnSession, `${result.verdict}: ${result.headline}`);
    check(
      'the result screen draws the blocks of the fitted session, the curve with its band and both markers',
      curved ? result.main !== null && result.main.points === 7 && result.main.lines === 1 && result.main.bands === 1 && result.main.markers.join() === 'current,target' && result.main.width > 400 : result.main === null,
      JSON.stringify(result.main),
    );
    check(
      'the legend of the graph is drawn in the colours of the marks it names',
      curved
        ? result.legend !== null && Object.values(result.legend).every(([key, mark]) => typeof key === 'string' && key.startsWith('rgb') && key === mark)
        : result.legend === null,
      JSON.stringify(result.legend),
    );
    check(
      'every sub-score has its own graph, and the table lists the four readings and the composite',
      curved
        ? result.subCharts.map((c) => c.name).join() === 'flick,tracking,turn' && result.subCharts.every((c) => c.points === 7 && c.lines === 1 && c.title.includes('ağırlık')) && result.subRows === 5
        : result.subCharts.length === 0,
      JSON.stringify(result.subCharts),
    );
    // λ (spec section 13 and 14): the answer says the intervals were checked against the residuals of the curve, and the table gives each λ.
    const lambda = /Aralıklar eğrinin artıklarına göre (genişletildi|denetlendi) \(λ = (\d\.\d\d)\)/.exec(result.answerText);
    check(
      'the result says the intervals were widened by the residuals of the curve, with λ, and the sub-score table gives every λ',
      curved
        ? lambda !== null &&
            Number(lambda[2]) >= 1 &&
            (lambda[1] === 'genişletildi' || lambda[2] === '1.00') &&
            result.inflation.length === 5 &&
            result.inflation.every((value) => value === '—' || (/^\d\.\d\d$/.test(value) && Number(value) >= 1)) &&
            result.inflation[4] === lambda[2]
        : result.inflation.length === 0,
      `${lambda?.[0] ?? 'no λ sentence'} | ${result.inflation.join(' ')}`,
    );
    // One block out at a time (spec section 14): every block of the fit taken out in turn, each session with the trend
    // terms of the full fit; the answer says where the peak and the gain stay.
    const influence =
      /Tek blok çıkarılınca \(her blok sırayla çıkarılıp eğri yeniden uydurulur, oturumların eğilim terimleri tam uydurmadaki gibi kalır; (\d+) kez(?:; \d+ uydurmada bu tasarım kurulamadığı için eğilim kuralı yeniden uygulandı)?\): (?:tepe|en iyi uç|tepe ya da en iyi uç) (\d[\d.]*)–(\d[\d.]*)[^,]*, kazanç [+−]%\d+\.\d … [+−]%\d+\.\d\. En çok etkileyen blok: oturum \d+, blok \d+ \(sens \d[\d.]*\)/.exec(
        result.answerText,
      );
    check(
      'the result says how far the peak and the gain move when one block is taken out',
      curved ? influence !== null && Number(influence[1]) === result.main?.points && Number(influence[2]) <= Number(influence[3]) : influence === null,
      influence?.[0] ?? 'no line of one block out',
    );
    check(
      'the console command is offered only with a recommendation',
      result.verdict === 'change'
        ? result.hero === 'change' && result.commands.length === 1 && /^sensitivity \d/.test(result.commands[0])
        : result.commands.length === 0 && result.hero === (result.verdict === 'keep' ? 'keep' : null),
      `hero ${result.hero} | ${result.commands.join(' | ')}`,
    );
    check(
      'the sensitivities are given with eDPI, cm/360 and their equals at 400, 800 and 1600 DPI',
      curved
        ? result.equivalents.length >= 2 && result.equivalents[0].startsWith(`Mevcut sens ${SENS} ${Math.round(DPI * SENS)} 23.6 `) && result.equivalents[0].endsWith(` ${SENS * 4} ${SENS * 2} ${SENS}`)
        : result.equivalents.length === 0,
      result.equivalents.join(' | '),
    );
    check('every block of both sessions is in the block table', result.blockRows === sessionBlocks, `${result.blockRows} rows for ${sessionBlocks} blocks`);
    if (curved) {
      const at = await evaluate(`(() => {
        const point = document.querySelector('[data-chart="main"] [data-chart-point]');
        point.scrollIntoView({ block: 'center' });
        const r = point.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await sleep(300);
      const tip = await evaluate(`[...document.querySelectorAll('[data-chart="main"] .chart-tip-strong, [data-chart="main"] .chart-tip-text')].map((t) => t.textContent).join(' | ')`);
      check('hovering a block of the graph names it and gives its value', /^Oturum 1 · blok \d · sens [\d.]+ \| mevcut sens’e göre \d\.\d{3}$/.test(tip), tip);
      await shot('result-graph');
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
      await evaluate(`document.querySelector('[data-subscore-charts]').scrollIntoView({ block: 'center' })`);
      await sleep(200);
      await shot('result-subscores');
    }

    // Weights of the composite: stored in the profile, and the result follows them.
    await typeSelector('[data-weight="flick"]', '0.5');
    await typeSelector('[data-weight="tracking"]', '0.3');
    await typeSelector('[data-weight="turn"]', '0.2');
    await sleep(300);
    const previewed = (await resultView()).preview;
    await clickSelector('[data-weights-save]');
    await waitPage('the weights to be saved', `document.querySelector('[data-weights-note]') !== null`);
    await sleep(800);
    result = await resultView();
    stored = await storedBlocks();
    check(
      'weights typed on the result screen are stored in the profile and the result is computed again with them',
      JSON.stringify(stored.profiles[0]?.weights) === JSON.stringify({ flick: 0.5, tracking: 0.3, turn: 0.2 }) &&
        result.weightNote.includes('Kaydedildi') &&
        previewed.includes('Paylar: flick %50.0, takip %30.0, geniş dönüş %20.0.') &&
        (!curved || result.subCharts[0].title.includes('ağırlık 0.50')),
      `${JSON.stringify(stored.profiles[0]?.weights)} | ${previewed.slice(0, 160)}`,
    );
    await clickSelector('[data-weights-reset]');
    await sleep(1000);
    result = await resultView();
    stored = await storedBlocks();
    check(
      'the default weights can be put back',
      stored.profiles[0]?.weights === null && result.weights.join() === '0.7,0.2,0.1' && result.verdict === answerOnSession,
      `${JSON.stringify(stored.profiles[0]?.weights)} | ${result.weights.join()} | ${result.verdict}`,
    );

    // History: both sessions, and the estimate as it stood after each.
    await clickSelector('[data-tab="history"]');
    await waitPage('the history screen', `document.querySelectorAll('[data-history-row]').length > 0`);
    await sleep(500);
    let history = await historyView();
    const [firstId, secondId] = stored.sessions.map((s) => s.id);
    const ownOf = (id) => stored.blocks.filter((b) => b.sessionId === id).sort((a, b) => a.sessionOrder - b.sessionOrder);
    const cutCount = ownOf(secondId).length;
    check(
      'the history lists both sessions with their blocks and the estimate after each',
      history.rows.length === 2 &&
        history.rows[0].id === firstId &&
        history.rows[1].id === secondId &&
        history.rows.every((row) => row.included) &&
        /\d \/ 7/.test(history.rows[0].text) &&
        /[01] \/ 2/.test(history.rows[1].text) &&
        history.rows[1].text.includes('eğriye girmiyor') &&
        history.progress.length === 2 &&
        history.progress[0].verdict === answerOnSession &&
        history.chart === curved,
      history.rows.map((row) => row.text.slice(0, 110)).join(' | '),
    );
    await shot('history');

    // Leaving a session out keeps it stored; the result is computed without it.
    await clickSelector(`[data-history-row="${firstId}"] [data-history-exclude]`);
    await waitPage('the session to be left out', `document.querySelector('[data-history-row="${firstId}"]')?.dataset.historyIncluded === 'false'`);
    history = await historyView();
    stored = await storedBlocks();
    await clickSelector('[data-tab="result"]');
    await waitPage('the result screen', `document.querySelector('[data-result-screen] [data-result-verdict]') !== null`);
    await sleep(500);
    result = await resultView();
    // The session screen opens on the newest session; the one left out is the first.
    await clickButton('Oturum');
    await sleep(900);
    const bannerOnNewest = await evaluate(`document.querySelector('[data-session-excluded]') !== null`);
    await selectOption('Gösterilen oturum', firstId);
    await sleep(500);
    const sessionBanner = !bannerOnNewest && (await evaluate(`document.querySelector('[data-session-excluded]') !== null`));
    check(
      'a session left out of the calculation stays stored and no longer enters the result',
      stored.sessions[0].excluded === true &&
        stored.blocks.length === 3 + sessionBlocks &&
        history.note.includes('hesaptan çıkarıldı') &&
        history.progress.length === 1 &&
        result.verdict === 'insufficient' &&
        result.excluded &&
        result.main === null &&
        result.blockRows === sessionBlocks &&
        sessionBanner,
      `${history.note} | result ${result.verdict} | ${stored.blocks.length} blocks | banner ${sessionBanner}`,
    );
    await clickSelector('[data-tab="history"]');
    await waitPage('the history screen', `document.querySelectorAll('[data-history-row]').length > 0`);
    await clickSelector(`[data-history-row="${firstId}"] [data-history-exclude]`);
    await waitPage('the session to be taken back in', `document.querySelector('[data-history-row="${firstId}"]')?.dataset.historyIncluded === 'true'`);
    await sleep(300);
    history = await historyView();
    stored = await storedBlocks();
    check(
      'the session can be taken back in',
      stored.sessions[0].excluded === false && history.progress.length === 2 && history.progress[0].verdict === answerOnSession && history.note.includes('yeniden hesaba katıldı'),
      history.note,
    );

    if (downloadsSet) {
      // Every session into one file; then one of them is deleted and read back from that file.
      await clickSelector('[data-history-export-all]');
      let allFile = null;
      for (let i = 0; i < 300 && allFile === null; i++) {
        await sleep(100);
        allFile = readdirSync(downloadDir).find((name) => name.startsWith('cs2-sens-oturumlar-') && name.endsWith('.json')) ?? null;
      }
      await sleep(1500);
      const all = allFile === null ? null : JSON.parse(readFileSync(join(downloadDir, allFile), 'utf8'));
      check(
        'all sessions are exported into one local file with their blocks and every mouse event',
        all !== null &&
          /^cs2-sens-oturumlar-\d{8}-\d{6}-2\.json$/.test(allFile) &&
          all.exportKind === 'sessions-raw' &&
          all.sessions.map((part) => part.session.id).join() === [firstId, secondId].join() &&
          all.sessions.every((part) => {
            const own = ownOf(part.session.id);
            return part.blocks.length === own.length && part.blocks.every((b, i) => b.block.id === own[i].id && b.events.count === own[i].eventCount && b.events.t.length === b.events.count && b.events.dx.length === b.events.count);
          }),
        allFile === null ? 'no file' : `${allFile}: ${all.sessions.map((part) => part.blocks.length).join(' + ')} blocks | ${(await historyView()).note}`,
      );

      const dialogsBefore = dialogs.length;
      await clickSelector(`[data-history-row="${secondId}"] [data-history-delete]`);
      await waitPage('the session to be deleted', `document.querySelector('[data-history-row="${secondId}"]') === null`);
      await sleep(300);
      stored = await storedBlocks();
      check(
        'deleting a session asks first, and removes it with its blocks and their mouse events and nothing else',
        dialogs.length === dialogsBefore + 1 &&
          dialogs[dialogsBefore].includes('silinsin mi') &&
          dialogs[dialogsBefore].includes(`${cutCount} bloğu`) &&
          stored.sessions.length === 1 &&
          stored.sessions[0].id === firstId &&
          stored.blocks.length === 3 + sessionBlocks - cutCount &&
          stored.events.length === 3 + sessionBlocks - cutCount &&
          stored.blocks.every((b) => b.sessionId !== secondId),
        `${stored.sessions.length} session(s), ${stored.blocks.length} blocks, ${stored.events.length} event records | ${dialogs[dialogsBefore] ?? 'no dialog'}`,
      );

      const fileInput = await send('Runtime.evaluate', { expression: `document.querySelector('[data-history-import]')` });
      await send('DOM.setFileInputFiles', { files: [join(downloadDir, allFile)], objectId: fileInput.result.objectId });
      await waitPage('the import to finish', `document.querySelector('[data-history-imported]') !== null`, 60000);
      await sleep(1000);
      history = await historyView();
      stored = await storedBlocks();
      const back = stored.sessions.find((s) => s.id === secondId) ?? null;
      check(
        'importing the file takes the deleted session back in with its blocks and refuses the one that is still stored',
        history.imported.length === 2 &&
          history.imported.some((line) => line.includes('içe aktarılmadı (zaten bu profilde kayıtlı)')) &&
          history.imported.some((line) => line.includes(`içe aktarıldı (${cutCount} blok)`)) &&
          stored.sessions.length === 2 &&
          back !== null &&
          back.imported === true &&
          back.status === 'aborted' &&
          back.profileId === stored.sessions[0].profileId &&
          stored.blocks.length === 3 + sessionBlocks &&
          stored.events.length === 3 + sessionBlocks &&
          ownOf(secondId).length === cutCount &&
          history.rows.length === 2 &&
          history.rows[1].text.includes('içe aktarıldı'),
        `${history.note} | ${history.imported.join(' | ')}`,
      );
      await shot('history-imported');
    }

    // CS2 verification log: a plan A-B-B-A and what was typed in from the scoreboard.
    await clickSelector('[data-tab="verify"]');
    await waitPage('the verification screen', `document.querySelector('[data-verify-screen]') !== null`);
    await sleep(800);
    const offered = await evaluate(`({ a: document.querySelector('[data-verify-a]').value, b: document.querySelector('[data-verify-b]').value, why: document.querySelector('[data-verify-proposal]').innerText })`);
    check('the verification form offers the current sensitivity as A', offered.a === String(SENS), JSON.stringify(offered));
    await typeSelector('[data-verify-b]', '0.9');
    await sleep(200);
    await clickSelector('[data-verify-start]');
    await waitPage('the verification record', `document.querySelector('[data-verify-run]') !== null`);
    const plan = await evaluate(`[...document.querySelectorAll('[data-verify-run] [data-verify-match] code')].map((c) => c.textContent)`);
    check(
      'a verification is planned as A-B-B-A with the console command of every match',
      plan.join(' | ') === `sensitivity ${SENS} | sensitivity 0.9 | sensitivity 0.9 | sensitivity ${SENS}`,
      plan.join(' | '),
    );
    const scoreboard = [
      [20, 20, 40],
      [22, 19, 50],
      [22, 19, 50],
      [20, 20, 60],
    ];
    for (let i = 0; i < scoreboard.length; i++) {
      await typeSelector('[data-verify-kills]', String(scoreboard[i][0]), i);
      await typeSelector('[data-verify-deaths]', String(scoreboard[i][1]), i);
      await typeSelector('[data-verify-hs]', String(scoreboard[i][2]), i);
    }
    await sleep(300);
    const typedIn = await evaluate(`({ kd: document.querySelector('[data-verify-kd]').innerText.replace(/\\s+/g, ' ').trim(), conclusion: document.querySelector('[data-verify-conclusion]').innerText })`);
    check(
      'the entered matches are put side by side with the interval of the difference',
      typedIn.kd.startsWith('K/D 1.00 1.16 +%15.8 (') && typedIn.conclusion.includes('aralığı sıfırı içeriyor'),
      `${typedIn.kd} | ${typedIn.conclusion}`,
    );
    await typeSelector('[data-verify-kills]', '2x', 0);
    await sleep(200);
    check('a count that cannot be read is reported and cannot be saved', await evaluate(`document.querySelector('[data-verify-invalid]') !== null && document.querySelector('[data-verify-save]').disabled`));
    await typeSelector('[data-verify-kills]', '20', 0);
    await sleep(200);
    await clickSelector('[data-verify-save]');
    await waitPage('the verification to be saved', `document.querySelector('[data-verify-status]') !== null`);
    stored = await storedBlocks();
    const kept = stored.profiles[0]?.verifications[0] ?? null;
    check(
      'the verification log is stored in the profile',
      kept !== null && kept.sensA === SENS && kept.sensB === 0.9 && kept.matches.map((m) => `${m.kills}/${m.deaths}/${m.hsPercent}`).join(' ') === '20/20/40 22/19/50 22/19/50 20/20/60',
      JSON.stringify(kept),
    );
    await shot('verify');
  } catch (error) {
    check('result, history and verification flow completed', false, error instanceof Error ? error.message : String(error));
    await shot('screens-failure').catch(() => undefined);
  }
  stored = await storedBlocks();
  sessionBlocks = stored.blocks.filter((b) => b.kind === 'session').length;
  const storedTotal = 3 + sessionBlocks;
  rmSync(downloadDir, { recursive: true, force: true });
  await clickButton('Kalibrasyon');
  await sleep(300);

  // Step 4 (optional): DPI between two stops.
  await clickButton('Başlat', '4.');
  await sleep(200);
  check('the DPI test asks for the distance first', (await cardText('4.')).includes('Önce iki dayama arasındaki yolu gir'));
  await typeInto('İki dayama arasında', String(STOP_CM));

  // Strokes that do not repeat, like the first real calibration: 1712 → 1481 DPI at a mean near 1600.
  await clickButton('Başlat', '4.');
  await waitRunning();
  for (const [i, factor] of [1.07, 1.06, 0.979, 0.974, 0.926].entries()) {
    await sim(`stroke(${(i % 2 === 0 ? -1 : 1) * Math.round(STROKE_COUNTS * factor)}, 400, 60)`);
  }
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  check(
    'DPI test: strokes that do not repeat give no DPI, even when their mean is right',
    states['dpi'] === 'inconclusive' && states['dpi-repeatability'] === 'warn' && (await requiredReady()) === 'yes',
    lineOf(await cardText('4.'), 'Gerçek DPI:'),
  );
  await shot('dpi-inconclusive');

  await clickButton('Yeniden ölç', '4.');
  await waitRunning();
  for (let i = 0; i < 5; i++) {
    const direction = i % 2 === 0 ? 1 : -1;
    await sim(`stroke(${direction * STROKE_COUNTS}, ${direction * -300}, 150)`);
    if (i === 1) await shot('dpi-running');
  }
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  const dpiCard = await cardText('4.');
  const measured = Number(/Ortalama ([\d.]+) DPI/.exec(dpiCard)?.[1]);
  check('DPI test: five strokes give 1600 DPI', Math.abs(measured - 1600.2) < 0.15, `measured ${measured}`);
  check('DPI test: verdict, repeatability and rotation pass', states['dpi'] === 'pass' && states['dpi-repeatability'] === 'pass' && states['mouse-rotation'] === 'pass', lineOf(dpiCard, 'Gerçek DPI:'));
  check('DPI test: shows the rotation of the mouse', dpiCard.includes('0.91°'));
  await shot('dpi-result');

  // Step 5 (optional, informal): 360° check with the sensitivity derived from the strokes.
  const sens360 = Number(/gereken sens: ([\d.]+)/.exec(await cardText('5.'))?.[1]);
  check('360° check: sensitivity is derived from the strokes', sens360 === 0.8659, `sens360 ${sens360}`);
  await clickButton('Uygulamada dene', '5.');
  await waitRunning();
  for (let i = 0; i < 3; i++) {
    await sim(`stroke(${(i % 2 === 0 ? 1 : -1) * STROKE_COUNTS}, 0, 150)`);
    if (i === 0) await shot('turn-after-first-stroke');
  }
  await waitIdle(4000);
  await sleep(300);
  states = await checkStates();
  const turnCard = await cardText('5.');
  check(
    '360° check: a turn that lands on the marker is reported as informal, not as a pass',
    states['turn-app'] === 'inconclusive' && turnCard.includes('Gayriresmî') && turnCard.includes('360.0°, 360.0°, 360.0°'),
    lineOf(turnCard, 'Kalan açılar'),
  );
  check('360° check: shows the CS2 command with four decimals', turnCard.includes('sensitivity 0.8659'));
  check('360° check: reminds to restore the own sensitivity', turnCard.includes('sensitivity 1.1'));
  await selectOption('CS2’de nişangâh', 'yes');
  await typeInto('Tahmini sapma', '4');
  await clickButton('CS2 sonucunu kaydet', '5.');
  await sleep(300);
  check('360° check: the CS2 result is recorded by hand, as informal', (await checkStates())['turn-cs2'] === 'inconclusive');

  // A stroke that is 10% short shows as a warning.
  await clickButton('Yeniden dene', '5.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${Math.round(STROKE_COUNTS * 0.9)}, 0, 120)`);
  await waitIdle(4000);
  await sleep(300);
  check('360° check: a turn that is 36° short warns', (await checkStates())['turn-app'] === 'warn', lineOf(await cardText('5.'), 'Kalan açılar'));
  await clickButton('Yeniden dene', '5.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${STROKE_COUNTS}, 0, 120)`);
  await waitIdle(4000);
  await sleep(300);
  await shot('turn-result');

  // Step 6 (optional): acceleration. Same counts slow and fast pass; 5% more counts when fast warn.
  await clickButton('Başlat', '6.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${(i % 2 === 0 ? 1 : -1) * STROKE_COUNTS}, 0, 400)`);
  for (let i = 0; i < 3; i++) await sim(`stroke(${(i % 2 === 0 ? -1 : 1) * STROKE_COUNTS}, 0, 60)`);
  await waitIdle(4000);
  await sleep(300);
  check('acceleration check: equal counts pass', (await checkStates())['acceleration'] === 'pass', lineOf(await cardText('6.'), 'İvme kontrolü:'));
  await clickButton('Yeniden ölç', '6.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${STROKE_COUNTS}, 0, 400)`);
  for (let i = 0; i < 3; i++) await sim(`stroke(${Math.round(STROKE_COUNTS * 1.05)}, 0, 60)`);
  await waitIdle(4000);
  await sleep(300);
  check('acceleration check: 5% more counts when fast warn', (await checkStates())['acceleration'] === 'warn', lineOf(await cardText('6.'), 'İvme kontrolü:'));

  // Fast strokes that scatter, like the first real calibration: the means are close by coincidence.
  await clickButton('Yeniden ölç', '6.');
  await waitRunning();
  for (let i = 0; i < 3; i++) await sim(`stroke(${STROKE_COUNTS}, 0, 400)`);
  for (const factor of [0.86, 0.925, 1.29]) await sim(`stroke(${Math.round(STROKE_COUNTS * factor)}, 0, 60)`);
  await waitIdle(4000);
  await sleep(300);
  check(
    'acceleration check: strokes that scatter inside one speed give "inconclusive", not a pass',
    (await checkStates())['acceleration'] === 'inconclusive',
    lineOf(await cardText('6.'), 'İvme kontrolü:'),
  );
  await shot('calibration-done');

  // Report.
  await clickButton('Raporu kopyala');
  await sleep(400);
  const report = JSON.parse(await evaluate('navigator.clipboard.readText()'));
  check('report is JSON with every section', ['environment', 'profile', 'checks', 'calibration', 'thresholds'].every((k) => k in report));
  check('report holds all five measurements', ['motion', 'dpi', 'turn', 'accel', 'clickOrder'].every((k) => report.calibration[k] !== null));
  check('report names the graphics card and isolation', typeof report.environment.gpu?.renderer === 'string' && report.environment.crossOriginIsolated === true);
  check(
    'report separates required from optional and calls no stop-to-stop result a pass that is not one',
    report.required.ready === true &&
      report.checks.filter((c) => c.required).length === 8 &&
      report.checks.find((c) => c.id === 'turn-app').state === 'inconclusive' &&
      report.checks.find((c) => c.id === 'acceleration').state === 'inconclusive',
    JSON.stringify(report.required),
  );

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
  check('profile and calibration survive a reload', states['dpi'] === 'pass' && states['turn-app'] === 'inconclusive' && states['turn-cs2'] === 'inconclusive' && states['click-order'] === 'pass' && states['timestamps'] === 'pass', JSON.stringify(states));
  await clickButton('Deneme bloğu');
  await sleep(500);
  block = await blockResult();
  const listed = await evaluate(`[...document.querySelectorAll('.card select option')].map((o) => o.textContent)`);
  check(
    'practice blocks survive a reload: the newest is shown and the earlier ones are listed; the blocks of a session are not among them',
    block !== null && block.status === 'completed' && (block.flickTotal ?? '').startsWith('36 / 36') && listed.length === 3,
    listed.join(' | '),
  );
  check('test blocks are labelled in the list', listed.every((text) => text.includes('· test')), listed.join(' | '));
  await clickButton('Oturum');
  await sleep(1500);
  const reloaded = await sessionView();
  check(
    'sessions survive a reload: the last one is shown, both are listed and labelled as test sessions',
    reloaded.session !== null && reloaded.session.status === 'aborted' && reloaded.listed.length === 2 && reloaded.listed.every((text) => text.includes('· test')),
    reloaded.listed.join(' | '),
  );
  await clickSelector('[data-tab="verify"]');
  await sleep(800);
  const keptRun = await evaluate(`[...document.querySelectorAll('[data-verify-run] [data-verify-kills]')].map((input) => input.value).join()`);
  check('the verification log survives a reload', keptRun === '20,22,22,20', keptRun);

  // The same profile on a normally opened page: the blocks a script played are not among its results.
  await send('Page.navigate', { url });
  await sleep(2000);
  await clickButton('Deneme bloğu');
  await sleep(500);
  const normalPage = await evaluate(`({
    result: document.querySelector('[data-block-result]') !== null,
    listed: document.querySelectorAll('.card select option').length,
    banner: document.querySelector('[data-test-mode]') !== null,
    hooks: '__services' in window,
  })`);
  check(
    'on a normally opened page the test blocks are not shown and the test hooks are absent',
    !normalPage.result && normalPage.listed === 0 && !normalPage.banner && !normalPage.hooks,
    JSON.stringify(normalPage),
  );
  await clickButton('Oturum');
  await sleep(800);
  const normalSession = await sessionView();
  check(
    'on a normally opened page the test sessions are not shown and enter no answer',
    normalSession.session === null && normalSession.verdict === null && normalSession.listed.length === 0,
    JSON.stringify({ session: normalSession.session?.id ?? null, verdict: normalSession.verdict, listed: normalSession.listed.length }),
  );
  await clickSelector('[data-tab="history"]');
  await sleep(800);
  const normalHistory = await historyView();
  await clickSelector('[data-tab="result"]');
  await sleep(800);
  const normalResult = await resultView();
  check(
    'on a normally opened page the test sessions are in neither the history nor the result',
    normalHistory !== null && normalHistory.empty && normalHistory.rows.length === 0 && normalResult !== null && normalResult.verdict === null && normalResult.empty !== null && normalResult.blockRows === 0,
    JSON.stringify({ history: normalHistory?.rows.length ?? null, result: normalResult?.verdict ?? null, empty: normalResult?.empty ?? null }),
  );
  stored = await storedBlocks();
  check('the test blocks themselves stay stored', stored.blocks.length === storedTotal && stored.events.length === storedTotal, `${stored.blocks.length} of ${storedTotal}`);
  await send('Page.navigate', { url: pageUrl });
  await sleep(2000);
  await clickButton('Kalibrasyon');
  await sleep(400);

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

  // A new DPI opens a new profile; the sensitivity that keeps the hand speed is offered and can be changed.
  await clickButton('Kurulum');
  await sleep(300);
  check('cm/360 is computed from the declared DPI and says so', (await cardText('Bu ayarların karşılığı')).includes('beyan edilen DPI’a göre: 1600'));
  await typeInto('Mouse DPI', '800');
  await sleep(200);
  check(
    'a new DPI offers the equivalent sensitivity: old sens × old DPI ÷ new DPI',
    (await fieldValue('Mevcut CS2 sens')) === '2.2' && (await cardText('CS2 ayarları')).includes('1.1 × 1600 ÷ 800 = 2.2') && (await evaluate('document.body.innerText')).includes('yeni bir profil açılacak'),
    `sens field ${await fieldValue('Mevcut CS2 sens')}`,
  );
  await typeInto('Mouse DPI', '1600');
  await sleep(200);
  check('back at the old DPI the old sensitivity returns', (await fieldValue('Mevcut CS2 sens')) === '1.1');
  await typeInto('Mevcut CS2 sens', '1.3');
  await typeInto('Mouse DPI', '800');
  await sleep(200);
  check('a sensitivity typed by hand is not overwritten', (await fieldValue('Mevcut CS2 sens')) === '1.3');
  await typeInto('Mouse DPI', '1600');
  await typeInto('Mevcut CS2 sens', '1.1');
  await sleep(200);

  // A hardware change opens a new profile and leaves the old one alone.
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

  // The new profile has no blocks; the old one keeps its own. Deleting a profile takes its blocks along, and only its own.
  await clickButton('Deneme bloğu');
  await sleep(400);
  check('a new profile starts without blocks and with the practice block locked', (await blockResult()) === null && (await evaluate(`document.querySelector('[data-practice-blocked]') !== null`)));
  stored = await storedBlocks();
  check('the blocks of the old profile are still stored', stored.blocks.length === storedTotal && new Set(stored.blocks.map((b) => b.profileId)).size === 1);
  const dialogsAtDelete = dialogs.length;
  await clickButton('Profili sil');
  await sleep(500);
  stored = await storedBlocks();
  const sessionsBefore = stored.sessions.length;
  check(
    'deleting the new profile leaves the old profile with its blocks and sessions',
    dialogs.length === dialogsAtDelete + 1 && stored.blocks.length === storedTotal && stored.events.length === storedTotal && stored.sessions.every((s) => s.profileId === stored.blocks[0]?.profileId),
    dialogs.slice(dialogsAtDelete).join(' | '),
  );
  await clickButton('Profili sil');
  await sleep(500);
  stored = await storedBlocks();
  check(
    'deleting a profile removes its sessions, its blocks and their mouse events',
    dialogs.length === dialogsAtDelete + 2 &&
      dialogs[dialogsAtDelete + 1].includes('oturumlar') &&
      dialogs[dialogsAtDelete + 1].includes('bloklar') &&
      dialogs[dialogsAtDelete + 1].includes('doğrulama günlüğü') &&
      stored.blocks.length === 0 && stored.events.length === 0 && stored.sessions.length === 0,
    `${sessionsBefore} session(s) before; after: ${JSON.stringify(stored)}`,
  );
  check('with no profile left the setup screen is shown', (await evaluate('document.body.innerText')).includes('Profili oluştur'));
  await createProfile();

  // Free look.
  await clickButton('Serbest bakış');
  await sleep(300);
  await clickButton('Başlat');
  await waitRunning();
  const turns = 16400; // at sens 1.1 and m_yaw 0.022 this is 396.88°
  await evaluate(`(async () => { for (let i = 0; i < 100; i++) { await new Promise(requestAnimationFrame); window.__sim.emit(${turns / 100}, 0); } })()`);
  await sleep(300);
  const look = await stageState();
  const yaw = Number(/toplam ([\d.]+)°/.exec(look.hud)?.[1]);
  check('free look turns by counts × sens × m_yaw', Math.abs(yaw - turns * 1.1 * 0.022) < 0.2, `yaw ${yaw}`);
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
