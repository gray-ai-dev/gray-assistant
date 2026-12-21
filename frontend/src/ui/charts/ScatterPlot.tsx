import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { cx } from '../cx';
import { useSlide } from '../motion';
import { wordsOf } from '../words';
import { ChartCard } from './ChartCard';
import { computeLogAxis, prepareScatterData, type ScatterInput } from './chart-math';

export type ScatterTone =
  | 'primary'
  | 'secondary'
  | 'muted'
  | 'success'
  | 'warning'
  | 'danger'
  | 'accent'
  | 'series-1'
  | 'series-2'
  | 'series-3'
  | 'series-4'
  | 'series-5'
  | 'series-6'
  | 'series-7'
  | 'series-8';

export type ScatterPoint = ScatterInput & {
  readonly tone?: ScatterTone;
  /** Renders dashed outline and softer fill for low-sample-count points. */
  readonly lowConfidence?: boolean;
  /** Optional supplementary detail line in the hover tooltip. */
  readonly detail?: string;
};

export type ScatterReferenceLine = {
  readonly axis: 'x' | 'y';
  readonly value: number;
  readonly label?: string;
  readonly tone?: 'muted' | 'warning' | 'danger' | 'success';
};

export type ScatterReferenceArea = {
  readonly x1?: number;
  readonly x2?: number;
  readonly y1?: number;
  readonly y2?: number;
  readonly label?: string;
  readonly tone?: 'danger' | 'warning' | 'success' | 'neutral';
};

export type ScatterLegendItem = {
  readonly label: string;
  readonly tone: ScatterTone;
  readonly dashed?: boolean;
};

export type ScatterPlotProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  points: readonly ScatterPoint[];
  xLabel: string;
  yLabel: string;
  zLabel?: string;
  xScale?: 'linear' | 'log';
  yScale?: 'linear' | 'log';
  xDomain?: readonly [number | 'auto' | 'dataMin' | 'dataMax', number | 'auto' | 'dataMin' | 'dataMax'];
  yDomain?: readonly [number | 'auto' | 'dataMin' | 'dataMax', number | 'auto' | 'dataMin' | 'dataMax'];
  /** Recharts ZAxis bubble area range (default `[56, 420]`). */
  zRange?: readonly [number, number];
  formatX?: (value: number) => string;
  formatY?: (value: number) => string;
  formatZ?: (value: number) => string;
  axisFormatX?: (value: number) => string;
  axisFormatY?: (value: number) => string;
  referenceLines?: readonly ScatterReferenceLine[];
  referenceAreas?: readonly ScatterReferenceArea[];
  legend?: readonly ScatterLegendItem[];
  selectedKey?: string | null;
  onPointClick?: (point: ScatterPoint) => void;
  /** Height of the Recharts plot in px (default `240`). */
  height?: number;
  empty?: string;
  className?: string;
};

export const SCATTER_TONE_COLOR: Readonly<Record<ScatterTone, string>> = {
  primary: 'var(--chart-1)',
  secondary: 'var(--chart-2)',
  muted: 'var(--chart-2)',
  success: 'var(--green)',
  warning: 'var(--amber)',
  danger: 'var(--red)',
  accent: 'var(--accent-brand)',
  'series-1': 'var(--chart-series-1)',
  'series-2': 'var(--chart-series-2)',
  'series-3': 'var(--chart-series-3)',
  'series-4': 'var(--chart-series-4)',
  'series-5': 'var(--chart-series-5)',
  'series-6': 'var(--chart-series-6)',
  'series-7': 'var(--chart-series-7)',
  'series-8': 'var(--chart-series-8)',
};

const REF_LINE_COLOR = {
  muted: 'var(--chart-2)',
  warning: 'var(--amber)',
  danger: 'var(--red)',
  success: 'var(--green)',
} as const;

const REF_AREA_FILL = {
  danger: 'var(--badge-danger-bg)',
  warning: 'var(--badge-warning-bg)',
  success: 'var(--badge-success-bg)',
  neutral: 'var(--muted-surface)',
} as const;

