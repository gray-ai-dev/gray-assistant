import type { Locale } from '../runtime/locale';
import { useLocale } from '../runtime/locale-context';
import { Tooltip } from './Tooltip';
import { consoleLocale, whenView, type WhenKind } from './time';
import { useNow } from './useNow';

export type WhenProps = {
  /** Epoch milliseconds. */
  ms: number;
  /**
   * timestamp "Dec 15, 5:00 PM" (default); date "Dec 15"; deadline "Dec 15, 5:00 PM GMT+7", for any time another party
   * keeps or sets; clock "5:00 PM GMT+7" today, with its day otherwise; utc-day "Dec 15" for a day defined in UTC.
   */
  kind?: WhenKind;
  /** true: "in 3 hours" alone; 'stack': "2 h ago, 12:30 PM GMT+7". Kept current by the page's one clock. */
  relative?: boolean | 'stack';
  /** First in the tooltip, e.g. the round an hour is. One tooltip per element, since nested ones open together. */
  note?: string;
  /** An IANA zone, where the moment belongs to a place other than the reader's. */
  timeZone?: string;
  /** Optional BCP 47 locale override (e.g. `'zh-CN'` when the page is displayed in Chinese). */
  locale?: string;
  /** Optional UI language override (`'en'` | `'zh'`); defaults to the active `useLocale()` language. */
  lang?: Locale;
};

/**
 * A moment on a page, in the reader's zone and clock: a `<time>` with the exact UTC time as its `dateTime`, and a
 * tooltip with the full local time, its zone and the exact UTC time.
 */
export function When({ ms, kind = 'timestamp', relative = false, note, timeZone, locale, lang }: WhenProps) {
  const { locale: activeLocale } = useLocale();
  const resolvedLocale = locale ?? consoleLocale(lang ?? activeLocale);
  // Only a span or a clock's "today" changes with the time; a plain timestamp reads now without re-rendering.
  const now = useNow(60_000, relative !== false || kind === 'clock' || kind === 'deadline');
  const view = whenView(ms, { kind, relative, note, timeZone, locale: resolvedLocale, now });
  return <Tooltip content={view.tooltip || undefined}><time className="ui-when" dateTime={view.iso || undefined}>{view.text}</time></Tooltip>;
}
