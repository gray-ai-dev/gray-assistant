// Pure geometry, scaling, tick generation, sanitization, and layout math for src/ui/charts.
// Kept free of React/DOM imports so Node unit tests verify every edge case directly.

export type SpendBarPoint = {
  date: Date | string;
  value: number;
  previous?: number | null;
};

export type ActivityDay = {
  date: Date | string;
  value: number;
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

export function formatDayYear(input: Date | string, months: readonly string[] = SHORT_MONTHS): string {
  const d = toDate(input);
  return `${months[d.getUTCMonth()] ?? SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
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
    for (let i = 0; i < n - Math.ceil(step / 2); i += step) indices.push(i);
    if (indices[indices.length - 1] !== n - 1) indices.push(n - 1);
    return indices;
  }

  const targetCount = Math.max(2, Math.min(n, Math.floor(safeWidth / 150) + 1, 6));
  const out = new Set<number>();
  for (let k = 0; k < targetCount; k++) {
    const idx = Math.round((k * (n - 1)) / (targetCount - 1));
    out.add(Math.max(0, Math.min(n - 1, idx)));
  }
  return [...out].sort((a, b) => a - b);
}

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
    const isFirst = pos === 0;
    const isLast = pos === arr.length - 1;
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

export type ActivityLevel = 0 | 1 | 2 | 3 | 4;

export function activityLevel(value: number, max: number): ActivityLevel {
  const v = sanitizeNonNegative(value);
  const m = sanitizeNonNegative(max);
  if (v <= 0 || m <= 0) return 0;
  const ratio = v / m;
  return ratio > 0.75 ? 4 : ratio > 0.5 ? 3 : ratio > 0.25 ? 2 : 1;
}

export type StreakRange = { start: number; end: number; length: number };

export function computeLongestStreak(days: readonly ActivityDay[]): StreakRange {
  let best: StreakRange = { start: -1, end: -1, length: 0 };
  let start = -1;
  for (let i = 0; i < days.length; i++) {
    if (sanitizeNonNegative(days[i].value) > 0) {
      if (start < 0) start = i;
      const length = i - start + 1;
      if (length > best.length) best = { start, end: i, length };
    } else {
      start = -1;
    }
  }
  return best;
}

export type CalendarCell = {
  index: number;
  date: Date;
  value: number;
  col: number;
  row: number;
  level: ActivityLevel;
  isMax: boolean;
  inStreak: boolean;
};

export type ActivityCalendarLayout = {
  empty: boolean;
  cells: CalendarCell[];
  weeks: number;
  cellSize: number;
  gap: number;
  labelWidth: number;
  months: { col: number; label: string }[];
  total: number;
  avgDay: number;
  avgWeek: number;
  max: number;
  maxIndex: number;
  streak: StreakRange;
  shownCount: number;
  totalCount: number;
};

export function computeActivityCalendarLayout(
  days: readonly ActivityDay[],
  options: {
    width: number;
    labelWidth?: number;
    gap?: number;
    months?: readonly string[];
  },
): ActivityCalendarLayout {
  const labelWidth = Math.max(0, sanitizeNumber(options.labelWidth, 22));
  const gap = Math.max(1, sanitizeNumber(options.gap, 3));
  const monthNames = options.months ?? SHORT_MONTHS;

  if (days.length === 0) {
    return {
      empty: true,
      cells: [],
      weeks: 0,
      cellSize: 12,
      gap,
      labelWidth,
      months: [],
      total: 0,
      avgDay: 0,
      avgWeek: 0,
      max: 0,
      maxIndex: -1,
      streak: { start: -1, end: -1, length: 0 },
      shownCount: 0,
      totalCount: 0,
    };
  }

  const clean = days.map(d => ({ date: toDate(d.date), value: sanitizeNonNegative(d.value) }));
  let max = 0;
  let maxIndex = -1;
  let total = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = clean[i].value;
    total += v;
    if (v > max) {
      max = v;
      maxIndex = i;
    }
  }
  const streak = computeLongestStreak(clean);
  const avgDay = total / clean.length;
  const avgWeek = clean.length >= 7 ? total / (clean.length / 7) : total;

  const width = Math.max(0, sanitizeNumber(options.width, 640));
  const fitWeeks = width > 0 ? Math.max(8, Math.floor((width - labelWidth + gap) / (12 + gap))) : 53;
  const lastWeekday = (clean[clean.length - 1].date.getUTCDay() + 6) % 7; // 0 = Monday
  const fitDays = (fitWeeks - 1) * 7 + lastWeekday + 1;
  const offset = fitDays >= clean.length ? 0 : clean.length - fitDays;
  const shown = clean.slice(offset);
  const firstWeekday = (shown[0].date.getUTCDay() + 6) % 7;

  const cells: CalendarCell[] = shown.map((d, i) => {
    const globalIndex = offset + i;
    return {
      index: globalIndex,
      date: d.date,
      value: d.value,
      col: Math.floor((i + firstWeekday) / 7),
      row: (i + firstWeekday) % 7,
      level: activityLevel(d.value, max),
      isMax: max > 0 && globalIndex === maxIndex,
      inStreak: streak.length > 0 && globalIndex >= streak.start && globalIndex <= streak.end,
    };
  });

  const weeks = cells.length > 0 ? cells[cells.length - 1].col + 1 : 0;
  const cellSize = width > 0 && weeks > 0
    ? Math.max(8, Math.min(16, Math.floor((width - labelWidth - gap * Math.max(0, weeks - 1)) / weeks)))
    : 12;

  const months: { col: number; label: string }[] = [];
  let prevMonth = -1;
  let lastLabelX = -Infinity;
  const maxLabelX = width > 0 ? width - 28 : Infinity;
  for (const c of cells) {
    const m = c.date.getUTCMonth();
    if (m !== prevMonth && (c.date.getUTCDate() <= 7 || months.length === 0)) {
      prevMonth = m;
      const x = labelWidth + c.col * (cellSize + gap);
      if (x - lastLabelX >= 36 && x <= maxLabelX) {
        months.push({ col: c.col, label: monthNames[m] ?? SHORT_MONTHS[m] });
        lastLabelX = x;
      }
    }
  }

  return {
    empty: false,
    cells,
    weeks,
    cellSize,
    gap,
    labelWidth,
    months,
    total,
    avgDay,
    avgWeek,
    max,
    maxIndex,
    streak,
    shownCount: shown.length,
    totalCount: clean.length,
  };
}

export type MiniBarItem = {
  index: number;
  value: number;
  heightPercent: number;
  isLatest: boolean;
};

export type MiniBarsLayout = {
  empty: boolean;
  bars: MiniBarItem[];
  latest: number | null;
  min: number;
  max: number;
  allZero: boolean;
  flat: boolean;
};

export function computeMiniBarsLayout(values: readonly number[]): MiniBarsLayout {
  if (values.length === 0) {
    return { empty: true, bars: [], latest: null, min: 0, max: 0, allZero: true, flat: true };
  }
  const clean = values.map(v => sanitizeNonNegative(v));
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const allZero = max === 0;
  const flat = min === max;
  const lo = min * 0.82;
  const span = max - lo;

  const bars: MiniBarItem[] = clean.map((v, index) => {
    let heightPercent: number;
    if (allZero) {
      heightPercent = 6;
    } else if (flat) {
      heightPercent = 55;
    } else if (v === 0) {
      heightPercent = 4;
    } else {
      heightPercent = Math.max(8, Math.min(100, ((v - lo) / (span || 1)) * 100));
    }
    return {
      index,
      value: v,
      heightPercent: Math.round(heightPercent * 10) / 10,
      isLatest: index === clean.length - 1,
    };
  });

  return {
    empty: false,
    bars,
    latest: clean[clean.length - 1],
    min,
    max,
    allZero,
    flat,
  };
}

export type ShareBarLayout = {
  ratio: number;
  widthPercent: number;
  percent: number;
};

export function computeShareBar(share: number): ShareBarLayout {
  const safe = sanitizeNumber(share, 0);
  const ratio = Math.max(0, Math.min(1, safe));
  return {
    ratio,
    widthPercent: Math.round(ratio * 1000) / 10,
    percent: Math.round(ratio * 100),
  };
}
