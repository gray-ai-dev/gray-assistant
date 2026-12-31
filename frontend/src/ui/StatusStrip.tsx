import { useId, useLayoutEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Toolbar } from '@cloudflare/kumo/primitives/toolbar';
import { Tooltip } from '@cloudflare/kumo/primitives/tooltip';
import { cx } from './cx';
import { usePopupPositionMethod } from './popup';
import './status-strip.css';

/** How long a pointer rests on a cell before its popup opens: at once to the eye, but not for a pointer crossing the strip. */
const HOVER_REST_MS = 50;

/** A result as a colour: `ok` passed, `warn` suspected, `bad` failed outright, `none` not checked. */
export type StatusTone = 'ok' | 'warn' | 'bad' | 'none';
/**
 * One period of a strip, e.g. an hour. `label` says it in words, as the cell's name: the popup it opens is a picture
 * of the same, kept from screen readers. `detail` is what opens from the cell (`StripDetail`). `marked` puts a dot under
 * the bar, for a period whose result was changed afterwards; `label` says so in words too.
 */
export type StatusStripCell = { key: string; tone: StatusTone; label: string; detail?: ReactNode; marked?: boolean };

/**
 * A run of periods in order, oldest first, as a status page draws them: a thin bar per period, all of one height, in
 * its result's colour (green passed, amber suspected, red failed), and a hairline on the baseline for a period nothing
 * checked, so gray means no data and nothing else. The period still running is drawn as the others. The bars rise in
 * order the first time the strip shows; with reduced motion they stand still.
 *
 * Base UI Toolbar owns the one tab stop and the arrow keys between cells. A cell's `detail` is a Base UI Tooltip: it
 * opens when the pointer rests on the cell, when the keyboard focus lands on it (so it follows the arrow keys), and on
 * a click or a tap (`closeOnClick` off, so touch has it too). It never takes the focus, so Tab leaves the strip in one
 * press, and it closes when the focus leaves the cell, on Escape or on a press elsewhere. A popup taller than the room
 * beside its cell (a period of many rounds) keeps to that room and scrolls: a finger scrolls it, and with the focus on
 * its cell the up and down arrows scroll it by a line and Page Up and Page Down by nearly its height, while the left
 * and right arrows still move along the strip; one that fits is as it was. `label` says what the cells add up to
 * ("Model check, last 24 hours, one cell per hour: 22 healthy, …"); `axis` names the strip's two ends under it ("24h
 * ago", "Now"). Strips listed one under another leave it out and name their ends once, under the last, with
 * `StatusAxis`.
 *
 * A strip with nothing to show yet takes a `state`: `loading` before its data first arrives (pale bars that pulse in
 * place, unless motion is reduced), `unavailable` when that read failed (hollow bars, so it never reads as periods
 * nothing checked). Its cells then open nothing, and `label` says so ("Model check, last 24 hours: loading").
 *
 * `compact` gives each period 6px, as the Providers table's Uptime bar draws its segments, instead of the room the
 * strip is given; on a phone it takes the line's width again, its columns touch targets.
 *
 * With `onSelect` a press on a cell picks its period, shown under the strip, instead of opening its `detail` (which
 * still opens under a resting pointer and the keyboard focus, above the strip, clear of what the press shows); the cell
 * whose key is `selected` is outlined and pressed (`aria-pressed`). `still` draws the strip as a picture named by
 * `label`, its cells no controls: for a long list of strips whose rows each open their record.
 */
export function StatusStrip({ cells, label, axis, state, compact, className, selected, onSelect, still }: {
  cells: readonly StatusStripCell[];
  label: string;
  axis?: readonly [ReactNode, ReactNode];
  state?: 'loading' | 'unavailable';
  compact?: boolean;
  className?: string;
  /** The key of the picked period, with `onSelect`. */
  selected?: string | null;
  onSelect?: (key: string) => void;
  still?: boolean;
}) {
  const handle = useMemo(() => Tooltip.createHandle<number>(), []);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();
  const positionMethod = usePopupPositionMethod();
  const times = axis && <StripTimes axis={axis} />;
  className = cx(compact && 'ui-strip--compact', className);
  if (state || still) return <div className={cx('ui-strip', className)} style={{ '--ui-strip-cells': cells.length } as CSSProperties}>
    <div role="img" aria-label={label} aria-busy={state === 'loading' || undefined} className="ui-strip__cells" data-state={state} data-still={!state || undefined}>
      {cells.map(cell => <span key={cell.key} className="ui-strip__cell" data-tone={state ? undefined : cell.tone} data-marked={!state && cell.marked || undefined} />)}
    </div>
    {times}
  </div>;
  const hoverDelay = (globalThis as { __GRAY_DOM_TEST__?: boolean }).__GRAY_DOM_TEST__ ? 0 : HOVER_REST_MS;
  return <div className={cx('ui-strip', className)} style={{ '--ui-strip-cells': cells.length } as CSSProperties}>
    <Toolbar.Root aria-label={label} className="ui-strip__cells">
      {cells.map((cell, index) => <Tooltip.Trigger key={cell.key} handle={handle} id={`${id}-${index}`} payload={index} delay={hoverDelay} closeOnClick={false}
        render={<Toolbar.Button className="ui-strip__cell" data-tone={cell.tone} data-marked={cell.marked || undefined} aria-label={cell.label}
          aria-pressed={onSelect ? cell.key === selected : undefined}
          style={{ '--ui-strip-index': index } as CSSProperties} onClick={event => { if (onSelect) onSelect(cell.key); else handle.open(event.currentTarget.id); }} onKeyDown={event => scrollDetail(event, popup.current)} />} />)}
    </Toolbar.Root>
    {times}
    <Tooltip.Root handle={handle}>{({ payload }) => {
      const cell = payload === undefined ? undefined : cells[payload];
      return cell?.detail == null ? null : <Tooltip.Portal>
        <Tooltip.Positioner className="ui-strip-positioner" positionMethod={positionMethod} side={onSelect ? 'top' : 'bottom'} sideOffset={8} collisionPadding={8}>
          {/* Out of the tab order: a scroller with nothing focusable inside would be a tab stop of its own (Chrome), and
              the popup is a picture of the cell's words, hidden from screen readers. */}
          <StripPopup popup={popup} cellKey={cell.key}>{cell.detail}</StripPopup>
        </Tooltip.Positioner>
      </Tooltip.Portal>;
    }}</Tooltip.Root>
  </div>;
}

