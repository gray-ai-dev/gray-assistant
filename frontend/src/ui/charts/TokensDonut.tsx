import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, LazyMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Cell, Pie, PieChart, Sector, Tooltip, type PieSectorShapeProps } from 'recharts';
import { cx } from '../cx';
import { AnimatedNumber, motionFeatures, useSlide } from '../motion';
import { wordsOf } from '../words';
import { ChartCard } from './ChartCard';
import { buildDonutSlices, type DonutPart, type DonutSlice } from './chart-math';

export type TokensDonutPart = DonutPart & {
  /** Monochrome (`ink`, `bar`, `light`) or categorical (`series-1`..`series-4`) colour tokens. */
  tone: 'ink' | 'bar' | 'light' | 'series-1' | 'series-2' | 'series-3' | 'series-4';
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

const TONE_COLOR: Readonly<Record<TokensDonutPart['tone'], string>> = {
  ink: 'var(--chart-1)',
  bar: 'var(--chart-bar)',
  light: 'var(--chart-3)',
  'series-1': 'var(--chart-series-1)',
  'series-2': 'var(--chart-series-2)',
  'series-3': 'var(--chart-series-3)',
  'series-4': 'var(--chart-series-4)',
};

const FILL = { width: '100%', height: '100%' } as const;
const CENTER_EASE = [0.22, 1, 0.36, 1] as const;
const INNER_R = 42;
const OUTER_R = 58;

type TokensSlice = DonutSlice<TokensDonutPart>;
type TooltipState = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: TokensSlice }>;
};

function TokensDonutTooltip({
  active,
  payload,
  formatValue,
  shareOf,
}: TooltipState & {
  formatValue: (value: number) => string;
  shareOf: (percent: number) => string;
}) {
  const slice = active ? payload?.[0]?.payload : undefined;
  if (!slice) return null;
  return (
    <div className="ui-charts-tip">
      <p className="ui-charts-tip__label">
        <span aria-hidden="true" className={cx('ui-donut__swatch', `ui-donut__swatch--${slice.tone}`)} />
        {slice.label}
      </p>
      <p className="ui-charts-tip__value">{formatValue(slice.value)}</p>
      <p className="ui-charts-tip__detail">{shareOf(slice.percent)}</p>
    </div>
  );
}

/**
 * How a total splits into a few kinds (tokens read from cache, new input, output): Recharts 3
 * `<PieChart responsive>` + `<Pie shape>` active-slice pop with Motion 15 animated center readout
 * and synced legend rows. Pointer hover or arrow keys on the focused ring inspect each slice.
 */