const FILL = { width: '100%', height: '100%' } as const;
const TICK_STYLE = { fill: 'var(--muted)', fontSize: 12 };
const X_PADDING = { left: 18, right: 18 };
const Y_PADDING = { top: 14, bottom: 14 };
const POINTER_STYLE = { cursor: 'pointer' } as const;

type TooltipState = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ScatterPoint }>;
};

function ScatterTooltipContent({
  active,
  payload,
  xLabel,
  yLabel,
  zLabel,
  formatX,
  formatY,
  formatZ,
}: TooltipState & {
  xLabel: string;
  yLabel: string;
  zLabel?: string;
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  formatZ: (value: number) => string;
}) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  const tone = point.tone ?? 'primary';
  return (
    <div className="ui-charts-tip">
      <p className="ui-charts-tip__label">
        <span aria-hidden="true" className="ui-scatter__swatch" style={{ background: SCATTER_TONE_COLOR[tone] }} />
        {point.label}
      </p>
      <div className="ui-category-bars__tip-row">
        <span className="ui-category-bars__tip-name">{xLabel}</span>
        <span className="ui-category-bars__tip-val">{formatX(point.x)}</span>
      </div>
      <div className="ui-category-bars__tip-row">
        <span className="ui-category-bars__tip-name">{yLabel}</span>
        <span className="ui-category-bars__tip-val">{formatY(point.y)}</span>
      </div>
      {point.z != null && zLabel && (
        <div className="ui-category-bars__tip-row">
          <span className="ui-category-bars__tip-name">{zLabel}</span>
          <span className="ui-category-bars__tip-val">{formatZ(point.z)}</span>
        </div>
      )}
      {point.detail && <p className="ui-charts-tip__detail">{point.detail}</p>}
    </div>
  );
}

type RawScatterShapeProps = {
  cx?: number;
  cy?: number;
  size?: number;
  payload?: ScatterPoint;
};

/**
 * Interactive 2D/3D scatter and Pareto landscape chart built on Recharts 3 (`<ScatterChart responsive>`,
 * `<YAxis width="auto">`, optional `<ZAxis>` bubble sizing, `<ReferenceLine>`, `<ReferenceArea>`, declarative
 * `<Tooltip>`). Supports linear/log scales, click-to-inspect points, reduced-motion-safe animation, and an
 * accessible hidden `ChartDataTable`.
 */
