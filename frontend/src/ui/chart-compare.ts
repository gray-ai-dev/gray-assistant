// The rules of a comparison chart (TimeChart `compare`): several series of one measure, e.g. a model's providers, every
// line in one gray, and the one the reader picks in ink. Kept apart from the component so they are tested on their own
// (chart-compare.test.mjs).

/**
 * Which series a comparison picks out. `held` stays until it is let go: a click or a tap on its line or its row, or
 * Enter or Space on its row. `hover` lasts while the pointer is on its line or its row, or the keyboard focus on its
 * row, and wins over `held` while it lasts. The cards of one section share one pick.
 */
export type SeriesPick = { held: string | null; hover: string | null };
export const NO_PICK: SeriesPick = { held: null, hover: null };

/** How far from a line, in px, the pointer still picks it: a mouse, and a finger. */
export const PICK_REACH = { mouse: 12, touch: 24 } as const;

/** The series drawn in ink: the one hovered, else the one held; a series the chart does not draw is not picked. */
export function shownSeries(pick: SeriesPick, keys: readonly string[]): string | null {
  if (pick.hover !== null && keys.includes(pick.hover)) return pick.hover;
  return pick.held !== null && keys.includes(pick.held) ? pick.held : null;
}

/** How a series is drawn: `rest`, every line the middle gray while none is picked; `picked`, ink, on top; `back`, the
 *  light gray, under it. Its row in the list under the chart follows its line. */
export function seriesLook(key: string, shown: string | null): 'rest' | 'picked' | 'back' {
  return shown === null ? 'rest' : key === shown ? 'picked' : 'back';
}

/** The pointer or the focus came onto series `key`'s line or row (null: onto no line). */
export function hoverSeries(pick: SeriesPick, key: string | null): SeriesPick {
  return pick.hover === key ? pick : { ...pick, hover: key };
}

/** The pointer or the focus left series `key`: its hover ends, unless another series has taken it since. */
export function leaveSeries(pick: SeriesPick, key: string): SeriesPick {
  return pick.hover === key ? { ...pick, hover: null } : pick;
}

/**
 * A click or a tap on series `key` (null: on the plot away from every line). On a series it holds it, or lets it go
 * when it was held already; away from every line it lets go. A tap leaves no hover behind, since touch has none.
 */
export function pressSeries(pick: SeriesPick, key: string | null, touch: boolean): SeriesPick {
  const held = key === null || key === pick.held ? null : key;
  return { held, hover: touch ? null : pick.hover };
}

const present = (value: number | null | undefined) => value != null && Number.isFinite(value);

/** Whether the value at `index` stands alone, with no value on either side: a line would not show it, so it is a dot. */
export function standsAlone(values: readonly (number | null | undefined)[], index: number): boolean {
  return present(values[index]) && !present(values[index - 1]) && !present(values[index + 1]);
}

type Point = { x: number; y: number } | null;
type Placed = { x: number; y: number };
const placed = (point: Point): point is Placed => point !== null && Number.isFinite(point.x) && Number.isFinite(point.y);

/** How far (x, y) is from the segment a–b. */
function distanceToSegment(x: number, y: number, a: Placed, b: Placed) {
  const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length));
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}

/**
 * The tangent at each point of a run of points, as d3's `curveMonotoneX` sets it (Steffen 1990, the curve Recharts
 * draws a `type="monotone"` line with): at a point inside the run, the smaller of its two neighbouring slopes and half
 * their mean, zero where the run turns; at an end, the one-sided slope its neighbour's tangent leaves.
 */
function monotoneTangents(run: readonly Placed[]): number[] {
  const sign = (value: number) => value < 0 ? -1 : 1;
  const slope = (a: Placed, b: Placed) => b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x);
  const tangents = run.map((point, index) => {
    if (index === 0 || index === run.length - 1) return 0;
    const before = run[index - 1]!, after = run[index + 1]!;
    const h0 = point.x - before.x, h1 = after.x - point.x, s0 = slope(before, point), s1 = slope(point, after);
    const mean = h0 + h1 === 0 ? 0 : (s0 * h1 + s1 * h0) / (h0 + h1);
    return (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(mean)) || 0;
  });
  const end = (a: Placed, b: Placed, neighbour: number) => b.x === a.x ? neighbour : (3 * slope(a, b) - neighbour) / 2;
  tangents[0] = end(run[0]!, run[1]!, tangents[1]!);
  tangents[run.length - 1] = end(run[run.length - 2]!, run[run.length - 1]!, tangents[run.length - 2]!);
  return tangents;
}

/** Points along a cubic Bézier curve between each pair of points of `run` (`curveMonotoneX`'s), close enough to measure by. */
const STEPS = 24;
function monotonePath(run: readonly Placed[]): Placed[] {
  const tangents = monotoneTangents(run);
  const path: Placed[] = [run[0]!];
  for (let index = 0; index < run.length - 1; index++) {
    const a = run[index]!, b = run[index + 1]!, third = (b.x - a.x) / 3;
    const c1 = { x: a.x + third, y: a.y + third * tangents[index]! }, c2 = { x: b.x - third, y: b.y - third * tangents[index + 1]! };
    for (let step = 1; step <= STEPS; step++) {
      const t = step / STEPS, u = 1 - t;
      path.push({ x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y });
    }
  }
  return path;
}

/** How far (x, y) is from a run of points as the plot draws it: a dot alone, straight segments when linear or two points, else the monotone curve. */
function distanceToRun(x: number, y: number, run: readonly Placed[], curve: 'monotone' | 'linear' = 'monotone') {
  if (run.length === 1) return Math.hypot(x - run[0]!.x, y - run[0]!.y);
  const path = curve === 'linear' || run.length === 2 ? run : monotonePath(run);
  let best = Infinity;
  for (let index = 0; index < path.length - 1; index++) best = Math.min(best, distanceToSegment(x, y, path[index]!, path[index + 1]!));
  return best;
}

/**
 * The series whose line passes nearest (x, y), within `radius` px, or null. A line is measured as the plot draws it
 * (ChartPlot.tsx, `type="monotone"` or `"linear"`): each run of points between missing values (null) a segment/curve
 * of its own, nothing of it across the gap, a run of two a straight line and a point standing alone a dot. Points are
 * in the plot's pixels, one per time point, in order.
 */
export function nearestSeries(
  lines: readonly { key: string; points: readonly Point[] }[],
  x: number,
  y: number,
  radius: number,
  curve: 'monotone' | 'linear' = 'monotone',
): string | null {
  let best: string | null = null, bestDistance = radius;
  for (const line of lines) {
    let run: Placed[] = [];
    const measure = () => {
      if (run.length) { const distance = distanceToRun(x, y, run, curve); if (distance <= bestDistance) { bestDistance = distance; best = line.key; } }
      run = [];
    };
    for (const point of line.points) { if (placed(point)) run.push(point); else measure(); }
    measure();
  }
  return best;
}

/** The points a comparison's time axis names: its first, its middle and its last, each once. */
export function edgeTicks(keys: readonly string[]): string[] {
  if (keys.length === 0) return [];
  return [...new Set([keys[0], keys[Math.floor(keys.length / 2)], keys[keys.length - 1]])];
}
