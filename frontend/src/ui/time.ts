// The one place the frontend turns a moment into words. Every page formats times through these functions (or the
// <When> component built on them); design-system-rules.mjs (checkTimeFormatting, t1-t5) fails on any other
// Intl.DateTimeFormat, toLocale*String, toISOString, getUTC* or hardcoded 'UTC' zone outside this file and When.tsx.
//
// Rules (DESIGN.md "Dates, times and time zones"):
// - A moment shows in the reader's own time zone and in their own clock: 17:00 on a 24-hour system, 5:00 PM on a
//   12-hour one. Neither the zone nor the hour cycle is ever fixed in page code.
// - The console's words are English, so its month names are English: the browser's English locale when it has one
//   (en-GB writes "15 Dec"), else US English. The hour cycle still comes from the browser's own default.
// - A deadline another party set or will be held to ("Ready by", "Go-live", "Quotes close") names its zone inline.
// - UTC appears only for what is defined in UTC (a UTC calendar day, a 00:00 UTC reset) and then says "UTC".
// - Stored and sent values stay epoch milliseconds or UTC ISO; only what is shown changes.

export type HourCycle = 'h11' | 'h12' | 'h23' | 'h24';

/** How a moment is shown. Pages leave these unset; tests and the client UI (which has its own language) set them. */
export type TimeStyle = {
  /** An IANA zone; the reader's own when unset. */
  timeZone?: string;
  /** A BCP 47 locale; the console's English locale (`consoleLocale`) when unset. */
  locale?: string;
  /** The reader's own (`browserHourCycle`) when unset. */
  hourCycle?: HourCycle;
};

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

/** Whether `ms` is a moment a Date can hold (finite, within ±8.64e15). */
export const isMoment = (ms: unknown): ms is number => typeof ms === 'number' && Number.isFinite(ms) && Math.abs(ms) <= 8.64e15;

let zoneRead = { at: Number.NEGATIVE_INFINITY, zone: '' };
/** The reader's IANA zone, read again at most once a second (reading it builds a formatter). */
function readerZone(): string {
  const now = Date.now();
  if (now - zoneRead.at >= 1000 || now < zoneRead.at) zoneRead = { at: now, zone: new Intl.DateTimeFormat().resolvedOptions().timeZone ?? '' };
  return zoneRead.zone;
}

const formats = new Map<string, Intl.DateTimeFormat>();
/** A cached formatter. An unknown zone (a RangeError) falls back to the reader's own rather than taking the page down. */
function format(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  // Without a zone the formatter takes the reader's at construction: the key holds the reader's offset now (it moves
  // at once) and zone (read once a second, for a change to a zone of the same offset), so a system zone change while
  // the page is open builds a new one.
  const key = `${locale}|${JSON.stringify(options)}|${options.timeZone ? '' : `${new Date().getTimezoneOffset()}|${readerZone()}`}`;
  let found = formats.get(key);
  if (!found) {
    try { found = new Intl.DateTimeFormat(locale, options); }
    catch (error) {
      if (!(error instanceof RangeError) || !options.timeZone) throw error;
      const { timeZone: _unknown, ...rest } = options;
      found = new Intl.DateTimeFormat(locale, rest);
    }
    formats.set(key, found);
  }
  return found;
}

/** The hour cycle of the reader's browser and system: "h23" shows 17:00, "h12" shows 5:00 PM. */
export function browserHourCycle(): HourCycle {
  const cycle = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle;
  return cycle === 'h11' || cycle === 'h12' || cycle === 'h23' || cycle === 'h24' ? cycle : 'h12';
}

/** Whether a BCP 47 locale tag selects Chinese (`zh`, `zh-CN`, `zh-Hans`, …). */
const isZhLocale = (locale?: string) => !!locale && /^zh(-|$)/i.test(locale);

/**
 * The BCP 47 locale the console writes dates in for the active UI language (`'en'` by default):
 * - `'zh'`: Simplified Chinese (`'zh-CN'`).
 * - `'en'` (default): the reader's first English locale (en-GB, en-AU, …), else US English (`'en-US'`).
 */
