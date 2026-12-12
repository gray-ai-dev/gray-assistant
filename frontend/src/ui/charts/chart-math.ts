// Pure geometry, scaling, tick generation, sanitization, and layout math for src/ui/charts.
// Kept free of React/DOM imports so Node unit tests verify every edge case directly.

export type SpendBarPoint = {
  date: Date | string;
  value: number;
  previous?: number | null;
};

export type AxisTick = {
  index: number;
  x: number;
  label: string;
  align: 'start' | 'middle' | 'end';
};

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

export function formatDayShort(input: Date | string, months: readonly string[] = SHORT_MONTHS): string {
  const d = toDate(input);
  return `${months[d.getUTCMonth()] ?? SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function median(values: readonly number[]): number {
  const finite = values.filter(v => Number.isFinite(v)).sort((a, b) => a - b);
  if (finite.length === 0) return 0;
  const mid = finite.length >> 1;
  return finite.length % 2 === 1 ? finite[mid] : (finite[mid - 1] + finite[mid]) / 2;
}

export function linearScale(d0: number, d1: number, r0: number, r1: number): (value: number) => number {
  const span = d1 - d0;
  if (!Number.isFinite(span) || span === 0) return () => r0;
  const k = (r1 - r0) / span;
  return (value: number) => {
    const safe = sanitizeNumber(value, d0);
    return r0 + (safe - d0) * k;
  };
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
 * Dynamic X-axis tick indices for any non-negative length `n`.
 * Guarantees every returned index is in `[0, n - 1]`, strictly ascending, and deduplicated.
 */
export function computeAxisTickIndices(n: number, plotWidth: number, scrolls = false): number[] {
  if (!Number.isFinite(n) || n <= 0) return [];
  if (n === 1) return [0];
  if (n === 2) return [0, 1];

  const safeWidth = Math.max(1, sanitizeNumber(plotWidth, 320));
  if (scrolls) {
    const step = Math.max(2, Math.min(7, Math.ceil(n / 6)));
    const indices: number[] = [];
    for (let i = n - 1; i >= 0; i -= step) indices.unshift(i);
    return indices;
  }

  // Every day when each label has room, up to a fortnight (a week fits a phone); otherwise every `step`-th day
  // counted back from the last, so the labelled days are evenly spaced and the latest day is always one of them
  // (rounding a fixed count of ticks skipped days unevenly: Oct 1, 2, 4, 5, 7 over a week).
  const fit = Math.max(2, Math.floor(safeWidth / AXIS_LABEL_SPACING) + 1);
  if (n <= Math.min(fit, 14)) return Array.from({ length: n }, (_, i) => i);
  const step = Math.ceil((n - 1) / Math.max(1, Math.min(fit, 7) - 1));
  const indices: number[] = [];
  for (let i = n - 1; i >= 0; i -= step) indices.unshift(i);
  return indices;
}

/** The least room, in CSS pixels, an X-axis day label takes ("Oct 30" at the axis's 12px, with space around it). */
export const AXIS_LABEL_SPACING = 48;

/**
 * Clamps a floating tooltip's left offset inside `[pad, containerWidth - tooltipWidth - pad]`
 * so tooltips never clip off either side of a chart card.
 */
export function clampTooltipX(anchorX: number, tooltipWidth: number, containerWidth: number, pad = 4): number {
  const w = Math.max(0, sanitizeNumber(containerWidth, 0));
  const tw = Math.max(0, sanitizeNumber(tooltipWidth, 0));
  const desired = sanitizeNumber(anchorX, 0) - tw / 2;
  const maxLeft = Math.max(pad, w - tw - pad);
  return Math.max(pad, Math.min(desired, maxLeft));
}

/**
 * Places a bar tooltip beside its bar (to the left when it fits, else to the right) and clamps
 * within `[pad, containerWidth - tooltipWidth - pad]` so tall bars are not covered.
 */
export function placeTooltipBeside(
  anchorX: number,
  halfAnchor: number,
  tooltipWidth: number,
  containerWidth: number,
  gap = 12,
  pad = 4,
): number {
  const x = sanitizeNumber(anchorX, 0);
  const half = Math.max(0, sanitizeNumber(halfAnchor, 0));
  const tw = Math.max(0, sanitizeNumber(tooltipWidth, 0));
  const w = Math.max(0, sanitizeNumber(containerWidth, 0));
  const leftCandidate = x - half - gap - tw;
  const rightCandidate = x + half + gap;
  const maxLeft = Math.max(pad, w - tw - pad);
  if (leftCandidate >= pad) return Math.min(leftCandidate, maxLeft);
  if (rightCandidate + tw + pad <= w) return Math.max(pad, rightCandidate);
  return clampTooltipX(x, tw, w, pad);
}

export type SpendBarSlot = {
  index: number;
  date: Date;
  value: number;
  previous: number | null;
  height: number;
  previousHeight: number | null;
  left: number;
  width: number;
  centerX: number;
  unusual: boolean;
};

export type SpendBarsLayout = {
  empty: boolean;
  bars: SpendBarSlot[];
  ticks: AxisTick[];
  typical: number;
  maxValue: number;
  scaleTop: number;
  plotWidth: number;
  barWidth: number;
  scrolls: boolean;
  validUnusualIndex: number | null;
  hasPrevious: boolean;
};

export function computeSpendBarsLayout(
  data: readonly SpendBarPoint[],
  options: {
    width: number;
    height?: number;
    unusualIndex?: number;
    compare?: boolean;
    minBarWidth?: number;
    gap?: number;
    months?: readonly string[];
  },
): SpendBarsLayout {
  const height = Math.max(40, sanitizeNumber(options.height, 220));
  const gap = Math.max(0, sanitizeNumber(options.gap, 4));
  const minBarWidth = Math.max(4, sanitizeNumber(options.minBarWidth, 16));
  const viewWidth = Math.max(1, sanitizeNumber(options.width, 640));
  const n = data.length;

  if (n === 0) {
    return {
      empty: true,
      bars: [],
      ticks: [],
      typical: 0,
      maxValue: 0,
      scaleTop: 0,
      plotWidth: viewWidth,
      barWidth: 0,
      scrolls: false,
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

  const clean = data.map(d => ({
    date: toDate(d.date),
    value: sanitizeNonNegative(d.value),
    previous: d.previous == null || !Number.isFinite(d.previous) ? null : sanitizeNonNegative(d.previous),
  }));

  const hasPrevious = clean.some(d => d.previous !== null);
  const compare = Boolean(options.compare && hasPrevious);

  const baselineVals = n > 1 && validUnusualIndex != null
    ? clean.filter((_, i) => i !== validUnusualIndex).map(d => d.value)
    : clean.map(d => d.value);
  const typical = median(baselineVals);

  let maxValue = 0;
  for (const d of clean) {
    if (d.value > maxValue) maxValue = d.value;
    if (compare && d.previous != null && d.previous > maxValue) maxValue = d.previous;
  }
  const scaleTop = maxValue > 0 ? maxValue * 1.12 : 0;

  const minTotalWidth = n * minBarWidth + gap * Math.max(0, n - 1);
  const scrolls = n > 1 && viewWidth < minTotalWidth;
  const plotWidth = scrolls ? minTotalWidth : viewWidth;
  // Cap a single-day bar so n = 1 looks balanced rather than a giant full-width slab.
  const rawBarWidth = n === 1 ? Math.min(plotWidth, 56) : (plotWidth - gap * (n - 1)) / n;
  const barWidth = Math.max(1, rawBarWidth);
  const singleOffset = n === 1 ? Math.round((plotWidth - barWidth) / 2) : 0;

  const bars: SpendBarSlot[] = clean.map((d, i) => {
    const left = n === 1 ? singleOffset : Math.round(i * (barWidth + gap));
    const right = n === 1 ? singleOffset + Math.round(barWidth) : Math.round(i * (barWidth + gap) + barWidth);
    const w = Math.max(1, right - left);
    const barHeight = scaleTop > 0 ? Math.round((d.value / scaleTop) * height) : 0;
    const prevHeight = d.previous != null ? (scaleTop > 0 ? Math.round((d.previous / scaleTop) * height) : 0) : null;
    return {
      index: i,
      date: d.date,
      value: d.value,
      previous: d.previous,
      height: Math.max(0, Math.min(height, barHeight)),
      previousHeight: prevHeight == null ? null : Math.max(0, Math.min(height, prevHeight)),
      left,
      width: w,
      centerX: left + w / 2,
      unusual: i === validUnusualIndex,
    };
  });

  const tickIndices = computeAxisTickIndices(n, plotWidth, scrolls);
  const ticks: AxisTick[] = tickIndices.map((idx, pos, arr) => {
    if (n === 1) {
      return { index: 0, x: bars[0].centerX, label: formatDayShort(clean[0].date, options.months), align: 'middle' };
    }
    // Only the plot's first and last days sit at its edges; a labelled day inside is centred on its bar.
    const isFirst = pos === 0 && idx === 0;
    const isLast = pos === arr.length - 1 && idx === n - 1;
    return {
      index: idx,
      x: isFirst ? 0 : isLast ? plotWidth : bars[idx].centerX,
      label: formatDayShort(clean[idx].date, options.months),
      align: isFirst ? 'start' : isLast ? 'end' : 'middle',
    };
  });

  return {
    empty: false,
    bars,
    ticks,
    typical,
    maxValue,
    scaleTop,
    plotWidth,
    barWidth,
    scrolls,
    validUnusualIndex,
    hasPrevious,
  };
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

export type RunningPoint = {
  date: Date | string;
  /** The day's own value; the chart adds the days up. */
  value: number;
  /** The same day of the previous period; null or absent where it has no figure (a gap in its line). */
  previous?: number | null;
};

export type RunningSlot = {
  index: number;
  date: Date;
  value: number;
  total: number;
  previousTotal: number | null;
  x: number;
  y: number;
  previousY: number | null;
};

export type RunningLayout = {
  /** No days at all. */
  empty: boolean;
  /** Days, but nothing in them, in this period or the previous one. */
  zero: boolean;
  points: RunningSlot[];
  /** SVG path of the running total, and of its area down to the axis. */
  line: string;
  area: string;
  /** SVG path of the previous period's running total; broken where a day has no figure. */
  previousLine: string;
  hasPrevious: boolean;
  total: number;
  previousTotal: number | null;
  valueTicks: { value: number; y: number }[];
  ticks: AxisTick[];
  plotWidth: number;
  height: number;
};

const RUNNING_PAD_X = 6;
const RUNNING_PAD_TOP = 10;

/**
 * Running totals of daily values (and of the previous period's, day by day) placed in a plot `width` wide less the
 * value axis `gutter`. Negative and non-finite values count as zero; every coordinate is finite.
 */
export function computeRunningLayout(
  data: readonly RunningPoint[],
  options: { width: number; height?: number; gutter?: number; months?: readonly string[] },
): RunningLayout {
  const height = Math.max(40, sanitizeNumber(options.height, 200));
  const viewWidth = Math.max(1, sanitizeNumber(options.width, 640));
  const plotWidth = Math.max(1, viewWidth - Math.max(0, sanitizeNumber(options.gutter, 56)));
  const n = data.length;
  const base = { line: '', area: '', previousLine: '', points: [], valueTicks: [], ticks: [], plotWidth, height };
  if (n === 0) return { ...base, empty: true, zero: false, hasPrevious: false, total: 0, previousTotal: null };

  let total = 0, previousTotal = 0, hasPrevious = false;
  const rows = data.map(d => {
    const value = sanitizeNonNegative(d.value);
    total += value;
    const previous = d.previous == null || !Number.isFinite(d.previous) ? null : sanitizeNonNegative(d.previous);
    if (previous != null) { hasPrevious = true; previousTotal += previous; }
    return { date: toDate(d.date), value, total, previousTotal: previous == null ? null : previousTotal };
  });
  const top = Math.max(total, hasPrevious ? previousTotal : 0);
  if (top <= 0) return { ...base, empty: false, zero: true, hasPrevious, total, previousTotal: hasPrevious ? previousTotal : null };

  const valueTicks = niceTicks(top, 4);
  const scaleTop = valueTicks[valueTicks.length - 1];
  const y = linearScale(0, scaleTop, height, RUNNING_PAD_TOP);
  const x = (i: number) => n === 1 ? plotWidth / 2 : RUNNING_PAD_X + (i * (plotWidth - RUNNING_PAD_X * 2)) / (n - 1);
  const round = (v: number) => Math.round(v * 10) / 10;
  const points: RunningSlot[] = rows.map((row, index) => ({
    index,
    date: row.date,
    value: row.value,
    total: row.total,
    previousTotal: row.previousTotal,
    x: round(x(index)),
    y: round(y(row.total)),
    previousY: row.previousTotal == null ? null : round(y(row.previousTotal)),
  }));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join('');
  const area = n === 1 ? '' : `${line}L${points[n - 1].x},${height}L${points[0].x},${height}Z`;
  let previousLine = '', open = false;
  for (const p of points) {
    if (p.previousY == null) { open = false; continue; }
    previousLine += `${open ? 'L' : 'M'}${p.x},${p.previousY}`;
    open = true;
  }
  const tickIndices = computeAxisTickIndices(n, plotWidth);
  const ticks: AxisTick[] = tickIndices.map((idx, pos, arr) => ({
    index: idx,
    x: points[idx].x,
    label: formatDayShort(points[idx].date, options.months),
    align: n === 1 ? 'middle' : pos === 0 && idx === 0 ? 'start' : pos === arr.length - 1 && idx === n - 1 ? 'end' : 'middle',
  }));
  return {
    empty: false,
    zero: false,
    points,
    line,
    area,
    previousLine,
    hasPrevious,
    total,
    previousTotal: hasPrevious ? previousTotal : null,
    valueTicks: valueTicks.map(value => ({ value, y: round(y(value)) })),
    ticks,
    plotWidth,
    height,
  };
}

/** Index of the point nearest `x` (points sorted by x), or null when there are none. */
export function nearestIndex(xs: readonly number[], x: number): number | null {
  if (!xs.length) return null;
  const target = sanitizeNumber(x, 0);
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - target) < Math.abs(xs[best] - target)) best = i;
  return best;
}

export type DonutPart = { key: string; label: string; value: number };
export type DonutArc = { key: string; label: string; value: number; share: number; start: number; length: number };

/**
 * The ring of a share chart in turns (0..1, clockwise from the top): each part's share of the total, its start, and the
 * length it is drawn, less `gap` between parts when more than one has a value. Negative and non-finite values count as
 * zero; with a total of zero every share is zero and `empty` is true.
 */
export function computeDonutArcs(parts: readonly DonutPart[], gap = 0.012): { total: number; empty: boolean; arcs: DonutArc[] } {
  const clean = parts.map(p => ({ key: p.key, label: p.label, value: sanitizeNonNegative(p.value) }));
  const total = clean.reduce((sum, p) => sum + p.value, 0);
  if (!(total > 0)) return { total: 0, empty: true, arcs: clean.map(p => ({ ...p, share: 0, start: 0, length: 0 })) };
  const drawn = clean.filter(p => p.value > 0).length;
  const space = drawn > 1 ? Math.max(0, sanitizeNumber(gap, 0)) : 0;
  let start = 0;
  const arcs = clean.map(p => {
    const share = p.value / total;
    const arc = { ...p, share, start: start + (share > 0 ? space / 2 : 0), length: share > 0 ? Math.max(0, share - space) : 0 };
    start += share;
    return arc;
  });
  return { total, empty: false, arcs };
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
