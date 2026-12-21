import { fromDate, getLocalTimeZone, now, type ZonedDateTime } from '@internationalized/date';

// The value a DateTimeField edits, and back. The field keeps a ZonedDateTime (the moment and its offset), never a bare
// wall-clock time: in the hour a daylight-saving change repeats (01:30 PDT, then 01:30 PST) a wall-clock time names two
// moments, and turning it back picks one of them, so the second would save as the first. The value stored and sent
// stays epoch milliseconds (UTC); only what the field shows is local.

/** Epoch milliseconds as the field's value in `zone` (the reader's own when unset); null when empty or not a moment. */
export function toZoned(ms: number | null | undefined, zone: string = getLocalTimeZone()): ZonedDateTime | null {
  return ms == null || !Number.isFinite(ms) ? null : fromDate(new Date(ms), zone);
}
/**
 * The field's value as epoch milliseconds; null when empty. A value without a zone (React Aria hands one back when the
 * field started empty and had no zoned placeholder) is a wall-clock time in `zone`, the reader's own when unset.
 */
export function fromZoned(value: { toDate(zone: string): Date } | null | undefined, zone: string = getLocalTimeZone()): number | null {
  if (!value) return null;
  return ('timeZone' in value && typeof value.timeZone === 'string' ? value.toDate(value.timeZone) : value.toDate(zone)).getTime();
}

/** The moment an empty field starts from (today, 00:00, in `zone`): zoned, so what the reader types comes back zoned. */
export function placeholderZoned(zone: string = getLocalTimeZone()): ZonedDateTime {
  return now(zone).set({ hour: 0, minute: 0, second: 0, millisecond: 0 });
}
