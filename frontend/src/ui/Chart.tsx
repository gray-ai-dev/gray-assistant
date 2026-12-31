import { Suspense, useId, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { ToggleGroup } from '@cloudflare/kumo/primitives/toggle-group';
import { Toggle } from '@cloudflare/kumo/primitives/toggle';
import { NO_PICK, PICK_REACH, hoverSeries, leaveSeries, pressSeries, seriesLook, shownSeries, type SeriesPick } from './chart-compare';
import { cx } from './cx';
import { Tooltip } from './Tooltip';
import { wordsOf } from './words';
import './chart.css';
import { lazyDefault } from './lazy';

export { NO_PICK, type SeriesPick } from './chart-compare';

/** One series of a chart. `tone` colours it: `primary` (ink) first, `secondary` and `tertiary` grays after it,
 *  `accent` / `series-1`..`series-4` categorical chart colours, and semantic `danger` / `warning` / `success` tones;
 *  the legend and the data table say what it is. `render` chooses geometry in a `kind="combo"` chart (`'bar'` default).
 *  A comparison (`TimeChart compare`) draws its own tones. */
export type ChartSeries = {
  key: string;
  label: string;
  tone?: 'primary' | 'secondary' | 'tertiary' | 'accent' | 'danger' | 'warning' | 'success' | 'neutral' | 'series-1' | 'series-2' | 'series-3' | 'series-4';
  render?: 'bar' | 'area' | 'line';
};
/** One point on the time axis: its label (an hour, a day) and a value per series key. In a comparison a value may be
 *  null, a period with no figure: a gap in its line. `tick` is a shorter name on the time axis ("Now"), when the label
 *  ("Nov 29, 12:00–13:00") is long. */
export type ChartPoint = { key: string; label: string; tick?: string; values: Record<string, number | null> };

/**
 * A chart that compares several series of one measure, e.g. a model's providers (`TimeChart compare`). `values` is
 * what each series' row in the list under the chart says for the whole range: a figure, or a short text such as "Not
 * offered". `titles`, for a row whose value needs its reason (why it is a dash), is the row's tooltip, opening on the
 * pointer and on keyboard focus, and its description to assistive technology, as a button's `title`. `pick` and
 * `onPickChange` hold the series picked out (`useSeriesPick`), so the charts of one section share it. `missing` is how
 * the readout and the table name a period with no figure (by default "No data").
 */
export type ChartCompare = {
  values: Readonly<Record<string, ReactNode>>;
  titles?: Readonly<Record<string, string>>;
  pick: SeriesPick;
  onPickChange(next: SeriesPick): void;
  missing?: string;
  /** `monochrome` (default) draws every line in gray and highlights the picked one in ink; `categorical` assigns each series a distinct colorblind-safe token. */
  palette?: 'monochrome' | 'categorical';
};

/** The pick the charts of one section share: pass it to each as `compare={{ values, ...pick }}`. */
export function useSeriesPick(): { pick: SeriesPick; onPickChange(next: SeriesPick): void } {
  const [pick, onPickChange] = useState<SeriesPick>(NO_PICK);
  return { pick, onPickChange };
}

/** Where the pointer is on a comparison's plot, as the plot finds the line nearest it: a series key, or null. */
export type ChartReach = (x: number, y: number, radius: number) => string | null;

const ChartPlot = lazyDefault(() => import('./ChartPlot'));
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });

/**
 * A chart of values over time: bars (counts per hour or day, stacked by series), an area (a running total such as
 * spend) or lines (a measure such as latency). Recharts draws the plot, its axes and the readout under the pointer,
 * loaded with the first chart a page shows; the design system supplies the heading, the legend and the colours. For
 * assistive technology the plot is one image with a summary, and the same numbers are in a visually hidden table.
 *
 * `compare` draws lines that compare several series of one measure (a model's providers): every line in the middle
 * gray, and the one picked in ink on top, the others in the light gray. A missing value breaks its line, and a value
 * standing alone is a dot. Under the plot is the legend, a list with a row per series: its dot follows its line, then
 * its name and its `values` entry. The pointer on a line or a row picks that series while it stays; a click or a tap on
 * either holds it, a second one lets it go, and one on the plot away from every line lets go. The rows are a Base UI
 * toggle group (one tab stop, arrow keys between rows): the focus on a row picks its series, Enter or Space holds it.
 * The readout and the table say a missing value as missing, never as 0. The time axis names the first, middle and last
 * points.
 */
