// Pure sanitization, scaling, tick generation, and data-prep math for src/ui/charts.
// Kept free of React/DOM imports so Node unit tests verify every edge case directly.

import { calendarDay } from '../time.ts';

export type SpendBarPoint = {
  date: Date | string;
  value: number;
  previous?: number | null;
};

export type RunningPoint = {
  date: Date | string;
  /** The day's own value; the chart adds the days up. */
  value: number;
  /** The same day of the previous period; null or absent where it has no figure (a gap in its line). */
  previous?: number | null;
};

export type DonutPart = { key: string; label: string; value: number };

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function sanitizeNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function sanitizeNonNegative(value: unknown): number {
  return Math.max(0, sanitizeNumber(value, 0));
}

export function toDate(input: Date | string): Date {
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? new Date(0) : input;
  // Parse YYYY-MM-DD in UTC so date labels never shift a day across timezones.
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

/** A chart's day, "Oct 28": a written day ("2026-10-28") as written, a moment as the reader's day (time.ts calendarDay). */
export function formatDayShort(input: Date | string, months: readonly string[] = SHORT_MONTHS): string {
  const { month, day } = calendarDay(input);
  return `${months[month] ?? SHORT_MONTHS[month]} ${day}`;
}

export function median(values: readonly number[]): number {
  const finite = values.filter(v => Number.isFinite(v)).sort((a, b) => a - b);
  if (finite.length === 0) return 0;
  const mid = finite.length >> 1;
  return finite.length % 2 === 1 ? finite[mid] : (finite[mid - 1] + finite[mid]) / 2;
}

/**
 * Ratio of `value` to `typical`, or `null` when `typical <= 0` so zero-spend accounts
 * never print `NaN× typical` or `Infinity× typical`.
 */
export function typicalRatio(value: number, typical: number): number | null {
  const v = sanitizeNonNegative(value);
  const t = sanitizeNonNegative(typical);
  if (t <= 0) return null;
  const ratio = v / t;
  return Number.isFinite(ratio) ? ratio : null;
}

/**
 * Round value-axis ticks from zero to at least `max`: steps of 1, 2, 2.5 or 5 times a power of ten, about `count`
 * of them. `[0]` when `max` is zero, negative or not a number.
 */
export function niceTicks(max: number, count = 4): number[] {
  const top = sanitizeNonNegative(max);
  if (top <= 0) return [0];
  const raw = top / Math.max(1, Math.floor(sanitizeNumber(count, 4)));
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / magnitude;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * magnitude;
  const steps = Math.ceil(top / step - 1e-9);
  return Array.from({ length: steps + 1 }, (_, i) => Number((i * step).toPrecision(12)));
}

/** Whole percentages of shares that add up to 100 (largest remainder), so a legend never reads 99% or 101%. */
export function wholePercents(shares: readonly number[]): number[] {
  const clean = shares.map(s => sanitizeNonNegative(s));
  const sum = clean.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return clean.map(() => 0);
  const exact = clean.map(s => (s / sum) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, r: e - floors[i] })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) { if (left <= 0) break; floors[i] += 1; left -= 1; }
  return floors;
}

export type SpendDatum = {
  readonly index: number;
  readonly date: Date;
  readonly shortDate: string;
  readonly value: number;
  readonly previous: number | null;
  readonly unusual: boolean;
};

export type SpendSeries = {
  readonly empty: boolean;
  readonly allZero: boolean;
  readonly points: readonly SpendDatum[];
  readonly typical: number;
  readonly maxValue: number;
  readonly scaleTop: number;
  readonly valueTicks: readonly number[];
  readonly validUnusualIndex: number | null;
  readonly hasPrevious: boolean;
};

/**
 * Normalizes daily spend points for Recharts `<ComposedChart>`: clamps negatives/NaNs, validates `unusualIndex`,
 * computes baseline median (`typical`), and chooses round value-axis ticks at least 5% above the tallest point.
 */
