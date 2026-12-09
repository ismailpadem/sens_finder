import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CurveBand } from '../search/estimate';
import { CurveChart, CurveLegend, paddedDomain, ProgressChart, sharedDomain, ticksBetween, type ChartPoint } from './Chart';

const count = (html: string, needle: string): number => html.split(needle).length - 1;

const CURVE: CurveBand = {
  sens: [0.26, 0.35, 0.45, 0.608],
  fitted: [0.99, 1.012, 1, 0.95],
  low: [0.95, 0.995, 1, 0.92],
  high: [1.04, 1.03, 1, 0.98],
};
const POINTS: ChartPoint[] = [
  { sens: 0.45, value: 0.98, title: 'Oturum 1 · blok 1 · sens 0.45', detail: 'mevcut sens’e göre 0.980' },
  { sens: 0.333, value: 1.03, title: 'Oturum 1 · blok 2 · sens 0.333', detail: 'mevcut sens’e göre 1.030' },
  { sens: 0.608, value: 0.94, title: 'Oturum 1 · blok 3 · sens 0.608', detail: 'mevcut sens’e göre 0.940' },
];
const MARKERS = [
  { sens: 0.45, label: 'mevcut 0.45', kind: 'current' as const },
  { sens: 0.355, label: 'tepe 0.355', kind: 'target' as const },
];

describe('the scales of a graph', () => {
  it('put round values along an axis, at the finest step that keeps them few', () => {
    expect(ticksBetween(0.93, 1.1, 7)).toEqual([0.95, 1, 1.05, 1.1]);
    expect(ticksBetween(0.25, 0.62, 9)).toEqual([0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6]);
    expect(ticksBetween(0.25, 0.62, 5)).toEqual([0.3, 0.4, 0.5, 0.6]);
    expect(ticksBetween(0.6, 2.4, 9)).toEqual([0.75, 1, 1.25, 1.5, 1.75, 2, 2.25]);
    expect(ticksBetween(1, 1, 5)).toEqual([]);
  });

  it('leave room around the values', () => {
    expect(paddedDomain([1, 2], 0.1, 0)).toEqual([0.9, 2.1]);
    // Values that are all alike still get a range.
    expect(paddedDomain([1, 1], 0.1, 0.05)).toEqual([0.95, 1.05]);
    expect(paddedDomain([], 0.1, 0.05)).toEqual([0, 1]);
    expect(paddedDomain([Number.NaN, 3], 0, 0.5)).toEqual([2.5, 3.5]);
  });

  it('share one vertical range between graphs, holding their points, curves, bands and the level of the current sensitivity', () => {
    const [low, high] = sharedDomain([
      { points: POINTS, curve: CURVE },
      { points: [{ ...POINTS[0]!, value: 1.2 }], curve: null },
    ]);
    expect(low).toBeLessThan(0.92);
    expect(high).toBeGreaterThan(1.2);
    const [flatLow, flatHigh] = sharedDomain([{ points: [], curve: null }]);
    expect(flatLow).toBeLessThan(1);
    expect(flatHigh).toBeGreaterThan(1);
  });
});

