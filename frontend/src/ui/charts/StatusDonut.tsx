import { useId, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, LazyMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Cell, Pie, PieChart, Sector, Tooltip, type PieSectorShapeProps } from 'recharts';
import { cx } from '../cx';
import { AnimatedNumber, motionFeatures, useSlide } from '../motion';
import { wordsOf } from '../words';
import { ChartCard } from './ChartCard';
import { sanitizeNonNegative, wholePercents } from './chart-math';

export type StatusDonutTone = 'danger' | 'warning' | 'success' | 'primary' | 'secondary' | 'muted';

export type StatusDonutPart = {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly tone: StatusDonutTone;
};

export const STATUS_DONUT_LABELS = {
  fallbackTitle: 'Breakdown',
  totalUnit: 'total',
  shareOf: (percent: number) => `${percent}% of all`,
  kindColumn: 'Category',
  valueColumn: 'Count',
  shareColumn: 'Share',
  empty: 'No data in this window.',
  filterHint: 'Click to filter',
  clearFilterHint: 'Click again to clear',
  summary: (title: string, total: string, parts: string) => `${title}. ${total} in all: ${parts}.`,
  summaryEmpty: (title: string) => `${title}. No data.`,
};
export type StatusDonutLabels = typeof STATUS_DONUT_LABELS;

export type StatusDonutProps = {
  parts: readonly StatusDonutPart[];
  title: ReactNode;
  /** Optional quiet line beneath the card header (e.g. active filter hint or ack/mute summary). */
  subtitle?: ReactNode;
  /** Optional header action (e.g. a Reset button or compact summary badge). */
  action?: ReactNode;
  formatValue?: (value: number) => string;
  formatExact?: (value: number) => string;
  /** Controlled active slice key when interactive click-to-filter is enabled. */
  activeKey?: string | null;
  /** Invoked when a slice or legend button is clicked; clicking the active key passes `null`. */
  onSelect?: (key: string | null) => void;
  labels?: Partial<StatusDonutLabels>;
  /** Ring outer box diameter in px (default 132). */
  size?: number;
  className?: string;
};

export const STATUS_DONUT_TONE_COLOR: Readonly<Record<StatusDonutTone, string>> = {
  danger: 'var(--red)',
  warning: 'var(--amber)',
  success: 'var(--green)',
  primary: 'var(--chart-1)',
  secondary: 'var(--chart-2)',
  muted: 'var(--chart-3)',
};

const FILL = { width: '100%', height: '100%' } as const;
const POINTER_STYLE = { cursor: 'pointer' } as const;
const CENTER_EASE = [0.22, 1, 0.36, 1] as const;

type SliceDatum = {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly tone: StatusDonutTone;
  readonly percent: number;
};

type TooltipPayload = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: SliceDatum }>;
};

function DonutTooltip({
  active,
  payload,
  formatValue,
  shareOf,
}: TooltipPayload & {
  formatValue: (value: number) => string;
  shareOf: (percent: number) => string;
}) {
  const item = active ? payload?.[0]?.payload : undefined;
  if (!item) return null;
  return (
    <div className="ui-charts-tip">
      <p className="ui-charts-tip__label">
        <span aria-hidden="true" className="ui-status-donut__tip-dot" data-tone={item.tone} />
        {item.label}
      </p>
      <p className="ui-charts-tip__value">{formatValue(item.value)}</p>
      <p className="ui-charts-tip__detail">{shareOf(item.percent)}</p>
    </div>
  );
}

/**
 * Interactive semantic donut chart built with Recharts 3 (`<PieChart responsive>`, `<Pie shape>`, `<Cell>`,
 * `<Tooltip>`) and Motion 15 (`LazyMotion`, `LayoutGroup` + `layoutId` spring highlight, `AnimatePresence`,
 * and `AnimatedNumber` center readout). Supports optional click-to-filter synced across slices and legend buttons.
 */
