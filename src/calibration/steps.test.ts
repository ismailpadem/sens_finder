import { describe, expect, it } from 'vitest';
import { CALIBRATION } from '../config';
import { sensFor360, summarizeDpi } from '../core/calibration';
import { InputCore, type PointerLike } from '../input/inputCore';
import type { ButtonInfo } from '../input/recorder';
import { ClickStep, FreeLookStep, MotionStep, reportTiming, StrokeStep, TurnStep, type Step } from './steps';

/**
 * A simulated mouse and browser: reports at a fixed polling rate, delivered once per frame
 * as one main event with its sub-events, the way Chrome did in phase 0.
 */
class Rig {
  readonly core = new InputCore();
  time = 0;
  private carry = 0;

  constructor(
    private readonly step: Step<unknown>,
    private readonly pollingHz = 1000,
    private readonly frameHz = 240,
    /** How the browser stamps a report taken at trueTime and delivered at frameTime. */
    private readonly stamp: (trueTime: number, frameTime: number) => number = (t) => t,
  ) {
    step.begin(this.core);
  }

  /** Advance by one frame, moving at the given speed in counts per report. */
  frame(dxPerReport = 0, dyPerReport = 0): void {
    const frameMs = 1000 / this.frameHz;
    const frameTime = this.time + frameMs;
    const interval = 1000 / this.pollingHz;
    const subs: PointerLike[] = [];
    let t = this.time - this.carry + interval;
    for (; t <= frameTime + 1e-9; t += interval) {
      if (dxPerReport !== 0 || dyPerReport !== 0) {
        subs.push({ timeStamp: this.stamp(t, frameTime), movementX: dxPerReport, movementY: dyPerReport });
      }
    }
    this.carry = frameTime - (t - interval);
    if (subs.length > 0) {
      const main: PointerLike = {
        timeStamp: subs[subs.length - 1]!.timeStamp,
        movementX: subs.reduce((s, e) => s + e.movementX, 0),
        movementY: subs.reduce((s, e) => s + e.movementY, 0),
      };
      this.step.move(this.core.processMove(main, subs, frameTime + 0.3), this.core);
    }
    this.step.frame(frameTime, frameMs, this.core);
    this.time = frameTime;
  }

  frames(count: number, dx = 0, dy = 0): void {
    for (let i = 0; i < count && !this.step.complete; i++) this.frame(dx, dy);
  }

  button(type: ButtonInfo['type'], lagMs = 0.3, logIndex = this.core.log.length): void {
    this.step.button({ type, t: this.time, now: this.time + lagMs, logIndex }, this.core);
  }

  /** Hold the button and move exactly this many counts, then release. */
  stroke(totalDx: number, totalDy: number, frames: number): void {
    this.button('down');
    const reportsPerFrame = this.pollingHz / this.frameHz;
    const reports = Math.round(frames * reportsPerFrame);
    const before = { x: this.core.counters.sumDx, y: this.core.counters.sumDy };
    this.frames(frames, totalDx / reports, totalDy / reports);
    // Deliver whatever rounding left over in one last event, as a real mouse would not lose it.
    const restX = totalDx - (this.core.counters.sumDx - before.x);
    const restY = totalDy - (this.core.counters.sumDy - before.y);
    if (Math.abs(restX) > 1e-9 || Math.abs(restY) > 1e-9) {
      const e: PointerLike = { timeStamp: this.time, movementX: restX, movementY: restY };
      this.step.move(this.core.processMove(e, [e], this.time + 0.3), this.core);
    }
    this.button('up');
    this.frames(30);
  }
}

const env = { rawLock: true, crossOriginIsolated: true, clockStepMs: 0.005, isoNow: () => '2026-12-09T12:00:00.000Z' };