describe('the graph of a curve', () => {
  it('draws every block, the curve with its band, the markers with their labels, the interval of the peak and the band of the professionals', () => {
    const html = renderToStaticMarkup(
      <CurveChart
        name="Bileşik puan"
        points={POINTS}
        curve={CURVE}
        markers={MARKERS}
        interval={{ from: 0.26, to: 0.49, label: 'tepenin %80 aralığı' }}
        span={{ from: 0.44, to: 0.6, label: 'profesyonellerin orta bandı (704–960 eDPI)' }}
        cm={(sens) => 914.4 / (1600 * sens * 0.022)}
        yTitle="bileşik puan, mevcut sens’e göre"
      />,
    );
    expect(html).toContain('data-chart="main"');
    expect(html).toContain('aria-label="Bileşik puan"');
    expect(count(html, 'data-chart-point')).toBe(3);
    expect(count(html, 'data-chart-line')).toBe(1);
    expect(count(html, 'data-chart-band')).toBe(1);
    expect(count(html, 'data-chart-interval')).toBe(1);
    expect(count(html, 'data-chart-span')).toBe(1);
    expect(html).toContain('data-chart-marker="current"');
    expect(html).toContain('data-chart-marker="target"');
    expect(html).toContain('>mevcut 0.45<');
    expect(html).toContain('>tepe 0.355<');
    expect(html).toContain('profesyonellerin orta bandı (704–960 eDPI)');
    expect(html).toContain('bileşik puan, mevcut sens’e göre');
    // The level of the current sensitivity is a line of its own, and the axis is labelled in sens and in cm/360.
    expect(html).toContain('>1.00<');
    expect(html).toContain('>0.3<');
    expect(html).toMatch(/>\d+ cm</);
    // Every point can be reached without a pointer and says what it is.
    expect(html).toContain('aria-label="Oturum 1 · blok 2 · sens 0.333: mevcut sens’e göre 1.030"');
    expect(count(html, 'tabindex="0"')).toBe(3);
  });

  it('draws no band without a bootstrap, and no curve without a fit', () => {
    const bare = renderToStaticMarkup(<CurveChart name="g" points={POINTS} curve={{ ...CURVE, low: null, high: null }} markers={MARKERS} />);
    expect(count(bare, 'data-chart-line')).toBe(1);
    expect(count(bare, 'data-chart-band')).toBe(0);
    const pointsOnly = renderToStaticMarkup(<CurveChart name="g" points={POINTS} curve={null} markers={[]} />);
    expect(count(pointsOnly, 'data-chart-point')).toBe(3);
    expect(count(pointsOnly, 'data-chart-line')).toBe(0);
    expect(renderToStaticMarkup(<CurveChart name="g" points={[]} curve={null} markers={[]} />)).toBe('');
  });

  it('leaves the band of the professionals out when it lies outside what is drawn', () => {
    const html = renderToStaticMarkup(<CurveChart name="g" points={POINTS} curve={CURVE} markers={MARKERS} span={{ from: 0.88, to: 1.2, label: 'profesyoneller' }} />);
    expect(count(html, 'data-chart-span')).toBe(0);
    expect(html).not.toContain('profesyoneller');
  });

  it('is small and without marker labels as one of several', () => {
    const html = renderToStaticMarkup(<CurveChart name="Takip" points={POINTS} curve={CURVE} markers={MARKERS} yDomain={[0.8, 1.2]} compact />);
    expect(html).toContain('data-chart="compact"');
    expect(html).toContain('data-chart-marker="target"');
    expect(html).not.toContain('mevcut 0.45');
    expect(html).not.toContain('tabindex');
    // The shared range decides the ticks.
    expect(html).toContain('>0.80<');
    expect(html).toContain('>1.20<');
  });

  it('explains its marks', () => {
    const html = renderToStaticMarkup(<CurveLegend interval span="profesyonellerin orta bandı" />);
    for (const text of ['ölçülen blok', 'uydurulan eğri', 'eğrinin %80 bandı', 'tepenin %80 aralığı', 'profesyonellerin orta bandı']) expect(html).toContain(text);
    const less = renderToStaticMarkup(<CurveLegend interval={false} span={null} />);
    expect(less).not.toContain('tepenin %80 aralığı');
    expect(less).not.toContain('profesyonellerin');
  });
});

describe('the graph of the estimate from session to session', () => {
  it('draws T after every session with the interval of its peak and the S0 of the session', () => {
    const html = renderToStaticMarkup(
      <ProgressChart
        name="Tahmin"
        entries={[
          { number: 1, target: 0.355, interval: [0.26, 0.49], s0: 0.45, title: 'Oturum 1 sonrası: tepe 0.355', detail: 'S0 0.45' },
          { number: 2, target: 0.26, interval: null, s0: 0.45, title: 'Oturum 2 sonrası: en düşük uç 0.26', detail: 'S0 0.45' },
          { number: 4, target: 0.39, interval: [0.33, 0.44], s0: 0.4, title: 'Oturum 4 sonrası: tepe 0.39', detail: 'S0 0.4' },
        ]}
      />,
    );
    expect(html).toContain('data-chart="progress"');
    expect(count(html, 'data-progress-target')).toBe(3);
    expect(count(html, 'data-progress-interval')).toBe(2);
    expect(count(html, 'data-progress-s0')).toBe(3);
    // The sessions are named by their own numbers: a session left out leaves a gap in the numbering.
    expect(html).toContain('>4<');
    expect(html).toContain('oturumun S0’ı');
    expect(renderToStaticMarkup(<ProgressChart name="Tahmin" entries={[]} />)).toBe('');
  });
});
