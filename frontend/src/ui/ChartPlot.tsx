import { useEffect, useId, useMemo, useRef, type RefObject } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, Tooltip, XAxis, YAxis, useXAxisScale, useYAxisScale, type XAxisTickContentProps } from 'recharts';
import type { ChartPoint, ChartReach, ChartSeries } from './Chart';
import { edgeTicks, nearestSeries, seriesLook, standsAlone } from './chart-compare';

const tick = { fill: 'var(--muted)', fontSize: 12 };
const FILL = { width: '100%', height: '100%' } as const;
export const toneColor = (tone: ChartSeries['tone']) =>
  tone === 'danger'
    ? 'var(--red)'
    : tone === 'warning'
      ? 'var(--amber)'
      : tone === 'success'
        ? 'var(--green)'
        : tone === 'accent' || tone === 'series-1'
          ? 'var(--chart-series-1)'
          : tone === 'series-2'
            ? 'var(--chart-series-2)'
            : tone === 'series-3'
              ? 'var(--chart-series-3)'
              : tone === 'series-4'
                ? 'var(--chart-series-4)'
                : tone === 'secondary'
                  ? 'var(--chart-2)'
                  : tone === 'tertiary'
                    ? 'var(--chart-3)'
                    : 'var(--chart-1)';
/** A bar's fill: the primary series at rest in --chart-bar (ink under the pointer, `activeBar`), the others in their tone. */
const barColor = (tone: ChartSeries['tone']) => !tone || tone === 'primary' ? 'var(--chart-bar)' : toneColor(tone);

type Hovered = { active?: boolean; label?: string | number; payload?: ReadonlyArray<{ dataKey?: unknown; value?: unknown }> };

/** What the pointer is over: the point's axis label, then one line per series with its exact value. */
function Readout({ active, label, payload, kind, series, format }: Hovered & { kind: 'bar' | 'area' | 'line' | 'combo'; series: readonly ChartSeries[]; format(value: number): string }) {
  if (!active || !payload?.length) return null;
  return <div className="ui-chart__readout">
    <span className="ui-chart__readout-title">{label}</span>
    {series.map(s => {
      const raw = payload.find(item => item.dataKey === s.key)?.value;
      const numeric = raw == null || raw === '' ? null : Number(raw);
      return <span key={s.key} className="ui-chart__key"><span className="ui-chart__swatch" data-tone={s.tone ?? 'primary'} data-kind={kind === 'combo' ? (s.render ?? 'bar') : kind} aria-hidden="true" />{s.label}
        <span className="ui-chart__readout-value" data-missing={numeric == null || !Number.isFinite(numeric) || undefined}>{numeric == null || !Number.isFinite(numeric) ? '—' : format(numeric)}</span></span>;
    })}
  </div>;
}

/** What a comparison's plot needs beyond a chart's: the series in ink, the word for a missing value, the palette, and where it
 *  tells the chart which line is nearest a point (`reach`). */
type Compare = { shown: string | null; missing: string; palette: 'monochrome' | 'categorical'; reach: RefObject<ChartReach | null> };

const SERIES_PALETTE = [
  'var(--chart-series-1)',
  'var(--chart-series-2)',
  'var(--chart-series-3)',
  'var(--chart-series-4)',
  'var(--chart-series-5)',
  'var(--chart-series-6)',
  'var(--chart-series-7)',
  'var(--chart-series-8)',
] as const;
const paletteColor = (index: number) => SERIES_PALETTE[index % SERIES_PALETTE.length]!;

/** The plot of `TimeChart`, drawn by Recharts: a time axis that keeps its first and last label, a value axis in short
 *  figures, a dashed grid and a readout that follows the pointer. A comparison (`compare`) is drawn by `ComparePlot`. */
