import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '../cx';
import { wordsOf } from '../words';
import { ChartCard } from './ChartCard';
import { computeMiniBarsLayout, computeShareBar } from './chart-math';

export type MiniBarsProps = {
  title: ReactNode;
  values: readonly number[];
  /** Custom value formatter (defaults to locale number with up to 2 fraction digits). */
  format?: (value: number) => string;
  prefix?: string;
  suffix?: string;
  note?: ReactNode;
  /** Optional destination URL for the card open link. */
  href?: string;
  /** Accessible column headings for the hidden data table. */
  columns?: readonly [string, string];
  emptyLabel?: string;
  tone?: 'default' | 'subtle';
  className?: string;
};

function defaultMiniFormat(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);
}

/**
 * Headline metric over a dense mini-bar sparkline. Hovering or keyboard-scrubbing a bar updates
 * the headline figure to that point, returning to the latest point on leave/blur.
 * Safe for empty, single-point, flat, all-zero, and NaN inputs.
 */
export function MiniBars({
  title,
  values,
  format = defaultMiniFormat,
  prefix = '',
  suffix = '',
  note,
  href,
  columns = ['Point', 'Value'],
  emptyLabel = 'No samples yet.',
  tone = 'subtle',
  className,
}: MiniBarsProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const layout = useMemo(() => computeMiniBarsLayout(values), [values]);
  const titleText = wordsOf(title) || 'Series';

  const activeBar = activeIndex != null && activeIndex < layout.bars.length ? layout.bars[activeIndex] : null;
  const displayValue = activeBar != null
    ? `${prefix}${format(activeBar.value)}${suffix}`
    : layout.latest != null
      ? `${prefix}${format(layout.latest)}${suffix}`
      : '—';

  const tableData = useMemo(() => ({
    caption: titleText,
    columns,
    rows: layout.bars.map(bar => [String(bar.index + 1), `${prefix}${format(bar.value)}${suffix}`] as const),
  }), [titleText, columns, layout.bars, prefix, format, suffix]);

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

  return (
    <ChartCard
      title={title}
      href={href}
      tone={tone}
      data={tableData}
      className={cx('ui-mini-bars', className)}
    >
      <p className="ui-mini-bars__value">{displayValue}</p>
      {layout.empty ? (
        <div className="ui-mini-bars__empty" role="status">{emptyLabel}</div>
      ) : (
        <div
          className="ui-mini-bars__strip"
          role="img"
          aria-label={`${titleText}: ${displayValue} (${layout.bars.length} samples)`}
          tabIndex={0}
          onPointerLeave={() => setActiveIndex(null)}
          onBlur={() => setActiveIndex(null)}
          onKeyDown={handleKeyDown}
        >
          {layout.bars.map(bar => (
            <span
              key={bar.index}
              className={cx(
                'ui-mini-bars__bar',
                bar.isLatest && 'ui-mini-bars__bar--latest',
                activeIndex === bar.index && 'ui-mini-bars__bar--active',
              )}
              style={{ height: `${bar.heightPercent}%` }}
              onPointerEnter={() => setActiveIndex(bar.index)}
            />
          ))}
        </div>
      )}
      {note && <p className="ui-mini-bars__note">{note}</p>}
    </ChartCard>
  );
}

export type ShareBarProps = {
  /** Fraction in `[0, 1]` (clamped safely for negative, >1, or NaN values). */
  share: number;
  /** Accessible name for the share meter (defaults to `"<percent>% share"`). */
  label?: string;
  className?: string;
};

/** Compact inline horizontal proportion bar with clamped width, WCAG >= 3:1 borders, and tabular percentage. */
export function ShareBar({ share, label, className }: ShareBarProps) {
  const { widthPercent, percent } = computeShareBar(share);
  return (
    <span
      className={cx('ui-share-bar', className)}
      role="meter"
      aria-label={label ?? `${percent}% share`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent}%`}
    >
      <span className="ui-share-bar__track" aria-hidden="true">
        <span className="ui-share-bar__fill" style={{ width: `${widthPercent}%` }} />
      </span>
      <span className="ui-share-bar__pct" aria-hidden="true">{percent}%</span>
    </span>
  );
}
