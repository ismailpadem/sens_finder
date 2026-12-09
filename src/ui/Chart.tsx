/**
 * The graphs of the result and history screens (spec section 14), drawn as plain SVG: nothing
 * is loaded from outside and no chart library is used.
 *
 * One hue carries what was fitted (the curve, its band, the interval of the peak); what was
 * measured is drawn in the text colour, and every label is text in a text colour. Every value
 * a graph shows also stands in a table on the same screen; hovering only brings it closer.
 */
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { CurveBand } from '../search/estimate';

export interface ChartPoint {
  sens: number;
  value: number;
  /** Two lines shown while the point is hovered or focused. */
  title: string;
  detail: string;
}

export interface ChartMarker {
  sens: number;
  label: string;
  /** 'current' is drawn in a text colour, 'target' in the hue of the curve it belongs to. */
  kind: 'current' | 'target';
}

export interface ChartSpan {
  from: number;
  to: number;
  label: string;
}

export interface CurveChartProps {
  /** What the graph shows, for screen readers and as the tooltip of the whole picture. */
  name: string;
  points: readonly ChartPoint[];
  curve: CurveBand | null;
  markers: readonly ChartMarker[];
  /** A range of sensitivities drawn as a bar at the foot of the plot: the interval of the peak. */
  interval?: ChartSpan | null;
  /** A range drawn as a wash over the whole height: the band of the professionals. */
  span?: ChartSpan | null;
  /** The vertical range, when several graphs are to share it. */
  yDomain?: readonly [number, number] | null;
  /** A small graph without marker labels and without the second row of tick labels. */
  compact?: boolean;
  /** cm/360 of a sensitivity, for the second row of tick labels. */
  cm?: ((sens: number) => number) | null;
  yTitle?: string;
}

const STEPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10];

/** Round values from low to high, at most `most` of them, at the finest step of STEPS that allows it. */
export function ticksBetween(low: number, high: number, most: number): number[] {
  if (!(high > low)) return [];
  for (const step of STEPS) {
    const first = Math.ceil(low / step - 1e-9);
    const last = Math.floor(high / step + 1e-9);
    if (last - first + 1 <= most) {
      return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => Math.round((first + i) * step * 1000) / 1000);
    }
  }
  return [];
}

/** The lowest and highest of the finite values, widened by a share of their distance on each side. */
export function paddedDomain(values: readonly number[], pad: number, least: number): [number, number] {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return [0, 1];
  const low = Math.min(...finite);
  const high = Math.max(...finite);
  const margin = Math.max((high - low) * pad, least);
  return [low - margin, high + margin];
}

/** The vertical range that holds the points and the curves of all the given graphs: several graphs drawn to one scale. */
export function sharedDomain(parts: ReadonlyArray<{ points: readonly ChartPoint[]; curve: CurveBand | null }>): [number, number] {
  const values = parts.flatMap(({ points, curve }) => [...points.map((point) => point.value), ...(curve ? [...curve.fitted, ...(curve.low ?? []), ...(curve.high ?? [])] : [])]);
  return paddedDomain([1, ...values], 0.06, 0.01);
}

const trimmed = (value: number, decimals: number): string => String(Number(value.toFixed(decimals)));

interface Hover {
  kind: 'point' | 'curve';
  index: number;
}

/** A box with two lines of text near a place of the plot, kept inside the picture. */
function Tooltip({ x, y, lines, width, height }: { x: number; y: number; lines: [string, string]; width: number; height: number }): ReactNode {
  const w = Math.max(...lines.map((line) => line.length)) * 6.1 + 18;
  const h = 40;
  const left = Math.min(Math.max(4, x - w / 2), width - w - 4);
  const top = y - h - 12 < 4 ? Math.min(y + 12, height - h - 4) : y - h - 12;
  return (
    <g pointerEvents="none">
      <rect x={left} y={top} width={w} height={h} rx={5} className="chart-tip" />
      <text x={left + 9} y={top + 16} className="chart-tip-strong">
        {lines[0]}
      </text>
      <text x={left + 9} y={top + 31} className="chart-tip-text">
        {lines[1]}
      </text>
    </g>
  );
}