export function buildSpendSeries(
  data: readonly SpendBarPoint[],
  options: { unusualIndex?: number; compare?: boolean; months?: readonly string[] } = {},
): SpendSeries {
  const n = data.length;
  if (n === 0) {
    return {
      empty: true,
      allZero: true,
      points: [],
      typical: 0,
      maxValue: 0,
      scaleTop: 0,
      valueTicks: [],
      validUnusualIndex: null,
      hasPrevious: false,
    };
  }

  const validUnusualIndex =
    options.unusualIndex != null &&
    Number.isInteger(options.unusualIndex) &&
    options.unusualIndex >= 0 &&
    options.unusualIndex < n
      ? options.unusualIndex
      : null;

  const points: SpendDatum[] = data.map((d, index) => {
    const date = toDate(d.date);
    return {
      index,
      date,
      shortDate: formatDayShort(d.date, options.months),
      value: sanitizeNonNegative(d.value),
      previous: d.previous == null || !Number.isFinite(d.previous) ? null : sanitizeNonNegative(d.previous),
      unusual: index === validUnusualIndex,
    };
  });

  const hasPrevious = points.some(p => p.previous !== null);
  const compare = Boolean(options.compare && hasPrevious);

  const baselineVals = n > 1 && validUnusualIndex != null
    ? points.filter((_, i) => i !== validUnusualIndex).map(p => p.value)
    : points.map(p => p.value);
  const typical = median(baselineVals);

  let maxValue = 0;
  let anyNonZero = false;
  for (const p of points) {
    if (p.value > 0 || (p.previous ?? 0) > 0) anyNonZero = true;
    if (p.value > maxValue) maxValue = p.value;
    if (compare && p.previous != null && p.previous > maxValue) maxValue = p.previous;
  }

  const valueTicks = maxValue > 0 ? niceTicks(maxValue * 1.05, 4) : [];
  const scaleTop = valueTicks.length ? valueTicks[valueTicks.length - 1] : 0;

  return {
    empty: false,
    allZero: !anyNonZero,
    points,
    typical,
    maxValue,
    scaleTop,
    valueTicks,
    validUnusualIndex,
    hasPrevious,
  };
}

export type RunningDatum = {
  readonly index: number;
  readonly date: Date;
  readonly shortDate: string;
  readonly value: number;
  readonly total: number;
  readonly previousTotal: number | null;
};

export type RunningSeries = {
  readonly empty: boolean;
  readonly zero: boolean;
  readonly points: readonly RunningDatum[];
  readonly hasPrevious: boolean;
  readonly total: number;
  readonly previousTotal: number | null;
  readonly scaleTop: number;
  readonly valueTicks: readonly number[];
};

/**
 * Accumulates daily values (and optional previous-period values, preserving `null` gaps without dropping to zero)
 * for Recharts `<AreaChart>`.
 */
export function buildRunningSeries(
  data: readonly RunningPoint[],
  options: { months?: readonly string[] } = {},
): RunningSeries {
  const n = data.length;
  if (n === 0) {
    return {
      empty: true,
      zero: false,
      points: [],
      hasPrevious: false,
      total: 0,
      previousTotal: null,
      scaleTop: 0,
      valueTicks: [],
    };
  }

  let total = 0;
  let previousTotal = 0;
  let hasPrevious = false;
  const points: RunningDatum[] = data.map((d, index) => {
    const value = sanitizeNonNegative(d.value);
    total += value;
    const prev = d.previous == null || !Number.isFinite(d.previous) ? null : sanitizeNonNegative(d.previous);
    if (prev != null) {
      hasPrevious = true;
      previousTotal += prev;
    }
    return {
      index,
      date: toDate(d.date),
      shortDate: formatDayShort(d.date, options.months),
      value,
      total,
      previousTotal: prev == null ? null : previousTotal,
    };
  });

  const top = Math.max(total, hasPrevious ? previousTotal : 0);
  if (top <= 0) {
    return {
      empty: false,
      zero: true,
      points,
      hasPrevious,
      total,
      previousTotal: hasPrevious ? previousTotal : null,
      scaleTop: 0,
      valueTicks: [],
    };
  }

  const valueTicks = niceTicks(top, 4);
  const scaleTop = valueTicks[valueTicks.length - 1];
  return {
    empty: false,
    zero: false,
    points,
    hasPrevious,
    total,
    previousTotal: hasPrevious ? previousTotal : null,
    scaleTop,
    valueTicks,
  };
}