export function consoleLocale(lang: 'en' | 'zh' = 'en'): string {
  if (lang === 'zh') return 'zh-CN';
  const nav = (globalThis as { navigator?: { languages?: readonly string[]; language?: string } }).navigator;
  const matchEnglish = (tag: string): string | null => {
    try {
      const [canonical] = Intl.getCanonicalLocales(tag);
      if (canonical && /^en(-|$)/i.test(canonical)) return canonical;
    } catch { /* a malformed tag in navigator.languages: skip it */ }
    return null;
  };
  if (nav?.languages) {
    for (const tag of nav.languages) {
      const matched = matchEnglish(tag);
      if (matched) return matched;
    }
  }
  if (nav?.language) {
    const matched = matchEnglish(nav.language);
    if (matched) return matched;
  }
  return matchEnglish(new Intl.DateTimeFormat().resolvedOptions().locale) ?? 'en-US';
}

/** Whether a clock writes AM and PM: only there can a time drop its minutes ("5 PM"); "17" alone is not a time. */
const twelveHour = (cycle: HourCycle) => cycle === 'h11' || cycle === 'h12';
const resolve = (style: TimeStyle = {}) => ({ locale: style.locale ?? consoleLocale(), hourCycle: style.hourCycle ?? browserHourCycle(), timeZone: style.timeZone });
const zoned = (timeZone?: string): Intl.DateTimeFormatOptions => timeZone ? { timeZone } : {};

/** "2026-12-15", the calendar day of `ms` in the zone (the reader's own when unset): the day a date field was set to. */
export function dayKey(ms: number, timeZone?: string) {
  return format('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', ...zoned(timeZone) }).format(ms);
}
/** Whether two moments fall on the same calendar day in the zone (the reader's own when unset). */
export const isSameDay = (a: number, b: number, timeZone?: string) => isMoment(a) && isMoment(b) && dayKey(a, timeZone) === dayKey(b, timeZone);
const yearOf = (ms: number, timeZone?: string) => format('en-CA', { year: 'numeric', ...zoned(timeZone) }).format(ms);

/** The exact time for a tooltip or a `<time dateTime>`: ISO 8601 in UTC; "" when `ms` is not a moment. */
export const isoTime = (ms: number) => isMoment(ms) ? new Date(ms).toISOString() : '';

/**
 * The reader's zone as an offset from UTC, as charts and ranges name it: "GMT+8", "GMT-3:30"; "UTC" for no offset,
 * "local time" when the platform names none. Read at `atMs`, so a date across a daylight-saving change shows its own.
 */
export function formatZoneOffset(atMs: number, style: Pick<TimeStyle, 'timeZone'> = {}): string {
  if (!isMoment(atMs)) return 'local time';
  const offset = format('en-US', { timeZoneName: 'shortOffset', ...zoned(style.timeZone) }).formatToParts(atMs).find(part => part.type === 'timeZoneName')?.value;
  return !offset ? 'local time' : offset === 'GMT' || offset === 'GMT+0' ? 'UTC' : offset;
}

/**
 * The short name of the zone a moment shows in, read at that moment (EST and EDT differ): "GMT+7", "PST", "UTC";
 * "local time" when the platform names none.
 */
export function localZoneLabel(atMs: number, style: TimeStyle = {}): string {
  const { locale, timeZone } = resolve(style);
  const fallback = isZhLocale(locale) ? '当地时间' : 'local time';
  if (!isMoment(atMs)) return fallback;
  return format(locale, { timeZoneName: 'short', ...zoned(timeZone) }).formatToParts(atMs).find(part => part.type === 'timeZoneName')?.value ?? fallback;
}

export type DateTimeOptions = TimeStyle & {
  /** Now, for whether the year is shown (only when it is not this year). */
  now?: number;
  /** The date alone. */
  date?: boolean;
  /** Name the zone ("GMT+7"). */
  showZone?: boolean;
  seconds?: boolean;
  /** The hour without its minutes on a 12-hour clock ("Oct 14, 1 PM"), for a chart's ticks; a 24-hour clock keeps them
   *  ("Oct 14, 13:00"), since a bare "13" reads as a number, not a time. */
  hourOnly?: boolean;
  /** `always` writes the year whatever it is ("Nov 24, 2026"), for a date kept on record. */
  year?: 'auto' | 'always';
};

