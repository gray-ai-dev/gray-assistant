import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cx } from '../cx';
import { useSlide } from '../motion';
import { wordsOf } from '../words';
import { ChartCard, ChartLegend, ChartTooltip } from './ChartCard';
import { buildRunningSeries, type RunningDatum, type RunningPoint } from './chart-math';

export type { RunningPoint };

export const RUNNING_AREA_LABELS = {
  thisPeriod: 'This period',
  previousPeriod: 'Previous period, same day',
  dayColumn: 'Day',
  dayValueColumn: 'That day',
  totalColumn: 'Running total',
  previousColumn: 'Previous period, running total',
  fallbackTitle: 'Running total',
  empty: 'Nothing recorded in this period.',
  tooltipPrevious: (amount: string) => `Previous period ${amount}`,
  summary: (title: string, total: string, days: number) => `${title}. ${total} over ${days} ${days === 1 ? 'day' : 'days'}.`,
  summaryPrevious: (amount: string) => ` The previous period came to ${amount} by the same day.`,
  summaryEmpty: (title: string) => `${title}. Nothing recorded.`,
};
export type RunningAreaLabels = typeof RUNNING_AREA_LABELS;

export type RunningAreaProps = {
  /** One entry per day, in date order: the day's own value, and the previous period's on the same day. */
  data: readonly RunningPoint[];
  title?: ReactNode;
  /** Exact values, for the tooltip and the table. */
  formatValue: (value: number) => string;
  /** Value axis labels (defaults to `formatValue`). */
  axisFormat?: (value: number) => string;
  /** Plot height in pixels (defaults to `200`). */
  height?: number;
  /** Controls at the right of the header (a metric switch). */
  actions?: ReactNode;
  labels?: Partial<RunningAreaLabels>;
  className?: string;
};

const FILL = { width: '100%', height: '100%' } as const;
const TICK_STYLE = { fill: 'var(--muted)', fontSize: 12 };

type TooltipState = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: RunningDatum }>;
};

function RunningAreaTooltipContent({
  active,
  payload,
  formatValue,
  tooltipPrevious,
}: TooltipState & {
  formatValue: (value: number) => string;
  tooltipPrevious: (amount: string) => string;
}) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  const detail = point.previousTotal != null ? tooltipPrevious(formatValue(point.previousTotal)) : undefined;
  return <ChartTooltip dot={false} label={point.shortDate} value={formatValue(point.total)} detail={detail} />;
}

type EndDotProps = { cx?: number; cy?: number; index?: number };

/**
 * Cumulative running total built on Recharts 3 (`<AreaChart responsive>`, scoped `<linearGradient>` via `useId()`,
 * `<YAxis width="auto">`, declarative `<Tooltip>`). Draws an ink line over a brand-yellow gradient fill, optional
 * dashed previous-period comparison line, keyboard scrubbing, and accessible `ChartDataTable`.
 */
