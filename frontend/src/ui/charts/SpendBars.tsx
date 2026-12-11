import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Checkbox } from '../Choice';
import { cx } from '../cx';
import { wordsOf } from '../words';
import { ChartCard, ChartLegend, ChartTooltip, useElementWidth } from './ChartCard';
import { computeSpendBarsLayout, formatDayShort, placeTooltipBeside, typicalRatio, type SpendBarPoint } from './chart-math';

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

function makeMoneyFormatter(currency: string): (value: number) => string {
  try {
    const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return value => fmt.format(value);
  } catch {
    return value => `${value.toFixed(2)} ${currency}`;
  }
}

/**
 * Daily spend bar chart with the previous period as a dot on a stem per day, dynamic X-axis ticks for any series length
 * (`n >= 0`), clamped hover and keyboard-scrub tooltip, accessible hidden `ChartDataTable`, and WCAG >= 3:1 bar contrast.
 */
export function SpendBars({
  data,
  unusualIndex,
  title = 'Total spend daily',
  currency = 'USD',
  formatValue,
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
  const [scrollerRef, viewWidth] = useElementWidth<HTMLDivElement>(640);
  const [compare, setCompare] = useState(compareDefault);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [tipWidth, setTipWidth] = useState(180);

  const layout = useMemo(
    () => computeSpendBarsLayout(data, { width: viewWidth, height, unusualIndex, compare }),
    [data, viewWidth, height, unusualIndex, compare],
  );

  // Reset out-of-range active index if dataset shrinks.
  useEffect(() => {
    if (activeIndex != null && activeIndex >= layout.bars.length) setActiveIndex(null);
  }, [activeIndex, layout.bars.length]);

  // Open scrolled to the most recent days when horizontally scrollable.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el || !layout.scrolls) {
      setScrollLeft(0);
      return;
    }
    el.scrollLeft = el.scrollWidth;
    setScrollLeft(el.scrollLeft);
  }, [layout.scrolls, layout.plotWidth, scrollerRef]);

  // Keep keyboard-scrubbed bar in view when scrollable.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !layout.scrolls || activeIndex == null) return;
    const bar = layout.bars[activeIndex];
    if (!bar) return;
    if (bar.centerX < el.scrollLeft + 24) el.scrollLeft = Math.max(0, bar.centerX - 24);
    else if (bar.centerX > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = bar.centerX - el.clientWidth + 24;
    setScrollLeft(el.scrollLeft);
  }, [activeIndex, layout.bars, layout.scrolls, scrollerRef]);

  const shownIndex = activeIndex ?? (viewWidth >= 520 ? layout.validUnusualIndex : null);
  const shownBar = shownIndex != null ? layout.bars[shownIndex] ?? null : null;

  useLayoutEffect(() => {
    if (!tipRef.current) return;
    const measured = Math.round(tipRef.current.offsetWidth);
    if (measured > 0 && measured !== tipWidth) setTipWidth(measured);
  }, [shownIndex, tipWidth]);

  const nearestBar = useCallback((clientX: number, target: Element) => {
    if (layout.bars.length === 0) return null;
    const rect = target.getBoundingClientRect();
    const x = clientX - rect.left;
    let best = 0;
    let bestDist = Infinity;
    for (const bar of layout.bars) {
      const d = Math.abs(bar.centerX - x);
      if (d < bestDist) {
        bestDist = d;
        best = bar.index;
      }
    }
    return best;
  }, [layout.bars]);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    setActiveIndex(nearestBar(event.clientX, event.currentTarget));
  };
  const handlePointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') setActiveIndex(null);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const n = layout.bars.length;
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
  // Nothing spent in this period or the one before: said in words, not drawn as a row of empty bars.
  const allZero = !layout.empty && layout.maxValue <= 0 && !layout.bars.some(bar => (bar.previous ?? 0) > 0);
  const tableData = useMemo(() => ({
    caption: titleText,
    columns: layout.hasPrevious ? [L.dayColumn, L.amountColumn, L.previousColumn] : [L.dayColumn, L.amountColumn],
    rows: layout.bars.map(bar => [
      `${formatDayShort(bar.date)}${bar.unusual ? ` ${L.unusualRow}` : ''}`,
      format(bar.value),
      ...(layout.hasPrevious ? [bar.previous == null ? '—' : format(bar.previous)] : []),
    ]),
  }), [titleText, L.dayColumn, L.amountColumn, L.previousColumn, L.unusualRow, layout.bars, layout.hasPrevious, format]);

  const tooltipLabel = shownBar ? `${formatDayShort(shownBar.date)}${shownBar.unusual ? ` · ${L.unusualTag}` : ''}` : '';
  const ratio = shownBar ? typicalRatio(shownBar.value, layout.typical) : null;
  const tooltipValue = shownBar
    ? (ratio != null ? L.tooltipWithTypical(format(shownBar.value), ratio.toFixed(1)) : format(shownBar.value))
    : '';
  const tooltipDetail = shownBar && compare && shownBar.previous != null ? L.tooltipPrevious(format(shownBar.previous)) : undefined;
  const tooltipLeft = shownBar
    ? placeTooltipBeside(shownBar.centerX - (layout.scrolls ? scrollLeft : 0), shownBar.width / 2, tipWidth, viewWidth, 12, 4)
    : 0;
  const tooltipVisible = shownBar != null && (
    !layout.scrolls ||
    (shownBar.centerX - scrollLeft >= -4 && shownBar.centerX - scrollLeft <= viewWidth + 4)
  );

  const legendItems = [
    { label: L.thisPeriod, swatch: 'bar' as const },
    ...(compare && layout.hasPrevious ? [{ label: L.previousPeriod, swatch: 'previous' as const }] : []),
    ...(layout.validUnusualIndex != null ? [{ label: L.unusualDay, swatch: 'accent' as const }] : []),
  ];

  const ariaSummary = layout.empty || allZero
    ? L.summaryEmpty(titleText)
    : `${L.summary(titleText, format(layout.typical))}${shownBar ? ` Selected: ${tooltipLabel}, ${tooltipValue}${tooltipDetail ? `, ${tooltipDetail}` : ''}.` : ''}`;

  return (
    <ChartCard
      title={title}
      action={actions}
      href={href}
      tone={tone}
      data={tableData}
      className={cx('ui-spend-bars', className)}
    >
      {lead}
      {layout.empty || allZero ? (
        <div className="ui-charts-empty" role="status">{L.empty}</div>
      ) : (
        <div className="ui-spend-bars__frame">
          <div
            ref={scrollerRef}
            className={cx('ui-spend-bars__scroller', layout.scrolls && 'ui-spend-bars__scroller--scroll')}
            onScroll={layout.scrolls ? event => setScrollLeft(event.currentTarget.scrollLeft) : undefined}
          >
            <div className="ui-spend-bars__inner" style={{ width: layout.scrolls ? layout.plotWidth : '100%' }}>
              <div
                className="ui-spend-bars__plot"
                role="img"
                aria-label={ariaSummary}
                tabIndex={0}
                onPointerMove={handlePointerMove}
                onPointerDown={handlePointerMove}
                onPointerLeave={handlePointerLeave}
                onKeyDown={handleKeyDown}
                onBlur={() => setActiveIndex(null)}
              >
                <div className="ui-spend-bars__bars" style={{ height }}>
                  {layout.bars.map(bar => {
                    const isActive = activeIndex === bar.index;
                    const isDim = activeIndex != null && !isActive;
                    return (
                      <div
                        key={bar.index}
                        className={cx(
                          'ui-spend-bars__slot',
                          isActive && 'ui-spend-bars__slot--active',
                          isDim && 'ui-spend-bars__slot--dim',
                        )}
                        style={{ left: bar.left, width: bar.width }}
                      >
                        <span
                          className={cx('ui-spend-bars__bar', bar.unusual && 'ui-spend-bars__bar--unusual')}
                          style={{ height: bar.height }}
                        />
                        {/* The previous period's day: a dot at its value on a thin stem from the axis, so it reads
                            whether it was higher or lower than this day's bar. */}
                        {compare && bar.previousHeight != null && (
                          <span
                            className="ui-spend-bars__prev"
                            style={{ height: bar.previousHeight }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="ui-spend-bars__axis" aria-hidden="true">
                {layout.ticks.map(tick => (
                  <span
                    key={`${tick.index}-${tick.label}`}
                    className="ui-spend-bars__tick"
                    style={{
                      left: tick.x,
                      transform: tick.align === 'start' ? 'none' : tick.align === 'end' ? 'translateX(-100%)' : 'translateX(-50%)',
                    }}
                  >
                    {tick.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
          {tooltipVisible && shownBar && (
            <div ref={tipRef} className="ui-spend-bars__tooltip" style={{ left: tooltipLeft }}>
              <ChartTooltip accent={shownBar.unusual} label={tooltipLabel} value={tooltipValue} detail={tooltipDetail} />
            </div>
          )}
        </div>
      )}
      {layout.scrolls && !allZero && <p className="ui-spend-bars__hint">{L.swipeHint}</p>}
      {!layout.empty && !allZero && (
        <div className="ui-spend-bars__foot">
          <ChartLegend items={legendItems} />
          {layout.hasPrevious && (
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
