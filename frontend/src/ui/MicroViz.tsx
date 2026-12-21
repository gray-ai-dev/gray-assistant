import type { CSSProperties } from 'react';
import { cx } from './cx';
import { computeBulletCompare, computeCapacityBar, computeRangeBar } from './micro-viz-math';
import './micro-viz.css';

export type RangeBarProps = {
  /** Span start value (e.g. lowest price or p50 latency). */
  min: number;
  /** Span end value (e.g. highest price or p95/p99 latency). */
  max: number;
  /** Scale start (defaults to `0`). */
  domainMin?: number;
  /** Scale ceiling (e.g. Official price, 1.5× routing cutoff, or slowest latency). */
  domainMax: number;
  /** Optional point marker dot along the scale (e.g. p50 median or selected provider). */
  marker?: number | null;
  /** Optional vertical reference tick (e.g. Official price, 1.5× cap, or SLA limit). */
  reference?: number | null;
  referenceTone?: 'neutral' | 'warning' | 'danger' | 'accent';
  tone?: 'bar' | 'strong' | 'accent' | 'success' | 'warning' | 'danger';
  /** Accessible name describing the range. */
  label: string;
  /** Exact human-readable value text for assistive technology. */
  valueText?: string;
  /** Track width (defaults to `5.5rem` via CSS). */
  width?: number | string;
  className?: string;
};

/**
 * Compact inline range track for table cells: plots a `[min, max]` span against `[domainMin, domainMax]`
 * with an optional point marker dot and vertical reference tick (e.g. Official price, 1.5× band, or p50–p95).
 */
export function RangeBar({
  min,
  max,
  domainMin = 0,
  domainMax,
  marker,
  reference,
  referenceTone = 'neutral',
  tone = 'bar',
  label,
  valueText,
  width,
  className,
}: RangeBarProps) {
  const geom = computeRangeBar({ min, max, domainMin, domainMax, marker, reference });
  const style = width != null
    ? ({ '--micro-viz-width': typeof width === 'number' ? `${width}px` : width } as CSSProperties)
    : undefined;

  return (
    <span
      className={cx('ui-micro-viz ui-range-bar', className)}
      role="img"
      aria-label={valueText ? `${label}: ${valueText}` : label}
      style={style}
      data-tone={tone}
    >
      <span className="ui-micro-viz__track" aria-hidden="true">
        <span
          className="ui-range-bar__span"
          style={{ left: `${geom.startPct}%`, width: `${geom.widthPct}%` }}
        />
        {geom.referencePct != null && (
          <span
            className="ui-micro-viz__tick"
            data-tone={referenceTone}
            style={{ left: `${geom.referencePct}%` }}
          />
        )}
        {geom.markerPct != null && (
          <span
            className="ui-range-bar__marker"
            style={{ left: `${geom.markerPct}%` }}
          />
        )}
      </span>
    </span>
  );
}

export type BulletCompareProps = {
  /** Observed / your value. */
  actual: number;
  /** Reference / benchmark value (e.g. Gray average or target threshold). */
  benchmark: number;
  /** Optional explicit scale ceiling; defaults to `1.15 × max(actual, benchmark)`. */
  max?: number;
  /** Direction considered favorable (`'higher'` for cache hit rate, `'lower'` for price/error rate). */
  better?: 'higher' | 'lower' | 'neutral';
  /** Optional concise signed delta readout rendered beside the track (e.g. `'-18%'`, `'+12 pts'`). */
  deltaText?: string;
  label: string;
  valueText?: string;
  width?: number | string;
  className?: string;
};

/**
 * Compact inline bullet comparison for table cells: draws an `actual` bar against a vertical `benchmark`
 * reference tick with semantic tone (`good` / `bad` / `neutral`) and optional signed delta text.
 */
export function BulletCompare({
  actual,
  benchmark,
  max,
  better = 'neutral',
  deltaText,
  label,
  valueText,
  width,
  className,
}: BulletCompareProps) {
  const geom = computeBulletCompare({ actual, benchmark, max, better });
  const style = width != null
    ? ({ '--micro-viz-width': typeof width === 'number' ? `${width}px` : width } as CSSProperties)
    : undefined;

  return (
    <span
      className={cx('ui-micro-viz ui-bullet-compare', className)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={geom.scaleMax}
      aria-valuenow={Math.min(Math.max(actual, 0), geom.scaleMax)}
      aria-valuetext={valueText}
      style={style}
      data-tone={geom.tone}
    >
      <span className="ui-micro-viz__track" aria-hidden="true">
        <span className="ui-bullet-compare__fill" style={{ width: `${geom.actualPct}%` }} />
        <span className="ui-micro-viz__tick" data-tone="strong" style={{ left: `${geom.benchmarkPct}%` }} />
      </span>
      {deltaText != null && (
        <span className="ui-bullet-compare__delta" aria-hidden="true">{deltaText}</span>
      )}
    </span>
  );
}

export type CapacityBarProps = {
  /** Active in-flight utilization. */
  inUse: number;
  /** Current active concurrency or rate ceiling. */
  current: number;
  /** Original agreed ceiling; when `current < agreed`, draws a hatched throttled zone from `current` to `agreed`. */
  agreed?: number | null;
  /** Optional pending / in-doubt slots stacked immediately after `inUse`. */
  inDoubt?: number | null;
  warnRatio?: number;
  dangerRatio?: number;
  label: string;
  valueText?: string;
  width?: number | string;
  className?: string;
};

/**
 * Compact dual-ceiling utilization bar for provider and relay concurrency cells: shows `inUse` (+ optional
 * `inDoubt` pending slice) against `current`, plus a hatched throttle reduction zone when `current < agreed`.
 */
export function CapacityBar({
  inUse,
  current,
  agreed,
  inDoubt,
  warnRatio,
  dangerRatio,
  label,
  valueText,
  width,
  className,
}: CapacityBarProps) {
  const geom = computeCapacityBar({ inUse, current, agreed, inDoubt, warnRatio, dangerRatio });
  const style = width != null
    ? ({ '--micro-viz-width': typeof width === 'number' ? `${width}px` : width } as CSSProperties)
    : undefined;
  const fallbackText = `${inUse} / ${current}${geom.throttled && agreed != null ? ` (throttled from ${agreed})` : ''}`;

  return (
    <span
      className={cx('ui-micro-viz ui-capacity-bar', geom.throttled && 'ui-capacity-bar--throttled', className)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={geom.ariaMax}
      aria-valuenow={geom.clampedAriaValue}
      aria-valuetext={valueText ?? fallbackText}
      style={style}
      data-tone={geom.tone}
    >
      <span className="ui-micro-viz__track" aria-hidden="true">
        {geom.inUsePct > 0 && (
          <span className="ui-capacity-bar__used" style={{ width: `${geom.inUsePct}%` }} />
        )}
        {geom.inDoubtPct > 0 && (
          <span
            className="ui-capacity-bar__doubt"
            style={{ left: `${geom.inUsePct}%`, width: `${geom.inDoubtPct}%` }}
          />
        )}
        {geom.throttledStartPct != null && geom.throttledWidthPct > 0 && (
          <>
            <span
              className="ui-capacity-bar__throttled"
              style={{ left: `${geom.throttledStartPct}%`, width: `${geom.throttledWidthPct}%` }}
            />
            <span
              className="ui-micro-viz__tick"
              data-tone="warning"
              style={{ left: `${geom.currentPct}%` }}
            />
          </>
        )}
      </span>
    </span>
  );
}
