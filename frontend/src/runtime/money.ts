// USD amounts typed by a customer, and the balance the console warns about.
// Amounts are integer micro-USD on the wire; parsing is string and BigInt math, so no float drift.

import { ungroupDigits } from '../ui/number.ts';
import { formatDateTime } from '../ui/time.ts';

/** Shown when a typed amount uses a comma where it cannot be a thousands separator, such as "12,50". */
export const DECIMAL_COMMA_ERROR = 'Use a period (.) for decimals, e.g. 12.50.';
/**
 * The one reading of a typed USD amount, as exact micro-USD: an optional "$", digits, and up to `decimals` digits after
 * a period. A comma is read only as a thousands separator in strict groups of three ("1,250", "12,345.67"); any other
 * comma ("12,50", "1,2345") is `decimal-comma`, never dropped, since a keyboard with a decimal comma would otherwise
 * turn 12,50 into 1250.
 */
export function readUsd(text: string, decimals: number): bigint | 'decimal-comma' | 'malformed' {
  const value = ungroupDigits(text.trim().replace(/^\$/, ''));
  if (value === null) return 'decimal-comma';
  if (!new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`).test(value)) return 'malformed';
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
}
/** Micro-USD for a typed USD amount with up to six decimals ("20", "0.5", "$1,000"), or an error to show. */
export function parseUsd(text: string, { min = 1, max }: { min?: number; max: number }): { micro: number } | { error: string } {
  const micro = readUsd(text, 6);
  if (micro === 'decimal-comma') return { error: DECIMAL_COMMA_ERROR };
  if (micro === 'malformed') return { error: 'Enter a USD amount with up to six decimal places.' };
  if (micro < BigInt(min)) return { error: `Enter at least ${usdText(min, true)}.` };
  if (micro > BigInt(max)) return { error: `Enter at most ${usdText(max, true)}.` };
  return { micro: Number(micro) };
}
/**
 * The exact USD amount for an input field ("20", "0.000001"), or "$20.00" style with `symbol`. Total: a fraction of a
 * micro-dollar rounds to the nearest one, a negative amount keeps its sign ("-0.5", "-$0.50"), and a value that is
 * not finite reads "" (or "—" with `symbol`).
 */
export function usdText(micro: number, symbol = false) {
  if (!Number.isFinite(micro)) return symbol ? '—' : '';
  const rounded = Math.round(micro), sign = rounded < 0 ? '-' : '';
  const text = BigInt(Math.abs(rounded)).toString().padStart(7, '0'), fraction = text.slice(-6).replace(/0+$/, ''), whole = text.slice(0, -6);
  if (!symbol) return `${sign}${fraction ? `${whole}.${fraction}` : whole}`;
  return `${sign}$${new Intl.NumberFormat('en-US').format(BigInt(whole))}.${fraction.padEnd(2, '0')}`;
}

/**
 * `GET /balance` (docs/api-contract.md, "Customer balance"). The balance is Gray credit on chain; the other amounts
 * say how much of it is spoken for. `pending` is `queued + sealed`: usage charged to the workspace that the chain has
 * not confirmed yet. `address` has no private key and must not be sent tokens.
 */
export type Balance = {
  available_microusd: number; onchain_microusd: number; in_flight_microusd: number; in_review_microusd: number;
  pending_microusd: number; queued_microusd: number; sealed_microusd: number; debt_microusd: number; spent_microusd: number;
  address: string | null; confirmed_block: number | null; frozen: boolean;
  /** The chain refused a charge for the balance, and a newer balance has not arrived: new requests wait (absent from a gateway older than debt mode). */
  balance_unconfirmed?: boolean;
  /** The part of `debt_microusd` that is unpaid card chargeback debt, not usage (absent from a console before it: all of the debt reads as usage). */
  chargeback_debt_microusd?: number;
  /** What open private pool commitments have left to draw, already taken off `available_microusd` (absent from a console before it: 0). */
  committed_microusd?: number;
};
/**
 * `debt_microusd` split by cause: card chargeback debt and the rest, usage the balance did not cover. The chargeback part is
 * clamped to the debt, as the account's own funds rule clamps it (@gray/account `rootFunds`), so the two always add up.
 */
export function debtParts(balance: Pick<Balance, 'debt_microusd' | 'chargeback_debt_microusd'>): { usage: number; chargeback: number } {
  const chargeback = Math.min(balance.debt_microusd, Math.max(0, balance.chargeback_debt_microusd ?? 0));
  return { usage: balance.debt_microusd - chargeback, chargeback };
}
/** The credits new requests can use now: what Credits shows as available and the low-balance warning compares. */
export function availableCredits(balance: Partial<Balance> | null | undefined): number | null {
  const value = balance?.available_microusd;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
/** Whether to warn: a threshold is set and the available credits are below it. Unknown values never warn. */
export function isLowBalance(available: number | null, threshold: number | null | undefined) {
  return available != null && typeof threshold === 'number' && threshold > 0 && available < threshold;
}
/** Bounds of the workspace low-balance threshold (`Preferences.low_balance_microusd`). */
export const LOW_BALANCE_MAX_MICROUSD = 1_000_000_000_000;

// ---------------------------------------------------------------------------
// One display rule for spend, charges, holds, balances and limits: $1 and up with cents, below $1 with
// four decimals, a nonzero amount under $0.0001 as "<$0.0001". The exact amount goes in a tooltip.

const currency = (digits: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits });
const cents = currency(2), fourDigits = currency(4);
const exact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6 });
const known = (micro: number | null | undefined): micro is number => typeof micro === 'number' && Number.isFinite(micro);
/**
 * The USD value of integer micro-USD as an exact decimal ("9007199254.740991"), which `Intl.NumberFormat` formats
 * digit for digit. Dividing by 1,000,000 first makes a binary fraction: near the contract's upper bound
 * (2^53 − 1 micro-USD) the nearest one is a micro-dollar away. A value that is not a safe integer (none is in the
 * contract) is divided as before.
 */
function usdValue(micro: number): number | `${number}` {
  if (!Number.isSafeInteger(micro)) return micro / 1_000_000;
  const digits = String(Math.abs(micro)).padStart(7, '0');
  return `${micro < 0 ? '-' : ''}${digits.slice(0, -6)}.${digits.slice(-6)}` as `${number}`;
}
/** "$118.40", "$0.0092", "<$0.0001", "$0.00"; "—" when unknown. */
export function money(micro: number | null | undefined) {
  if (!known(micro)) return '—';
  const size = Math.abs(micro), sign = micro < 0 ? '-' : '';
  if (size === 0) return '$0.00';
  if (size < 100) return `${sign}<$0.0001`;
  // An amount that rounds to $1.0000 reads as $1.00.
  return (size >= 999_950 ? cents : fourDigits).format(usdValue(micro));
}
/** Two decimals always, for a column whose points line up: "$1,155.76", "$0.37", "<$0.01" above nothing, "$0.00"; "—" when unknown. */
export function moneyCents(micro: number | null | undefined) {
  if (!known(micro)) return '—';
  if (micro !== 0 && Math.abs(micro) < 10_000) return `${micro < 0 ? '-' : ''}<$0.01`;
  return cents.format(usdValue(micro));
}
/** The exact amount, to the micro-dollar, for a tooltip or an operator's figure: "$118.40231"; `unknown` when there is none. */
export const exactMoney = (micro: number | null | undefined, unknown = '') => known(micro) ? exact.format(usdValue(micro)) : unknown;

// ---------------------------------------------------------------------------
// One date-time format: "Oct 8, 2:26 PM" (or "Oct 8, 14:26" on a 24-hour clock), with the year only when it is not the
// current year; the exact ISO time goes in a tooltip. Both live in src/ui/time.ts, which every page formats through.

/** "Oct 8, 2:26 PM" or "Apr 8, 2027, 14:26" in the viewer's time zone and clock (or `timeZone`). `date` drops the time. */
export function dateTime(ms: number, { date = false, timeZone, now }: { date?: boolean; timeZone?: string; now?: number } = {}) {
  return formatDateTime(ms, { date, timeZone, now });
}
/** The exact time for a tooltip: ISO 8601 in UTC. */
export { isoTime } from '../ui/time.ts';

const usdFormats = new Map<number, Intl.NumberFormat>();
/**
 * A price in USD per 1M tokens, in one precision wherever a page prints one, list and effective prices alike: to the
 * cent from $1 ("$1.24", "$15.00"), three significant digits below ("$0.124", "$0.0599"), at most six decimals; "$0"
 * for none.
 */
export function usdPerMillion(usd: number): string {
  if (!Number.isFinite(usd)) return '—';
  if (usd === 0) return '$0';
  // A negative price (a credit) prints its size with a sign; Math.log10 of it would be NaN digits, a RangeError.
  if (usd < 0) return `-${usdPerMillion(-usd)}`;
  const decimals = usd >= 1 ? 2 : Math.min(6, Math.max(2, 2 - Math.floor(Math.log10(usd))));
  let format = usdFormats.get(decimals);
  if (!format) usdFormats.set(decimals, format = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: decimals }));
  return `$${format.format(usd)}`;
}
/**
 * A lowest–highest price range per 1M tokens (`usdPerMillion`), its two ends to the same number of decimals
 * ("$0.018–$0.020", not "$0.018–$0.02"); one price when the two are equal.
 */
export function usdPerMillionRange(low: number, high: number): string {
  if (!(high > low)) return usdPerMillion(low);
  const [a, b] = [usdPerMillion(low), usdPerMillion(high)];
  const decimals = (text: string) => text.split('.')[1]?.length ?? 0;
  const pad = (text: string, to: number) => text.includes('.') ? text + '0'.repeat(to - decimals(text)) : text;
  const to = Math.max(decimals(a), decimals(b));
  return `${pad(a, to)}–${pad(b, to)}`;
}