export function CurveChart({ name, points, curve, markers, interval = null, span = null, yDomain = null, compact = false, cm = null, yTitle }: CurveChartProps): ReactNode {
  const [hover, setHover] = useState<Hover | null>(null);
  const svg = useRef<SVGSVGElement | null>(null);

  const width = compact ? 320 : 760;
  const height = compact ? 204 : 392;
  const m = compact ? { left: 44, right: 10, top: 10, bottom: 28 } : { left: 58, right: 18, top: 66, bottom: cm ? 58 : 44 };
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;

  const sensValues = [...points.map((point) => point.sens), ...(curve?.sens ?? []), ...markers.map((marker) => marker.sens), ...(interval ? [interval.from, interval.to] : [])].filter(
    (value) => value > 0,
  );
  if (sensValues.length === 0) return null;
  const [lx0, lx1] = paddedDomain(sensValues.map(Math.log), 0.04, 0.02);
  const [y0, y1] = yDomain ?? sharedDomain([{ points, curve }]);
  const sx = (sens: number): number => m.left + ((Math.log(sens) - lx0) / (lx1 - lx0)) * plotW;
  const sy = (value: number): number => m.top + (1 - (value - y0) / (y1 - y0)) * plotH;
  const bottom = m.top + plotH;

  const yTicks = ticksBetween(y0, y1, compact ? 5 : 7);
  const xTicks = ticksBetween(Math.exp(lx0), Math.exp(lx1), compact ? 5 : 9);
  const line = curve ? curve.sens.map((sens, i) => `${i === 0 ? 'M' : 'L'}${sx(sens).toFixed(1)},${sy(curve.fitted[i]!).toFixed(1)}`).join(' ') : '';
  const band =
    curve && curve.low && curve.high
      ? `${curve.sens.map((sens, i) => `${i === 0 ? 'M' : 'L'}${sx(sens).toFixed(1)},${sy(curve.high![i]!).toFixed(1)}`).join(' ')} ${curve.sens
          .map((sens, i) => `L${sx(sens).toFixed(1)},${sy(curve.low![i]!).toFixed(1)}`)
          .reverse()
          .join(' ')} Z`
      : '';
  const clip = `clip-${name.replace(/[^a-zA-Z0-9]/g, '')}-${compact ? 's' : 'l'}`;
  const anchorAt = (x: number): 'start' | 'middle' | 'end' => (x < m.left + 0.18 * plotW ? 'start' : x > m.left + 0.82 * plotW ? 'end' : 'middle');

  const onMove = (event: PointerEvent<SVGRectElement>): void => {
    if (!curve || !svg.current) return;
    const box = svg.current.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * width;
    const lx = lx0 + ((x - m.left) / plotW) * (lx1 - lx0);
    let nearest = 0;
    curve.sens.forEach((sens, i) => {
      if (Math.abs(Math.log(sens) - lx) < Math.abs(Math.log(curve.sens[nearest]!) - lx)) nearest = i;
    });
    setHover({ kind: 'curve', index: nearest });
  };

  const hoveredPoint = hover?.kind === 'point' ? (points[hover.index] ?? null) : null;
  const hoveredCurve = hover?.kind === 'curve' && curve ? hover.index : null;

  return (
    <div className={compact ? 'chart chart-compact' : 'chart'}>
      <svg ref={svg} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={name} data-chart={compact ? 'compact' : 'main'}>
        <title>{name}</title>
        <defs>
          <clipPath id={clip}>
            <rect x={m.left} y={m.top} width={plotW} height={plotH} />
          </clipPath>
        </defs>

        {span && span.to > Math.exp(lx0) && span.from < Math.exp(lx1) ? (
          <g data-chart-span>
            <rect x={sx(Math.max(span.from, Math.exp(lx0)))} y={m.top} width={sx(Math.min(span.to, Math.exp(lx1))) - sx(Math.max(span.from, Math.exp(lx0)))} height={plotH} className="chart-span" />
            {compact ? null : (
              <text x={(sx(Math.max(span.from, Math.exp(lx0))) + sx(Math.min(span.to, Math.exp(lx1)))) / 2} y={m.top - 8} textAnchor={anchorAt((sx(Math.max(span.from, Math.exp(lx0))) + sx(Math.min(span.to, Math.exp(lx1)))) / 2)}>
                {span.label}
              </text>
            )}
          </g>
        ) : null}

        {yTicks.map((tick) => (
          <g key={tick}>
            <line x1={m.left} x2={m.left + plotW} y1={sy(tick)} y2={sy(tick)} className={Math.abs(tick - 1) < 1e-9 ? 'chart-axis' : 'chart-grid'} />
            <text x={m.left - 8} y={sy(tick) + 4} textAnchor="end">
              {tick.toFixed(2)}
            </text>
          </g>
        ))}
        <line x1={m.left} x2={m.left + plotW} y1={bottom} y2={bottom} className="chart-axis" />
        {xTicks.map((tick) => (
          <g key={tick}>
            <line x1={sx(tick)} x2={sx(tick)} y1={bottom} y2={bottom + 4} className="chart-axis" />
            <text x={sx(tick)} y={bottom + 17} textAnchor="middle">
              {trimmed(tick, 3)}
            </text>
            {cm && !compact ? (
              <text x={sx(tick)} y={bottom + 31} textAnchor="middle" className="chart-faint">
                {cm(tick).toFixed(0)} cm
              </text>
            ) : null}
          </g>
        ))}
        {compact ? null : (
          <text x={m.left + plotW} y={height - 6} textAnchor="end">
            sens{cm ? ' · altında cm/360' : ''}
          </text>
        )}
        {yTitle && !compact ? (
          <text x={12} y={14} textAnchor="start">
            {yTitle}
          </text>
        ) : null}

        <g clipPath={`url(#${clip})`}>
          {band ? <path d={band} className="chart-band" data-chart-band /> : null}
          {markers.map((marker) => (
            <line key={marker.kind} x1={sx(marker.sens)} x2={sx(marker.sens)} y1={m.top} y2={bottom} className={marker.kind === 'target' ? 'chart-marker-target' : 'chart-marker'} data-chart-marker={marker.kind} />
          ))}
          {line ? <path d={line} className="chart-line" data-chart-line /> : null}
          {interval ? (
            <g data-chart-interval>
              <line x1={sx(interval.from)} x2={sx(interval.to)} y1={bottom - 9} y2={bottom - 9} className="chart-interval" />
              <line x1={sx(interval.from)} x2={sx(interval.from)} y1={bottom - 14} y2={bottom - 4} className="chart-interval" />
              <line x1={sx(interval.to)} x2={sx(interval.to)} y1={bottom - 14} y2={bottom - 4} className="chart-interval" />
            </g>
          ) : null}
        </g>

        {compact
          ? null
          : markers.map((marker) => (
              <text key={marker.kind} x={sx(marker.sens)} y={m.top - (marker.kind === 'current' ? 22 : 8) - (span ? 14 : 0)} textAnchor={anchorAt(sx(marker.sens))} className="chart-strong">
                {marker.label}
              </text>
            ))}

        {/* The plot answers the pointer anywhere along the curve; the points above it answer for themselves. */}
        {curve ? <rect x={m.left} y={m.top} width={plotW} height={plotH} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} /> : null}
        {hoveredCurve !== null && curve ? (
          <g pointerEvents="none">
            <line x1={sx(curve.sens[hoveredCurve]!)} x2={sx(curve.sens[hoveredCurve]!)} y1={m.top} y2={bottom} className="chart-cross" />
            <circle cx={sx(curve.sens[hoveredCurve]!)} cy={sy(curve.fitted[hoveredCurve]!)} r={4} className="chart-cross-dot" />
          </g>
        ) : null}

        {points.map((point, index) => (
          <g key={index}>
            <circle cx={sx(point.sens)} cy={sy(point.value)} r={hoveredPoint === point ? 6 : 4.5} className="chart-point" data-chart-point />
            <circle
              cx={sx(point.sens)}
              cy={sy(point.value)}
              r={13}
              fill="transparent"
              tabIndex={compact ? undefined : 0}
              aria-label={`${point.title}: ${point.detail}`}
              onPointerEnter={() => setHover({ kind: 'point', index })}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover({ kind: 'point', index })}
              onBlur={() => setHover(null)}
            />
          </g>
        ))}

        {hoveredPoint ? <Tooltip x={sx(hoveredPoint.sens)} y={sy(hoveredPoint.value)} lines={[hoveredPoint.title, hoveredPoint.detail]} width={width} height={height} /> : null}
        {hoveredCurve !== null && curve ? (
          <Tooltip
            x={sx(curve.sens[hoveredCurve]!)}
            y={sy(curve.fitted[hoveredCurve]!)}
            lines={[
              `sens ${trimmed(curve.sens[hoveredCurve]!, 3)}${cm ? ` · ${cm(curve.sens[hoveredCurve]!).toFixed(1)} cm/360` : ''}`,
              `eğri ${curve.fitted[hoveredCurve]!.toFixed(3)}${curve.low && curve.high ? ` · %80: ${curve.low[hoveredCurve]!.toFixed(3)}–${curve.high[hoveredCurve]!.toFixed(3)}` : ''}`,
            ]}
            width={width}
            height={height}
          />
        ) : null}
      </svg>
    </div>
  );
}

