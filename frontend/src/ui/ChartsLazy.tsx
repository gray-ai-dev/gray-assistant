import { Suspense } from 'react';
import type { CategoryBarsProps } from './charts/CategoryBars';
import type { RunningAreaProps } from './charts/RunningArea';
import type { ScatterPlotProps } from './charts/ScatterPlot';
import type { SpendBarsProps } from './charts/SpendBars';
import type { StatusDonutProps } from './charts/StatusDonut';
import type { TokensDonutProps } from './charts/TokensDonut';
import type { WaterfallTimelineProps } from './charts/WaterfallTimeline';
import { lazyNamed } from './lazy';

// Lazy-loaded chart chunks: bundles that never render these charts (such as relay-ui and client-ui)
// tree-shake them completely through `treeshake.manualPureFunctions: ['lazy']`.
const CategoryBarsImpl = lazyNamed(() => import('./charts/CategoryBars'), 'CategoryBars');
const SpendBarsImpl = lazyNamed(() => import('./charts/SpendBars'), 'SpendBars');
const RunningAreaImpl = lazyNamed(() => import('./charts/RunningArea'), 'RunningArea');
const StatusDonutImpl = lazyNamed(() => import('./charts/StatusDonut'), 'StatusDonut');
const TokensDonutImpl = lazyNamed(() => import('./charts/TokensDonut'), 'TokensDonut');
const ScatterPlotImpl = lazyNamed(() => import('./charts/ScatterPlot'), 'ScatterPlot');
const WaterfallTimelineImpl = lazyNamed(() => import('./charts/WaterfallTimeline'), 'WaterfallTimeline');

export type { CategoryBarsProps, CategoryBarItem, CategoryBarSeries } from './charts/CategoryBars';
export type { SpendBarsProps, SpendBarsLabels, SpendBarPoint } from './charts/SpendBars';
export type { RunningAreaProps, RunningAreaLabels, RunningPoint } from './charts/RunningArea';
export type { StatusDonutProps, StatusDonutLabels, StatusDonutPart, StatusDonutTone } from './charts/StatusDonut';
export type { TokensDonutProps, TokensDonutLabels, TokensDonutPart } from './charts/TokensDonut';
export type {
  ScatterLegendItem,
  ScatterPlotProps,
  ScatterPoint,
  ScatterReferenceArea,
  ScatterReferenceLine,
  ScatterTone,
} from './charts/ScatterPlot';
export type { WaterfallSpan, WaterfallTimelineProps, WaterfallTone } from './charts/WaterfallTimeline';

export function SpendBars(props: SpendBarsProps) {
  return (
    <Suspense fallback={<div style={{ minHeight: (props.height ?? 200) + 100 }} aria-hidden="true" />}>
      <SpendBarsImpl {...props} />
    </Suspense>
  );
}

export function RunningArea(props: RunningAreaProps) {
  return (
    <Suspense fallback={<div style={{ minHeight: (props.height ?? 200) + 100 }} aria-hidden="true" />}>
      <RunningAreaImpl {...props} />
    </Suspense>
  );
}

export function TokensDonut(props: TokensDonutProps) {
  return (
    <Suspense fallback={<div style={{ minHeight: 216 }} aria-hidden="true" />}>
      <TokensDonutImpl {...props} />
    </Suspense>
  );
}

export function StatusDonut(props: StatusDonutProps) {
  return (
    <Suspense fallback={<div style={{ minHeight: 216 }} aria-hidden="true" />}>
      <StatusDonutImpl {...props} />
    </Suspense>
  );
}

export function CategoryBars(props: CategoryBarsProps) {
  // Match ChartCard chrome (40px vertical padding + 24px header + 12px gap, plus 19px subtitle
  // and 28px multi-series legend) so lazy hydration causes zero vertical layout shift.
  const plotHeight = props.items.length === 0 ? 112 : (props.height ?? 172);
  const chrome = 76 + (props.subtitle ? 19 : 0) + (props.series.length > 1 && props.items.length > 0 ? 28 : 0);
  return (
    <Suspense fallback={<div style={{ minHeight: plotHeight + chrome }} aria-hidden="true" />}>
      <CategoryBarsImpl {...props} />
    </Suspense>
  );
}

export function ScatterPlot(props: ScatterPlotProps) {
  return (
    <Suspense fallback={<div style={{ minHeight: (props.height ?? 240) + 76 }} aria-hidden="true" />}>
      <ScatterPlotImpl {...props} />
    </Suspense>
  );
}

export function WaterfallTimeline(props: WaterfallTimelineProps) {
  return (
    <Suspense fallback={<div style={{ minHeight: (props.height ?? 160) + 72 }} aria-hidden="true" />}>
      <WaterfallTimelineImpl {...props} />
    </Suspense>
  );
}
