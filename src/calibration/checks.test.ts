import { describe, expect, it } from 'vitest';
import storedReport from '../../faz2/kalibrasyon-2026-12-09.json';
import type { EnvironmentInfo } from '../app/environment';
import { isIntegratedIntelGpu, isSoftwareGpu } from '../app/environment';
import { summarizeAccel, summarizeDpi, summarizeTurns, type Stroke } from '../core/calibration';
import { summarizeClickOrder } from '../core/clickOrder';
import { frameStats } from '../core/frames';
import { TimestampCheck } from '../core/timestamps';
import { applySettings, defaultSettings } from '../storage/profiles';
import { evaluateChecks, REQUIRED_CHECK_IDS, requiredStatus, type CheckState } from './checks';
import { buildReport } from './report';
import { emptyCalibration, type CalibrationRecord, type MotionResult } from './types';

const env = (over: Partial<EnvironmentInfo> = {}): EnvironmentInfo => ({
  userAgent: 'test',
  language: 'tr',
  crossOriginIsolated: true,
  devicePixelRatio: 1,
  screen: { width: 1920, height: 1080, isExtended: false },
  clockStepMs: 0.005,
  gpu: { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU Direct3D11)' },
  hardwareConcurrency: 20,
  ...over,
});

function motion(over: Partial<MotionResult> = {}): MotionResult {
  const check = new TimestampCheck();
  for (let i = 0; i < 1900; i++) check.addMove(i * 4.17, i * 4.17 + 0.7, [i * 4.17 - 3, i * 4.17 - 2, i * 4.17 - 1, i * 4.17]);
  return {
    measuredAt: '2026-12-09T12:00:00.000Z',
    durationMs: 8000,
    rawLock: true,
    mainEvents: 1900,
    subEvents: 7600,
    mainEventsPerSec: 237.5,
    reportRateHz: 1000,
    medianSubIntervalMs: 1,
    subSumMismatches: 0,
    eventsWithoutSubs: 0,
    jumps: 0,
    nonIntegerEvents: 0,
    timestampGridMs: 0.005,
    clockStepMs: 0.005,
    crossOriginIsolated: true,
    timestamps: check.evaluate(4.17),
    frames: frameStats(Array.from({ length: 1900 }, () => 4.17)),
    ...over,
  };
}

const strokes = (counts: number[]): Stroke[] => counts.map((dx) => ({ dx, dy: 0, durationMs: 900 }));

const CLICK_LOG = { timestamps: Array.from({ length: 400 }, (_, i) => i), counts: Array.from({ length: 400 }, () => 3) };
const orderedClicks = Array.from({ length: 30 }, (_, i) => ({ timestamp: 20.5 + i * 10, logIndex: 21 + i * 10, lagMs: 0.3 }));

/** The required checks done, nothing optional. */
function requiredOnly(): CalibrationRecord {
  return {
    ...emptyCalibration(),
    motion: motion(),
    clickOrder: { measuredAt: 'x', summary: summarizeClickOrder(CLICK_LOG, orderedClicks), clicks: [] },
  };
}

/** Everything measured, with repeatable strokes. */
function complete(): CalibrationRecord {
  const dpiStrokes = strokes([18150, -18160, 18140, -18155, 18150]);
  const slow = [{ dx: 18150, dy: 0, durationMs: 3000 }];
  const fast = [{ dx: 18160, dy: 0, durationMs: 500 }];
  return {
    ...requiredOnly(),
    stopDistanceCm: 30,
    dpi: { measuredAt: 'x', summary: summarizeDpi(dpiStrokes, 30, 1600), ignoredStrokes: 0, jumps: 0 },
    turn: {
      measuredAt: 'x',
      sens360: 0.9014,
      mYaw: 0.022,
      meanAbsDx: 18151,
      yawsDeg: [361, -359.5, 360.2],
      summary: summarizeTurns(0.9014, [361, -359.5, 360.2]),
      cs2: { recordedAt: 'x', returned: true, residualDeg: 3, note: '' },
    },
    accel: { measuredAt: 'x', slow, fast, summary: summarizeAccel(slow, fast) },
  };
}

const states = (calibration: CalibrationRecord, e = env()): Record<string, CheckState> =>
  Object.fromEntries(evaluateChecks(calibration, e).map((c) => [c.id, c.state]));

const OPTIONAL_IDS = ['dpi', 'dpi-repeatability', 'mouse-rotation', 'turn-app', 'turn-cs2', 'acceleration'];

