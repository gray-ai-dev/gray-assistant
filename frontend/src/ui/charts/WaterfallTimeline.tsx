import { useMemo, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Rectangle,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
  type YAxisTickContentProps,
} from 'recharts';
import { cx } from '../cx';
import { useSlide } from '../motion';
import { wordsOf } from '../words';
import { ChartCard } from './ChartCard';
import { buildWaterfallRows, type WaterfallInput, type WaterfallRow } from './chart-math';

export type WaterfallTone = 'primary' | 'secondary' | 'muted' | 'success' | 'warning' | 'danger' | 'accent';

export type WaterfallSpan = WaterfallInput & {
  readonly tone?: WaterfallTone;
  readonly detail?: string;
};

export type WaterfallTimelineProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  spans: readonly WaterfallSpan[];
  /** Optional explicit timeline ceiling in ms; defaults to max span end rounded up. */
  totalMs?: number;
  formatMs?: (ms: number) => string;
  /** Optional label for the lead (`splitMs`) portion inside each span (e.g. `'First token'`). */
  splitLabel?: string;
  /** Height of the Recharts plot in px (auto-sized from span count when omitted). */
  height?: number;
  /** Width reserved for Y-axis span labels in px (default `136`). */
  labelWidth?: number;
  onSpanClick?: (span: WaterfallSpan) => void;
  empty?: string;
  className?: string;
};

const TONE_COLOR: Readonly<Record<WaterfallTone, string>> = {
  primary: 'var(--chart-1)',
  secondary: 'var(--chart-2)',
  muted: 'var(--chart-3)',
  success: 'var(--green)',
  warning: 'var(--amber)',
  danger: 'var(--red)',
  accent: 'var(--accent-brand)',
};

const FILL = { width: '100%', height: '100%' } as const;
const X_TICK_STYLE = { fill: 'var(--muted)', fontSize: 12 };
const POINTER_STYLE = { cursor: 'pointer' } as const;

function defaultFormatMs(ms: number): string {
  if (!Number.isFinite(ms)) return '0 ms';
  if (ms >= 1000) return `${(ms / 1000).toFixed(ms >= 10_000 ? 1 : 2)} s`;
  return `${Math.round(ms)} ms`;
}

function truncateLabel(value: string, maxChars: number): string {
  return value.length > maxChars ? `${value.slice(0, maxChars - 1)}…` : value;
}

type TooltipState = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: WaterfallRow<WaterfallSpan> }>;
};

function WaterfallTooltipContent({
  active,
  payload,
  formatMs,
  splitLabel,
}: TooltipState & {
  formatMs: (ms: number) => string;
  splitLabel?: string;
}) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const tone = row.tone ?? 'primary';
  return (
    <div className="ui-charts-tip">
      <p className="ui-charts-tip__label">
        <span aria-hidden="true" className="ui-scatter__swatch" style={{ background: TONE_COLOR[tone] }} />
        {row.label}
      </p>
      <p className="ui-charts-tip__value">{formatMs(row.durationMs)}</p>
      <p className="ui-charts-tip__detail">
        +{formatMs(row.startMs)} → {formatMs(row.endMs)}
      </p>
      {row.splitMs != null && row.splitMs > 0 && (
        <p className="ui-charts-tip__detail">
          {splitLabel ?? 'Lead'}: {formatMs(row.splitMs)}
        </p>
      )}
      {row.detail && <p className="ui-charts-tip__detail">{row.detail}</p>}
    </div>
  );
}

/**
 * Horizontal Gantt / span waterfall built on Recharts 3 (`<BarChart layout="vertical" responsive>`):
 * stacks a transparent offset bar with optional lead (`splitMs`, e.g. TTFT) and main duration bars.
 * Reusable for request latency waterfalls, relay attempt timelines, ops span traces, and VM boot stages.
 */
