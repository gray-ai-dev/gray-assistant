import { lazy, Suspense } from 'react';
import type { SpendBarsProps } from './charts/SpendBars';
import type { ActivityCalendarProps } from './charts/ActivityCalendar';
import type { MiniBarsProps, ShareBarProps } from './charts/MiniBars';

// Lazy-loaded chart chunks: bundles that never render these charts (such as the standalone relay-ui
// package) tree-shake them completely through `treeshake.manualPureFunctions: ['lazy']`.
const SpendBarsImpl = lazy(() => import('./charts/SpendBars').then(m => ({ default: m.SpendBars })));
const ActivityCalendarImpl = lazy(() => import('./charts/ActivityCalendar').then(m => ({ default: m.ActivityCalendar })));
const MiniBarsImpl = lazy(() => import('./charts/MiniBars').then(m => ({ default: m.MiniBars })));
const ShareBarImpl = lazy(() => import('./charts/MiniBars').then(m => ({ default: m.ShareBar })));

export type { SpendBarsProps, SpendBarsLabels, SpendBarPoint } from './charts/SpendBars';
export type { ActivityCalendarProps, ActivityCalendarLabels, ActivityDay } from './charts/ActivityCalendar';
export type { MiniBarsProps, ShareBarProps } from './charts/MiniBars';

export function SpendBars(props: SpendBarsProps) {
  return <Suspense fallback={null}><SpendBarsImpl {...props} /></Suspense>;
}

export function ActivityCalendar(props: ActivityCalendarProps) {
  return <Suspense fallback={null}><ActivityCalendarImpl {...props} /></Suspense>;
}

export function MiniBars(props: MiniBarsProps) {
  return <Suspense fallback={null}><MiniBarsImpl {...props} /></Suspense>;
}

export function ShareBar(props: ShareBarProps) {
  return <Suspense fallback={null}><ShareBarImpl {...props} /></Suspense>;
}
