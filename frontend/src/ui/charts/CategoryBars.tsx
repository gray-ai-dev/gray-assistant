import { useMemo, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis, type YAxisTickContentProps } from 'recharts';
import { cx } from '../cx';
import { wordsOf } from '../words';
import { ChartCard } from './ChartCard';
import { STATUS_DONUT_TONE_COLOR, type StatusDonutTone } from './StatusDonut';

export type CategoryBarSeries = {
  readonly key: string;
  readonly label: string;
  readonly tone: StatusDonutTone;
};

export type CategoryBarItem = {
  readonly key: string;
  readonly label: string;
  readonly total: number;
  readonly values: Readonly<Record<string, number>>;
};

export type CategoryBarsProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  series: readonly CategoryBarSeries[];
  items: readonly CategoryBarItem[];
  formatValue?: (value: number) => string;
  empty?: string;
  categoryColumn?: string;
  /** Height of the Recharts plot in px (default 172). */
  height?: number;
  /** Width reserved for Y-axis category labels in px (default 128). */
  labelWidth?: number;
  className?: string;
};

const FILL = { width: '100%', height: '100%' } as const;
const X_TICK_STYLE = { fill: 'var(--muted)', fontSize: 12 };

type TooltipState = {
  active?: boolean;
  label?: string | number;
  payload?: ReadonlyArray<{ dataKey?: unknown; value?: unknown }>;
};

function CategoryBarsTooltip({
  active,
  label,
  payload,
  series,
  formatValue,
}: TooltipState & {
  series: readonly CategoryBarSeries[];
  formatValue: (value: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="ui-charts-tip">
      <p className="ui-charts-tip__label">{label}</p>
      {series.map((s) => {
        const val = Number(payload.find((entry) => entry.dataKey === s.key)?.value ?? 0);
        return (
          <div key={s.key} className="ui-category-bars__tip-row">
            <span className="ui-status-donut__swatch" data-tone={s.tone} aria-hidden="true" />
            <span className="ui-category-bars__tip-name">{s.label}</span>
            <span className="ui-category-bars__tip-val">{formatValue(val)}</span>
          </div>
        );
      })}
    </div>
  );
}

function truncateTick(value: unknown, maxChars = 22): string {
  const str = String(value ?? '');
  return str.length > maxChars ? `${str.slice(0, maxChars - 1)}…` : str;
}

/**
 * Horizontal stacked categorical bar chart built with Recharts 3 (`<BarChart layout="vertical" responsive>`).
 * Used for area/category concentration breakdowns with semantic CSS-token fills, declarative tooltips, and
 * an accessible hidden data table.
 */
export function CategoryBars({
  title,
  subtitle,
  action,
  series,
  items,
  formatValue = (n) => n.toLocaleString('en-US'),
  empty = 'No data in this window.',
  categoryColumn = 'Category',
  height = 172,
  labelWidth = 128,
  className,
}: CategoryBarsProps) {
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const titleText = wordsOf(title) || categoryColumn;

  const data = useMemo(
    () => items.map((item) => ({ key: item.key, label: item.label, ...item.values })),
    [items],
  );

  const tableData = useMemo(
    () => ({
      caption: titleText,
      columns: [categoryColumn, ...series.map((s) => s.label)],
      rows: items.map((item) => [
        item.label,
        ...series.map((s) => formatValue(item.values[s.key] ?? 0)),
      ]),
    }),
    [titleText, categoryColumn, series, items, formatValue],
  );

  const summary = items.length === 0
    ? `${titleText}. ${empty}`
    : `${titleText}. ${items.map((item) => `${item.label} ${formatValue(item.total)}`).join(', ')}.`;

  const motion = { isAnimationActive: !still, animationDuration: 360, animationEasing: 'ease-out' as const };

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      action={action}
      data={items.length === 0 ? undefined : tableData}
      className={cx('ui-category-bars', className)}
    >
      {series.length > 1 && items.length > 0 && (
        <div className="ui-category-bars__subrow">
          <span className="ui-category-bars__legend">
            {series.map((s) => (
              <span key={s.key} className="ui-category-bars__legend-key">
                <span className="ui-status-donut__swatch" data-tone={s.tone} aria-hidden="true" />
                {s.label}
              </span>
            ))}
          </span>
        </div>
      )}
      {items.length === 0 ? (
        <div className="ui-charts-empty" role="status">{empty}</div>
      ) : (
        <div className="ui-category-bars__plot" style={{ height }} role="img" aria-label={summary}>
          <BarChart
            responsive
            layout="vertical"
            style={FILL}
            data={data}
            margin={{ top: 2, right: 12, bottom: 0, left: 0 }}
            barCategoryGap="24%"
            accessibilityLayer={false}
          >
            <CartesianGrid horizontal={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
            <XAxis
              type="number"
              allowDecimals={false}
              tickLine={false}
              axisLine={{ stroke: 'var(--strong-border)' }}
              tick={X_TICK_STYLE}
              tickFormatter={(value: number) => formatValue(value)}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={labelWidth}
              tickLine={false}
              axisLine={false}
              interval={0}
              tick={({ x, y, payload }: YAxisTickContentProps) => (
                <text
                  x={Number(x) - 4}
                  y={y}
                  dy="0.35em"
                  textAnchor="end"
                  fill="var(--text-secondary)"
                  fontSize={12}
                >
                  {truncateTick(payload?.value, Math.max(12, Math.floor(labelWidth / 7.5)))}
                </text>
              )}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted-surface)' }}
              isAnimationActive={false}
              content={(hovered: TooltipState) => (
                <CategoryBarsTooltip {...hovered} series={series} formatValue={formatValue} />
              )}
            />
            {series.map((s, index) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId={series.length > 1 ? 'total' : undefined}
                fill={STATUS_DONUT_TONE_COLOR[s.tone]}
                maxBarSize={20}
                radius={index === series.length - 1 ? [0, 3, 3, 0] : 0}
                {...motion}
              />
            ))}
          </BarChart>
        </div>
      )}
    </ChartCard>
  );
}