export type DonutSlice<T extends DonutPart = DonutPart> = T & {
  readonly value: number;
  readonly share: number;
  readonly percent: number;
};

/**
 * Normalizes donut parts into finite non-negative values with whole-number percentages summing to 100.
 */
export function buildDonutSlices<T extends DonutPart>(
  parts: readonly T[],
): { total: number; empty: boolean; slices: readonly DonutSlice<T>[]; drawn: readonly DonutSlice<T>[] } {
  const clean = parts.map(p => ({ ...p, value: sanitizeNonNegative(p.value) }));
  const total = clean.reduce((sum, p) => sum + p.value, 0);
  if (!(total > 0)) {
    return {
      total: 0,
      empty: true,
      slices: clean.map(p => ({ ...p, share: 0, percent: 0 })),
      drawn: [],
    };
  }
  const percents = wholePercents(clean.map(p => p.value));
  const slices = clean.map((p, index) => ({
    ...p,
    share: p.value / total,
    percent: percents[index] ?? 0,
  }));
  return {
    total,
    empty: false,
    slices,
    drawn: slices.filter(s => s.value > 0),
  };
}

export type ScatterInput = {
  readonly key: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z?: number;
};

/**
 * Filters scatter points to finite coordinates (and strictly positive coordinates along any `'log'` axis)
 * and computes medians and Z bubble domain safely.
 */
export function prepareScatterData<T extends ScatterInput>(
  points: readonly T[],
  options: { xScale?: 'linear' | 'log'; yScale?: 'linear' | 'log' } = {},
): {
  readonly valid: readonly T[];
  readonly skippedCount: number;
  readonly xMedian: number;
  readonly yMedian: number;
  readonly hasZ: boolean;
  readonly zDomain: readonly [number, number];
} {
  const xLog = options.xScale === 'log';
  const yLog = options.yScale === 'log';
  const valid: T[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    if (xLog && point.x <= 0) continue;
    if (yLog && point.y <= 0) continue;
    valid.push(point);
  }
  const zVals = valid.map(p => p.z).filter((z): z is number => typeof z === 'number' && Number.isFinite(z) && z >= 0);
  const hasZ = zVals.length > 0;
  const zMin = hasZ ? Math.min(...zVals) : 0;
  const zMax = hasZ ? Math.max(...zVals) : 1;
  return {
    valid,
    skippedCount: points.length - valid.length,
    xMedian: median(valid.map(p => p.x)),
    yMedian: median(valid.map(p => p.y)),
    hasZ,
    zDomain: [zMin, zMax > zMin ? zMax : zMin + 1],
  };
}

/**
 * Computes clean `1-2-5` (or powers-of-10 for wide multi-decade spans) logarithmic domain and tick values
 * so Recharts `<XAxis scale="log">` / `<YAxis scale="log">` never falls back to linear tick intervals that
 * collide or drop ticks near the axis origin.
 */