/**
 * "Dec 15, 5:00 PM" or "Dec 15, 17:00" by the reader's clock, with the year only when it is not this year's
 * ("Apr 8, 2027, 5:00 PM"); `date` drops the time, `showZone` names the zone. "—" when `ms` is not a moment.
 */
export function formatDateTime(ms: number, options: DateTimeOptions = {}): string {
  if (!isMoment(ms)) return '—';
  const { locale, hourCycle, timeZone } = resolve(options);
  const now = options.now ?? Date.now();
  const sameYear = options.year !== 'always' && isMoment(now) && yearOf(ms, timeZone) === yearOf(now, timeZone);
  return format(locale, {
    month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }),
    ...(options.date ? {} : { hour: 'numeric', ...(options.hourOnly && twelveHour(hourCycle) ? {} : { minute: '2-digit' }), hourCycle, ...(options.seconds ? { second: '2-digit' } : {}) }),
    ...(options.showZone ? { timeZoneName: 'short' } : {}),
    ...zoned(timeZone),
  }).format(ms);
}

/**
 * A deadline another party keeps or sets ("Ready by", "Go-live", "Quotes close", "Term ends", "Quote expires",
 * "Paused until"): always with its zone, "Dec 15, 5:00 PM GMT+7", so two parties in different zones read one moment.
 */
export const formatDeadline = (ms: number, options: Omit<DateTimeOptions, 'showZone' | 'date'> = {}) => formatDateTime(ms, { ...options, showZone: true });

/** A time of day alone: "5:00 PM", "17:00:05" with `seconds`, "5:00 PM GMT+7" with `showZone`. "—" when not a moment. */
export function formatTime(ms: number, options: TimeStyle & { seconds?: boolean; showZone?: boolean; hourOnly?: boolean } = {}): string {
  if (!isMoment(ms)) return '—';
  const { locale, hourCycle, timeZone } = resolve(options);
  return format(locale, {
    hour: 'numeric', ...(options.hourOnly && twelveHour(hourCycle) ? {} : { minute: '2-digit' }), hourCycle,
    ...(options.seconds ? { second: '2-digit' } : {}),
    ...(options.showZone ? { timeZoneName: 'short' } : {}),
    ...zoned(timeZone),
  }).format(ms);
}

/**
 * A moment as the panel writes one, naming its zone (the relay kit and the API speak UTC, so a bare time misleads):
 * "5:40 PM GMT+7" today, "Oct 30, 9:10 AM GMT+7" on another day, the year only when it is not this year's.
 */
export function formatClock(ms: number, options: TimeStyle & { now?: number; showZone?: boolean; seconds?: boolean } = {}): string {
  if (!isMoment(ms)) return '—';
  const now = options.now ?? Date.now();
  const showZone = options.showZone ?? true;
  return isMoment(now) && dayKey(ms, options.timeZone) === dayKey(now, options.timeZone)
    ? formatTime(ms, { ...options, showZone })
    : formatDateTime(ms, { ...options, now, showZone });
}

/** A UTC calendar day: an epoch ms at (or within) the day, or "2026-12-15". */
const utcDayMs = (day: number | string) => typeof day === 'string'
  ? /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : Number.NaN
  : day;

/**
 * A day defined in UTC (a usage bucket, a daily check, a board's go-live day): "Dec 15", the year when not this
 * year's; `label` adds " (UTC)" where nothing around it says so already. Never the reader's day: a UTC bucket read in
 * GMT-8 would print the day before.
 */
export function formatUtcDay(day: number | string, options: { now?: number; label?: boolean; locale?: string } = {}): string {
  const ms = utcDayMs(day);
  if (!isMoment(ms)) return '—';
  const text = formatDateTime(ms, { now: options.now, date: true, timeZone: 'UTC', locale: options.locale });
  return options.label ? `${text} (UTC)` : text;
}