describe('MotionStep', () => {
  it('measures a healthy 1000 Hz mouse on a 240 Hz display', () => {
    const step = new MotionStep(env);
    const rig = new Rig(step);
    rig.frames(20); // nothing happens before the first movement
    expect(step.complete).toBe(false);
    rig.frames(5000, 4, 2);
    expect(step.complete).toBe(true);
    const r = step.result(rig.core)!;
    expect(r.durationMs).toBeGreaterThanOrEqual(CALIBRATION.MOTION_TEST_MS);
    expect(r.durationMs).toBeLessThan(CALIBRATION.MOTION_TEST_MS + 10);
    expect(r.frames!.hz).toBeCloseTo(240, 0);
    expect(r.frames!.onTime).toBe(true);
    expect(r.reportRateHz).toBeCloseTo(1000, -1);
    expect(r.medianSubIntervalMs).toBeCloseTo(1, 6);
    expect(r.mainEventsPerSec).toBeCloseTo(240, -1);
    expect(r.subSumMismatches).toBe(0);
    expect(r.timestamps.sufficient).toBe(true);
    expect(r.timestamps.distinct.stackedFraction).toBe(0);
    expect(r.timestamps.fresh.medianLagMs).toBeLessThan(1);
    expect(r.timestamps.pass).toBe(true);
    expect(r.rawLock).toBe(true);
    expect(r.measuredAt).toBe('2026-12-09T12:00:00.000Z');
  });

  it('fails a browser with a 15.6 ms event clock', () => {
    const step = new MotionStep(env);
    const rig = new Rig(step, 1000, 240, (t) => Math.floor(t / 15.625) * 15.625);
    rig.frames(5000, 4, 2);
    const r = step.result(rig.core)!;
    expect(r.timestamps.pass).toBe(false);
    expect(r.timestamps.distinct.pass).toBe(false);
    expect(r.timestamps.fresh.pass).toBe(false);
    expect(r.timestampGridMs).toBeGreaterThanOrEqual(0.125);
  });

  it('passes a 125 Hz mouse, with distinctness not applicable', () => {
    const step = new MotionStep(env);
    const rig = new Rig(step, 125, 240);
    rig.frames(5000, 30, 10);
    const r = step.result(rig.core)!;
    expect(r.reportRateHz).toBeCloseTo(125, -1);
    expect(r.timestamps.distinct.applicable).toBe(false);
    expect(r.timestamps.pass).toBe(true);
  });

  it('passes an 8000 Hz mouse', () => {
    const step = new MotionStep(env);
    const rig = new Rig(step, 8000, 240);
    rig.frames(5000, 1, 0);
    const r = step.result(rig.core)!;
    expect(r.reportRateHz).toBeCloseTo(8000, -2);
    expect(r.timestamps.pass).toBe(true);
  });

  it('gives no verdict when the mouse never moved', () => {
    const step = new MotionStep(env);
    const rig = new Rig(step);
    rig.frames(100);
    expect(step.result(rig.core)).toBeNull();
  });

  it('reports a run with dropped frames as not on time', () => {
    const step = new MotionStep(env);
    const rig = new Rig(step);
    rig.frames(10, 4, 2);
    for (let i = 0; i < 1900 && !step.complete; i++) {
      rig.frame(4, 2);
      if (i % 20 === 0) step.frame(rig.time, 12.5); // an extra, late frame
    }
    rig.frames(5000, 4, 2);
    const r = step.result(rig.core)!;
    expect(r.frames!.lateFraction).toBeGreaterThan(0.02);
    expect(r.frames!.onTime).toBe(false);
  });
});

describe('reportTiming', () => {
  it('ignores the pauses between movements', () => {
    const core = new InputCore();
    let t = 0;
    for (let burst = 0; burst < 5; burst++) {
      for (let i = 0; i < 200; i++) {
        t += 1;
        core.log.push(t, 1, 0);
      }
      t += 800;
    }
    const timing = reportTiming(core.log);
    expect(timing.reportRateHz).toBeCloseTo(1000, 0);
    expect(timing.medianIntervalMs).toBe(1);
  });

  it('is null without movement', () => {
    expect(reportTiming(new InputCore().log)).toEqual({ reportRateHz: null, medianIntervalMs: null });
  });
});

