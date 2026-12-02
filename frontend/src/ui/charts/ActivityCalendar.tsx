import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '../cx';
import { wordsOf } from '../words';
import { ChartCard, ChartTooltip, useElementWidth } from './ChartCard';
import { clampTooltipX, computeActivityCalendarLayout, formatDayYear, type ActivityDay } from './chart-math';

export type { ActivityDay };

export const ACTIVITY_CALENDAR_LABELS = {
  longestStreak: 'Longest streak',
  streakUnit: (days: number) => (days === 1 ? ' day' : ' days'),
  avgDay: 'Avg / day',
  avgWeek: 'Avg / week',
  total: 'Total',
  weekdays: ['M', 'W', 'F'] as readonly [string, string, string],
  months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const,
  dayColumn: 'Day',
  valueColumn: 'Spend',
  fallbackTitle: 'Daily activity',
  empty: 'No activity recorded yet.',
  less: 'Less',
  more: 'More',
  windowNote: (weeks: number) => `Last ${weeks} weeks · stats cover the full range`,
  summary: (dayCount: number, formattedTotal: string) => `Daily activity for ${dayCount} days. Total ${formattedTotal}.`,
  summaryEmpty: (title: string) => `${title}. No activity recorded.`,
};
export type ActivityCalendarLabels = typeof ACTIVITY_CALENDAR_LABELS;

export type ActivityCalendarProps = {
  days: readonly ActivityDay[];
  title?: ReactNode;
  currency?: string;
  /** Custom formatter for headline stats and tooltips (overrides `currency`). */
  formatValue?: (value: number) => string;
  /** Optional custom formatter for exact daily values in tooltips/table. */
  formatDayValue?: (value: number) => string;
  tone?: 'default' | 'subtle';
  labels?: Partial<ActivityCalendarLabels>;
  className?: string;
};

function makeMoneyFormatter(currency: string, digits: number): (value: number) => string {
  try {
    const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
    return value => fmt.format(value);
  } catch {
    return value => `${value.toFixed(digits)} ${currency}`;
  }
}

/**
 * Calendar heatmap with summary stats, interactive Longest Streak tracing, 2D keyboard navigation
 * (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End`/`Escape`), clamped tooltip,
 * WCAG-stepped intensity buckets in light & dark modes, and an accessible hidden `ChartDataTable`.
 */
