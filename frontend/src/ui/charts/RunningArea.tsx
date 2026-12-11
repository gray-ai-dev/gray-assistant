import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { cx } from '../cx';
import { wordsOf } from '../words';
import { ChartCard, ChartLegend, ChartTooltip, useElementWidth } from './ChartCard';
import { computeRunningLayout, formatDayShort, nearestIndex, niceTicks, placeTooltipBeside, type RunningPoint } from './chart-math';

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

/** The value axis is as wide as its longest label (DESIGN.md Reports); mono digits at the meta size are about 7px. */
const gutterFor = (labels: readonly string[]) => Math.max(36, Math.max(0, ...labels.map(label => label.length)) * 7 + 12);

/**
 * A running total over a period, day by day: an ink line over a yellow fill, the previous period's running total on
 * the same day as a dashed gray line, and the latest total as a dot. Pointer and arrow keys read any day.
 */
export function RunningArea({ data, title = 'Running total', formatValue, axisFormat, height = 200, actions, labels, className }: RunningAreaProps) {
  const L = { ...RUNNING_AREA_LABELS, ...labels };
  const axis = axisFormat ?? formatValue;
  const [plotRef, viewWidth] = useElementWidth<HTMLDivElement>(640);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [tipWidth, setTipWidth] = useState(180);

  // The gutter needs the tick labels, and the ticks need only the largest total, so it is known before the layout.
  const gutter = useMemo(() => {
    let total = 0, previous = 0;
    for (const d of data) {
      if (Number.isFinite(d.value) && d.value > 0) total += d.value;
      if (d.previous != null && Number.isFinite(d.previous) && d.previous > 0) previous += d.previous;
    }
    return gutterFor(niceTicks(Math.max(total, previous)).map(axis));
  }, [data, axis]);
  const layout = useMemo(() => computeRunningLayout(data, { width: viewWidth, height, gutter }), [data, viewWidth, height, gutter]);
  const n = layout.points.length;
  const shown = activeIndex != null && activeIndex < n ? layout.points[activeIndex] : null;
  const last = n ? layout.points[n - 1] : null;

  useLayoutEffect(() => {
    if (!tipRef.current) return;
    const measured = Math.round(tipRef.current.offsetWidth);
    if (measured > 0 && measured !== tipWidth) setTipWidth(measured);
  }, [activeIndex, tipWidth]);

  const xs = useMemo(() => layout.points.map(p => p.x), [layout.points]);
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setActiveIndex(nearestIndex(xs, event.clientX - rect.left));
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    if (event.key === 'ArrowRight') setActiveIndex(i => (i == null ? 0 : Math.min(n - 1, i + 1)));
    else if (event.key === 'ArrowLeft') setActiveIndex(i => (i == null ? n - 1 : Math.max(0, i - 1)));
    else if (event.key === 'Home') setActiveIndex(0);
    else if (event.key === 'End') setActiveIndex(n - 1);
    else if (event.key === 'Escape') setActiveIndex(null);
    else return;
    event.preventDefault();
  };

  const titleText = wordsOf(title) || L.fallbackTitle;
  const blank = layout.empty || layout.zero;
  const tableData = useMemo(() => ({
    caption: titleText,
    columns: layout.hasPrevious ? [L.dayColumn, L.dayValueColumn, L.totalColumn, L.previousColumn] : [L.dayColumn, L.dayValueColumn, L.totalColumn],
    rows: layout.points.map(p => [
      formatDayShort(p.date),
      formatValue(p.value),
      formatValue(p.total),
      ...(layout.hasPrevious ? [p.previousTotal == null ? '—' : formatValue(p.previousTotal)] : []),
    ]),
  }), [titleText, L.dayColumn, L.dayValueColumn, L.totalColumn, L.previousColumn, layout.points, layout.hasPrevious, formatValue]);

  const summary = blank
    ? L.summaryEmpty(titleText)
    : `${L.summary(titleText, formatValue(layout.total), n)}${last?.previousTotal != null ? L.summaryPrevious(formatValue(last.previousTotal)) : ''}`;
  const tipLabel = shown ? formatDayShort(shown.date) : '';
  const tipValue = shown ? formatValue(shown.total) : '';
  const tipDetail = shown?.previousTotal != null ? L.tooltipPrevious(formatValue(shown.previousTotal)) : undefined;
  const tipLeft = shown ? placeTooltipBeside(shown.x, 6, tipWidth, layout.plotWidth, 10, 0) : 0;

  return (
    <ChartCard title={title} action={actions} data={blank ? undefined : tableData} className={cx('ui-running', className)}>
      {/* Measured whether or not there is a plot, so the width is known when the first figures arrive. */}
      <div ref={plotRef} className="ui-running__frame">
      {blank ? (
        <div className="ui-charts-empty" role="status">{L.empty}</div>
      ) : (
        <>
          <div
            className="ui-running__plot"
            role="img"
            aria-label={`${summary}${shown ? ` Selected: ${tipLabel}, ${tipValue}${tipDetail ? `, ${tipDetail}` : ''}.` : ''}`}
            tabIndex={0}
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={event => { if (event.pointerType === 'mouse') setActiveIndex(null); }}
            onKeyDown={handleKeyDown}
            onBlur={() => setActiveIndex(null)}
          >
            <svg className="ui-running__svg" width={viewWidth} height={height} aria-hidden="true">
              {layout.valueTicks.map(tick => (
                <g key={tick.value}>
                  <line className={tick.value === 0 ? 'ui-running__baseline' : 'ui-running__grid'} x1={0} x2={layout.plotWidth} y1={tick.y} y2={tick.y} />
                  <text className="ui-running__value" x={viewWidth} y={tick.y} textAnchor="end" dominantBaseline="middle">{axis(tick.value)}</text>
                </g>
              ))}
              {layout.area && <path className="ui-running__area" d={layout.area} />}
              {layout.previousLine && <path className="ui-running__previous" d={layout.previousLine} />}
              <path className="ui-running__line" d={layout.line} />
              {shown && <line className="ui-running__guide" x1={shown.x} x2={shown.x} y1={Math.min(shown.y, shown.previousY ?? shown.y)} y2={height} />}
              {shown?.previousY != null && <circle className="ui-running__dot ui-running__dot--previous" cx={shown.x} cy={shown.previousY} r={3.5} />}
              {shown
                ? <circle className="ui-running__dot" cx={shown.x} cy={shown.y} r={5} />
                : last && <circle className="ui-running__dot" cx={last.x} cy={last.y} r={4} />}
            </svg>
            {shown && (
              <div ref={tipRef} className="ui-running__tooltip" style={{ left: tipLeft }}>
                <ChartTooltip dot={false} label={tipLabel} value={tipValue} detail={tipDetail} />
              </div>
            )}
          </div>
          <div className="ui-running__axis" aria-hidden="true" style={{ width: layout.plotWidth }}>
            {layout.ticks.map(tick => (
              <span
                key={`${tick.index}-${tick.label}`}
                className="ui-running__tick"
                style={{ left: tick.x, transform: tick.align === 'start' ? 'translateX(-6px)' : tick.align === 'end' ? 'translateX(calc(-100% + 6px))' : 'translateX(-50%)' }}
              >
                {tick.label}
              </span>
            ))}
          </div>
        </>
      )}
      </div>
      {!blank && (
        <ChartLegend items={[
          { label: L.thisPeriod, swatch: 'area' },
          ...(layout.hasPrevious ? [{ label: L.previousPeriod, swatch: 'dash' as const }] : []),
        ]} />
      )}
    </ChartCard>
  );
}