/**
 * The strip's shared popup element. Because one Base UI `Tooltip.Popup` serves every cell in the strip, switching
 * directly from one tall cell to another keeps the same DOM node mounted; reset `scrollTop` before paint so the next
 * cell always opens at the top.
 */
function StripPopup({ popup, cellKey, children }: { popup: RefObject<HTMLDivElement | null>; cellKey: string; children: ReactNode }) {
  useLayoutEffect(() => {
    if (popup.current) popup.current.scrollTop = 0;
  }, [popup, cellKey]);
  return <Tooltip.Popup ref={popup} className="ui-strip__popup" aria-hidden="true" tabIndex={-1}>{children}</Tooltip.Popup>;
}

/**
 * The keys that scroll an open popup taller than its room from its cell, which keeps the focus: the up and down arrows
 * a line, Page Up and Page Down its height less a line. The toolbar moves along the strip with the left and right
 * arrows only, so these are free; a popup that fits leaves every key as it was (the page scrolls).
 */
const LINE_PX = 40;
function scrollDetail(event: KeyboardEvent<HTMLElement>, popup: HTMLElement | null) {
  if (!popup || popup.scrollHeight <= popup.clientHeight + 1 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const page = Math.max(LINE_PX, popup.clientHeight - LINE_PX);
  const by = ({ ArrowDown: LINE_PX, ArrowUp: -LINE_PX, PageDown: page, PageUp: -page } as Record<string, number>)[event.key];
  if (!by) return;
  event.preventDefault();
  popup.scrollBy({ top: by });
}

/** A strip's two ends under it, in the text face: where it starts and where it ends. */
function StripTimes({ axis }: { axis: readonly [ReactNode, ReactNode] }) {
  return <div className="ui-strip__axis" aria-hidden="true"><span>{axis[0]}</span><span>{axis[1]}</span></div>;
}

/**
 * A strip's two ends on their own, as `StatusStrip` names them under its bars: for a list of strips that line up,
 * each without its `axis`, so the ends are named once, under the last, as a status page does. A picture of the times,
 * hidden from screen readers: each strip's cells say theirs. `compact` is the number of periods of the `compact`
 * strips above it, so the ends sit under theirs.
 */
export function StatusAxis({ axis, compact, className }: { axis: readonly [ReactNode, ReactNode]; compact?: number; className?: string }) {
  return <div className={cx('ui-strip', compact !== undefined && 'ui-strip--compact', className)} style={compact === undefined ? undefined : { '--ui-strip-cells': compact } as CSSProperties}>
    <StripTimes axis={axis} />
  </div>;
}

/** One source of a period that a strip draws from several (`StripDetail facts`): its name, its result as a `Badge`, and
 *  a line or two ("6 h up · Last 7 days: 99.8%"). */
export type StripFact = { key: string; name: ReactNode; status?: ReactNode; lines?: readonly ReactNode[] };

/**
 * What a period of a strip held, as its popup shows it, one look for every strip: its times with its result beside
 * them (`status`, the `Badge` the page names that result with elsewhere), then a few short lines (`lines`), e.g. a
 * record a line, and what the period changed. A strip that draws each period from several
 * sources (uptime and the model check) names each in `facts`, one under another behind a rule: its name with its
 * result, then its lines.
 */
export function StripDetail({ title, status, lines = [], facts = [] }: { title: ReactNode; status?: ReactNode; lines?: readonly ReactNode[]; facts?: readonly StripFact[] }) {
  return <div className="ui-strip-detail">
    <div className="ui-strip-detail__head"><span className="ui-strip-detail__title">{title}</span>{status}</div>
    {lines.map((line, index) => <div key={index} className="ui-strip-detail__line">{line}</div>)}
    {facts.map(fact => <div key={fact.key} className="ui-strip-detail__fact">
      <div className="ui-strip-detail__head"><span className="ui-strip-detail__name">{fact.name}</span>{fact.status}</div>
      {fact.lines?.map((line, index) => <div key={index} className="ui-strip-detail__line">{line}</div>)}
    </div>)}
  </div>;
}