export function ActivityCalendar({
  days,
  title = 'Activity',
  currency = 'USD',
  formatValue,
  formatDayValue,
  tone = 'default',
  labels,
  className,
}: ActivityCalendarProps) {
  const L = { ...ACTIVITY_CALENDAR_LABELS, ...labels };
  const id = useId();
  const formatSummary = useMemo(() => formatValue ?? makeMoneyFormatter(currency, 0), [formatValue, currency]);
  const formatExact = useMemo(() => formatDayValue ?? formatValue ?? makeMoneyFormatter(currency, 2), [formatDayValue, formatValue, currency]);
  const [bodyRef, bodyWidth] = useElementWidth<HTMLDivElement>(640);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [traceStreak, setTraceStreak] = useState(false);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [tipWidth, setTipWidth] = useState(160);

  const layout = useMemo(
    () => computeActivityCalendarLayout(days, { width: bodyWidth, months: L.months }),
    [days, bodyWidth, L.months],
  );

  const cellByIndex = useMemo(() => new Map(layout.cells.map(c => [c.index, c])), [layout.cells]);

  useEffect(() => {
    if (activeIndex != null && !cellByIndex.has(activeIndex)) setActiveIndex(null);
  }, [activeIndex, cellByIndex]);

  const activeCell = activeIndex != null ? cellByIndex.get(activeIndex) ?? null : null;

  useLayoutEffect(() => {
    if (!tipRef.current) return;
    const measured = Math.round(tipRef.current.offsetWidth);
    if (measured > 0 && measured !== tipWidth) setTipWidth(measured);
  }, [activeIndex, tipWidth]);

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (layout.cells.length === 0) return;
    const firstIdx = layout.cells[0].index;
    const lastIdx = layout.cells[layout.cells.length - 1].index;
    const current = activeIndex ?? lastIdx;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = Math.min(lastIdx, current + 7);
    else if (event.key === 'ArrowLeft') next = Math.max(firstIdx, current - 7);
    else if (event.key === 'ArrowDown') next = Math.min(lastIdx, current + 1);
    else if (event.key === 'ArrowUp') next = Math.max(firstIdx, current - 1);
    else if (event.key === 'Home') next = firstIdx;
    else if (event.key === 'End') next = lastIdx;
    else if (event.key === 'Escape') {
      setActiveIndex(null);
      event.preventDefault();
      return;
    } else return;
    event.preventDefault();
    setActiveIndex(next);
  };

  const titleText = wordsOf(title) || L.fallbackTitle;
  const tableData = useMemo(() => ({
    caption: titleText,
    columns: [L.dayColumn, L.valueColumn] as const,
    rows: layout.cells.map(cell => [formatDayYear(cell.date, L.months), formatExact(cell.value)] as const),
  }), [titleText, L.dayColumn, L.valueColumn, L.months, layout.cells, formatExact]);

  const tipAnchorX = activeCell ? layout.labelWidth + activeCell.col * (layout.cellSize + layout.gap) + layout.cellSize / 2 : 0;
  const tipLeft = activeCell ? clampTooltipX(tipAnchorX, tipWidth, bodyWidth, 4) : 0;
  const tipTop = activeCell ? activeCell.row * (layout.cellSize + layout.gap) : 0;

  return (
    <ChartCard
      title={title}
      tone={tone}
      data={tableData}
      className={cx('ui-cal', className)}
    >
      <div className="ui-cal__stats">
        <button
          type="button"
          className={cx('ui-cal__stat', traceStreak && 'ui-cal__stat--active')}
          aria-pressed={traceStreak}
          disabled={layout.streak.length === 0}
          onClick={() => setTraceStreak(v => !v)}
          onPointerEnter={() => { if (layout.streak.length > 0) setTraceStreak(true); }}
          onPointerLeave={() => setTraceStreak(false)}
          onFocus={() => { if (layout.streak.length > 0) setTraceStreak(true); }}
          onBlur={() => setTraceStreak(false)}
        >
          <span className="ui-cal__stat-label">{L.longestStreak}</span>
          <span className="ui-cal__stat-value">
            {layout.empty ? '—' : `${layout.streak.length}${L.streakUnit(layout.streak.length)}`}
          </span>
        </button>
        <div className="ui-cal__stat">
          <span className="ui-cal__stat-label">{L.avgDay}</span>
          <span className="ui-cal__stat-value">{layout.empty ? '—' : formatSummary(layout.avgDay)}</span>
        </div>
        <div className="ui-cal__stat">
          <span className="ui-cal__stat-label">{L.avgWeek}</span>
          <span className="ui-cal__stat-value">{layout.empty ? '—' : formatSummary(layout.avgWeek)}</span>
        </div>
        <div className="ui-cal__stat">
          <span className="ui-cal__stat-label">{L.total}</span>
          <span className="ui-cal__stat-value">{layout.empty ? '—' : formatSummary(layout.total)}</span>
        </div>
      </div>

      {layout.empty ? (
        <div className="ui-charts-empty" role="status">{L.empty}</div>
      ) : (
        <div className="ui-cal__body" ref={bodyRef}>
          <div className="ui-cal__grid-wrap">
            <div
              className="ui-cal__weekdays"
              aria-hidden="true"
              style={{
                width: layout.labelWidth,
                gridTemplateRows: `repeat(7, ${layout.cellSize}px)`,
                rowGap: layout.gap,
              }}
            >
              <span style={{ gridRow: 1 }}>{L.weekdays[0]}</span>
              <span style={{ gridRow: 3 }}>{L.weekdays[1]}</span>
              <span style={{ gridRow: 5 }}>{L.weekdays[2]}</span>
            </div>
            <div
              className="ui-cal__grid"
              role="grid"
              aria-label={L.summary(layout.totalCount, formatSummary(layout.total))}
              aria-activedescendant={activeCell ? `${id}-cell-${activeCell.index}` : undefined}
              tabIndex={0}
              onKeyDown={handleGridKeyDown}
              onPointerLeave={() => setActiveIndex(null)}
              onBlur={() => setActiveIndex(null)}
              style={{
                gridTemplateColumns: `repeat(${layout.weeks}, ${layout.cellSize}px)`,
                gridTemplateRows: `repeat(7, ${layout.cellSize}px)`,
                gap: layout.gap,
              }}
            >
              {layout.cells.map(cell => {
                const isActive = activeIndex === cell.index;
                const isTraced = traceStreak && cell.inStreak;
                return (
                  <span
                    key={cell.index}
                    id={`${id}-cell-${cell.index}`}
                    role="gridcell"
                    aria-selected={isActive || undefined}
                    aria-label={`${formatDayYear(cell.date, L.months)}: ${formatExact(cell.value)}`}
                    className={cx(
                      'ui-cal__cell',
                      cell.level > 0 && `ui-cal__cell--l${cell.level}`,
                      cell.isMax && 'ui-cal__cell--max',
                      isTraced && 'ui-cal__cell--trace',
                      isActive && 'ui-cal__cell--active',
                    )}
                    style={{ gridColumn: cell.col + 1, gridRow: cell.row + 1 }}
                    onPointerEnter={() => setActiveIndex(cell.index)}
                    onClick={() => setActiveIndex(cell.index)}
                  />
                );
              })}
            </div>
          </div>

          {activeCell && (
            <div ref={tipRef} className="ui-cal__tooltip" style={{ left: tipLeft, top: tipTop }}>
              <ChartTooltip
                accent={activeCell.isMax}
                label={formatDayYear(activeCell.date, L.months)}
                value={formatExact(activeCell.value)}
              />
            </div>
          )}

          <div className="ui-cal__months" aria-hidden="true">
            {layout.months.map(month => (
              <span
                key={`${month.label}-${month.col}`}
                style={{ left: layout.labelWidth + month.col * (layout.cellSize + layout.gap) }}
              >
                {month.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {!layout.empty && (
        <div className="ui-cal__foot">
          {layout.shownCount < layout.totalCount ? (
            <p className="ui-cal__window">{L.windowNote(layout.weeks)}</p>
          ) : (
            <span />
          )}
          <div className="ui-cal__scale" aria-hidden="true">
            <span>{L.less}</span>
            <span className="ui-cal__cell ui-cal__scale-cell" />
            <span className="ui-cal__cell ui-cal__cell--l1 ui-cal__scale-cell" />
            <span className="ui-cal__cell ui-cal__cell--l2 ui-cal__scale-cell" />
            <span className="ui-cal__cell ui-cal__cell--l3 ui-cal__scale-cell" />
            <span className="ui-cal__cell ui-cal__cell--l4 ui-cal__scale-cell" />
            <span>{L.more}</span>
          </div>
        </div>
      )}
    </ChartCard>
  );
}