export function TimeChart({ label, meta, titleScale = 'default', summary, series, points, kind = 'bar', stacked = true, curve = 'monotone', format = n => n.toLocaleString('en-US'), axisFormat = n => compact.format(n), height = 200, domain, ticks, compare, className, actions }: {
  /**
   * What the chart shows, e.g. "Requests per hour". Names the figure and its table. A title with a definition is an
   * `InfoTip` (`<InfoTip term="Tool call errors">…</InfoTip>`): the plot and the hidden table are named by its words.
   */
  label: ReactNode;
  /** Optional quiet summary line under the heading (e.g. average/peak or p50/p95). */
  meta?: ReactNode;
  /** `card` matches `ChartCard` heading scale and places actions beside the title above the legend row. */
  titleScale?: 'default' | 'card';
  /** One sentence for screen readers, e.g. the totals. */
  summary: string;
  series: readonly ChartSeries[];
  points: readonly ChartPoint[];
  kind?: 'bar' | 'area' | 'line' | 'combo';
  /** Stack the series (bars and areas); lines never stack. */
  stacked?: boolean;
  /** Line/area interpolation: `monotone` (default) or `linear` (strictly piecewise-linear, zero overshoot). */
  curve?: 'monotone' | 'linear';
  /** Exact values in the readout and the table, e.g. dollars. */
  format?: (value: number) => string;
  /** Short values on the value axis, e.g. "1.2K" or "$40". */
  axisFormat?: (value: number) => string;
  /** The plot's height in px (152 for a comparison's card). */
  height?: number;
  /** The value axis' fixed range, e.g. [0, 600], in place of one that fits the data. */
  domain?: readonly [number, number];
  /** The values the value axis names, e.g. [0, 300, 600], in place of four it chooses. */
  ticks?: readonly number[];
  /** Lines that compare several series of one measure (see above); `kind` is then `line`. */
  compare?: ChartCompare;
  className?: string;
  /** Controls at the end of the heading row, e.g. a metric switch. */
  actions?: React.ReactNode;
}) {
  const id = useId();
  const words = wordsOf(label);
  const keys = series.map(s => s.key);
  const shown = compare ? shownSeries(compare.pick, keys) : null;
  const missing = compare?.missing ?? 'No data';
  const cell = (value: number | null | undefined) => compare ? value == null ? missing : format(value) : format(value ?? 0);
  const plotHandlers = useComparePointer(compare);
  // The same numbers for assistive technology, always wrapped in a 1px box because <table> ignores width/height: 1px
  // in table layout and would otherwise widen narrow viewports or extend its text boxes across the next panel.
  const table = <div className="ui-sr-only"><table>
    <caption>{words}</caption>
    <thead><tr><th scope="col">Time</th>{series.map(s => <th key={s.key} scope="col">{s.label}</th>)}</tr></thead>
    <tbody>{points.map(point => <tr key={point.key}><th scope="row">{point.label}</th>{series.map(s => <td key={s.key}>{cell(point.values[s.key])}</td>)}</tr>)}</tbody>
  </table></div>;
  const categorical = compare?.palette === 'categorical';
  const cardHead = titleScale === 'card';
  const legendItems = !compare && series.length > 1
    ? series.map(s => <span key={s.key} className="ui-chart__key"><span className="ui-chart__swatch" data-tone={s.tone ?? 'primary'} data-kind={kind === 'combo' ? (s.render ?? 'bar') : kind} aria-hidden="true" />{s.label}</span>)
    : null;
  return <figure className={cx('ui-chart', cardHead && 'ui-chart--card', compare && 'ui-chart--compare', categorical && 'ui-chart--categorical', className)} aria-labelledby={`${id}-label`}>
    <figcaption className="ui-chart__head">
      {cardHead ? (
        <>
          <div className="ui-chart__top">
            <span className="ui-chart__title-group">
              <span id={`${id}-label`} className="ui-chart__label">{label}</span>
              {meta != null && <span className="ui-chart__meta">{meta}</span>}
            </span>
            {actions != null && <span className="ui-chart__actions">{actions}</span>}
          </div>
          {legendItems && <span className="ui-chart__legend">{legendItems}</span>}
        </>
      ) : (
        <>
          <span className="ui-chart__title-group">
            <span id={`${id}-label`} className="ui-chart__label">{label}</span>
            {meta != null && <span className="ui-chart__meta">{meta}</span>}
          </span>
          <span className="ui-chart__legend">{legendItems}{actions}</span>
        </>
      )}
    </figcaption>
    <div className="ui-chart__plot" role="img" aria-label={`${words}. ${summary}`} style={{ height }} {...plotHandlers?.handlers}>
      <Suspense fallback={null}><ChartPlot kind={compare ? 'line' : kind} stacked={stacked} curve={curve} series={series} points={points} format={format} axisFormat={axisFormat}
        domain={domain} ticks={ticks} compare={compare && { shown, missing, palette: compare.palette ?? 'monochrome', reach: plotHandlers!.reach }} /></Suspense>
    </div>
    {compare && <CompareList labelledBy={`${id}-label`} series={series} compare={compare} shown={shown} />}
    {table}
  </figure>;
}

