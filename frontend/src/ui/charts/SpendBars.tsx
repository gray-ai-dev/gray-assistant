import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Rectangle,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
} from 'recharts';
import { Checkbox } from '../Choice';
import { cx } from '../cx';
import { useSlide } from '../motion';
import { wordsOf } from '../words';
import { ChartCard, ChartLegend, ChartTooltip } from './ChartCard';
import { buildSpendSeries, typicalRatio, type SpendBarPoint, type SpendDatum } from './chart-math';

export type { SpendBarPoint };

export const SPEND_BARS_LABELS = {
  compare: 'Compare to previous period',
  thisPeriod: 'This period',
  previousPeriod: 'Previous period',
  unusualDay: 'Unusual day',
  unusualTag: 'Unusual',
  unusualRow: '(unusual)',
  dayColumn: 'Day',
  amountColumn: 'Spend',
  previousColumn: 'Previous period',
  tooltipPrevious: (amount: string) => `Previous period ${amount}`,
  fallbackTitle: 'Spend per day',
  empty: 'No spend data for this period.',
  tooltipWithTypical: (amount: string, timesTypical: string) => `${amount} · ${timesTypical}× typical`,
  summary: (title: string, typicalAmount: string) => `${title}. Typical ${typicalAmount} per day.`,
  summaryEmpty: (title: string) => `${title}. No spend recorded.`,
  swipeHint: 'Scroll horizontally to inspect all days.',
};
export type SpendBarsLabels = typeof SPEND_BARS_LABELS;

export type SpendBarsProps = {
  data: readonly SpendBarPoint[];
  /** Optional index of a highlighted unusual day (ignored safely when out of range). */
  unusualIndex?: number;
  title?: ReactNode;
  /** Currency code used by the default value formatter (defaults to `'USD'`). */
  currency?: string;
  /** Custom value formatter (overrides currency formatting). */
  formatValue?: (value: number) => string;
  /** The value axis labels' formatter (defaults to `formatValue`), e.g. short round amounts. */
  axisFormat?: (value: number) => string;
  /** Start with previous-period comparison visible when `previous` values exist. */
  compareDefault?: boolean;
  /** Plot height in pixels (defaults to `200`). */
  height?: number;
  /** Optional controls placed at the right of the header. */
  actions?: ReactNode;
  /** Optional headline content rendered between the header and the plot. */
  lead?: ReactNode;
  /** Optional destination URL for the header open icon. */
  href?: string;
  tone?: 'default' | 'subtle';
  labels?: Partial<SpendBarsLabels>;
  className?: string;
};

const FILL = { width: '100%', height: '100%' } as const;
const TICK_STYLE = { fill: 'var(--muted)', fontSize: 12 };

function makeMoneyFormatter(currency: string): (value: number) => string {
  try {
    const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return value => fmt.format(value);
  } catch {
    return value => `${value.toFixed(2)} ${currency}`;
  }
}

type TooltipState = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: SpendDatum }>;
};

function SpendBarsTooltipContent({
  active,
  payload,
  typical,
  compare,
  format,
  labels,
}: TooltipState & {
  typical: number;
  compare: boolean;
  format: (value: number) => string;
  labels: SpendBarsLabels;
}) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  const label = `${point.shortDate}${point.unusual ? ` · ${labels.unusualTag}` : ''}`;
  const ratio = typicalRatio(point.value, typical);
  const value = ratio != null
    ? labels.tooltipWithTypical(format(point.value), ratio.toFixed(1))
    : format(point.value);
  const detail = compare && point.previous != null ? labels.tooltipPrevious(format(point.previous)) : undefined;
  return <ChartTooltip accent={point.unusual} label={label} value={value} detail={detail} />;
}

/** Previous-period overlay: a crisp dot at the prior day's value on a thin stem from the baseline. */
function PreviousStemShape(props: BarShapeProps) {
  const point = props.payload as SpendDatum | undefined;
  if (!point || point.previous == null || point.previous <= 0) return null;
  if (!Number.isFinite(props.x) || !Number.isFinite(props.y) || !Number.isFinite(props.height) || props.height <= 0) {
    return null;
  }
  const cxPos = props.x + props.width / 2;
  const bottomY = props.y + props.height;
  return (
    <g className="ui-spend-bars__prev" pointerEvents="none">
      <line
        x1={cxPos}
        y1={bottomY}
        x2={cxPos}
        y2={props.y}
        stroke="var(--chart-1)"
        strokeOpacity={0.45}
        strokeWidth={1.5}
      />
      <circle
        cx={cxPos}
        cy={props.y}
        r={4}
        fill="var(--chart-1)"
        stroke="var(--surface)"
        strokeWidth={2}
      />
    </g>
  );
}