describe('required and optional checks', () => {
  it('marks the freehand checks as required and the stop-to-stop checks as optional', () => {
    const items = evaluateChecks(complete(), env());
    expect(items.filter((c) => c.required).map((c) => c.id).sort()).toEqual([...REQUIRED_CHECK_IDS].sort());
    expect(items.filter((c) => !c.required).map((c) => c.id).sort()).toEqual([...OPTIONAL_IDS].sort());
  });

  it('waits for the required measurements in a fresh profile', () => {
    const items = evaluateChecks(emptyCalibration(), env());
    const s = Object.fromEntries(items.map((c) => [c.id, c.state]));
    for (const id of ['raw-input', 'timestamps', 'event-integrity', 'refresh-rate', 'frame-pacing', 'click-order']) {
      expect(s[id], id).toBe('pending');
    }
    // What does not need a measurement is judged at once.
    expect(s['isolation']).toBe('pass');
    expect(s['gpu']).toBe('pass');
    const status = requiredStatus(items);
    expect(status.ready).toBe(false);
    expect(status.total).toBe(8);
    expect(status.blocking.map((c) => c.id).sort()).toEqual(['click-order', 'event-integrity', 'frame-pacing', 'raw-input', 'refresh-rate', 'timestamps']);
  });

  it('lets tests start once the required checks pass, with nothing optional measured', () => {
    const items = evaluateChecks(requiredOnly(), env());
    const status = requiredStatus(items);
    expect(status).toMatchObject({ ready: true, passed: 8, total: 8, blocking: [] });
    // Optional checks that were not done say so and are only a note.
    for (const id of ['dpi', 'turn-app', 'turn-cs2', 'acceleration']) {
      const item = items.find((c) => c.id === id)!;
      expect(item.state, id).toBe('pending');
      expect(item.detail).toContain('isteğe bağlı');
    }
  });

  it('is not held up by any optional result', () => {
    const c = complete();
    const badDpi = summarizeDpi(strokes([13612, 13612]), 30, 1600); // 0.75×: a scaling error
    const missed = {
      ...c.turn!,
      yawsDeg: [300],
      summary: summarizeTurns(0.9014, [300]),
      cs2: { recordedAt: 'x', returned: false, residualDeg: 60, note: '' },
    };
    const items = evaluateChecks({ ...c, dpi: { ...c.dpi!, summary: badDpi }, turn: missed }, env());
    expect(items.find((i) => i.id === 'dpi')!.state).toBe('fail');
    expect(requiredStatus(items).ready).toBe(true);
  });

  it('blocks on a failed or missing required check, but not on a warning', () => {
    const noRaw = { ...requiredOnly(), rawLockFailure: { at: 'x', detail: 'NotSupportedError' } };
    expect(requiredStatus(evaluateChecks(noRaw, env())).blocking.map((c) => c.id)).toContain('raw-input');
    const slowDisplay = { ...requiredOnly(), motion: motion({ frames: frameStats(Array.from({ length: 480 }, () => 16.67)) }) };
    const items = evaluateChecks(slowDisplay, env({ crossOriginIsolated: false }));
    expect(items.find((c) => c.id === 'refresh-rate')!.state).toBe('warn');
    expect(items.find((c) => c.id === 'isolation')!.state).toBe('warn');
    expect(requiredStatus(items).ready).toBe(true);
  });
});

describe('the calibration of 9 December 2026', () => {
  // The report the user copied after the first real calibration, stored as it was pasted.
  const report = storedReport as unknown as { environment: EnvironmentInfo; calibration: CalibrationRecord };
  const items = evaluateChecks(report.calibration, report.environment);
  const s = Object.fromEntries(items.map((c) => [c.id, c]));

  it('passes every required check', () => {
    for (const id of REQUIRED_CHECK_IDS) expect(s[id]!.state, id).toBe('pass');
    expect(requiredStatus(items)).toMatchObject({ ready: true, passed: 8, total: 8 });
  });

  it('does not call the DPI a pass: five strokes fall from 1712 to 1481, the mean of 1603 is a coincidence', () => {
    expect(s['dpi']!.state).toBe('inconclusive');
    expect(s['dpi']!.detail).toContain('1481–1712');
    expect(s['dpi-repeatability']!.state).toBe('warn');
    expect(s['dpi-repeatability']!.detail).toContain('%14.42');
  });

  it('does not call the 360° comparison a pass: the stroke was ended by eye', () => {
    // Three strokes within 3 counts of the target, while the same movement varied by 14% a minute earlier.
    expect(s['turn-app']!.state).toBe('inconclusive');
    expect(s['turn-app']!.detail).toContain('Gayriresmî');
    expect(s['turn-cs2']!.state).toBe('inconclusive');
    expect(s['turn-cs2']!.detail).toContain('Gayriresmî');
  });

  it('reads the acceleration check as inconclusive: the fast strokes scatter by 42%', () => {
    expect(s['acceleration']!.state).toBe('inconclusive');
    expect(s['acceleration']!.detail).toContain('Belirsiz');
    expect(s['acceleration']!.detail).toContain('%41.9');
  });

  it('calls none of the stop-to-stop results a pass, whatever the stored summary said', () => {
    for (const id of ['dpi', 'turn-app', 'turn-cs2', 'acceleration']) expect(s[id]!.state, id).not.toBe('pass');
  });
});

