import { describe, expect, it } from 'vitest';
import { CALIBRATION, FRAMES } from '../config';
import { computeLayout } from './aspect';
import { analyzeClick, summarizeClickOrder, type ClickRecord, type MoveLog } from './clickOrder';
import { frameStats } from './frames';
import { estimateGridMs, mean, measureClockStepMs, median, quantileSorted, roundTo, spreadFraction } from './stats';

describe('stats helpers', () => {
  it('mean, median, quantile, spread', () => {
    expect(mean([])).toBeNull();
    expect(mean([1, 2, 6])).toBe(3);
    expect(median([5, 1, 3])).toBe(3);
    expect(quantileSorted([1, 2, 3, 4, 5], 0)).toBe(1);
    expect(quantileSorted([1, 2, 3, 4, 5], 1)).toBe(5);
    expect(spreadFraction([98, 100, 102])).toBeCloseTo(0.04, 12);
    expect(spreadFraction([])).toBeNull();
    expect(roundTo(0.90138, 4)).toBe(0.9014);
  });

  it('estimateGridMs finds the clock resolution', () => {
    expect(estimateGridMs(Array.from({ length: 300 }, (_, i) => 1000 + i * 0.1 * (1 + (i % 3))))).toBe(0.1);
    expect(estimateGridMs(Array.from({ length: 300 }, (_, i) => 5000 + i * 0.005 * (1 + (i % 7))))).toBe(0.005);
    // The grid is one of absolute values: 96, 112, 128… sit on 16; 100, 116… would only sit on 4.
    expect(estimateGridMs(Array.from({ length: 300 }, (_, i) => 96 + i * 16))).toBe(16);
    expect(estimateGridMs(Array.from({ length: 300 }, (_, i) => 100 + i * 16))).toBe(4);
    expect(estimateGridMs([1, 2, 3])).toBeNull();
  });

  it('measureClockStepMs reads the smallest step of a clock', () => {
    let calls = 0;
    const clock = () => Math.floor(calls++ / 5) * 0.1;
    expect(measureClockStepMs(clock, 60, 50)).toBeCloseTo(0.1, 5);
  });
});

describe('frameStats', () => {
  const steady = Array.from({ length: 480 }, () => 4.1667);

  it('reads the refresh rate from the median', () => {
    const s = frameStats(steady)!;
    expect(s.hz).toBeCloseTo(240, 1);
    expect(s.lateFrames).toBe(0);
    expect(s.onTime).toBe(true);
  });

  it('counts a single dropped frame, which lasts exactly twice the median', () => {
    const dropped = steady.slice();
    dropped[100] = 4.1667 * 2;
    const s = frameStats(dropped)!;
    expect(s.lateFrames).toBe(1);
    expect(s.lateFraction).toBeCloseTo(1 / 480, 5);
    expect(s.onTime).toBe(true);
  });

  it('marks a run with more than 2% late frames', () => {
    const bad = steady.slice();
    const late = Math.ceil(bad.length * FRAMES.MAX_LATE_FRACTION) + 1;
    for (let i = 0; i < late; i++) bad[i * 10] = 4.1667 * 2;
    const s = frameStats(bad)!;
    expect(s.lateFrames).toBe(late);
    expect(s.onTime).toBe(false);
  });

  it('needs a minimum of frames', () => {
    expect(frameStats([4, 4, 4])).toBeNull();
  });
});