/**
 * Daily spend bar chart built on Recharts 3 (`<ComposedChart responsive>`, `<YAxis width="auto">`, declarative
 * `<Tooltip>`). Supports unusual-day highlight, previous-period comparison stem markers, keyboard scrubbing,
 * reduced-motion-safe animation, and an accessible hidden `ChartDataTable`.
 */
export function SpendBars({
  data,
  unusualIndex,
  title = 'Total spend daily',
  currency = 'USD',
  formatValue,
  axisFormat,
  compareDefault = false,
  height = 200,
  actions,
  lead,
  href,
  tone = 'default',
  labels,
  className,
}: SpendBarsProps) {
  const L = { ...SPEND_BARS_LABELS, ...labels };
  const format = useMemo(() => formatValue ?? makeMoneyFormatter(currency), [formatValue, currency]);
  const axis = axisFormat ?? format;
  const slide = useSlide();
  const reduced = 'duration' in slide && slide.duration === 0;
  const [compare, setCompare] = useState(compareDefault);
  const [keyboardIndex, setKeyboardIndex] = useState<number | null>(null);

  const series = useMemo(
    () => buildSpendSeries(data, { unusualIndex, compare }),
    [data, unusualIndex, compare],
  );
  const axisRef = useRef(axis);
  axisRef.current = axis;
  const yDomain = useMemo<[number, number]>(() => [0, series.scaleTop], [series.scaleTop]);
  const yTicks = useMemo(() => [...series.valueTicks], [series.valueTicks]);
  const yFormatKey = yTicks.map(v => axis(v)).join('|');
  const yTickFormatter = useMemo(
    () => (value: number) => axisRef.current(value),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [yFormatKey],
  );

  const safeKeyboardIndex = keyboardIndex != null && keyboardIndex < series.points.length ? keyboardIndex : null;
  const keyboardPoint = safeKeyboardIndex != null ? series.points[safeKeyboardIndex] ?? null : null;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const n = series.points.length;
    if (n === 0) return;
    if (event.key === 'ArrowRight') setKeyboardIndex(i => (i == null ? 0 : Math.min(n - 1, i + 1)));
    else if (event.key === 'ArrowLeft') setKeyboardIndex(i => (i == null ? n - 1 : Math.max(0, i - 1)));
    else if (event.key === 'Home') setKeyboardIndex(0);
    else if (event.key === 'End') setKeyboardIndex(n - 1);
    else if (event.key === 'Escape') setKeyboardIndex(null);
    else return;
    event.preventDefault();
  };

  const titleText = wordsOf(title) || L.fallbackTitle;
  const blank = series.empty || series.allZero;

  const tableData = useMemo(() => ({
    caption: titleText,
    columns: series.hasPrevious ? [L.dayColumn, L.amountColumn, L.previousColumn] : [L.dayColumn, L.amountColumn],
    rows: series.points.map(point => [
      `${point.shortDate}${point.unusual ? ` ${L.unusualRow}` : ''}`,
      format(point.value),
      ...(series.hasPrevious ? [point.previous == null ? '—' : format(point.previous)] : []),
    ]),
  }), [titleText, L.dayColumn, L.amountColumn, L.previousColumn, L.unusualRow, series.points, series.hasPrevious, format]);

  const kbLabel = keyboardPoint ? `${keyboardPoint.shortDate}${keyboardPoint.unusual ? ` · ${L.unusualTag}` : ''}` : '';
  const kbRatio = keyboardPoint ? typicalRatio(keyboardPoint.value, series.typical) : null;
  const kbValue = keyboardPoint
    ? (kbRatio != null ? L.tooltipWithTypical(format(keyboardPoint.value), kbRatio.toFixed(1)) : format(keyboardPoint.value))
    : '';
  const kbDetail = keyboardPoint && compare && keyboardPoint.previous != null
    ? L.tooltipPrevious(format(keyboardPoint.previous))
    : undefined;

  const legendItems = [
    { label: L.thisPeriod, swatch: 'bar' as const },
    ...(compare && series.hasPrevious ? [{ label: L.previousPeriod, swatch: 'previous' as const }] : []),
    ...(series.validUnusualIndex != null ? [{ label: L.unusualDay, swatch: 'accent' as const }] : []),
  ];

  const ariaSummary = blank
    ? L.summaryEmpty(titleText)
    : `${L.summary(titleText, format(series.typical))}${keyboardPoint ? ` Selected: ${kbLabel}, ${kbValue}${kbDetail ? `, ${kbDetail}` : ''}.` : ''}`;

  const motion = { isAnimationActive: !reduced, animationDuration: 360, animationEasing: 'ease-out' as const };
  const plotHeight = Math.max(120, height) + 28;
  const showCompare = compare && series.hasPrevious;

  return (
    <ChartCard
      title={title}
      action={actions}
      href={href}
      tone={tone}
      data={blank ? undefined : tableData}
      className={cx('ui-spend-bars', className)}
    >
      {lead}
      {blank ? (
        <div className="ui-charts-empty" role="status">{L.empty}</div>
      ) : (
        <div className="ui-spend-bars__frame">
          <div
            className="ui-spend-bars__plot"
            role="img"
            aria-label={ariaSummary}
            data-compare={showCompare ? 'true' : undefined}
            tabIndex={0}
            style={{ height: plotHeight }}
            onKeyDown={handleKeyDown}
            onBlur={() => setKeyboardIndex(null)}
          >
            <ComposedChart
              responsive
              style={FILL}
              data={[...series.points]}
              margin={{ top: 10, right: 4, bottom: 2, left: 4 }}
              barCategoryGap={series.points.length > 24 ? '18%' : '26%'}
              accessibilityLayer={false}
            >
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
              <XAxis
                dataKey="shortDate"
                tickLine={false}
                axisLine={{ stroke: 'var(--strong-border)' }}
                interval="equidistantPreserveStart"
                minTickGap={24}
                tick={TICK_STYLE}
              />
              {showCompare && <XAxis xAxisId="prev" dataKey="shortDate" hide />}
              <YAxis
                orientation="right"
                width="auto"
                tickLine={false}
                axisLine={false}
                domain={yDomain}
                ticks={yTicks}
                interval={0}
                tickFormatter={yTickFormatter}
                tick={TICK_STYLE}
              />
              {series.typical > 0 && series.points.length >= 3 && (
                <ReferenceLine
                  y={series.typical}
                  stroke="var(--chart-3)"
                  strokeDasharray="3 3"
                  strokeOpacity={0.8}
                />
              )}
              <Tooltip
                cursor={{ fill: 'var(--muted-surface)', fillOpacity: 0.55 }}
                isAnimationActive={false}
                content={(hovered: TooltipState) => (
                  <SpendBarsTooltipContent
                    {...hovered}
                    typical={series.typical}
                    compare={compare}
                    format={format}
                    labels={L}
                  />
                )}
              />
              <Bar
                dataKey="value"
                name={L.thisPeriod}
                maxBarSize={series.points.length === 1 ? 56 : 40}
                {...motion}
                shape={(props: BarShapeProps) => {
                  const point = props.payload as SpendDatum | undefined;
                  const isUnusual = Boolean(point?.unusual);
                  const isKbSelected = safeKeyboardIndex != null && props.index === safeKeyboardIndex;
                  const isHighlighted = isUnusual || isKbSelected || props.isActive;
                  const isDim = safeKeyboardIndex != null && !isKbSelected;
                  const fill = isUnusual || isKbSelected
                    ? 'var(--accent-brand)'
                    : props.isActive
                      ? 'var(--chart-1)'
                      : 'var(--chart-bar)';
                  const stroke = isUnusual || isKbSelected
                    ? (isKbSelected && isUnusual ? 'var(--text)' : 'var(--accent-brand-border)')
                    : 'none';
                  return (
                    <Rectangle
                      x={props.x}
                      y={props.y}
                      width={props.width}
                      height={props.height}
                      radius={[4, 4, 0, 0]}
                      fill={fill}
                      fillOpacity={isDim ? 0.42 : 1}
                      stroke={stroke}
                      strokeWidth={isHighlighted && stroke !== 'none' ? 1 : 0}
                    />
                  );
                }}
              />
              {showCompare && (
                <Bar
                  xAxisId="prev"
                  dataKey="previous"
                  name={L.previousPeriod}
                  maxBarSize={series.points.length === 1 ? 56 : 40}
                  legendType="none"
                  tooltipType="none"
                  shape={PreviousStemShape}
                  {...motion}
                />
              )}
            </ComposedChart>

            {keyboardPoint && (
              <div className="ui-spend-bars__tooltip">
                <ChartTooltip accent={keyboardPoint.unusual} label={kbLabel} value={kbValue} detail={kbDetail} />
              </div>
            )}
          </div>
        </div>
      )}
      {!blank && (
        <div className="ui-spend-bars__foot">
          <ChartLegend items={legendItems} />
          {series.hasPrevious && (
            <Checkbox
              label={L.compare}
              checked={compare}
              onCheckedChange={setCompare}
            />
          )}
        </div>
      )}
    </ChartCard>
  );
}