export function StatusDonut({
  parts,
  title,
  subtitle,
  action,
  formatValue = (n) => n.toLocaleString('en-US'),
  formatExact,
  activeKey = null,
  onSelect,
  labels,
  size = 132,
  className,
}: StatusDonutProps) {
  const L = { ...STATUS_DONUT_LABELS, ...labels };
  const exact = formatExact ?? formatValue;
  const legendGroupId = useId();
  const slide = useSlide();
  const reduced = 'duration' in slide && slide.duration === 0;
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const normalized = useMemo(() => {
    const clean = parts.map((p) => ({
      key: p.key,
      label: p.label,
      value: sanitizeNonNegative(p.value),
      tone: p.tone,
    }));
    const total = clean.reduce((sum, p) => sum + p.value, 0);
    const percents = wholePercents(clean.map((p) => p.value));
    const slices: SliceDatum[] = clean.map((p, idx) => ({
      ...p,
      percent: percents[idx] ?? 0,
    }));
    const drawn = slices.filter((s) => s.value > 0);
    return { total, empty: !(total > 0), slices, drawn };
  }, [parts]);

  const titleText = wordsOf(title) || L.fallbackTitle;
  const focusKey = hoveredKey ?? activeKey;
  const focusSlice = focusKey != null ? normalized.slices.find((s) => s.key === focusKey) ?? null : null;

  const tableData = useMemo(
    () => ({
      caption: titleText,
      columns: [L.kindColumn, L.valueColumn, L.shareColumn],
      rows: normalized.slices.map((s) => [s.label, exact(s.value), `${s.percent}%`]),
    }),
    [titleText, L.kindColumn, L.valueColumn, L.shareColumn, normalized.slices, exact],
  );

  const summary = normalized.empty
    ? L.summaryEmpty(titleText)
    : L.summary(
        titleText,
        formatValue(normalized.total),
        normalized.slices.map((s) => `${s.label} ${formatValue(s.value)} (${s.percent}%)`).join(', '),
      );

  const handleToggle = (key: string) => {
    if (!onSelect) return;
    onSelect(activeKey === key ? null : key);
  };

  const outerR = Math.max(36, Math.round(size * 0.41));
  const innerR = Math.max(24, Math.round(size * 0.28));
  const springTransition = reduced
    ? { duration: 0 }
    : { type: 'spring' as const, visualDuration: 0.22, bounce: 0.14 };

  const centerKey = focusSlice ? `slice-${focusSlice.key}` : 'total';
  const centerValue = focusSlice ? focusSlice.value : normalized.total;
  const centerUnit = focusSlice ? L.shareOf(focusSlice.percent) : L.totalUnit;

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      action={action}
      data={normalized.empty ? undefined : tableData}
      className={cx('ui-status-donut', className)}
    >
      {normalized.empty ? (
        <div className="ui-charts-empty" role="status">{L.empty}</div>
      ) : (
        <LazyMotion features={motionFeatures} strict>
          <div className="ui-status-donut__row">
            <div
              className="ui-status-donut__ring"
              style={{ width: size, height: size }}
              role="img"
              aria-label={summary}
              onMouseLeave={() => setHoveredKey(null)}
            >
              <PieChart responsive style={FILL} accessibilityLayer={false}>
                <Pie
                  data={normalized.drawn}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={innerR}
                  outerRadius={outerR}
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={normalized.drawn.length > 1 ? 3 : 0}
                  cornerRadius={4}
                  stroke="var(--surface)"
                  strokeWidth={1.5}
                  isAnimationActive={!reduced}
                  animationDuration={380}
                  animationEasing="ease-out"
                  onMouseEnter={(_entry, index) => {
                    const hit = normalized.drawn[index];
                    if (hit) setHoveredKey(hit.key);
                  }}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={(_entry, index) => {
                    const hit = normalized.drawn[index];
                    if (hit && onSelect) handleToggle(hit.key);
                  }}
                  shape={(props: PieSectorShapeProps) => {
                    const slice = normalized.drawn[props.index];
                    const isSelected = Boolean(slice && activeKey != null && slice.key === activeKey);
                    const isHot = Boolean(props.isActive || (slice && hoveredKey === slice.key) || isSelected);
                    const isDim = Boolean(slice && focusKey != null && slice.key !== focusKey);
                    const baseOuter = typeof props.outerRadius === 'number' ? props.outerRadius : outerR;
                    return (
                      <Sector
                        cx={props.cx}
                        cy={props.cy}
                        innerRadius={props.innerRadius}
                        outerRadius={isHot ? baseOuter + 4 : baseOuter}
                        startAngle={props.startAngle}
                        endAngle={props.endAngle}
                        cornerRadius={props.cornerRadius}
                        fill={slice ? STATUS_DONUT_TONE_COLOR[slice.tone] : props.fill}
                        fillOpacity={isDim ? 0.35 : 1}
                        stroke={isSelected ? 'var(--text)' : 'var(--surface)'}
                        strokeWidth={isSelected ? 2 : 1.5}
                        style={onSelect ? POINTER_STYLE : undefined}
                      />
                    );
                  }}
                >
                  {normalized.drawn.map((slice) => {
                    const isSelected = activeKey != null && slice.key === activeKey;
                    const isDim = focusKey != null && slice.key !== focusKey;
                    return (
                      <Cell
                        key={slice.key}
                        fill={STATUS_DONUT_TONE_COLOR[slice.tone]}
                        fillOpacity={isDim ? 0.35 : 1}
                        stroke={isSelected ? 'var(--text)' : 'var(--surface)'}
                        strokeWidth={isSelected ? 2 : 1.5}
                      />
                    );
                  })}
                </Pie>
                <Tooltip
                  isAnimationActive={false}
                  wrapperStyle={{ zIndex: 5, pointerEvents: 'none' }}
                  content={(hovered: TooltipPayload) => (
                    <DonutTooltip {...hovered} formatValue={formatValue} shareOf={L.shareOf} />
                  )}
                />
              </PieChart>

              <div className="ui-status-donut__centre" aria-hidden="true">
                <span className="ui-status-donut__total">
                  <AnimatedNumber value={centerValue} format={formatValue} round visualDuration={0.24} />
                </span>
                <AnimatePresence mode="popLayout" initial={false}>
                  <m.span
                    key={centerKey}
                    className="ui-status-donut__unit"
                    initial={reduced ? false : { opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
                    transition={reduced ? { duration: 0 } : { duration: 0.16, ease: CENTER_EASE }}
                  >
                    {centerUnit}
                  </m.span>
                </AnimatePresence>
              </div>
            </div>

            <LayoutGroup id={legendGroupId}>
              <ul className="ui-status-donut__legend">
                {normalized.slices.map((slice) => {
                  const isSelected = activeKey === slice.key;
                  const isHovered = hoveredKey === slice.key;
                  const isDim = focusKey != null && focusKey !== slice.key;
                  const content = (
                    <>
                      {isSelected && (
                        <m.span
                          layoutId="status-donut-active"
                          className="ui-status-donut__active-bg"
                          transition={springTransition}
                          aria-hidden="true"
                        />
                      )}
                      <span className="ui-status-donut__name">
                        <span
                          aria-hidden="true"
                          className="ui-status-donut__swatch"
                          data-tone={slice.tone}
                        />
                        <span className="ui-status-donut__label">{slice.label}</span>
                      </span>
                      <span className="ui-status-donut__value">{formatValue(slice.value)}</span>
                      <span className="ui-status-donut__share">{slice.percent}%</span>
                    </>
                  );

                  return (
                    <li key={slice.key} className="ui-status-donut__legend-item">
                      {onSelect ? (
                        <button
                          type="button"
                          className="ui-status-donut__button"
                          aria-pressed={isSelected}
                          data-active={isSelected || undefined}
                          data-hot={isHovered || undefined}
                          data-dim={isDim || undefined}
                          onClick={() => handleToggle(slice.key)}
                          onMouseEnter={() => setHoveredKey(slice.key)}
                          onMouseLeave={() => setHoveredKey(null)}
                          onFocus={() => setHoveredKey(slice.key)}
                          onBlur={() => setHoveredKey(null)}
                        >
                          {content}
                        </button>
                      ) : (
                        <div
                          className="ui-status-donut__static-row"
                          data-hot={isHovered || undefined}
                          data-dim={isDim || undefined}
                          onMouseEnter={() => setHoveredKey(slice.key)}
                          onMouseLeave={() => setHoveredKey(null)}
                        >
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </LayoutGroup>
          </div>
        </LazyMotion>
      )}
    </ChartCard>
  );
}