/**
 * Start of `atMs`'s UTC calendar day (00:00 UTC) expressed in the reader's local clock so a viewer never does
 * UTC-to-local mental math:
 * - ZH: "今早 08:00 起" (UTC+8), "今日 00:00 起" (UTC+0), "昨日 16:00 起" (UTC-8).
 * - EN: "Since 08:00 local" (UTC+8), "Since 00:00 UTC" (UTC+0), "Since yest. 16:00" (UTC-8).
 */
export function formatUtcDayStartLocal(atMs: number, style: Pick<TimeStyle, 'timeZone' | 'locale'> = {}): string {
  if (!isMoment(atMs)) return '—';
  const startMs = Math.floor(atMs / DAY) * DAY;
  const zh = isZhLocale(style.locale);
  const hhmm = format('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...zoned(style.timeZone) }).format(startMs);
  const [hourStr = '0', minStr = '0'] = hhmm.split(':');
  const hour = Number(hourStr) % 24;
  const min = Number(minStr);
  const sameDay = dayKey(startMs, style.timeZone) === dayKey(atMs, style.timeZone);
  const isUtc = dayKey(startMs, style.timeZone) === dayKey(startMs, 'UTC') && hour === 0 && min === 0;
  if (zh) {
    if (!sameDay) return `昨日 ${hhmm} 起`;
    if (hour === 0 && min === 0) return `今日 ${hhmm} 起`;
    return hour < 12 ? `今早 ${hhmm} 起` : `今日 ${hhmm} 起`;
  }
  if (isUtc) return 'Since 00:00 UTC';
  return sameDay ? `Since ${hhmm} local` : `Since yest. ${hhmm}`;
}

/**
 * A UTC time as a 24-hour UTC time, "00:00 UTC", the way the API and the agent's instructions say it; `hourStart`
 * gives the start of its UTC hour ("09:00 UTC" for 09:59).
 */
export function formatUtcHour(ms: number, { hourStart = false }: { hourStart?: boolean } = {}): string {
  if (!isMoment(ms)) return '—';
  const at = hourStart ? ms - (((ms % HOUR) + HOUR) % HOUR) : ms;
  return `${format('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(at)} UTC`;
}

/**
 * A boundary defined in UTC (daily caps start over at 00:00 UTC), with the reader's own time beside it so nobody
 * does the zone arithmetic: "00:00 UTC (7:00 AM GMT+7)", or "00:00 UTC (Dec 15, 4:00 PM PST)" when the reader's day
 * differs. A reader on UTC gets "00:00 UTC" alone.
 */
export function formatUtcReset(resetsAtMs: number, options: TimeStyle & { now?: number } = {}): string {
  if (!isMoment(resetsAtMs)) return '—';
  const utc = formatUtcHour(resetsAtMs);
  const sameWall = (zone?: string) => format('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...zoned(zone) }).format(resetsAtMs);
  if (sameWall(options.timeZone) === sameWall('UTC')) return utc;
  return `${utc} (${formatClock(resetsAtMs, { ...options, showZone: true })})`;
}

/**
 * How far a moment is from now.
 * - compact (the panels' spans): "just now", "4 min ago", "2 h ago", "3 d ago"; ahead "in 40 min", "in 5 h", "in 2 d".
 * - long (prose): "40 minutes ago", "in 3 hours", "yesterday"; under 45 s "just now".
 * - status (the relay page's status lines): "3 minutes ago", "in 5 hours", "2 days ago", never more than days; under
 *   45 s "just now" behind and "in a moment" ahead.
 * "—" when either time is not a moment.
 */
export function formatRelative(ms: number, now: number, { style = 'compact', locale }: { style?: 'compact' | 'long' | 'status'; locale?: string } = {}): string {
  if (!isMoment(ms) || !isMoment(now)) return '—';
  const delta = ms - now, size = Math.abs(delta);
  const zh = isZhLocale(locale);
  if (style === 'compact') {
    if (delta <= 0) {
      if (size < MINUTE) return zh ? '刚刚' : 'just now';
      if (size < HOUR) { const n = Math.round(size / MINUTE); return zh ? `${n} 分钟前` : `${n} min ago`; }
      if (size < DAY) { const n = Math.round(size / HOUR); return zh ? `${n} 小时前` : `${n} h ago`; }
      const n = Math.round(size / DAY);
      return zh ? `${n} 天前` : `${n} d ago`;
    }
    if (size < HOUR) { const n = Math.max(1, Math.round(size / MINUTE)); return zh ? `${n} 分钟后` : `in ${n} min`; }
    if (size < DAY) { const n = Math.round(size / HOUR); return zh ? `${n} 小时后` : `in ${n} h`; }
    const n = Math.round(size / DAY);
    return zh ? `${n} 天后` : `in ${n} d`;
  }
  if (style === 'status') {
    if (size < 45_000) return delta <= 0 ? (zh ? '刚刚' : 'just now') : (zh ? '即将' : 'in a moment');
    const always = new Intl.RelativeTimeFormat(locale ?? consoleLocale(), { numeric: 'always' });
    if (size < HOUR) return always.format(Math.round(delta / MINUTE), 'minute');
    if (size < DAY) return always.format(Math.round(delta / HOUR), 'hour');
    return always.format(Math.round(delta / DAY), 'day');
  }
  const relative = new Intl.RelativeTimeFormat(locale ?? consoleLocale(), { numeric: 'auto' });
  const seconds = Math.round(delta / 1000);
  if (Math.abs(seconds) < 60) return Math.abs(seconds) < 45 ? (zh ? '刚刚' : 'just now') : relative.format(Math.sign(seconds), 'minute');
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [['minute', 60], ['hour', 24], ['day', 30], ['month', 12]];
  let amount = Math.round(seconds / 60);
  for (const [unit, next] of steps) {
    if (Math.abs(amount) < next) return relative.format(amount, unit);
    amount = Math.round(amount / next);
  }
  return relative.format(amount, 'year');
}

/** The month (0-11) and day of a chart's day: "2026-12-15" is that calendar day as written; a moment is the reader's day. */
export function calendarDay(input: Date | string | number): { month: number; day: number } {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [, month, day] = input.split('-').map(Number);
    return { month: month - 1, day };
  }
  const ms = input instanceof Date ? input.getTime() : typeof input === 'number' ? input : Date.parse(input);
  if (!isMoment(ms)) return { month: 0, day: 1 };
  const [, month, day] = dayKey(ms).split('-').map(Number);
  return { month: month - 1, day };
}

/** Milliseconds from `now` to the next whole `period` (the next minute boundary for the page clock), never 0. */
export const nextTickDelay = (now: number, period = MINUTE) => period - (((now % period) + period) % period) || period;

export type WhenKind = 'timestamp' | 'deadline' | 'date' | 'clock' | 'utc-day';
export type WhenView = { text: string; iso: string; tooltip: string };

/**
 * What `<When>` shows for a moment: its text by kind, and a tooltip with `note`, the full local time with its zone and
 * the exact UTC time. `relative`: true shows the span alone ("in 3 hours"); 'stack' puts the span before the moment
 * ("2 h ago, 12:30 PM GMT+7"), as the relay panel writes it.
 */
export function whenView(ms: number, { kind = 'timestamp', relative = false, note, now = Date.now(), ...style }: TimeStyle & { kind?: WhenKind; relative?: boolean | 'stack'; note?: string; now?: number } = {}): WhenView {
  const iso = isoTime(ms);
  if (!iso) return { text: '—', iso: '', tooltip: note ?? '' };
  const moment = kind === 'deadline' ? formatDeadline(ms, { ...style, now })
    : kind === 'date' ? formatDateTime(ms, { ...style, now, date: true })
    : kind === 'clock' ? formatClock(ms, { ...style, now })
    : kind === 'utc-day' ? formatUtcDay(ms, { now, locale: style.locale })
    : formatDateTime(ms, { ...style, now });
  const text = relative === 'stack' ? `${formatRelative(ms, now, { locale: style.locale })}${isZhLocale(style.locale) ? '，' : ', '}${moment}`
    : relative ? formatRelative(ms, now, { style: 'long', locale: style.locale })
    : moment;
  const full = kind === 'utc-day' ? formatUtcDay(ms, { now, label: true, locale: style.locale }) : formatDateTime(ms, { ...style, now, showZone: true });
  return { text, iso, tooltip: [note, full, iso].filter(Boolean).join(' · ') };
}
