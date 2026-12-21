// Pure percentage and status-tone math for inline table-cell micro-visuals (MicroViz.tsx).
// Kept free of React/DOM imports so Node unit tests verify every boundary directly.

const finite = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const clampPct = (pct: number): number => Math.max(0, Math.min(100, finite(pct, 0)));

export type RangeBarGeometry = {
  readonly startPct: number;
  readonly widthPct: number;
  readonly markerPct: number | null;
  readonly referencePct: number | null;
  readonly span: number;
};

/**
 * Projects `[min, max]`, optional `marker`, and optional `reference` tick into `[0, 100]` percentages
 * along `[domainMin, domainMax]`. Safely handles inverted inputs, equal endpoints, and non-finite values.
 */
export function computeRangeBar(input: {
  min: number;
  max: number;
  domainMin?: number;
  domainMax: number;
  marker?: number | null;
  reference?: number | null;
}): RangeBarGeometry {
  const dMin = finite(input.domainMin, 0);
  const rawDMax = finite(input.domainMax, dMin + 1);
  const dMax = rawDMax > dMin ? rawDMax : dMin + 1;
  const span = dMax - dMin;

  const rawMin = finite(input.min, dMin);
  const rawMax = finite(input.max, rawMin);
  const lo = Math.min(rawMin, rawMax);
  const hi = Math.max(rawMin, rawMax);

  const toPct = (v: number) => clampPct(((v - dMin) / span) * 100);
  const startPct = toPct(lo);
  const endPct = toPct(hi);

  return {
    startPct,
    widthPct: Math.max(0, endPct - startPct),
    markerPct: input.marker != null && Number.isFinite(input.marker) ? toPct(input.marker) : null,
    referencePct: input.reference != null && Number.isFinite(input.reference) ? toPct(input.reference) : null,
    span,
  };
}

export type BulletCompareTone = 'good' | 'bad' | 'neutral';

export type BulletCompareGeometry = {
  readonly actualPct: number;
  readonly benchmarkPct: number;
  readonly scaleMax: number;
  readonly tone: BulletCompareTone;
};

/**
 * Computes bar and reference-tick positions plus semantic tone (`good` / `bad` / `neutral`) for comparing
 * an observed `actual` value against a `benchmark` reference.
 */
export function computeBulletCompare(input: {
  actual: number;
  benchmark: number;
  max?: number;
  better?: 'higher' | 'lower' | 'neutral';
}): BulletCompareGeometry {
  const actual = Math.max(0, finite(input.actual, 0));
  const benchmark = Math.max(0, finite(input.benchmark, 0));
  const autoMax = Math.max(actual, benchmark) * 1.15;
  const rawMax = input.max != null && Number.isFinite(input.max) && input.max > 0 ? input.max : autoMax;
  const scaleMax = rawMax > 0 ? rawMax : 1;

  const actualPct = clampPct((actual / scaleMax) * 100);
  const benchmarkPct = clampPct((benchmark / scaleMax) * 100);

  let tone: BulletCompareTone = 'neutral';
  const better = input.better ?? 'neutral';
  const eps = Math.max(benchmark, actual, 1e-6) * 0.005;
  if (better === 'higher') {
    if (actual > benchmark + eps) tone = 'good';
    else if (actual < benchmark - eps) tone = 'bad';
  } else if (better === 'lower') {
    if (actual < benchmark - eps) tone = 'good';
    else if (actual > benchmark + eps) tone = 'bad';
  }

  return { actualPct, benchmarkPct, scaleMax, tone };
}

export type CapacityBarTone = 'normal' | 'warning' | 'danger';

export type CapacityBarGeometry = {
  readonly scaleMax: number;
  readonly inUsePct: number;
  readonly inDoubtPct: number;
  readonly currentPct: number;
  readonly throttledStartPct: number | null;
  readonly throttledWidthPct: number;
  readonly throttled: boolean;
  readonly utilization: number;
  readonly tone: CapacityBarTone;
  readonly clampedAriaValue: number;
  readonly ariaMax: number;
};

/**
 * Computes dual-ceiling utilization track geometry (`inUse` + optional `inDoubt` against active `current`
 * ceiling and optional higher `agreed` ceiling when auto-throttled).
 */
export function computeCapacityBar(input: {
  inUse: number;
  current: number;
  agreed?: number | null;
  inDoubt?: number | null;
  warnRatio?: number;
  dangerRatio?: number;
}): CapacityBarGeometry {
  const inUse = Math.max(0, finite(input.inUse, 0));
  const current = Math.max(0, finite(input.current, 0));
  const agreed = input.agreed != null && Number.isFinite(input.agreed) && input.agreed > 0 ? input.agreed : null;
  const inDoubt = input.inDoubt != null && Number.isFinite(input.inDoubt) && input.inDoubt > 0 ? input.inDoubt : 0;
  const warnRatio = finite(input.warnRatio, 0.75);
  const dangerRatio = finite(input.dangerRatio, 0.95);

  const throttled = agreed != null && current < agreed;
  const scaleMax = Math.max(current, agreed ?? 0, inUse + inDoubt, 1);

  const inUsePct = clampPct((inUse / scaleMax) * 100);
  const inDoubtPct = clampPct(((inUse + inDoubt) / scaleMax) * 100) - inUsePct;
  const currentPct = clampPct((current / scaleMax) * 100);
  const agreedPct = agreed != null ? clampPct((agreed / scaleMax) * 100) : currentPct;

  const utilization = current > 0 ? inUse / current : inUse > 0 ? 1 : 0;
  const tone: CapacityBarTone = utilization >= dangerRatio
    ? 'danger'
    : utilization >= warnRatio || throttled
      ? 'warning'
      : 'normal';

  const ariaMax = current > 0 ? current : 1;
  const clampedAriaValue = Math.max(0, Math.min(inUse, ariaMax));

  return {
    scaleMax,
    inUsePct,
    inDoubtPct: Math.max(0, inDoubtPct),
    currentPct,
    throttledStartPct: throttled ? currentPct : null,
    throttledWidthPct: throttled ? Math.max(0, agreedPct - currentPct) : 0,
    throttled,
    utilization,
    tone,
    clampedAriaValue,
    ariaMax,
  };
}
