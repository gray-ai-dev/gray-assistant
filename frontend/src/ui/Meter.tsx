import type { CSSProperties, ReactNode } from 'react';
import { Meter as BaseMeter } from '@cloudflare/kumo/primitives/meter';
import { cx } from './cx';
import { computeShareBar, computeUsageMeter, type UsageMeterTone } from './money-meter';
import './meter.css';

/**
 * A short bar for a measure against a known maximum, e.g. a step's duration against the slowest step of the page.
 * Base UI Meter (through Kumo) owns the meter role and its values; `label` names the measure and `valueText` says the
 * value the way the page writes it ("2.31 s"). It is a picture of a figure the page also states in text. The width
 * comes from the page (5rem by default).
 */
export function Meter({ value, max, label, valueText, tone, size = 'sm', className }: {
  value: number;
  max: number;
  label: string;
  valueText?: string;
  /** `danger` for a measure of something that failed; `strong` an ink bar for a measure the row is about, e.g. a day's checks against their cap. */
  tone?: 'danger' | 'strong';
  /** `sm` a 4px hairline beside a figure; `md` an 8px bar that stands for the figure. */
  size?: 'sm' | 'md';
  className?: string;
}) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 1;
  const safeValue = Number.isFinite(value) ? Math.min(Math.max(value, 0), safeMax) : 0;
  return <BaseMeter.Root className={cx('ui-meter', className)} value={safeValue} min={0} max={safeMax}
    aria-label={label} aria-valuetext={valueText} data-tone={tone} data-size={size === 'sm' ? undefined : size}>
    <BaseMeter.Track className="ui-meter__track"><BaseMeter.Indicator className="ui-meter__bar" /></BaseMeter.Track>
  </BaseMeter.Root>;
}

export type UsageMeterProps = {
  /** Amount consumed so far (clamped for ARIA bounds when exceeding `limit`). */
  used: number;
  /** Budget or quota ceiling. */
  limit: number;
  /** Optional visible title placed beside the readout (e.g. `'Used today'`). */
  title?: ReactNode;
  /** Accessible name for the meter; defaults to `"<percent>% of limit"`. */
  label?: string;
  /** Optional explicit `aria-valuetext`; defaults to `"<readout> (<percent>%)"`. */
  valueText?: string;
  /** Currency code for money formatting (defaults to `'USD'`). Ignored when `formatValue` or `unit` is set. */
  currency?: string;
  /** Optional billing/quota period appended after the limit, e.g. `'mo'` or `'day'`. */
  period?: string;
  /** Generic unit label when measuring non-currency quantities (e.g. `'req'`, `'tokens'`, `'GB'`). */
  unit?: string;
  /** Custom formatter for the `used` amount. */
  formatValue?: (value: number) => string;
  /** Custom formatter for the `limit` amount (defaults to `formatValue` when provided). */
  formatLimit?: (limit: number) => string;
  /** Connector between `used` and `limit` (defaults to `' of '`). */
  ofLabel?: string;
  /** Optional maximum width for the meter bar, e.g. `252` or `'100%'`. */
  width?: number | string;
  /** Fill tone; defaults to `'accent'` (switches to `'danger'` automatically when `used > limit`). */
  tone?: UsageMeterTone;
  /** Two-line table layout: readout on line 1, slim 4px inline bar beside `note` on line 2. */
  compact?: boolean;
  /** Secondary metadata shown beside the slim inline bar when `compact` is true. */
  note?: ReactNode;
  className?: string;
};

/**
 * Currency or generic-unit usage readout paired with an 8px `role="meter"` progress bar.
 * Always clamps `aria-valuenow` into `[0, max]` so over-limit usage remains valid ARIA while `aria-valuetext`
 * announces the true consumption and percentage.
 */
export function UsageMeter({
  used,
  limit,
  title,
  label,
  valueText,
  currency = 'USD',
  period,
  unit,
  formatValue,
  formatLimit,
  ofLabel = ' of ',
  width,
  tone,
  compact = false,
  note,
  className,
}: UsageMeterProps) {
  const computed = computeUsageMeter({
    used,
    limit,
    label,
    valueText,
    currency,
    period,
    unit,
    formatValue,
    formatLimit,
    ofLabel,
    tone,
  });

  const readout = (
    <div className="ui-usage-meter__readout">
      <span className="ui-usage-meter__used">{computed.usedText}</span>
      <span className="ui-usage-meter__of">{ofLabel}{computed.limitText}{computed.suffix}</span>
    </div>
  );

  const bar = (
    <BaseMeter.Root
      className={cx('ui-usage-meter__meter', compact && 'ui-usage-meter__meter--inline')}
      value={computed.clampedValue}
      min={0}
      max={computed.ariaMax}
      aria-label={computed.ariaLabel}
      aria-valuetext={computed.ariaValueText}
      data-tone={computed.resolvedTone}
    >
      <BaseMeter.Track className="ui-usage-meter__track">
        <BaseMeter.Indicator className="ui-usage-meter__fill" />
      </BaseMeter.Track>
    </BaseMeter.Root>
  );

  return (
    <div
      className={cx('ui-usage-meter', compact && 'ui-usage-meter--compact', computed.over && 'ui-usage-meter--over', className)}
      style={width != null ? ({ '--usage-meter-width': typeof width === 'number' ? `${width}px` : width } as CSSProperties) : undefined}
    >
      {title != null ? (
        <div className="ui-usage-meter__header">
          <span className="ui-usage-meter__title">{title}</span>
          {readout}
        </div>
      ) : readout}
      {compact ? (
        <div className="ui-usage-meter__sub">
          {bar}
          {note != null && <span className="ui-usage-meter__note">{note}</span>}
        </div>
      ) : bar}
    </div>
  );
}

export type ShareBarProps = {
  /** Fraction in `[0, 1]` (clamped safely for negative, >1, or NaN values). */
  share: number;
  /** Accessible name for the share meter (defaults to `"<valueText> share"`). */
  label?: string;
  /** Optional formatted percentage text (defaults to rounded whole percent, e.g. `"35%"`). */
  valueText?: string;
  className?: string;
};

/** Compact inline horizontal proportion bar with clamped width, WCAG >= 3:1 borders, and tabular percentage readout. */
export function ShareBar({ share, label, valueText, className }: ShareBarProps) {
  const { widthPercent, percent } = computeShareBar(share);
  const text = valueText ?? `${percent}%`;
  return (
    <BaseMeter.Root
      className={cx('ui-share-bar', className)}
      value={widthPercent}
      min={0}
      max={100}
      aria-label={label ?? `${text} share`}
      aria-valuetext={text}
    >
      <BaseMeter.Track className="ui-share-bar__track" aria-hidden="true">
        <BaseMeter.Indicator className="ui-share-bar__fill" />
      </BaseMeter.Track>
      <span className="ui-share-bar__pct" aria-hidden="true">{text}</span>
    </BaseMeter.Root>
  );
}