/** What the marks of a curve graph stand for; shown once under the large graph. */
export function CurveLegend({ interval, span }: { interval: boolean; span: string | null }): ReactNode {
  return (
    <ul className="chart-legend">
      <li>
        <svg viewBox="0 0 22 12" aria-hidden="true">
          <circle cx={11} cy={6} r={4.5} className="chart-point" />
        </svg>
        ölçülen blok
      </li>
      <li>
        <svg viewBox="0 0 22 12" aria-hidden="true">
          <line x1={1} x2={21} y1={6} y2={6} className="chart-line" />
        </svg>
        uydurulan eğri
      </li>
      <li>
        <svg viewBox="0 0 22 12" aria-hidden="true">
          <rect x={1} y={1} width={20} height={10} className="chart-band" />
        </svg>
        eğrinin %80 bandı
      </li>
      {interval ? (
        <li>
          <svg viewBox="0 0 22 12" aria-hidden="true">
            <line x1={2} x2={20} y1={6} y2={6} className="chart-interval" />
            <line x1={2} x2={2} y1={1} y2={11} className="chart-interval" />
            <line x1={20} x2={20} y1={1} y2={11} className="chart-interval" />
          </svg>
          tepenin %80 aralığı
        </li>
      ) : null}
      {span ? (
        <li>
          <svg viewBox="0 0 22 12" aria-hidden="true">
            <rect x={1} y={0} width={20} height={12} className="chart-span" />
          </svg>
          {span}
        </li>
      ) : null}
    </ul>
  );
}

