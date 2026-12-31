import type { ComponentProps } from 'react';
import type { ChartSeries } from './Chart';
import { Stat } from './Data';
import { Sparkline } from './Sparkline';

/** `Stat` with a sparkline of the same measure over the period under its figure, from `trend` (two values or more). A
 *  module of its own: a bundle that shows stats and no trend (the relay page, Gray Client's console) leaves the chart
 *  code out. */
export function TrendStat({ trend, trendTone, ...props }: Omit<ComponentProps<typeof Stat>, 'trend'> & { trend?: readonly number[]; trendTone?: ChartSeries['tone'] }) {
  return <Stat {...props} trend={trend && trend.length > 1 ? <Sparkline className="ui-stat__trend" values={trend} tone={trendTone} /> : undefined} />;
}
