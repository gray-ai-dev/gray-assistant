// How the console writes a count or a limit: short when it is round, complete when shortening would drop digits.
const LOCALE = 'en-US';
const three = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumSignificantDigits: 3 });
const exact = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumSignificantDigits: 21 });
const grouped = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 20 });

/** Whether a number of 1,000 or more reads the same in three significant digits of compact notation: 1,000,000 is
 *  "1M" and 2,500 is "2.5K", while 32,768 would lose its last digits as "32.8K". */
export function compactsCleanly(value: number) {
  return Math.abs(value) >= 1000 && three.format(value) === exact.format(value);
}

/**
 * Typed digits with their thousands separators removed: "32,768" -> "32768", "1,250.50" -> "1250.50". A comma is read
 * only in strict groups of three after a first group of one to three digits that does not start with 0; any other comma
 * ("12,50", "1,2345", "1,000,", "0,125", "012,500") gives null, because dropping it would turn a decimal comma into a
 * number 100 or 1,000 times larger. Text without a comma is returned unchanged for the caller's own format check.
 */
export function ungroupDigits(text: string): string | null {
  if (!text.includes(',')) return text;
  return /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replaceAll(',', '') : null;
}

/** A count or limit as text: "600", "1.2K", "1M", "1T" when nothing is lost, otherwise every digit with thousands
 *  separators ("32,768"). `NumberInput` shows the same text while it is not being edited. */
export function formatCount(value: number) {
  return compactsCleanly(value) ? three.format(value) : grouped.format(value);
}

/** A figure in a summary (a report's headline, a breakdown): exact below 1,000, then compact with at most three
 *  significant digits ("117K", "32.9K", "1.2M"). Rounding is fine here; tables keep every digit. */
export function formatShort(value: number) {
  return Math.abs(value) >= 1000 ? three.format(value) : grouped.format(value);
}

const cents = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Three significant digits, trailing zeros kept, so amounts in one list read to the same precision ($0.0340 beside $0.0374).
const small = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD', minimumSignificantDigits: 3, maximumSignificantDigits: 3 });
const shortUsd = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD', notation: 'compact', maximumSignificantDigits: 3 });
// An axis' round steps under a dollar: at least two decimal places (cents), keeping sub-cent precision without trailing zeros.
const tick = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD', maximumSignificantDigits: 3 });
/** Microdollars in a summary: "$1,234.56", "$12.3K" from $10,000, and three significant digits under a dollar
 *  ("$0.0868", "$0.0340"), so small spend still shows. Billing records keep their exact amounts elsewhere. */
export function formatMoneyShort(micro: number) {
  const value = micro / 1_000_000;
  if (value === 0) return cents.format(0);
  return Math.abs(value) >= 10_000 ? shortUsd.format(value) : Math.abs(value) >= 1 ? cents.format(value) : small.format(value);
}

/** Microdollars on a chart's value axis: as `formatMoneyShort`, keeping consistent cent precision on steps under a
 *  dollar ("$0.00", "$0.05", "$0.10", "$0.15") while preserving sub-cent steps ("$0.025", "$0.075") without extra
 *  trailing zeros. */
export function formatMoneyTick(micro: number) {
  const value = micro / 1_000_000;
  if (value === 0 || !Number.isFinite(value) || Math.abs(value) >= 1) return formatMoneyShort(micro);
  const formatted = tick.format(value);
  const dot = formatted.indexOf('.');
  if (dot === -1) return `${formatted}.00`;
  const fractionDigits = formatted.length - dot - 1;
  return fractionDigits < 2 ? `${formatted}${'0'.repeat(2 - fractionDigits)}` : formatted;
}