describe('evaluateChecks', () => {
  it('reads a healthy calibration', () => {
    const s = states(complete());
    for (const id of REQUIRED_CHECK_IDS) expect(s[id], id).toBe('pass');
    expect(s['dpi']).toBe('pass');
    expect(s['dpi-repeatability']).toBe('pass');
    expect(s['mouse-rotation']).toBe('pass');
    expect(s['acceleration']).toBe('pass');
    // The marker is on screen, so a turn that lands on it is never proof.
    expect(s['turn-app']).toBe('inconclusive');
    expect(s['turn-cs2']).toBe('inconclusive');
  });

  it('fails raw input when the browser refused the lock, whatever was measured before', () => {
    const c = { ...complete(), rawLockFailure: { at: 'x', detail: 'NotSupportedError' } };
    expect(states(c)['raw-input']).toBe('fail');
  });

  it('fails the timestamp check with stacked timestamps', () => {
    const check = new TimestampCheck();
    for (let i = 0; i < 1900; i++) check.addMove(i * 4.17, i * 4.17 + 9, [i, i, i, i]);
    const s = states({ ...complete(), motion: motion({ timestamps: check.evaluate(4.17) }) });
    expect(s['timestamps']).toBe('fail');
  });

  it('fails the timestamp check when there was too little movement', () => {
    const s = states({ ...complete(), motion: motion({ timestamps: new TimestampCheck().evaluate(4.17) }) });
    expect(s['timestamps']).toBe('fail');
  });

  it('warns about a slow display, late frames fail', () => {
    const slow = states({ ...complete(), motion: motion({ frames: frameStats(Array.from({ length: 480 }, () => 16.67)) }) });
    expect(slow['refresh-rate']).toBe('warn');
    const deltas = Array.from({ length: 1000 }, (_, i) => (i % 20 === 0 ? 8.34 : 4.17));
    const late = states({ ...complete(), motion: motion({ frames: frameStats(deltas) }) });
    expect(late['frame-pacing']).toBe('fail');
    expect(late['refresh-rate']).toBe('pass');
  });

  it('warns when sub-events did not add up or counts were not integers', () => {
    expect(states({ ...complete(), motion: motion({ subSumMismatches: 3 }) })['event-integrity']).toBe('warn');
    expect(states({ ...complete(), motion: motion({ nonIntegerEvents: 1 }) })['event-integrity']).toBe('warn');
  });

  it('warns without isolation and on integrated or software graphics', () => {
    expect(states(complete(), env({ crossOriginIsolated: false }))['isolation']).toBe('warn');
    expect(states(complete(), env({ gpu: { vendor: 'Intel', renderer: 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)' } }))['gpu']).toBe('warn');
    expect(states(complete(), env({ gpu: { vendor: 'Google', renderer: 'ANGLE (Google, Vulkan 1.3 (SwiftShader Device))' } }))['gpu']).toBe('warn');
    expect(states(complete(), env({ gpu: null }))['gpu']).toBe('warn');
  });

  it('reads the DPI verdicts, and gives none when the strokes disagree', () => {
    const withDpi = (counts: number[], declared: number): Record<string, CheckState> =>
      states({ ...complete(), dpi: { measuredAt: 'x', summary: summarizeDpi(strokes(counts), 30, declared), ignoredStrokes: 0, jumps: 0 } });
    expect(withDpi([18150, 18150], 1600)['dpi']).toBe('pass');
    expect(withDpi([13612, 13612], 1600)['dpi']).toBe('fail'); // 0.75×: a scaling error
    expect(withDpi([20500, 20500], 1600)['dpi']).toBe('fail'); // +8.5%
    const scattered = withDpi([18150, 18600], 1600);
    expect(scattered['dpi-repeatability']).toBe('warn');
    expect(scattered['dpi']).toBe('inconclusive');
    // Scatter wins over every other verdict: strokes that disagree cannot show a unit error either.
    expect(withDpi([13612, 14500], 1600)['dpi']).toBe('inconclusive');
  });

  it('never passes a turn; one outside the tolerance is a warning', () => {
    const c = complete();
    const turn = { ...c.turn!, yawsDeg: [375], summary: summarizeTurns(0.9014, [375]) };
    expect(states({ ...c, turn })['turn-app']).toBe('warn');
    expect(states({ ...c, turn: { ...c.turn!, cs2: null } })['turn-cs2']).toBe('pending');
    expect(states({ ...c, turn: { ...c.turn!, cs2: { recordedAt: 'x', returned: false, residualDeg: null, note: '' } } })['turn-cs2']).toBe('warn');
  });

  it('warns on suspected acceleration and on strokes that were not clearly faster', () => {
    const c = complete();
    const withAccel = (slow: Stroke[], fast: Stroke[]): CheckState =>
      states({ ...c, accel: { measuredAt: 'x', slow, fast, summary: summarizeAccel(slow, fast) } })['acceleration']!;
    expect(withAccel([{ dx: 18000, dy: 0, durationMs: 3000 }], [{ dx: 19000, dy: 0, durationMs: 500 }])).toBe('warn');
    expect(withAccel([{ dx: 18000, dy: 0, durationMs: 1200 }], [{ dx: 18000, dy: 0, durationMs: 1000 }])).toBe('warn');
  });

  it('judges acceleration from the strokes, not from a summary stored under older rules', () => {
    const c = complete();
    const slow = strokes([18000, 18050]).map((s) => ({ ...s, durationMs: 3000 }));
    const fast = strokes([15000, 21000]).map((s) => ({ ...s, durationMs: 500 }));
    const stale = { ...summarizeAccel(slow, slow), accelerationSuspected: false };
    expect(states({ ...c, accel: { measuredAt: 'x', slow, fast, summary: stale } })['acceleration']).toBe('inconclusive');
  });

  it('reads the click-order verdicts', () => {
    const c = complete();
    const late = Array.from({ length: 30 }, (_, i) => ({ timestamp: 20.5 + i * 10, logIndex: 19 + i * 10, lagMs: 0.3 }));
    // Older movements after the click: a finding with a remedy (shots are resolved by timestamp), so it does not block.
    const found = evaluateChecks({ ...c, clickOrder: { ...c.clickOrder!, summary: summarizeClickOrder(CLICK_LOG, late) } }, env());
    expect(found.find((i) => i.id === 'click-order')!.state).toBe('warn');
    expect(requiredStatus(found).ready).toBe(true);
    // Too few clicks while moving: not a measurement, so it blocks like a missing one.
    const few = evaluateChecks({ ...c, clickOrder: { ...c.clickOrder!, summary: summarizeClickOrder(CLICK_LOG, late.slice(0, 0)) } }, env());
    expect(few.find((i) => i.id === 'click-order')!.state).toBe('fail');
    expect(requiredStatus(few).blocking.map((i) => i.id)).toEqual(['click-order']);
  });
});

describe('graphics card names', () => {
  it('tells integrated Intel graphics from a dedicated card', () => {
    expect(isIntegratedIntelGpu('ANGLE (Intel, Intel(R) UHD Graphics (0x0000A788) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(true);
    expect(isIntegratedIntelGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x000028E0) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
    expect(isSoftwareGpu('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU)')).toBe(false);
  });
});

describe('buildReport', () => {
  it('is plain JSON with the settings, every check and the raw calibration record', () => {
    const profile = { ...applySettings(null, { ...defaultSettings(), mouseName: 'M', mousepadName: 'P' }, 'now', () => 'id-1').profile, calibration: complete() };
    const report = JSON.parse(JSON.stringify(buildReport(profile, env(), '2026-12-09T12:00:00.000Z')));
    expect(report.tool).toBe('cs2-sens-bulucu');
    expect(report.reportFormat).toBe(2);
    expect(report.generatedAt).toBe('2026-12-09T12:00:00.000Z');
    expect(report.profile.settings.mouseName).toBe('M');
    expect(report.environment.gpu.renderer).toContain('RTX 4060');
    expect(report.checks.map((c: { id: string }) => c.id)).toContain('turn-cs2');
    expect(report.checks.filter((c: { required: boolean }) => c.required)).toHaveLength(8);
    expect(report.required).toEqual({ ready: true, passed: 8, total: 8, blocking: [] });
    expect(report.basis.cmPer360).toContain('declared DPI');
    expect(report.calibration.dpi.summary.strokes).toHaveLength(5);
    expect(report.thresholds.timestampCheck.MAX_STACKED_FRACTION).toBe(0.1);
    expect(report.thresholds.accelMaxGroupSpread).toBe(0.03);
  });
});