export function TokensDonut({
  parts,
  title = 'Tokens by kind',
  formatValue,
  formatExact,
  labels,
  className,
}: TokensDonutProps) {
  const L = { ...TOKENS_DONUT_LABELS, ...labels };
  const exact = formatExact ?? formatValue;
  const slide = useSlide();
  const reduced = 'duration' in slide && slide.duration === 0;
  const ring = useMemo(() => buildDonutSlices(parts), [parts]);
  const [hot, setHot] = useState<number | null>(null);
  const safeHot = hot != null && hot < ring.slices.length ? hot : null;
  const focus = safeHot != null ? ring.slices[safeHot] ?? null : null;
  const titleText = wordsOf(title) || L.fallbackTitle;

  const tableData = useMemo(() => ({
    caption: titleText,
    columns: [L.kindColumn, L.valueColumn, L.shareColumn],
    rows: ring.slices.map(slice => [slice.label, exact(slice.value), `${slice.percent}%`]),
  }), [titleText, L.kindColumn, L.valueColumn, L.shareColumn, ring.slices, exact]);

  const summary = ring.empty
    ? L.summaryEmpty(titleText)
    : L.summary(
        titleText,
        formatValue(ring.total),
        ring.slices.map(slice => `${slice.label} ${formatValue(slice.value)} (${slice.percent}%)`).join(', '),
      );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const n = ring.slices.length;
    if (!n) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') setHot(i => (i == null ? 0 : (i + 1) % n));
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') setHot(i => (i == null ? n - 1 : (i - 1 + n) % n));
    else if (event.key === 'Escape') setHot(null);
    else return;
    event.preventDefault();
  };

  const centerKey = focus ? `slice-${focus.key}` : 'total';
  const centerValue = focus ? focus.value : ring.total;
  const centerUnit = focus ? L.shareOf(focus.percent) : L.totalUnit;

  return (
    <ChartCard title={title} data={ring.empty ? undefined : tableData} className={cx('ui-donut', className)}>
      {ring.empty ? (
        <div className="ui-charts-empty" role="status">{L.empty}</div>
      ) : (
        <LazyMotion features={motionFeatures} strict>
          <div className="ui-donut__row">
            <div
              className="ui-donut__ring"
              role="img"
              aria-label={`${summary}${focus ? ` Selected: ${focus.label}, ${formatValue(focus.value)}.` : ''}`}
              tabIndex={0}
              onKeyDown={handleKeyDown}
              onBlur={() => setHot(null)}
              onMouseLeave={() => setHot(null)}
            >
              <PieChart responsive style={FILL} accessibilityLayer={false}>
                <Pie
                  data={[...ring.drawn]}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={INNER_R}
                  outerRadius={OUTER_R}
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={ring.drawn.length > 1 ? 3 : 0}
                  cornerRadius={4}
                  stroke="var(--surface)"
                  strokeWidth={1.5}
                  isAnimationActive={!reduced}
                  animationDuration={380}
                  animationEasing="ease-out"
                  onMouseEnter={(_entry, index) => {
                    const hit = ring.drawn[index];
                    if (hit) {
                      const orig = ring.slices.findIndex(s => s.key === hit.key);
                      if (orig >= 0) setHot(orig);
                    }
                  }}
                  onMouseLeave={() => setHot(null)}
                  shape={(props: PieSectorShapeProps) => {
                    const slice = ring.drawn[props.index];
                    const isHot = Boolean(props.isActive || (focus && slice && focus.key === slice.key));
                    const isDim = Boolean(focus && slice && focus.key !== slice.key);
                    const baseOuter = typeof props.outerRadius === 'number' ? props.outerRadius : OUTER_R;
                    return (
                      <Sector
                        cx={props.cx}
                        cy={props.cy}
                        innerRadius={props.innerRadius}
                        outerRadius={isHot ? baseOuter + 4 : baseOuter}
                        startAngle={props.startAngle}
                        endAngle={props.endAngle}
                        cornerRadius={props.cornerRadius}
                        fill={slice ? TONE_COLOR[slice.tone] : props.fill}
                        fillOpacity={isDim ? 0.35 : 1}
                        stroke="var(--surface)"
                        strokeWidth={1.5}
                      />
                    );
                  }}
                >
                  {ring.drawn.map(slice => {
                    const isDim = Boolean(focus && focus.key !== slice.key);
                    return (
                      <Cell
                        key={slice.key}
                        fill={TONE_COLOR[slice.tone]}
                        fillOpacity={isDim ? 0.35 : 1}
                        stroke="var(--surface)"
                        strokeWidth={1.5}
                      />
                    );
                  })}
                </Pie>
                <Tooltip
                  isAnimationActive={false}
                  wrapperStyle={{ zIndex: 5, pointerEvents: 'none' }}
                  content={(hovered: TooltipState) => (
                    <TokensDonutTooltip {...hovered} formatValue={formatValue} shareOf={L.shareOf} />
                  )}
                />
              </PieChart>
              <div className="ui-donut__centre" aria-hidden="true">
                <span className="ui-donut__total">
                  <AnimatedNumber value={centerValue} format={formatValue} visualDuration={0.24} />
                </span>
                <AnimatePresence mode="popLayout" initial={false}>
                  <m.span
                    key={centerKey}
                    className="ui-donut__unit"
                    initial={reduced ? false : { opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
                    transition={reduced ? { duration: 0 } : { duration: 0.16, ease: CENTER_EASE }}
                  >
                    {centerUnit}
                  </m.span>
                </AnimatePresence>
              </div>
            </div>
            <ul className="ui-donut__legend">
              {ring.slices.map((slice, i) => (
                <li
                  key={slice.key}
                  className={cx(safeHot === i && 'ui-donut__legend-row--hot')}
                  onPointerEnter={() => setHot(i)}
                  onPointerLeave={event => { if (event.pointerType === 'mouse') setHot(null); }}
                >
                  <span className="ui-donut__name">
                    <span aria-hidden="true" className={cx('ui-donut__swatch', `ui-donut__swatch--${slice.tone}`)} />
                    {slice.label}
                  </span>
                  <span className="ui-donut__value">{formatValue(slice.value)}</span>
                  <span className="ui-donut__share">{slice.percent}%</span>
                </li>
              ))}
            </ul>
          </div>
        </LazyMotion>
      )}
    </ChartCard>
  );
}