export function computeLogAxis(values: readonly number[]): {
  readonly domain: readonly [number, number];
  readonly ticks: readonly number[];
} {
  const positive = values.filter(v => Number.isFinite(v) && v > 0);
  if (positive.length === 0) {
    return { domain: [1, 10], ticks: [1, 10] };
  }
  const min = Math.min(...positive);
  const max = Math.max(...positive);
  const minExp = Math.floor(Math.log10(min)) - 1;
  const maxExp = Math.ceil(Math.log10(max)) + 1;

  const candidates: number[] = [];
  for (let exp = minExp; exp <= maxExp; exp++) {
    const base = Math.pow(10, exp);
    for (const m of [1, 2, 5]) {
      candidates.push(Number((m * base).toPrecision(12)));
    }
  }

  let loIdx = 0;
  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i] <= min * (1 + 1e-9)) loIdx = i;
  }
  let hiIdx = candidates.length - 1;
  for (let i = candidates.length - 1; i >= 0; i--) {
    if (candidates[i] >= max * (1 - 1e-9)) hiIdx = i;
  }
  if (loIdx >= hiIdx) {
    loIdx = Math.max(0, loIdx - 1);
    hiIdx = Math.min(candidates.length - 1, hiIdx + 1);
  }

  const slice = candidates.slice(loIdx, hiIdx + 1);
  if (slice.length <= 7) {
    return { domain: [slice[0], slice[slice.length - 1]], ticks: slice };
  }
  const decades: number[] = [];
  for (let exp = Math.floor(Math.log10(min)); exp <= Math.ceil(Math.log10(max)); exp++) {
    decades.push(Number(Math.pow(10, exp).toPrecision(12)));
  }
  if (decades.length < 2) {
    return { domain: [slice[0], slice[slice.length - 1]], ticks: [slice[0], slice[slice.length - 1]] };
  }
  return { domain: [decades[0], decades[decades.length - 1]], ticks: decades };
}

export type WaterfallInput = {
  readonly key: string;
  readonly label: string;
  readonly startMs: number;
  readonly durationMs: number;
  readonly splitMs?: number | null;
  readonly depth?: number;
};

export type WaterfallRow<T extends WaterfallInput = WaterfallInput> = T & {
  readonly startMs: number;
  readonly durationMs: number;
  readonly splitMs: number | null;
  readonly endMs: number;
  readonly depth: number;
  readonly offset: number;
  readonly lead: number;
  readonly tail: number;
};

/**
 * Normalizes Gantt/span waterfall rows for Recharts vertical stacked `<BarChart>`: clamps negative timings,
 * bounds `splitMs` inside `[0, durationMs]`, computes a visible draw floor for 0ms instantaneous spans while
 * keeping exact `durationMs` intact for tooltips/tables, and computes a clean domain ceiling.
 */
export function buildWaterfallRows<T extends WaterfallInput>(
  spans: readonly T[],
  totalMs?: number,
): { readonly empty: boolean; readonly rows: readonly WaterfallRow<T>[]; readonly domainMax: number } {
  if (spans.length === 0) {
    return { empty: true, rows: [], domainMax: 0 };
  }
  const clean = spans.map(span => {
    const startMs = sanitizeNonNegative(span.startMs);
    const durationMs = sanitizeNonNegative(span.durationMs);
    const rawSplit = span.splitMs == null || !Number.isFinite(span.splitMs) ? null : sanitizeNonNegative(span.splitMs);
    const splitMs = rawSplit == null ? null : Math.min(rawSplit, durationMs);
    const depth = Math.max(0, Math.min(4, Math.floor(sanitizeNumber(span.depth, 0))));
    return { ...span, startMs, durationMs, splitMs, endMs: startMs + durationMs, depth };
  });

  const maxEnd = clean.reduce((max, row) => Math.max(max, row.endMs), 0);
  const explicitTotal = totalMs != null && Number.isFinite(totalMs) && totalMs > 0 ? totalMs : 0;
  const rawMax = Math.max(maxEnd, explicitTotal);
  const domainMax = rawMax > 0 ? niceTicks(rawMax, 4).at(-1) ?? rawMax : 1;
  const minVisible = domainMax * 0.012;

  const rows: WaterfallRow<T>[] = clean.map(row => {
    const lead = row.splitMs ?? 0;
    const rawTail = Math.max(0, row.durationMs - lead);
    const tail = lead === 0 && rawTail === 0 ? minVisible : rawTail;
    return {
      ...row,
      offset: row.startMs,
      lead,
      tail,
    };
  });

  return { empty: false, rows, domainMax };
}