export function WaterfallTimeline({
  title,
  subtitle,
  action,
  spans,
  totalMs,
  formatMs = defaultFormatMs,
  splitLabel,
  height,
  labelWidth = 136,
  onSpanClick,
  empty = 'No spans recorded.',
  className,
}: WaterfallTimelineProps) {
  const slide = useSlide();
  const reduced = 'duration' in slide && slide.duration === 0;
  const titleText = wordsOf(title) || 'Timeline';

  const built = useMemo(() => buildWaterfallRows(spans, totalMs), [spans, totalMs]);
  const hasSplit = useMemo(() => built.rows.some(r => r.lead > 0), [built.rows]);
  const computedHeight = height ?? Math.max(112, Math.min(340, built.rows.length * 32 + 44));

  const tableData = useMemo(() => ({
    caption: titleText,
    columns: hasSplit && splitLabel
      ? ['Span', 'Start', splitLabel, 'Duration']
      : ['Span', 'Start', 'Duration'],
    rows: built.rows.map(r => [
      r.label,
      formatMs(r.startMs),
      ...(hasSplit && splitLabel ? [r.splitMs != null ? formatMs(r.splitMs) : '—'] : []),
      formatMs(r.durationMs),
    ]),
  }), [titleText, hasSplit, splitLabel, built.rows, formatMs]);

  const summary = built.empty
    ? `${titleText}. ${empty}`
    : `${titleText}. ${built.rows.length} spans over ${formatMs(built.domainMax)}.`;

  const motion = { isAnimationActive: !reduced, animationDuration: 360, animationEasing: 'ease-out' as const };
  const rowsByKey = useMemo(() => new Map(built.rows.map(r => [r.key, r])), [built.rows]);

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      action={action}
      data={built.empty ? undefined : tableData}
      className={cx('ui-waterfall', className)}
    >
      {built.empty ? (
        <div className="ui-charts-empty" role="status">{empty}</div>
      ) : (
        <div className="ui-waterfall__plot" style={{ height: computedHeight }} role="img" aria-label={summary}>
          <BarChart
            responsive
            layout="vertical"
            style={FILL}
            data={[...built.rows]}
            margin={{ top: 4, right: 16, bottom: 2, left: 0 }}
            barCategoryGap="26%"
            accessibilityLayer={false}
          >
            <CartesianGrid horizontal={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
            <XAxis
              type="number"
              domain={[0, built.domainMax]}
              tickLine={false}
              axisLine={{ stroke: 'var(--strong-border)' }}
              tick={X_TICK_STYLE}
              tickFormatter={(value: number) => formatMs(value)}
            />
            <YAxis
              type="category"
              dataKey="key"
              width={labelWidth}
              tickLine={false}
              axisLine={false}
              interval={0}
              tick={({ x, y, payload }: YAxisTickContentProps) => {
                const row = rowsByKey.get(String(payload?.value ?? ''));
                const indent = row ? row.depth * 10 : 0;
                const maxChars = Math.max(10, Math.floor((labelWidth - indent) / 7.4));
                const text = row ? truncateLabel(row.label, maxChars) : String(payload?.value ?? '');
                return (
                  <text
                    x={Number(x) - 6}
                    y={y}
                    dy="0.35em"
                    textAnchor="end"
                    fill="var(--text-secondary)"
                    fontSize={12}
                  >
                    {text}
                  </text>
                );
              }}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted-surface)', fillOpacity: 0.55 }}
              isAnimationActive={false}
              content={(hovered: TooltipState) => (
                <WaterfallTooltipContent {...hovered} formatMs={formatMs} splitLabel={splitLabel} />
              )}
            />
            <Bar
              dataKey="offset"
              stackId="wf"
              fill="transparent"
              isAnimationActive={false}
              legendType="none"
              tooltipType="none"
            />
            {hasSplit && (
              <Bar
                dataKey="lead"
                stackId="wf"
                maxBarSize={18}
                {...motion}
                shape={(props: BarShapeProps) => {
                  const row = props.payload as WaterfallRow<WaterfallSpan> | undefined;
                  if (!row || row.lead <= 0 || props.width <= 0) return <g />;
                  const fill = TONE_COLOR[row.tone ?? 'primary'];
                  const radius: [number, number, number, number] = row.tail > 0 ? [3, 0, 0, 3] : [3, 3, 3, 3];
                  return (
                    <Rectangle
                      x={props.x}
                      y={props.y}
                      width={props.width}
                      height={props.height}
                      radius={radius}
                      fill={fill}
                      fillOpacity={0.45}
                      style={onSpanClick ? POINTER_STYLE : undefined}
                      onClick={onSpanClick ? () => onSpanClick(row) : undefined}
                    />
                  );
                }}
              />
            )}
            <Bar
              dataKey="tail"
              stackId="wf"
              maxBarSize={18}
              {...motion}
              shape={(props: BarShapeProps) => {
                const row = props.payload as WaterfallRow<WaterfallSpan> | undefined;
                if (!row || props.width <= 0) return <g />;
                const tone = row.tone ?? 'primary';
                const fill = TONE_COLOR[tone];
                const radius: [number, number, number, number] = row.lead > 0 ? [0, 3, 3, 0] : [3, 3, 3, 3];
                return (
                  <Rectangle
                    x={props.x}
                    y={props.y}
                    width={Math.max(2, props.width)}
                    height={props.height}
                    radius={radius}
                    fill={fill}
                    stroke={tone === 'accent' ? 'var(--accent-brand-border)' : 'none'}
                    strokeWidth={tone === 'accent' ? 1 : 0}
                    style={onSpanClick ? POINTER_STYLE : undefined}
                    onClick={onSpanClick ? () => onSpanClick(row) : undefined}
                  />
                );
              }}
            />
          </BarChart>
        </div>
      )}
    </ChartCard>
  );
}