export function ScatterPlot({
  title,
  subtitle,
  action,
  points,
  xLabel,
  yLabel,
  zLabel,
  xScale = 'linear',
  yScale = 'linear',
  xDomain,
  yDomain,
  zRange = [56, 420],
  formatX = n => n.toLocaleString('en-US'),
  formatY = n => n.toLocaleString('en-US'),
  formatZ = n => n.toLocaleString('en-US'),
  axisFormatX,
  axisFormatY,
  referenceLines = [],
  referenceAreas = [],
  legend = [],
  selectedKey = null,
  onPointClick,
  height = 240,
  empty = 'No data points in this window.',
  className,
}: ScatterPlotProps) {
  const slide = useSlide();
  const reduced = 'duration' in slide && slide.duration === 0;
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const titleText = wordsOf(title) || 'Scatter plot';
  const xAxisFmt = axisFormatX ?? formatX;
  const yAxisFmt = axisFormatY ?? formatY;

  const prepared = useMemo(
    () => prepareScatterData(points, { xScale, yScale }),
    [points, xScale, yScale],
  );
  const xLogAxis = useMemo(
    () => (xScale === 'log' ? computeLogAxis(prepared.valid.map(p => p.x)) : null),
    [xScale, prepared.valid],
  );
  const yLogAxis = useMemo(
    () => (yScale === 'log' ? computeLogAxis(prepared.valid.map(p => p.y)) : null),
    [yScale, prepared.valid],
  );
  const yAxisFmtRef = useRef(yAxisFmt);
  yAxisFmtRef.current = yAxisFmt;
  const xDom0 = xDomain?.[0];
  const xDom1 = xDomain?.[1];
  const yDom0 = yDomain?.[0];
  const yDom1 = yDomain?.[1];
  const stableXDomain = useMemo(
    () => (xDom0 != null && xDom1 != null
      ? ([xDom0, xDom1] as [number | 'auto' | 'dataMin' | 'dataMax', number | 'auto' | 'dataMin' | 'dataMax'])
      : xLogAxis
        ? ([xLogAxis.domain[0], xLogAxis.domain[1]] as [number, number])
        : (['auto', 'auto'] as ['auto', 'auto'])),
    [xDom0, xDom1, xLogAxis],
  );
  const stableXTicks = useMemo(
    () => (xLogAxis && xDom0 == null && xDom1 == null ? [...xLogAxis.ticks] : undefined),
    [xLogAxis, xDom0, xDom1],
  );
  const stableYDomain = useMemo(
    () => (yDom0 != null && yDom1 != null
      ? ([yDom0, yDom1] as [number | 'auto' | 'dataMin' | 'dataMax', number | 'auto' | 'dataMin' | 'dataMax'])
      : yLogAxis
        ? ([yLogAxis.domain[0], yLogAxis.domain[1]] as [number, number])
        : (['auto', 'auto'] as ['auto', 'auto'])),
    [yDom0, yDom1, yLogAxis],
  );
  const stableYTicks = useMemo(
    () => (yLogAxis && yDom0 == null && yDom1 == null ? [...yLogAxis.ticks] : undefined),
    [yLogAxis, yDom0, yDom1],
  );
  const yFmtKey = `${yAxisFmt(0)}|${yAxisFmt(1000)}|${yDom0 ?? ''}|${yDom1 ?? ''}|${stableYTicks?.join(',') ?? ''}`;
  const stableYTickFormatter = useMemo(
    () => (v: number) => yAxisFmtRef.current(v),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [yFmtKey],
  );

  const tableData = useMemo(() => ({
    caption: titleText,
    columns: prepared.hasZ && zLabel ? ['Item', xLabel, yLabel, zLabel] : ['Item', xLabel, yLabel],
    rows: prepared.valid.map(p => [
      p.label,
      formatX(p.x),
      formatY(p.y),
      ...(prepared.hasZ && zLabel ? [p.z == null ? '—' : formatZ(p.z)] : []),
    ]),
  }), [titleText, prepared.valid, prepared.hasZ, xLabel, yLabel, zLabel, formatX, formatY, formatZ]);

  const summary = prepared.valid.length === 0
    ? `${titleText}. ${empty}`
    : `${titleText}. ${prepared.valid.length} points comparing ${xLabel} and ${yLabel}.`;

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      action={action}
      data={prepared.valid.length === 0 ? undefined : tableData}
      className={cx('ui-scatter', className)}
    >
      {legend.length > 0 && prepared.valid.length > 0 && (
        <div className="ui-category-bars__subrow">
          <span className="ui-category-bars__legend">
            {legend.map(item => (
              <span key={item.label} className="ui-category-bars__legend-key">
                <span
                  aria-hidden="true"
                  className={cx('ui-scatter__swatch', item.dashed && 'ui-scatter__swatch--dashed')}
                  style={item.dashed ? { borderColor: SCATTER_TONE_COLOR[item.tone] } : { background: SCATTER_TONE_COLOR[item.tone] }}
                />
                {item.label}
              </span>
            ))}
          </span>
        </div>
      )}
      {prepared.valid.length === 0 ? (
        <div className="ui-charts-empty" role="status">{empty}</div>
      ) : (
        <div className="ui-scatter__plot" style={{ height }} role="img" aria-label={summary}>
          <ScatterChart
            responsive
            style={FILL}
            margin={{ top: 12, right: 16, bottom: 20, left: 4 }}
            accessibilityLayer={false}
          >
            <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
            {referenceAreas.map((area, idx) => (
              <ReferenceArea
                key={`area-${idx}`}
                x1={area.x1}
                x2={area.x2}
                y1={area.y1}
                y2={area.y2}
                fill={REF_AREA_FILL[area.tone ?? 'neutral']}
                fillOpacity={0.42}
                strokeOpacity={0}
              />
            ))}
            <XAxis
              type="number"
              dataKey="x"
              name={xLabel}
              scale={xScale}
              domain={stableXDomain}
              ticks={stableXTicks}
              interval={stableXTicks ? 0 : undefined}
              padding={X_PADDING}
              minTickGap={28}
              tickLine={false}
              axisLine={{ stroke: 'var(--strong-border)' }}
              tick={TICK_STYLE}
              tickFormatter={(v: number) => xAxisFmt(v)}
              label={{ value: xLabel, position: 'insideBottom', offset: -12, fill: 'var(--muted)', fontSize: 12 }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={yLabel}
              scale={yScale}
              width="auto"
              domain={stableYDomain}
              ticks={stableYTicks}
              interval={stableYTicks ? 0 : undefined}
              padding={Y_PADDING}
              tickLine={false}
              axisLine={false}
              tick={TICK_STYLE}
              tickFormatter={stableYTickFormatter}
            />
            {prepared.hasZ && (
              <ZAxis type="number" dataKey="z" domain={[...prepared.zDomain]} range={[...zRange]} />
            )}
            {referenceLines.map((line, idx) => (
              <ReferenceLine
                key={`ref-${line.axis}-${idx}`}
                x={line.axis === 'x' ? line.value : undefined}
                y={line.axis === 'y' ? line.value : undefined}
                stroke={REF_LINE_COLOR[line.tone ?? 'muted']}
                strokeDasharray="4 3"
                strokeWidth={1.25}
                label={line.label ? { value: line.label, fill: 'var(--muted)', fontSize: 11, position: 'insideTopRight' } : undefined}
              />
            ))}
            <Tooltip
              cursor={{ stroke: 'var(--strong-border)', strokeDasharray: '3 3' }}
              isAnimationActive={false}
              content={(hovered: TooltipState) => (
                <ScatterTooltipContent
                  {...hovered}
                  xLabel={xLabel}
                  yLabel={yLabel}
                  zLabel={zLabel}
                  formatX={formatX}
                  formatY={formatY}
                  formatZ={formatZ}
                />
              )}
            />
            <Scatter
              data={[...prepared.valid]}
              isAnimationActive={!reduced}
              animationDuration={360}
              animationEasing="ease-out"
              shape={(props: unknown) => {
                const { cx: px, cy: py, size, payload } = props as RawScatterShapeProps;
                if (px == null || py == null || !Number.isFinite(px) || !Number.isFinite(py) || !payload) {
                  return <g />;
                }
                const fill = SCATTER_TONE_COLOR[payload.tone ?? 'primary'];
                const baseR = prepared.hasZ && typeof size === 'number' && size > 0
                  ? Math.max(4.5, Math.min(18, Math.sqrt(size / Math.PI)))
                  : 5.5;
                const isSelected = selectedKey != null && payload.key === selectedKey;
                const isHovered = hoveredKey === payload.key;
                const r = isSelected || isHovered ? baseR + 1.5 : baseR;
                return (
                  <g
                    className="ui-scatter__point"
                    style={onPointClick ? POINTER_STYLE : undefined}
                    onMouseEnter={() => setHoveredKey(payload.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={onPointClick ? () => onPointClick(payload) : undefined}
                  >
                    <circle
                      cx={px}
                      cy={py}
                      r={r}
                      fill={fill}
                      fillOpacity={payload.lowConfidence ? 0.26 : isSelected || isHovered ? 0.95 : 0.8}
                      stroke={isSelected ? 'var(--text)' : payload.lowConfidence ? fill : 'var(--surface)'}
                      strokeWidth={isSelected ? 2 : payload.lowConfidence ? 1.75 : 1.5}
                      strokeDasharray={payload.lowConfidence ? '3 2' : undefined}
                    />
                  </g>
                );
              }}
            />
          </ScatterChart>
        </div>
      )}
    </ChartCard>
  );
}