export function RunningArea({
  data,
  title = 'Running total',
  formatValue,
  axisFormat,
  height = 200,
  actions,
  labels,
  className,
}: RunningAreaProps) {
  const L = { ...RUNNING_AREA_LABELS, ...labels };
  const axis = axisFormat ?? formatValue;
  const gradientId = `ui-running-grad-${useId().replace(/:/g, '')}`;
  const slide = useSlide();
  const reduced = 'duration' in slide && slide.duration === 0;
  const [keyboardIndex, setKeyboardIndex] = useState<number | null>(null);

  const series = useMemo(() => buildRunningSeries(data), [data]);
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
  const n = series.points.length;
  const safeKeyboardIndex = keyboardIndex != null && keyboardIndex < n ? keyboardIndex : null;
  const shown = safeKeyboardIndex != null ? series.points[safeKeyboardIndex] ?? null : null;
  const last = n > 0 ? series.points[n - 1] : null;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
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
  const blank = series.empty || series.zero;

  const tableData = useMemo(() => ({
    caption: titleText,
    columns: series.hasPrevious
      ? [L.dayColumn, L.dayValueColumn, L.totalColumn, L.previousColumn]
      : [L.dayColumn, L.dayValueColumn, L.totalColumn],
    rows: series.points.map(p => [
      p.shortDate,
      formatValue(p.value),
      formatValue(p.total),
      ...(series.hasPrevious ? [p.previousTotal == null ? '—' : formatValue(p.previousTotal)] : []),
    ]),
  }), [titleText, L.dayColumn, L.dayValueColumn, L.totalColumn, L.previousColumn, series.points, series.hasPrevious, formatValue]);

  const summary = blank
    ? L.summaryEmpty(titleText)
    : `${L.summary(titleText, formatValue(series.total), n)}${last?.previousTotal != null ? L.summaryPrevious(formatValue(last.previousTotal)) : ''}`;
  const tipLabel = shown ? shown.shortDate : '';
  const tipValue = shown ? formatValue(shown.total) : '';
  const tipDetail = shown?.previousTotal != null ? L.tooltipPrevious(formatValue(shown.previousTotal)) : undefined;

  const motion = { isAnimationActive: !reduced, animationDuration: 360, animationEasing: 'ease-out' as const };
  const plotHeight = Math.max(120, height) + 28;
  const targetDotIndex = safeKeyboardIndex ?? (n - 1);

  return (
    <ChartCard title={title} action={actions} data={blank ? undefined : tableData} className={cx('ui-running', className)}>
      <div className="ui-running__frame">
        {blank ? (
          <div className="ui-charts-empty" role="status">{L.empty}</div>
        ) : (
          <div
            className="ui-running__plot"
            role="img"
            aria-label={`${summary}${shown ? ` Selected: ${tipLabel}, ${tipValue}${tipDetail ? `, ${tipDetail}` : ''}.` : ''}`}
            tabIndex={0}
            style={{ height: plotHeight }}
            onKeyDown={handleKeyDown}
            onBlur={() => setKeyboardIndex(null)}
          >
            <AreaChart
              responsive
              style={FILL}
              data={[...series.points]}
              margin={{ top: 10, right: 4, bottom: 2, left: 6 }}
              accessibilityLayer={false}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent-brand)" stopOpacity={0.36} />
                  <stop offset="100%" stopColor="var(--accent-brand)" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
              <XAxis
                dataKey="shortDate"
                tickLine={false}
                axisLine={{ stroke: 'var(--strong-border)' }}
                interval="equidistantPreserveStart"
                minTickGap={24}
                tick={TICK_STYLE}
              />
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
              <Tooltip
                cursor={{ stroke: 'var(--chart-2)', strokeDasharray: '2 3' }}
                isAnimationActive={false}
                content={(hovered: TooltipState) => (
                  <RunningAreaTooltipContent
                    {...hovered}
                    formatValue={formatValue}
                    tooltipPrevious={L.tooltipPrevious}
                  />
                )}
              />
              {shown && (
                <ReferenceLine x={shown.shortDate} stroke="var(--chart-2)" strokeDasharray="2 3" />
              )}
              {series.hasPrevious && (
                <Area
                  type="monotone"
                  dataKey="previousTotal"
                  name={L.previousPeriod}
                  fill="none"
                  stroke="var(--chart-2)"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  dot={false}
                  activeDot={{ r: 3.5, fill: 'var(--chart-2)', stroke: 'var(--surface)', strokeWidth: 2 }}
                  connectNulls={false}
                  {...motion}
                />
              )}
              <Area
                type="monotone"
                dataKey="total"
                name={L.thisPeriod}
                stroke="var(--chart-1)"
                strokeWidth={1.75}
                fill={`url(#${gradientId})`}
                dot={({ cx: px, cy: py, index }: EndDotProps) => {
                  if (index !== targetDotIndex || px == null || py == null) return <g key={`dot-empty-${index}`} />;
                  return (
                    <circle
                      key={`dot-${index}`}
                      cx={px}
                      cy={py}
                      r={safeKeyboardIndex != null ? 5 : 4}
                      fill="var(--chart-1)"
                      stroke="var(--surface)"
                      strokeWidth={2}
                    />
                  );
                }}
                activeDot={{ r: 5, fill: 'var(--chart-1)', stroke: 'var(--surface)', strokeWidth: 2 }}
                {...motion}
              />
            </AreaChart>

            {shown && (
              <div className="ui-running__tooltip">
                <ChartTooltip dot={false} label={tipLabel} value={tipValue} detail={tipDetail} />
              </div>
            )}
          </div>
        )}
      </div>
      {!blank && (
        <ChartLegend
          items={[
            { label: L.thisPeriod, swatch: 'area' },
            ...(series.hasPrevious ? [{ label: L.previousPeriod, swatch: 'dash' as const }] : []),
          ]}
        />
      )}
    </ChartCard>
  );
}