describe('StrokeStep', () => {
  const dpiPhases = [{ label: '', count: CALIBRATION.DPI_REPEATS, instruction: 'x' }];

  it('collects five stop-to-stop strokes and gives the DPI of a 1600 DPI mouse over 30 cm', () => {
    const step = new StrokeStep('dpi', 'DPI', dpiPhases, () => 'ok');
    const rig = new Rig(step);
    const counts = (1600 * 30) / 2.54; // 18897.6
    for (let i = 0; i < 5; i++) rig.stroke(i % 2 === 0 ? counts : -counts, i % 2 === 0 ? -400 : 400, 200);
    expect(step.complete).toBe(true);
    const r = step.result()!;
    expect(r.phases[0]).toHaveLength(5);
    expect(r.ignored).toBe(0);
    const summary = summarizeDpi(r.phases[0]!, 30, 1600);
    expect(summary.meanDpi).toBeCloseTo(1600 * Math.hypot(1, 400 / counts), 3);
    expect(summary.verdict.code).toBe('normal');
    expect(summary.spread).toBeLessThan(1e-6);
    expect(summary.meanRotationDeg).toBeCloseTo(1.2126, 3);
    // Duration runs from the first to the last movement of the stroke: about 200 frames.
    expect(r.phases[0]![0]!.durationMs).toBeGreaterThan(800);
    expect(r.phases[0]![0]!.durationMs).toBeLessThan(840);
  });

  it('ignores movement while the button is up and presses without a real stroke', () => {
    const step = new StrokeStep('dpi', 'DPI', dpiPhases, () => 'ok');
    const rig = new Rig(step);
    rig.frames(50, 10, 0); // repositioning with the button up
    rig.button('down');
    rig.frames(3, 2, 0); // 24 counts: a stray click
    rig.button('up');
    rig.stroke(5000, 0, 100);
    expect(step.complete).toBe(false);
    expect(step.hud().progress).toBe('2 / 5');
    for (let i = 0; i < 4; i++) rig.stroke(-5000, 0, 100);
    const r = step.result()!;
    expect(r.ignored).toBe(1);
    // The rig spreads a stroke over fractional counts per report, so compare after rounding.
    expect(r.phases[0]!.map((s) => Math.round(s.dx))).toEqual([5000, -5000, -5000, -5000, -5000]);
  });

  it('runs phases in order: three slow, then three fast', () => {
    const step = new StrokeStep(
      'accel',
      'İvme',
      [
        { label: 'Yavaş', count: 3, instruction: 'slow' },
        { label: 'Hızlı', count: 3, instruction: 'fast' },
      ],
      () => 'ok',
    );
    const rig = new Rig(step);
    expect(step.hud().progress).toBe('Yavaş 1 / 3');
    for (let i = 0; i < 3; i++) rig.stroke(18000, 0, 700);
    expect(step.hud().progress).toBe('Hızlı 1 / 3');
    expect(step.result()).toBeNull();
    for (let i = 0; i < 3; i++) rig.stroke(18000, 0, 120);
    const r = step.result()!;
    expect(r.phases.map((p) => p.length)).toEqual([3, 3]);
    expect(r.phases[0]![0]!.durationMs / r.phases[1]![0]!.durationMs).toBeGreaterThan(5);
  });
});

