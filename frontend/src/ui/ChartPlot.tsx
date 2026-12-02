import { useEffect, type RefObject } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, useXAxisScale, useYAxisScale, type XAxisTickContentProps } from 'recharts';
import type { ChartPoint, ChartReach, ChartSeries } from './Chart';
import { edgeTicks, nearestSeries, seriesLook, standsAlone } from './chart-compare';

const tick = { fill: 'var(--muted)', fontSize: 12 };
export const toneColor = (tone: ChartSeries['tone']) => tone === 'danger' ? 'var(--red)' : tone === 'secondary' ? 'var(--chart-2)' : tone === 'tertiary' ? 'var(--chart-3)' : 'var(--chart-1)';
/** A bar's fill: the primary series at rest in --chart-bar (ink under the pointer, `activeBar`), the others in their tone. */
const barColor = (tone: ChartSeries['tone']) => !tone || tone === 'primary' ? 'var(--chart-bar)' : toneColor(tone);

type Hovered = { active?: boolean; label?: string | number; payload?: ReadonlyArray<{ dataKey?: unknown; value?: unknown }> };

/** What the pointer is over: the point's axis label, then one line per series with its exact value. */
function Readout({ active, label, payload, series, format }: Hovered & { series: readonly ChartSeries[]; format(value: number): string }) {
  if (!active || !payload?.length) return null;
  return <div className="ui-chart__readout">
    <span className="ui-chart__readout-title">{label}</span>
    {series.map(s => <span key={s.key} className="ui-chart__key"><span className="ui-chart__swatch" data-tone={s.tone ?? 'primary'} aria-hidden="true" />{s.label}
      <span className="ui-chart__readout-value">{format(Number(payload.find(item => item.dataKey === s.key)?.value ?? 0))}</span></span>)}
  </div>;
}

/** What a comparison's plot needs beyond a chart's: the series in ink, the word for a missing value, and where it
 *  tells the chart which line is nearest a point (`reach`). */
type Compare = { shown: string | null; missing: string; reach: RefObject<ChartReach | null> };

/** The plot of `TimeChart`, drawn by Recharts: a time axis that keeps its first and last label, a value axis in short
 *  figures, a dashed grid and a readout that follows the pointer. A comparison (`compare`) is drawn by `ComparePlot`. */
