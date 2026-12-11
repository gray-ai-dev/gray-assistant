// Pure, zero-I/O state and formatting helpers for `MoneyInput` (Field.tsx) and `UsageMeter` (Meter.tsx).

export const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = {
  USD: '$',
  USDM: '$',
  CAD: '$',
  AUD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CNY: '¥',
  CHF: 'CHF',
};

/**
 * Resolves the leading currency symbol and trailing unit/currency suffix for `MoneyInput`.
 * Explicit `suffix` overrides the trailing `currency` code while preserving `currency` for symbol derivation;
 * passing `null` or `""` omits either affix.
 */
export function resolveMoneyInputParts<P = string, S = string>({
  symbol,
  currency = 'USD',
  suffix,
}: {
  symbol?: P;
  currency?: string | null;
  suffix?: S;
}): { prefix: P | string | null; suffix: S | string | null } {
  const derived = typeof currency === 'string' && currency
    ? CURRENCY_SYMBOLS[currency.toUpperCase()] ?? '$'
    : '$';
  const prefix = symbol !== undefined
    ? (symbol === null || symbol === '' ? null : symbol)
    : derived;
  const rawSuffix = suffix !== undefined ? suffix : currency;
  const resolvedSuffix = rawSuffix === undefined || rawSuffix === null || rawSuffix === '' ? null : rawSuffix;
  return { prefix, suffix: resolvedSuffix };
}

export type UsageMeterTone = 'accent' | 'strong' | 'danger';

export type UsageMeterInput = {
  used: number;
  limit: number;
  label?: string;
  valueText?: string;
  currency?: string;
  period?: string;
  unit?: string;
  formatValue?: (value: number) => string;
  formatLimit?: (limit: number) => string;
  ofLabel?: string;
  tone?: UsageMeterTone;
};

export type UsageMeterComputed = {
  safeUsed: number;
  safeLimit: number;
  ariaMax: number;
  clampedValue: number;
  percent: number;
  over: boolean;
  resolvedTone: UsageMeterTone;
  usedText: string;
  limitText: string;
  suffix: string;
  readoutText: string;
  ariaLabel: string;
  ariaValueText: string;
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
 * Pure state and ARIA derivation for `UsageMeter`.
 * Clamps `clampedValue` into `[0, ariaMax]` so over-limit usage keeps valid ARIA meter bounds while `ariaValueText`
 * reports the true consumption and percentage.
 */
export function computeUsageMeter({
  used,
  limit,
  label,
  valueText,
  currency = 'USD',
  period,
  unit,
  formatValue,
  formatLimit,
  ofLabel = ' of ',
  tone,
}: UsageMeterInput): UsageMeterComputed {
  const safeUsed = Number.isFinite(used) ? Math.max(0, used) : 0;
  const safeLimit = Number.isFinite(limit) ? Math.max(0, limit) : 0;
  const ariaMax = safeLimit > 0 ? safeLimit : 1;
  const clampedValue = safeLimit > 0 ? Math.min(safeUsed, safeLimit) : 0;
  const percent = safeLimit > 0 ? Math.round((safeUsed / safeLimit) * 100) : 0;
  const over = safeLimit > 0 && safeUsed > safeLimit;
  const resolvedTone: UsageMeterTone = tone ?? (over ? 'danger' : 'accent');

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
  const ariaLabel = label ?? `${percent}% of limit`;
  const ariaValueText = valueText ?? `${readoutText} (${percent}%)`;

  return {
    safeUsed,
    safeLimit,
    ariaMax,
    clampedValue,
    percent,
    over,
    resolvedTone,
    usedText,
    limitText,
    suffix,
    readoutText,
    ariaLabel,
    ariaValueText,
  };
}

export type ShareBarLayout = {
  ratio: number;
  widthPercent: number;
  percent: number;
};

/**
 * Pure clamping and percentage derivation for `ShareBar`.
 * Safely clamps negative, >1, and non-finite fractions into `[0, 1]`.
 */
export function computeShareBar(share: number): ShareBarLayout {
  const safe = typeof share === 'number' && Number.isFinite(share) ? share : 0;
  const ratio = Math.max(0, Math.min(1, safe));
  return {
    ratio,
    widthPercent: Math.round(ratio * 1000) / 10,
    percent: Math.round(ratio * 100),
  };
}