describe('TurnStep', () => {
  it('returns to the marker when the stroke has the counts the sensitivity was computed for', () => {
    const step = new TurnStep(3);
    const rig = new Rig(step);
    const counts = 18154;
    const sens = sensFor360(counts, 0.022);
    rig.core.aim.setConversion({ sensitivity: sens, mYaw: 0.022 });
    rig.frames(40, 5, 0); // moving with the button up does not turn the view
    expect(rig.core.aim.yawDeg).toBe(0);
    rig.stroke(counts, 300, 200);
    rig.stroke(-counts, -300, 200);
    rig.stroke(counts, 300, 200);
    const r = step.result()!;
    expect(r.yawsDeg).toHaveLength(3);
    expect(r.yawsDeg[0]).toBeCloseTo(360, 1);
    expect(r.yawsDeg[1]).toBeCloseTo(-360, 1);
    // After release the view stays where the stroke ended.
    rig.frames(20, 9, 0);
    expect(rig.core.aim.yawDeg).toBeCloseTo(r.yawsDeg[2]!, 12);
  });

  it('shows a stroke that is 5% short as about 18° short', () => {
    const step = new TurnStep(1);
    const rig = new Rig(step);
    rig.core.aim.setConversion({ sensitivity: sensFor360(18154, 0.022), mYaw: 0.022 });
    rig.stroke(18154 * 0.95, 0, 200);
    expect(step.result()!.yawsDeg[0]! - 360).toBeCloseTo(-18, 0);
  });

  it('starts every stroke on the marker and ignores stray clicks', () => {
    const step = new TurnStep(2);
    const rig = new Rig(step);
    rig.core.aim.setConversion({ sensitivity: 1, mYaw: 0.022 });
    rig.stroke(10000, 0, 100);
    const first = rig.core.aim.yawDeg;
    expect(first).toBeCloseTo(220, 6);
    rig.button('down');
    expect(rig.core.aim.yawDeg).toBe(0);
    rig.button('up');
    expect(step.complete).toBe(false);
    rig.stroke(10000, 0, 100);
    expect(step.result()!.ignored).toBe(1);
  });
});

describe('ClickStep', () => {
  it('passes when every click arrives after the movements that precede it', () => {
    const step = new ClickStep(30);
    const rig = new Rig(step);
    rig.frames(20, 3, 1);
    for (let i = 0; i < 30; i++) {
      rig.frames(12, 3, 1);
      rig.button('down');
    }
    expect(step.complete).toBe(false); // still listening for late movement
    rig.frames(200, 3, 1);
    expect(step.complete).toBe(true);
    const r = step.result(rig.core)!;
    expect(r.summary.clicks).toBe(30);
    expect(r.summary.movingClicks).toBe(30);
    expect(r.summary.verdict).toBe('pass');
    expect(r.summary.lagMedianMs).toBeCloseTo(0.3, 6);
  });

  it('fails when movements stamped before a click are delivered after it', () => {
    const step = new ClickStep(30);
    const rig = new Rig(step);
    rig.frames(20, 3, 1);
    for (let i = 0; i < 30; i++) {
      rig.frames(12, 3, 1);
      // The click is handled before the last three reports of that frame were delivered.
      rig.button('down', 0.3, rig.core.log.length - 3);
    }
    rig.frames(200, 3, 1);
    const r = step.result(rig.core)!;
    expect(r.summary.verdict).toBe('fail');
    expect(r.summary.clicksWithLate).toBe(30);
    expect(r.summary.totalLateEvents).toBe(90);
    expect(r.clicks[0]!.lateEvents).toBe(3);
    expect(r.clicks[0]!.lateCounts).toBe(12);
  });

  it('does not pass clicks made with the mouse at rest', () => {
    const step = new ClickStep(30);
    const rig = new Rig(step);
    for (let i = 0; i < 30; i++) {
      rig.frames(30);
      rig.button('down');
    }
    rig.frames(200);
    expect(step.result(rig.core)!.summary.verdict).toBe('insufficient');
  });
});

describe('FreeLookStep', () => {
  it('never completes and reports the view', () => {
    const step = new FreeLookStep(1.5, 0.022);
    const rig = new Rig(step);
    rig.core.aim.setConversion({ sensitivity: 1.5, mYaw: 0.022 });
    rig.frames(600, 5, 0);
    expect(step.complete).toBe(false);
    expect(step.result()).toBeNull();
    const hud = step.hud(rig.core);
    expect(hud.lines[0]).toContain('Yatay');
    expect(hud.lines.join(' ')).toMatch(/olay\/s/);
    expect(rig.core.aim.yawDeg).toBeGreaterThan(360);
  });
});