export default function ChartPlot({ kind, stacked, curve = 'monotone', series, points, format, axisFormat, domain, ticks, compare }: {
  kind: 'bar' | 'area' | 'line' | 'combo'; stacked: boolean; curve?: 'monotone' | 'linear'; series: readonly ChartSeries[]; points: readonly ChartPoint[];
  format(value: number): string; axisFormat(value: number): string;
  domain?: readonly [number, number]; ticks?: readonly number[]; compare?: Compare;
}) {
  const gradientScope = useId().replace(/:/g, '');
  const yAxis = useStableYAxis(axisFormat, domain, ticks);
  if (compare) return <ComparePlot series={series} points={points} curve={curve} format={format} yAxis={yAxis} compare={compare} />;
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const data = points.map(point => ({ label: point.label, ...point.values }));
  const singlePoint = points.length === 1;
  const common = <>
    <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
    <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--strong-border)' }} interval="equidistantPreserveStart" minTickGap={24} tick={tick} />
    {/* As wide as its longest label ("$0.075" did not fit a fixed 48px and lost its first character). */}
    <YAxis width="auto" tickLine={false} axisLine={false} tickCount={4} tick={tick} {...yAxis} />
    <Tooltip cursor={kind === 'bar' || kind === 'combo' ? { fill: 'var(--muted-surface)' } : { stroke: 'var(--strong-border)' }} isAnimationActive={false} content={(hovered: Hovered) => <Readout {...hovered} kind={kind} series={series} format={format} />} />
  </>;
  const motion = { isAnimationActive: !still, animationDuration: 360, animationEasing: 'ease-out' as const };
  const margin = { top: 8, right: 4, bottom: 0, left: 0 };
  if (kind === 'combo') {
    const barSeries = series.filter(s => (s.render ?? 'bar') === 'bar');
    const areaSeries = series.filter(s => s.render === 'area');
    const lineSeries = series.filter(s => s.render === 'line');
    return <ComposedChart responsive style={FILL} data={data} margin={margin} barCategoryGap={points.length > 40 ? 1 : 3} accessibilityLayer={false}>
      {areaSeries.length > 0 && <defs>{areaSeries.map(s => <linearGradient key={s.key} id={`ui-area-${gradientScope}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={toneColor(s.tone)} stopOpacity={0.18} /><stop offset="100%" stopColor={toneColor(s.tone)} stopOpacity={0.01} />
      </linearGradient>)}</defs>}
      {common}
      {barSeries.map(s => <Bar key={s.key} dataKey={s.key} name={s.label} fill={barColor(s.tone)} fillOpacity={0.5} stroke={toneColor(s.tone)} strokeOpacity={0.85} strokeWidth={1}
        activeBar={{ fill: toneColor(s.tone), fillOpacity: 0.85 }} maxBarSize={28} radius={[3, 3, 0, 0]} {...motion} />)}
      {areaSeries.map(s => <Area key={s.key} type={curve} dataKey={s.key} name={s.label} stroke={toneColor(s.tone)} strokeWidth={2.25}
        fill={`url(#ui-area-${gradientScope}-${s.key})`} dot={singlePoint ? { r: 4, fill: toneColor(s.tone), stroke: 'var(--surface)', strokeWidth: 1.5 } : false}
        activeDot={{ r: 4, fill: toneColor(s.tone), stroke: 'var(--surface)', strokeWidth: 1.5 }} connectNulls {...motion} />)}
      {lineSeries.map(s => <Line key={s.key} type={curve} dataKey={s.key} name={s.label} stroke={toneColor(s.tone)} strokeWidth={2.25}
        dot={singlePoint ? { r: 4, fill: toneColor(s.tone), stroke: 'var(--surface)', strokeWidth: 1.5 } : false}
        activeDot={{ r: 4, fill: toneColor(s.tone), stroke: 'var(--surface)', strokeWidth: 1.5 }} connectNulls {...motion} />)}
    </ComposedChart>;
  }
  return kind === 'line' ? <LineChart responsive style={FILL} data={data} margin={margin} accessibilityLayer={false}>
    {common}
    {series.map(s => <Line key={s.key} type={curve} dataKey={s.key} name={s.label} stroke={toneColor(s.tone)} strokeWidth={2}
      dot={singlePoint ? { r: 4, fill: toneColor(s.tone), stroke: 'var(--surface)', strokeWidth: 1.5 } : false} activeDot={{ r: 4 }} connectNulls {...motion} />)}
  </LineChart> : kind === 'area' ? <AreaChart responsive style={FILL} data={data} margin={margin} accessibilityLayer={false}>
    <defs>{series.map(s => <linearGradient key={s.key} id={`ui-area-${gradientScope}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={toneColor(s.tone)} stopOpacity={0.22} /><stop offset="100%" stopColor={toneColor(s.tone)} stopOpacity={0.02} />
    </linearGradient>)}</defs>
    {common}
    {series.map(s => <Area key={s.key} type={curve} dataKey={s.key} name={s.label} stackId={stacked ? 'total' : undefined} stroke={toneColor(s.tone)} strokeWidth={2}
      fill={`url(#ui-area-${gradientScope}-${s.key})`} dot={singlePoint ? { r: 4, fill: toneColor(s.tone), stroke: 'var(--surface)', strokeWidth: 1.5 } : false}
      activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 1.5 }} connectNulls {...motion} />)}
  </AreaChart> : <BarChart responsive style={FILL} data={data} margin={margin} barCategoryGap={points.length > 40 ? 1 : 3} accessibilityLayer={false}>
    {common}
    {series.map((s, index) => <Bar key={s.key} dataKey={s.key} name={s.label} stackId={stacked ? 'total' : undefined} fill={barColor(s.tone)} activeBar={{ fill: toneColor(s.tone) }}
      maxBarSize={points.length <= 3 ? 40 : undefined} radius={stacked && index < series.length - 1 ? 0 : [2, 2, 0, 0]} {...motion} />)}
  </BarChart>;
}

type StableYAxisProps = {
  tickFormatter: (value: number) => string;
  domain?: [number, number];
  ticks?: number[];
  interval?: 0;
};

/**
 * Keeps `<YAxis width="auto">` prop references stable across hover/pick re-renders: Recharts 3 wraps `YAxis` in
 * `React.memo(axisPropsAreEqual)`, and an unstable `ticks` array or inline `tickFormatter` triggers `replaceYAxis`,
 * which resets the measured auto width back to `DEFAULT_Y_AXIS_WIDTH` (60px) during pointer hover and shifts the
 * tooltip index.
 */
function useStableYAxis(
  axisFormat: (value: number) => string,
  domain?: readonly [number, number],
  ticks?: readonly number[],
): StableYAxisProps {
  const formatRef = useRef(axisFormat);
  formatRef.current = axisFormat;
  const domain0 = domain?.[0];
  const domain1 = domain?.[1];
  const ticksKey = ticks ? ticks.join(',') : '';
  const formatKey = ticks
    ? ticks.map(v => axisFormat(v)).join('|')
    : domain0 != null && domain1 != null
      ? `${axisFormat(domain0)}|${axisFormat(domain1)}`
      : `${axisFormat(0)}|${axisFormat(1000)}`;
  const stableDomain = useMemo(
    () => (domain0 != null && domain1 != null ? ([domain0, domain1] as [number, number]) : undefined),
    [domain0, domain1],
  );
  const stableTicks = useMemo(
    () => (ticks ? [...ticks] : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ticksKey],
  );
  const stableFormatter = useMemo(
    () => (value: number) => formatRef.current(value),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formatKey],
  );
  return {
    tickFormatter: stableFormatter,
    ...(stableDomain ? { domain: stableDomain } : {}),
    ...(stableTicks ? { ticks: stableTicks, interval: 0 as const } : {}),
  };
}

/** A comparison's tones (chart-compare.ts `seriesLook`): the middle gray at rest, ink picked, the light gray behind. */
const LOOK_COLOR = { rest: 'var(--chart-2)', picked: 'var(--chart-1)', back: 'var(--chart-3)' } as const;
/** The dot under the pointer, and a value standing alone: largest on the line picked, smallest on the lines behind. */
const LOOK_DOT = { rest: 3, picked: 3.8, back: 2.5 } as const;
const LONE_DOT = 3.1;

type DotProps = { cx?: number; cy?: number; index?: number };

/**
 * A comparison's plot: every series a line in its tone, broken where a value is missing (no `connectNulls`), a value
 * standing alone a dot; the series picked drawn once more on top in ink, a little thicker. The lines do not draw
 * themselves in: the plot draws again at each move of the pointer that picks a line, and each would start over. The time axis names the
 * first, middle and last points, the ends set flush with the plot's edges; the readout lists each series' value at the
 * pointer, or the word for a missing one, also over a period where no line has a value. `Reach` tells the chart which
 * line passes nearest a point.
 */
function ComparePlot({ series, points, curve, format, yAxis, compare }: {
  series: readonly ChartSeries[]; points: readonly ChartPoint[]; curve: 'monotone' | 'linear'; format(value: number): string;
  yAxis: StableYAxisProps; compare: Compare;
}) {
  const data = points.map(point => ({ key: point.key, values: point.values }));
  const keys = points.map(point => point.key);
  const named = edgeTicks(keys);
  const byKey = new Map(points.map(point => [point.key, point]));
  const { shown, missing, palette } = compare;
  const categorical = palette === 'categorical';
  const strokeFor = (index: number, look: keyof typeof LOOK_COLOR) => (categorical ? paletteColor(index) : LOOK_COLOR[look]);
  const opacityFor = (look: keyof typeof LOOK_COLOR) => (categorical && look === 'back' ? 0.28 : 1);
  const lone = (key: string, index: number) => {
    const values = points.map(point => point.values[key]);
    return (look: keyof typeof LOOK_COLOR) => ({ cx, cy, index: ptIndex }: DotProps) => ptIndex != null && cx != null && cy != null && standsAlone(values, ptIndex)
      ? <circle key={`${key}-${ptIndex}`} cx={cx} cy={cy} r={LONE_DOT} fill={strokeFor(index, look)} fillOpacity={opacityFor(look)} stroke="var(--surface)" strokeWidth={1.5} /> : null;
  };
  const behind = shown === null ? 'rest' : 'back';
  const pickedIndex = shown === null ? -1 : series.findIndex(s => s.key === shown);
  const picked = pickedIndex >= 0 ? series[pickedIndex] : undefined;
  const seriesValue = (key: string) => (row: { readonly values: Readonly<Record<string, number | null | undefined>> }) => row.values[key];
  return <LineChart responsive style={FILL} data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} accessibilityLayer={false}>
    <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
    <XAxis dataKey="key" tickLine={false} axisLine={{ stroke: 'var(--strong-border)' }} ticks={named} interval={0}
      tick={({ x, y, payload }: XAxisTickContentProps) => {
        const anchor = payload.value === keys[0] ? 'start' : payload.value === keys[keys.length - 1] ? 'end' : 'middle';
        const point = byKey.get(payload.value);
        return <text x={x} y={y} dy="0.71em" textAnchor={anchor} fill={tick.fill} fontSize={tick.fontSize}>{point?.tick ?? point?.label}</text>;
      }} />
    <YAxis width="auto" tickLine={false} axisLine={false} tickCount={4} tick={tick} {...yAxis} />
    {/* Every series stays in the readout's payload, a missing value too: Recharts would leave those out, and hide the
        readout over a period where no line has a value, whose period and "No data" are then read nowhere. */}
    <Tooltip cursor={{ stroke: 'var(--strong-border)' }} isAnimationActive={false} filterNull={false}
      content={(hovered: Hovered) => <CompareReadout {...hovered} point={byKey.get(String(hovered.label))} series={series} shown={shown} palette={palette} format={format} missing={missing} />} />
    {series.map((s, index) => <Line key={s.key} type={curve} dataKey={seriesValue(s.key)} name={s.label} stroke={strokeFor(index, behind)} strokeOpacity={opacityFor(behind)} strokeWidth={categorical ? (behind === 'rest' ? 1.75 : 1.25) : 1.5} strokeLinecap="round" strokeLinejoin="round"
      dot={lone(s.key, index)(behind)} activeDot={{ r: LOOK_DOT[behind], fill: strokeFor(index, behind), fillOpacity: opacityFor(behind), stroke: 'var(--surface)', strokeWidth: 1.5 }} connectNulls={false} isAnimationActive={false} />)}
    {picked && <Line key="ui-chart-picked" type={curve} dataKey={seriesValue(picked.key)} name={picked.label} stroke={strokeFor(pickedIndex, 'picked')} strokeWidth={categorical ? 2.5 : 2.25} strokeLinecap="round" strokeLinejoin="round"
      dot={lone(picked.key, pickedIndex)('picked')} activeDot={{ r: LOOK_DOT.picked, fill: strokeFor(pickedIndex, 'picked'), stroke: 'var(--surface)', strokeWidth: 1.5 }} connectNulls={false}
      isAnimationActive={false} legendType="none" tooltipType="none" />}
    <Reach series={series} points={points} curve={curve} reach={compare.reach} />
  </LineChart>;
}

