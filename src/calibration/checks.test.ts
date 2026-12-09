import { describe, expect, it } from 'vitest';
import type { EnvironmentInfo } from '../app/environment';
import { isIntegratedIntelGpu, isSoftwareGpu } from '../app/environment';
import { summarizeAccel, summarizeDpi, summarizeTurns } from '../core/calibration';
import { summarizeClickOrder } from '../core/clickOrder';
import { frameStats } from '../core/frames';
import { TimestampCheck } from '../core/timestamps';
import { applySettings, defaultSettings } from '../storage/profiles';
import { evaluateChecks, type CheckState } from './checks';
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

const strokes = (counts: number[]): Array<{ dx: number; dy: number; durationMs: number }> =>
  counts.map((dx) => ({ dx, dy: 0, durationMs: 900 }));

function complete(): CalibrationRecord {
  const dpiStrokes = strokes([18150, -18160, 18140, -18155, 18150]);
  const log = { timestamps: Array.from({ length: 400 }, (_, i) => i), counts: Array.from({ length: 400 }, () => 3) };
  const clicks = Array.from({ length: 30 }, (_, i) => ({ timestamp: 20.5 + i * 10, logIndex: 21 + i * 10, lagMs: 0.3 }));
  return {
    stopDistanceCm: 30,
    rawLockFailure: null,
    motion: motion(),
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
    accel: { measuredAt: 'x', slow: strokes([18150]), fast: strokes([18160]), summary: summarizeAccel([{ dx: 18150, dy: 0, durationMs: 3000 }], [{ dx: 18160, dy: 0, durationMs: 500 }]) },
    clickOrder: { measuredAt: 'x', summary: summarizeClickOrder(log, clicks), clicks: [] },
  };
}

const states = (calibration: CalibrationRecord, e = env()): Record<string, CheckState> =>
  Object.fromEntries(evaluateChecks(calibration, e).map((c) => [c.id, c.state]));

describe('evaluateChecks', () => {
  it('waits for every measurement in a fresh profile', () => {
    const s = states(emptyCalibration());
    for (const id of ['raw-input', 'timestamps', 'refresh-rate', 'frame-pacing', 'dpi', 'turn-app', 'turn-cs2', 'acceleration', 'click-order']) {
      expect(s[id], id).toBe('pending');
    }
    // What does not need a measurement is judged at once.
    expect(s['isolation']).toBe('pass');
    expect(s['gpu']).toBe('pass');
  });

  it('passes everything for a healthy calibration', () => {
    const s = states(complete());
    expect(Object.entries(s).filter(([, state]) => state !== 'pass')).toEqual([]);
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

  it('reads the DPI verdicts', () => {
    const withDpi = (counts: number[], declared: number): Record<string, CheckState> =>
      states({ ...complete(), dpi: { measuredAt: 'x', summary: summarizeDpi(strokes(counts), 30, declared), ignoredStrokes: 0, jumps: 0 } });
    expect(withDpi([18150, 18150], 1600)['dpi']).toBe('pass');
    expect(withDpi([13612, 13612], 1600)['dpi']).toBe('fail'); // 0.75×: a scaling error
    expect(withDpi([20500, 20500], 1600)['dpi']).toBe('fail'); // +8.5%
    expect(withDpi([18150, 18600], 1600)['dpi-repeatability']).toBe('warn');
  });

  it('fails a turn outside the tolerance and a CS2 turn that did not return', () => {
    const c = complete();
    const turn = { ...c.turn!, yawsDeg: [375], summary: summarizeTurns(0.9014, [375]) };
    expect(states({ ...c, turn })['turn-app']).toBe('fail');
    expect(states({ ...c, turn: { ...c.turn!, cs2: null } })['turn-cs2']).toBe('pending');
    expect(states({ ...c, turn: { ...c.turn!, cs2: { recordedAt: 'x', returned: false, residualDeg: null, note: '' } } })['turn-cs2']).toBe('fail');
  });

  it('warns on suspected acceleration and on strokes that were not clearly faster', () => {
    const c = complete();
    const suspected = summarizeAccel([{ dx: 18000, dy: 0, durationMs: 3000 }], [{ dx: 19000, dy: 0, durationMs: 500 }]);
    expect(states({ ...c, accel: { ...c.accel!, summary: suspected } })['acceleration']).toBe('warn');
    const close = summarizeAccel([{ dx: 18000, dy: 0, durationMs: 1200 }], [{ dx: 18000, dy: 0, durationMs: 1000 }]);
    expect(states({ ...c, accel: { ...c.accel!, summary: close } })['acceleration']).toBe('warn');
  });

  it('reads the click-order verdicts', () => {
    const c = complete();
    const log = { timestamps: Array.from({ length: 400 }, (_, i) => i), counts: Array.from({ length: 400 }, () => 3) };
    const late = Array.from({ length: 30 }, (_, i) => ({ timestamp: 20.5 + i * 10, logIndex: 19 + i * 10, lagMs: 0.3 }));
    expect(states({ ...c, clickOrder: { ...c.clickOrder!, summary: summarizeClickOrder(log, late) } })['click-order']).toBe('fail');
    expect(states({ ...c, clickOrder: { ...c.clickOrder!, summary: summarizeClickOrder(log, late.slice(0, 0)) } })['click-order']).toBe('warn');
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
    expect(report.generatedAt).toBe('2026-12-09T12:00:00.000Z');
    expect(report.profile.settings.mouseName).toBe('M');
    expect(report.environment.gpu.renderer).toContain('RTX 4060');
    expect(report.checks.map((c: { id: string }) => c.id)).toContain('turn-cs2');
    expect(report.checks.every((c: { state: string }) => c.state === 'pass')).toBe(true);
    expect(report.calibration.dpi.summary.strokes).toHaveLength(5);
    expect(report.thresholds.timestampCheck.MAX_STACKED_FRACTION).toBe(0.1);
  });
});
