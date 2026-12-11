import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowSquareOut } from '../../components/icons';
import { cx } from '../cx';
import './charts.css';

export type ChartData = {
  caption: string;
  columns: readonly string[];
  rows: readonly (readonly string[])[];
};

/** Visually hidden accessible data table backing each chart visualization. */
export function ChartDataTable({ data }: { data: ChartData }) {
  return (
    <div className="ui-sr-only">
      <table>
        <caption>{data.caption}</caption>
        <thead>
          <tr>
            {data.columns.map(column => <th key={column} scope="col">{column}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.rows.map(([head, ...cells], index) => (
            <tr key={`${head}-${index}`}>
              <th scope="row">{head}</th>
              {cells.map((cell, column) => <td key={column}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Elevated floating readout shown while hovering or keyboard-scrubbing a chart. */
export function ChartTooltip({ label, value, detail, dot = true, accent, className }: {
  label: ReactNode;
  value: ReactNode;
  /** A second, quieter line under the value (the previous period's figure). */
  detail?: ReactNode;
  dot?: boolean;
  accent?: boolean;
  className?: string;
}) {
  return (
    <div className={cx('ui-charts-tip', className)} role="status" aria-live="polite">
      <p className="ui-charts-tip__label">
        {dot && <span aria-hidden="true" className={cx('ui-charts-tip__dot', accent && 'ui-charts-tip__dot--accent')} />}
        {label}
      </p>
      <p className="ui-charts-tip__value">{value}</p>
      {detail != null && <p className="ui-charts-tip__detail">{detail}</p>}
    </div>
  );
}

export type ChartLegendItem = {
  label: string;
  swatch: 'bar' | 'accent' | 'previous' | 'line' | 'dash' | 'area';
};

export function ChartLegend({ items, className }: { items: readonly ChartLegendItem[]; className?: string }) {
  if (!items.length) return null;
  return (
    <ul className={cx('ui-charts-legend', className)}>
      {items.map(item => (
        <li key={item.label}>
          <span aria-hidden="true" className={cx('ui-charts-swatch', `ui-charts-swatch--${item.swatch}`)} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Card container for the drawn charts. */
export function ChartCard({ title, action, href, openLabel = 'Open details', tone = 'default', data, className, children }: {
  title: ReactNode;
  action?: ReactNode;
  /** Optional real destination URL for the header action link (never renders a dead `#` link). */
  href?: string;
  openLabel?: string;
  tone?: 'default' | 'subtle';
  data?: ChartData;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cx('ui-charts-card', tone === 'subtle' && 'ui-charts-card--subtle', className)}>
      {data && <ChartDataTable data={data} />}
      <header className="ui-charts-card__header">
        <h3 className="ui-charts-card__title">{title}</h3>
        {(action || href) && (
          <div className="ui-charts-card__actions">
            {action}
            {href && (
              <a className="ui-charts-card__open" href={href} aria-label={openLabel}>
                <ArrowSquareOut size={14} aria-hidden="true" />
              </a>
            )}
          </div>
        )}
      </header>
      {children}
    </section>
  );
}

/** Measures an element's inline box width via ResizeObserver with a safe initial fallback. */
export function useElementWidth<T extends HTMLElement>(fallback = 640) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