export default function ChartPlot({ kind, stacked, series, points, format, axisFormat, domain, ticks, compare }: {
  kind: 'bar' | 'area' | 'line'; stacked: boolean; series: readonly ChartSeries[]; points: readonly ChartPoint[];
  format(value: number): string; axisFormat(value: number): string;
  domain?: readonly [number, number]; ticks?: readonly number[]; compare?: Compare;
}) {
  if (compare) return <ComparePlot series={series} points={points} format={format} axisFormat={axisFormat} domain={domain} ticks={ticks} compare={compare} />;
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const data = points.map(point => ({ label: point.label, ...point.values }));
  const common = <>
    <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
    <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--strong-border)' }} interval="equidistantPreserveStart" minTickGap={24} tick={tick} />
    {/* As wide as its longest label ("$0.075" did not fit a fixed 48px and lost its first character). */}
    <YAxis width="auto" tickLine={false} axisLine={false} tickCount={4} tickFormatter={(value: number) => axisFormat(value)} tick={tick} {...valueAxis(domain, ticks)} />
    <Tooltip cursor={kind === 'bar' ? { fill: 'var(--muted-surface)' } : { stroke: 'var(--strong-border)' }} isAnimationActive={false} content={(hovered: Hovered) => <Readout {...hovered} series={series} format={format} />} />
  </>;
  const motion = { isAnimationActive: !still, animationDuration: 300 };
  const margin = { top: 8, right: 4, bottom: 0, left: 0 };
  return <ResponsiveContainer width="100%" height="100%">
    {kind === 'line' ? <LineChart data={data} margin={margin} accessibilityLayer={false}>
      {common}
      {series.map(s => <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={toneColor(s.tone)} strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls {...motion} />)}
    </LineChart> : kind === 'area' ? <AreaChart data={data} margin={margin} accessibilityLayer={false}>
      <defs>{series.map(s => <linearGradient key={s.key} id={`ui-area-${s.key}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={toneColor(s.tone)} stopOpacity={0.22} /><stop offset="100%" stopColor={toneColor(s.tone)} stopOpacity={0.02} />
      </linearGradient>)}</defs>
      {common}
      {series.map(s => <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stackId={stacked ? 'total' : undefined} stroke={toneColor(s.tone)} strokeWidth={2} fill={`url(#ui-area-${s.key})`} {...motion} />)}
    </AreaChart> : <BarChart data={data} margin={margin} barCategoryGap={points.length > 40 ? 1 : 3} accessibilityLayer={false}>
      {common}
      {series.map((s, index) => <Bar key={s.key} dataKey={s.key} name={s.label} stackId={stacked ? 'total' : undefined} fill={barColor(s.tone)} activeBar={{ fill: toneColor(s.tone) }}
        radius={stacked && index < series.length - 1 ? 0 : [2, 2, 0, 0]} {...motion} />)}
    </BarChart>}
  </ResponsiveContainer>;
}

/** The value axis' fixed range and named values, when the chart gives them; none of its props otherwise. */
const valueAxis = (domain?: readonly [number, number], ticks?: readonly number[]) => ({
  ...(domain ? { domain: [...domain] as [number, number] } : {}),
  ...(ticks ? { ticks: [...ticks], interval: 0 as const } : {}),
});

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
function ComparePlot({ series, points, format, axisFormat, domain, ticks, compare }: {
  series: readonly ChartSeries[]; points: readonly ChartPoint[]; format(value: number): string; axisFormat(value: number): string;
  domain?: readonly [number, number]; ticks?: readonly number[]; compare: Compare;
}) {
  const data = points.map(point => ({ key: point.key, values: point.values }));
  const keys = points.map(point => point.key);
  const named = edgeTicks(keys);
  const byKey = new Map(points.map(point => [point.key, point]));
  const { shown, missing } = compare;
  const lone = (key: string) => {
    const values = points.map(point => point.values[key]);
    return (look: keyof typeof LOOK_COLOR) => ({ cx, cy, index }: DotProps) => index != null && cx != null && cy != null && standsAlone(values, index)
      ? <circle key={`${key}-${index}`} cx={cx} cy={cy} r={LONE_DOT} fill={LOOK_COLOR[look]} stroke="var(--surface)" strokeWidth={1.5} /> : null;
  };
  const behind = shown === null ? 'rest' : 'back';
  const picked = shown === null ? undefined : series.find(s => s.key === shown);
  const seriesValue = (key: string) => (row: { readonly values: Readonly<Record<string, number | null | undefined>> }) => row.values[key];
  return <ResponsiveContainer width="100%" height="100%">
    <LineChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} accessibilityLayer={false}>
      <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
      <XAxis dataKey="key" tickLine={false} axisLine={{ stroke: 'var(--strong-border)' }} ticks={named} interval={0}
        tick={({ x, y, payload }: XAxisTickContentProps) => {
          const anchor = payload.value === keys[0] ? 'start' : payload.value === keys[keys.length - 1] ? 'end' : 'middle';
          const point = byKey.get(payload.value);
          return <text x={x} y={y} dy="0.71em" textAnchor={anchor} fill={tick.fill} fontSize={tick.fontSize}>{point?.tick ?? point?.label}</text>;
        }} />
      <YAxis width={48} tickLine={false} axisLine={false} tickCount={4} tickFormatter={(value: number) => axisFormat(value)} tick={tick} {...valueAxis(domain, ticks)} />
      {/* Every series stays in the readout's payload, a missing value too: Recharts would leave those out, and hide the
          readout over a period where no line has a value, whose period and "No data" are then read nowhere. */}
      <Tooltip cursor={{ stroke: 'var(--strong-border)' }} isAnimationActive={false} filterNull={false}
        content={(hovered: Hovered) => <CompareReadout {...hovered} point={byKey.get(String(hovered.label))} series={series} shown={shown} format={format} missing={missing} />} />
      {series.map(s => <Line key={s.key} type="monotone" dataKey={seriesValue(s.key)} name={s.label} stroke={LOOK_COLOR[behind]} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"
        dot={lone(s.key)(behind)} activeDot={{ r: LOOK_DOT[behind], fill: LOOK_COLOR[behind], stroke: 'var(--surface)', strokeWidth: 1.5 }} connectNulls={false} isAnimationActive={false} />)}
      {picked && <Line key="ui-chart-picked" type="monotone" dataKey={seriesValue(picked.key)} name={picked.label} stroke={LOOK_COLOR.picked} strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round"
        dot={lone(picked.key)('picked')} activeDot={{ r: LOOK_DOT.picked, fill: LOOK_COLOR.picked, stroke: 'var(--surface)', strokeWidth: 1.5 }} connectNulls={false}
        isAnimationActive={false} legendType="none" tooltipType="none" />}
      <Reach series={series} points={points} reach={compare.reach} />
    </LineChart>
  </ResponsiveContainer>;
}

/** A comparison's readout: the period under the pointer, then each series' value there, the word for a missing one;
 *  the series picked in the medium weight. */
function CompareReadout({ active, point, series, shown, format, missing }: Hovered & { point: ChartPoint | undefined; series: readonly ChartSeries[]; shown: string | null; format(value: number): string; missing: string }) {
  if (!active || !point) return null;
  return <div className="ui-chart__readout">
    <span className="ui-chart__readout-title">{point.label}</span>
    {series.map(s => {
      const value = point.values[s.key];
      return <span key={s.key} className="ui-chart__key" data-look={seriesLook(s.key, shown)}><span className="ui-chart__dot" aria-hidden="true" />{s.label}
        <span className="ui-chart__readout-value" data-missing={value == null || undefined}>{value == null ? missing : format(value)}</span></span>;
    })}
  </div>;
}

/** Tells the chart where each line is drawn, in the plot's pixels, so the pointer picks the line nearest it. */
function Reach({ series, points, reach }: { series: readonly ChartSeries[]; points: readonly ChartPoint[]; reach: RefObject<ChartReach | null> }) {
  const x = useXAxisScale(), y = useYAxisScale();
  useEffect(() => {
    if (!x || !y) { reach.current = null; return; }
    const lines = series.map(s => ({ key: s.key, points: points.map(point => {
      const value = point.values[s.key], cx = x(point.key), cy = value == null ? undefined : y(value);
      return cx == null || cy == null ? null : { x: cx, y: cy };
    }) }));
    reach.current = (px, py, radius) => nearestSeries(lines, px, py, radius);
    return () => { reach.current = null; };
  }, [x, y, series, points, reach]);
  return null;
}