/** A comparison's readout: the period under the pointer, then each series' value there, the word for a missing one;
 *  the series picked in the medium weight. */
function CompareReadout({ active, point, series, shown, palette, format, missing }: Hovered & { point: ChartPoint | undefined; series: readonly ChartSeries[]; shown: string | null; palette: 'monochrome' | 'categorical'; format(value: number): string; missing: string }) {
  if (!active || !point) return null;
  const categorical = palette === 'categorical';
  return <div className="ui-chart__readout" data-palette={categorical ? 'categorical' : undefined}>
    <span className="ui-chart__readout-title">{point.label}</span>
    {series.map((s, index) => {
      const value = point.values[s.key];
      return <span key={s.key} className="ui-chart__key" data-look={seriesLook(s.key, shown)}><span className="ui-chart__dot" data-series={categorical ? index % 8 : undefined} aria-hidden="true" />{s.label}
        <span className="ui-chart__readout-value" data-missing={value == null || undefined}>{value == null ? missing : format(value)}</span></span>;
    })}
  </div>;
}

/** Tells the chart where each line is drawn, in the plot's pixels, so the pointer picks the line nearest it. */
function Reach({ series, points, curve, reach }: { series: readonly ChartSeries[]; points: readonly ChartPoint[]; curve: 'monotone' | 'linear'; reach: RefObject<ChartReach | null> }) {
  const x = useXAxisScale(), y = useYAxisScale();
  useEffect(() => {
    if (!x || !y) { reach.current = null; return; }
    const lines = series.map(s => ({ key: s.key, points: points.map(point => {
      const value = point.values[s.key], cx = x(point.key), cy = value == null ? undefined : y(value);
      return cx == null || cy == null ? null : { x: cx, y: cy };
    }) }));
    reach.current = (px, py, radius) => nearestSeries(lines, px, py, radius, curve);
    return () => { reach.current = null; };
  }, [x, y, series, points, curve, reach]);
  return null;
}
