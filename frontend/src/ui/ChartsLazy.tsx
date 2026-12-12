import { Suspense } from 'react';
import type { SpendBarsProps } from './charts/SpendBars';
import type { RunningAreaProps } from './charts/RunningArea';
import type { TokensDonutProps } from './charts/TokensDonut';
import { lazyNamed } from './lazy';

// Lazy-loaded chart chunks: bundles that never render these charts (such as relay-ui and client-ui)
// tree-shake them completely through `treeshake.manualPureFunctions: ['lazy']`.
const SpendBarsImpl = lazyNamed(() => import('./charts/SpendBars'), 'SpendBars');
const RunningAreaImpl = lazyNamed(() => import('./charts/RunningArea'), 'RunningArea');
const TokensDonutImpl = lazyNamed(() => import('./charts/TokensDonut'), 'TokensDonut');

export type { SpendBarsProps, SpendBarsLabels, SpendBarPoint } from './charts/SpendBars';
export type { RunningAreaProps, RunningAreaLabels, RunningPoint } from './charts/RunningArea';
export type { TokensDonutProps, TokensDonutLabels, TokensDonutPart } from './charts/TokensDonut';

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
