import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '../cx';
import { wordsOf } from '../words';
import { ChartCard } from './ChartCard';
import { computeDonutArcs, wholePercents, type DonutPart } from './chart-math';

export type TokensDonutPart = DonutPart & {
  /** Ink, the bar gray or the light gray: three parts at most, the largest or the one that matters in ink. */
  tone: 'ink' | 'bar' | 'light';
};

export const TOKENS_DONUT_LABELS = {
  fallbackTitle: 'Tokens by kind',
  totalUnit: 'tokens',
  /** Under a part's figure in the centre; its legend row names it. */
  shareOf: (percent: number) => `${percent}% of all`,
  kindColumn: 'Kind',
  valueColumn: 'Tokens',
  shareColumn: 'Share',
  empty: 'No tokens in this period.',
  summary: (title: string, total: string, parts: string) => `${title}. ${total} in all: ${parts}.`,
  summaryEmpty: (title: string) => `${title}. No tokens.`,
};
export type TokensDonutLabels = typeof TOKENS_DONUT_LABELS;

export type TokensDonutProps = {
  parts: readonly TokensDonutPart[];
  title?: ReactNode;
  /** Short figures for the centre and the legend (`formatShort`). */
  formatValue: (value: number) => string;
  /** Exact figures for the hidden table (defaults to `formatValue`). */
  formatExact?: (value: number) => string;
  labels?: Partial<TokensDonutLabels>;
  className?: string;
};

const SIZE = 136, R = 54, W = 20;

/**
 * How a total splits into a few kinds (tokens read from cache, new input, output): a ring with the total in its centre
 * and a legend of every kind with its figure and share. The pointer on a part or a legend row, or the arrow keys on the
 * ring, put that part's figure and share in the centre and mark its legend row.
 */
export function TokensDonut({ parts, title = 'Tokens by kind', formatValue, formatExact, labels, className }: TokensDonutProps) {
  const L = { ...TOKENS_DONUT_LABELS, ...labels };
  const exact = formatExact ?? formatValue;
  const ring = useMemo(() => computeDonutArcs(parts), [parts]);
  const percents = useMemo(() => wholePercents(ring.arcs.map(arc => arc.share)), [ring.arcs]);
  const [hot, setHot] = useState<number | null>(null);
  const focus = hot != null && hot < ring.arcs.length ? ring.arcs[hot] : null;
  const titleText = wordsOf(title) || L.fallbackTitle;

  const tableData = useMemo(() => ({
    caption: titleText,
    columns: [L.kindColumn, L.valueColumn, L.shareColumn],
    rows: ring.arcs.map((arc, i) => [arc.label, exact(arc.value), `${percents[i]}%`]),
  }), [titleText, L.kindColumn, L.valueColumn, L.shareColumn, ring.arcs, percents, exact]);
  const summary = ring.empty
    ? L.summaryEmpty(titleText)
    : L.summary(titleText, formatValue(ring.total), ring.arcs.map((arc, i) => `${arc.label} ${formatValue(arc.value)} (${percents[i]}%)`).join(', '));

  const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const n = ring.arcs.length;
    if (!n) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') setHot(i => (i == null ? 0 : (i + 1) % n));
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') setHot(i => (i == null ? n - 1 : (i - 1 + n) % n));
    else if (event.key === 'Escape') setHot(null);
    else return;
    event.preventDefault();
  };

  return (
    <ChartCard title={title} data={ring.empty ? undefined : tableData} className={cx('ui-donut', className)}>
      {ring.empty ? (
        <div className="ui-charts-empty" role="status">{L.empty}</div>
      ) : (
        <div className="ui-donut__row">
          <div className="ui-donut__ring">
            <svg
              className="ui-donut__svg"
              width={SIZE}
              height={SIZE}
              viewBox={`0 0 ${SIZE} ${SIZE}`}
              role="img"
              aria-label={`${summary}${focus ? ` Selected: ${focus.label}, ${formatValue(focus.value)}.` : ''}`}
              tabIndex={0}
              onKeyDown={handleKeyDown}
              onBlur={() => setHot(null)}
              onPointerLeave={event => { if (event.pointerType === 'mouse') setHot(null); }}
            >
              <circle className="ui-donut__track" cx={SIZE / 2} cy={SIZE / 2} r={R} strokeWidth={W} />
              {ring.arcs.map((arc, i) => arc.length > 0 && (
                <circle
                  key={arc.key}
                  className={cx('ui-donut__arc', `ui-donut__arc--${parts[i].tone}`, hot === i && 'ui-donut__arc--hot', hot != null && hot !== i && 'ui-donut__arc--dim')}
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={R}
                  pathLength={1}
                  strokeDasharray={`${arc.length} ${1 - arc.length}`}
                  transform={`rotate(${arc.start * 360 - 90} ${SIZE / 2} ${SIZE / 2})`}
                  onPointerEnter={() => setHot(i)}
                  onPointerDown={() => setHot(i)}
                />
              ))}
            </svg>
            <div className="ui-donut__centre" aria-hidden="true">
              <span className="ui-donut__total">{formatValue(focus ? focus.value : ring.total)}</span>
              <span className="ui-donut__unit">{focus ? L.shareOf(percents[hot!]) : L.totalUnit}</span>
            </div>
          </div>
          <ul className="ui-donut__legend">
            {ring.arcs.map((arc, i) => (
              <li
                key={arc.key}
                className={cx(hot === i && 'ui-donut__legend-row--hot')}
                onPointerEnter={() => setHot(i)}
                onPointerLeave={event => { if (event.pointerType === 'mouse') setHot(null); }}
              >
                <span className="ui-donut__name">
                  <span aria-hidden="true" className={cx('ui-donut__swatch', `ui-donut__swatch--${parts[i].tone}`)} />
                  {arc.label}
                </span>
                <span className="ui-donut__value">{formatValue(arc.value)}</span>
                <span className="ui-donut__share">{percents[i]}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}