describe('computeLayout on a 1920×1080 screen', () => {
  it('16:9 fills the screen', () => {
    const l = computeLayout('16:9', 1920, 1080, 1);
    expect([l.cssWidth, l.cssHeight, l.bufferWidth, l.bufferHeight]).toEqual([1920, 1080, 1920, 1080]);
    expect(l.stretchX).toBeCloseTo(1, 12);
  });

  it('16:10 is pillarboxed', () => {
    const l = computeLayout('16:10', 1920, 1080, 1);
    expect([l.cssWidth, l.cssHeight, l.bufferWidth, l.bufferHeight]).toEqual([1728, 1080, 1728, 1080]);
  });

  it('4:3 with black bars sits in the middle at the internal resolution', () => {
    const l = computeLayout('4:3-bars', 1920, 1080, 1, [1280, 960]);
    expect([l.cssWidth, l.cssHeight, l.bufferWidth, l.bufferHeight]).toEqual([1440, 1080, 1280, 960]);
    expect(l.cameraAspect).toBeCloseTo(4 / 3, 12);
    expect(l.stretchX).toBeCloseTo(1, 12);
  });

  it('4:3 stretched fills the screen and is 1.333 times wider than rendered', () => {
    const l = computeLayout('4:3-stretched', 1920, 1080, 1, [1280, 960]);
    expect([l.cssWidth, l.cssHeight, l.bufferWidth, l.bufferHeight]).toEqual([1920, 1080, 1280, 960]);
    expect(l.cameraAspect).toBeCloseTo(4 / 3, 12);
    expect(l.stretchX).toBeCloseTo(4 / 3, 9);
  });

  it('without an internal resolution the 4:3 modes render a 4:3 buffer as tall as the screen', () => {
    expect(computeLayout('4:3-bars', 1920, 1080, 1, null).bufferWidth).toBe(1440);
    const stretched = computeLayout('4:3-stretched', 1920, 1080, 1, null);
    expect([stretched.bufferWidth, stretched.bufferHeight]).toEqual([1440, 1080]);
  });

  it('respects the device pixel ratio and letterboxes in a tall container', () => {
    const l = computeLayout('16:9', 1000, 1000, 1.5);
    expect(l.cssWidth).toBe(1000);
    expect(l.cssHeight).toBeCloseTo(562.5, 9);
    expect(l.bufferHeight).toBe(844);
  });
});

describe('click order', () => {
  // One sub-event per millisecond, each 3 counts.
  const log: MoveLog = {
    timestamps: Array.from({ length: 200 }, (_, i) => i),
    counts: Array.from({ length: 200 }, () => 3),
  };
  const click = (timestamp: number, logIndex: number): ClickRecord => ({ timestamp, logIndex, lagMs: 0.4 });

  it('in order: every older movement was delivered before the click', () => {
    const a = analyzeClick(log, click(50.5, 51));
    expect(a.moving).toBe(true);
    expect(a.gapBeforeMs).toBeCloseTo(0.5, 12);
    expect(a.lateEvents).toBe(0);
    expect(a.earlyEvents).toBe(0);
  });

  it('late: older movements arrive after the click', () => {
    const a = analyzeClick(log, click(50.5, 48));
    expect(a.lateEvents).toBe(3);
    expect(a.lateCounts).toBe(9);
    expect(a.maxLateAgeMs).toBeCloseTo(2.5, 12);
    expect(a.gapBeforeMs).toBeCloseTo(3.5, 12);
  });

  it('early: movements stamped after the click were delivered before it', () => {
    const a = analyzeClick(log, click(50.5, 53));
    expect(a.earlyEvents).toBe(2);
    expect(a.earlyCounts).toBe(6);
    expect(a.lateEvents).toBe(0);
  });

  it('a click with the mouse at rest is not counted as moving', () => {
    const resting: MoveLog = { timestamps: [0, 1, 2, 500, 501], counts: [3, 3, 3, 3, 3] };
    expect(analyzeClick(resting, click(250, 3)).moving).toBe(false);
  });

  it('passes with enough clean clicks while moving', () => {
    const clicks = Array.from({ length: CALIBRATION.CLICK_TEST_CLICKS }, (_, i) => click(20.5 + i * 5, 21 + i * 5));
    const s = summarizeClickOrder(log, clicks);
    expect(s.movingClicks).toBe(CALIBRATION.CLICK_TEST_CLICKS);
    expect(s.verdict).toBe('pass');
    expect(s.gapBeforeMedianMs).toBeCloseTo(0.5, 9);
    expect(s.lagMedianMs).toBeCloseTo(0.4, 9);
  });

  it('fails when any moving click has late or early movement', () => {
    const clicks = Array.from({ length: CALIBRATION.CLICK_TEST_CLICKS }, (_, i) => click(20.5 + i * 5, 21 + i * 5));
    clicks[7] = click(55.5, 54);
    const s = summarizeClickOrder(log, clicks);
    expect(s.verdict).toBe('fail');
    expect(s.clicksWithLate).toBe(1);
    expect(s.totalLateEvents).toBe(2);
  });

  it('is insufficient when too few clicks were made while moving', () => {
    const s = summarizeClickOrder(log, [click(20.5, 21), click(30.5, 31)]);
    expect(s.verdict).toBe('insufficient');
  });
});