/**
 * The pointer on a comparison's plot: over a line (within 12px of it) it picks that line's series while it stays, and a
 * click or a tap (24px for a finger) holds it or lets it go, or lets go away from every line. The plot measures where
 * its lines are (`reach`). A hover the plot set is the one leaving it clears, never one a row's focus set.
 */
function useComparePointer(compare: ChartCompare | undefined) {
  const reach = useRef<ChartReach | null>(null);
  const touch = useRef(false);
  const hovered = useRef<string | null>(null);
  if (!compare) return null;
  const at = (event: PointerEvent<HTMLDivElement>, radius: number) => {
    const box = event.currentTarget.getBoundingClientRect();
    return reach.current?.(event.clientX - box.left, event.clientY - box.top, radius) ?? null;
  };
  const { pick, onPickChange } = compare;
  return {
    reach,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => { touch.current = event.pointerType !== 'mouse'; },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType !== 'mouse') return;
        const key = at(event, PICK_REACH.mouse);
        if (key === hovered.current) return;
        const left = hovered.current;
        hovered.current = key;
        const next = key === null ? leaveSeries(pick, left!) : hoverSeries(pick, key);
        if (next !== pick) onPickChange(next);
      },
      onPointerLeave: () => {
        const left = hovered.current;
        hovered.current = null;
        if (left !== null) { const next = leaveSeries(pick, left); if (next !== pick) onPickChange(next); }
      },
      onClick: (event: MouseEvent<HTMLDivElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        const key = reach.current?.(event.clientX - box.left, event.clientY - box.top, touch.current ? PICK_REACH.touch : PICK_REACH.mouse) ?? null;
        if (touch.current) hovered.current = null;
        onPickChange(pressSeries(pick, key, touch.current));
      },
    },
  };
}

/**
 * A comparison's legend: a row per series, its dot in its line's tone, its name and what it says for the whole range.
 * A Base UI toggle group, one row pressed at most: the series held. The pointer or the keyboard focus on a row picks
 * its series while it stays (the focus only from the keyboard, so a click does not pick it twice); a tap holds it. A
 * row with a title has it as its tooltip and description (`Tooltip describes`).
 */
function CompareList({ labelledBy, series, compare, shown }: { labelledBy: string; series: readonly ChartSeries[]; compare: ChartCompare; shown: string | null }) {
  const { pick, onPickChange, values, titles } = compare;
  const touch = useRef(false);
  const keys = series.map(s => s.key);
  const held = pick.held !== null && keys.includes(pick.held) ? [pick.held] : [];
  return <ToggleGroup className="ui-chart__list" orientation="vertical" aria-labelledby={labelledBy} value={held}
    onPointerDown={event => { touch.current = event.pointerType !== 'mouse'; }} onKeyDown={() => { touch.current = false; }}
    onValueChange={next => onPickChange(pressSeries(pick, next[0] ?? pick.held, touch.current))}>
    {series.map((s, index) => <Tooltip key={s.key} content={titles?.[s.key]} describes>
      <Toggle value={s.key} className="ui-chart__row" data-look={seriesLook(s.key, shown)}
        onPointerEnter={event => { if (event.pointerType === 'mouse') onPickChange(hoverSeries(pick, s.key)); }}
        onPointerLeave={event => { if (event.pointerType === 'mouse') onPickChange(leaveSeries(pick, s.key)); }}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) onPickChange(hoverSeries(pick, s.key)); }}
        onBlur={() => onPickChange(leaveSeries(pick, s.key))}>
        <span className="ui-chart__dot" data-series={compare.palette === 'categorical' ? index % 8 : undefined} aria-hidden="true" />
        <span className="ui-chart__row-name">{s.label}</span>
        <span className="ui-chart__row-value">{values[s.key] ?? '—'}</span>
      </Toggle>
    </Tooltip>)}
  </ToggleGroup>;
}
