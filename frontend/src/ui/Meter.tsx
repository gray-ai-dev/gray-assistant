import { Meter as BaseMeter } from '@cloudflare/kumo/primitives/meter';
import { cx } from './cx';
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
  /** Accessible name for the meter; defaults to `"<percent>% of limit"`. */
  label?: string;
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
  tone?: 'accent' | 'strong' | 'danger';
  className?: string;
};

function formatCurrencyAmount(value: number, currency: string, wholeLimit: boolean): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: wholeLimit ? 0 : 2,
      maximumFractionDigits: wholeLimit ? 0 : 2,
    }).format(value);
  } catch {
    return `${value.toLocaleString('en-US', { minimumFractionDigits: wholeLimit ? 0 : 2, maximumFractionDigits: wholeLimit ? 0 : 2 })} ${currency}`;
  }
}

function formatUnitAmount(value: number, unit: string): string {
  const digits = Number.isInteger(value) ? 0 : 2;
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value)} ${unit}`;
}

/**
 * Currency or generic-unit usage readout paired with an 8px `role="meter"` progress bar.
 * Always clamps `aria-valuenow` into `[0, max]` so over-limit usage remains valid ARIA while `aria-valuetext`
 * announces the true consumption and percentage.
 */
export function UsageMeter({
  used,
  limit,
  label,
  currency = 'USD',
  period,
  unit,
  formatValue,
  formatLimit,
  ofLabel = ' of ',
  width,
  tone,
  className,
}: UsageMeterProps) {
  const safeUsed = Number.isFinite(used) ? Math.max(0, used) : 0;
  const safeLimit = Number.isFinite(limit) ? Math.max(0, limit) : 0;
  const ariaMax = safeLimit > 0 ? safeLimit : 1;
  const clampedValue = safeLimit > 0 ? Math.min(safeUsed, safeLimit) : 0;
  const percent = safeLimit > 0 ? Math.round((safeUsed / safeLimit) * 100) : 0;
  const over = safeLimit > 0 && safeUsed > safeLimit;
  const resolvedTone = tone ?? (over ? 'danger' : 'accent');

  const usedText = formatValue
    ? formatValue(safeUsed)
    : unit
      ? new Intl.NumberFormat('en-US', { maximumFractionDigits: Number.isInteger(safeUsed) ? 0 : 2 }).format(safeUsed)
      : formatCurrencyAmount(safeUsed, currency, false);
  const limitText = formatLimit
    ? formatLimit(safeLimit)
    : formatValue
      ? formatValue(safeLimit)
      : unit
        ? formatUnitAmount(safeLimit, unit)
        : formatCurrencyAmount(safeLimit, currency, Number.isInteger(safeLimit));
  const suffix = period ? ` / ${period}` : '';
  const readoutText = `${usedText}${ofLabel}${limitText}${suffix}`;

  return (
    <div
      className={cx('ui-usage-meter', over && 'ui-usage-meter--over', className)}
      style={width != null ? { maxWidth: typeof width === 'number' ? `${width}px` : width } : undefined}
    >
      <div className="ui-usage-meter__readout">
        <span className="ui-usage-meter__used">{usedText}</span>
        <span className="ui-usage-meter__of">{ofLabel}{limitText}{suffix}</span>
      </div>
      <BaseMeter.Root
        className="ui-usage-meter__meter"
        value={clampedValue}
        min={0}
        max={ariaMax}
        aria-label={label ?? `${percent}% of limit`}
        aria-valuetext={`${readoutText} (${percent}%)`}
        data-tone={resolvedTone}
      >
        <BaseMeter.Track className="ui-usage-meter__track">
          <BaseMeter.Indicator className="ui-usage-meter__fill" />
        </BaseMeter.Track>
      </BaseMeter.Root>
    </div>
  );
}