export interface ProgressEntry {
  /** Number of the session among the profile's sessions. */
  number: number;
  /** T after that session, and the interval of the peak when there is one. */
  target: number;
  interval: [number, number] | null;
  /** The sensitivity in use when the session was played. */
  s0: number;
  title: string;
  detail: string;
}

/** The combined estimate after each session: T with the interval of the peak, and the S0 of the session beside it. */
export function ProgressChart({ name, entries }: { name: string; entries: readonly ProgressEntry[] }): ReactNode {
  const [hover, setHover] = useState<number | null>(null);
  if (entries.length === 0) return null;
  const width = 760;
  const height = 240;
  const m = { left: 58, right: 18, top: 14, bottom: 40 };
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;
  const [ly0, ly1] = paddedDomain(
    entries.flatMap((entry) => [entry.target, entry.s0, ...(entry.interval ?? [])]).map(Math.log),
    0.1,
    0.03,
  );
  const slot = plotW / entries.length;
  const cx = (index: number): number => m.left + slot * (index + 0.5);
  const sy = (sens: number): number => m.top + (1 - (Math.log(sens) - ly0) / (ly1 - ly0)) * plotH;
  const bottom = m.top + plotH;
  const ticks = ticksBetween(Math.exp(ly0), Math.exp(ly1), 7);
  const hovered = hover === null ? null : (entries[hover] ?? null);
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={name} data-chart="progress">
        <title>{name}</title>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={m.left} x2={m.left + plotW} y1={sy(tick)} y2={sy(tick)} className="chart-grid" />
            <text x={m.left - 8} y={sy(tick) + 4} textAnchor="end">
              {trimmed(tick, 3)}
            </text>
          </g>
        ))}
        <line x1={m.left} x2={m.left + plotW} y1={bottom} y2={bottom} className="chart-axis" />
        {entries.map((entry, index) => (
          <g key={entry.number}>
            <text x={cx(index)} y={bottom + 17} textAnchor="middle">
              {entry.number}
            </text>
            <line x1={cx(index) - 14} x2={cx(index) + 14} y1={sy(entry.s0)} y2={sy(entry.s0)} className="chart-s0" data-progress-s0 />
            {entry.interval ? <line x1={cx(index)} x2={cx(index)} y1={sy(entry.interval[0])} y2={sy(entry.interval[1])} className="chart-interval" data-progress-interval /> : null}
            <circle cx={cx(index)} cy={sy(entry.target)} r={hover === index ? 6 : 4.5} className="chart-dot" data-progress-target />
            <rect
              x={cx(index) - slot / 2}
              y={m.top}
              width={slot}
              height={plotH}
              fill="transparent"
              tabIndex={0}
              aria-label={`${entry.title}: ${entry.detail}`}
              onPointerEnter={() => setHover(index)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(index)}
              onBlur={() => setHover(null)}
            />
          </g>
        ))}
        <text x={m.left + plotW} y={height - 6} textAnchor="end">
          oturum
        </text>
        {hovered && hover !== null ? <Tooltip x={cx(hover)} y={sy(hovered.target)} lines={[hovered.title, hovered.detail]} width={width} height={height} /> : null}
      </svg>
      <ul className="chart-legend">
        <li>
          <svg viewBox="0 0 22 12" aria-hidden="true">
            <circle cx={11} cy={6} r={4.5} className="chart-dot" />
          </svg>
          o oturumdan sonraki tahmin (T)
        </li>
        <li>
          <svg viewBox="0 0 22 12" aria-hidden="true">
            <line x1={11} x2={11} y1={0} y2={12} className="chart-interval" />
          </svg>
          tepenin %80 aralığı
        </li>
        <li>
          <svg viewBox="0 0 22 12" aria-hidden="true">
            <line x1={2} x2={20} y1={6} y2={6} className="chart-s0" />
          </svg>
          oturumun S0’ı
        </li>
      </ul>
    </div>
  );
}
