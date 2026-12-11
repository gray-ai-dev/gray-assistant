import { useCallback, useId, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import { ToggleGroup } from '@cloudflare/kumo/primitives/toggle-group';
import { Toggle } from '@cloudflare/kumo/primitives/toggle';
import { ScrollArea } from '@cloudflare/kumo/primitives/scroll-area';
import { cx } from './cx';
import { SlideGroup, useSlide } from './motion';
import { VisuallyHidden } from './Text';
import { Tooltip } from './Tooltip';

/** One pressed value out of a Base UI toggle group: pressing another value picks it, pressing the current one keeps it. */
function pick<T extends string>(current: T, next: readonly string[], change: ((value: T) => void) | undefined) {
  const value = next.find(item => item !== current);
  if (value !== undefined) change?.(value as T);
}

/** A mark after a segment's label, for a status a mode carries wherever it is shown: `dot` (a 6px green dot: the saved
 *  default), `ring` (a hollow ring: unsaved changes) or `dot-ring` (a green ring: the default, with unsaved changes). */
export type SegmentMark = 'dot' | 'ring' | 'dot-ring';

export type SegmentOption<T extends string> = {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  'aria-label'?: string;
  mark?: SegmentMark;
  /** The mark in words, read after the label (e.g. "default"); give it with every mark. */
  markLabel?: string;
};

/** The pressed segment pressed again opens what belongs to it (its parameters) below the control, and pressed once more
 *  closes it. `controls` is the id of what it opens. `hint` is the tooltip that teaches it (left out once learnt);
 *  `hintAria` the same words for assistive technology, which it keeps. */
export type SegmentReselect = { expanded: boolean; controls: string; onToggle: () => void; hint?: string; hintAria?: string };

/** A small set of mutually exclusive views or modes, shown as one pill. Base UI ToggleGroup (through Kumo) owns the
 *  pressed state (`aria-pressed`), one tab stop for the group and the arrow keys between segments.
 *
 *  With `reselect`, pressing the pressed segment again (a click, a tap, Enter or Space, or ↓) toggles what it opens: the
 *  segment carries `aria-expanded` and `aria-controls`, and a 12px handle at the foot of its fill shows it opens (on
 *  hover, on keyboard focus, always on touch, and held wider while open). A segment's `mark` slides to the segment that
 *  takes it next, like the fill. */
export function SegmentedControl<T extends string>({ options, value, onValueChange, size = 'md', block, disabled, className, reselect, ...aria }: {
  options: readonly SegmentOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  size?: 'sm' | 'md';
  /** The control spans its column, its segments sharing the width (a choice between two ways inside a form). */
  block?: boolean;
  disabled?: boolean;
  className?: string;
  reselect?: SegmentReselect;
  'aria-label': string;
}) {
  // More segments than a phone is wide: the pill scrolls sideways, and the pressed segment is brought whole into
  // view whenever it changes (the page itself is not scrolled). Without it a page opened on its last segment showed
  // the first ones and cut the pressed one off (Settings › API tokens on a phone, review of 2026-11-14).
  const pill = useRef<HTMLElement | null>(null);
  const holdPill = useCallback((node: HTMLElement | null) => { pill.current = node; }, []);
  useLayoutEffect(() => {
    const box = pill.current;
    if (!box || box.scrollWidth <= box.clientWidth) return;
    const current = box.querySelector<HTMLElement>('[data-pressed], [aria-pressed="true"]');
    if (!current) return;
    const left = current.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft, right = left + current.offsetWidth;
    if (box.scrollLeft > left) box.scrollLeft = left;
    else if (box.scrollLeft < right - box.clientWidth) box.scrollLeft = right - box.clientWidth;
  }, [value, options.length]);
  // The pressed segment's fill slides to the one pressed next (one Motion layout id per control), and so does a mark.
  const group = useId(), slide = useSlide();
  // A press on the pressed segment: Base UI unpresses it (no value, or the same one); the control keeps it pressed and,
  // with `reselect`, toggles what it opens.
  const change = (next: readonly string[]) => {
    const other = next.find(item => item !== value);
    if (other !== undefined) onValueChange(other as T);
    else reselect?.onToggle();
  };
  const segment = (option: SegmentOption<T>) => {
    const pressed = option.value === value;
    const opens = !!reselect && pressed;
    const toggle = <Toggle key={option.value} value={option.value} className="ui-segmented__item" aria-label={option['aria-label']}
      disabled={option.disabled}
      {...(opens ? {
        'aria-expanded': reselect.expanded, 'aria-controls': reselect.controls, 'aria-description': reselect.hintAria, 'data-reselect': '',
        onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
          if (event.key === 'ArrowDown' && !reselect.expanded) { event.preventDefault(); reselect.onToggle(); }
        },
      } : {})}>
      {pressed && <m.span layoutId="pressed" className="ui-segmented__pill" data-fill="" style={{ borderRadius: 4 }} transition={slide} aria-hidden="true" />}
      {opens && <span className="ui-segmented__handle" aria-hidden="true" />}
      {option.icon}{option.label}
      {option.mark && <m.span layoutId={option.mark === 'ring' ? undefined : 'mark-default'} style={{ borderRadius: 9999 }} transition={slide} className="ui-segmented__mark"
        data-dot={option.mark === 'ring' ? undefined : ''} data-ring={option.mark === 'dot' ? undefined : ''} aria-hidden="true" />}
      {option.markLabel && <VisuallyHidden>{`, ${option.markLabel}`}</VisuallyHidden>}
    </Toggle>;
    // With reselect every segment sits in a tooltip, open only on the pressed one while it is closed and has a hint, so
    // the press that moves the fill never remounts a segment (keyboard focus stays on it).
    const tip = reselect && (reselect.hint ?? reselect.hintAria);
    return tip ? <Tooltip key={option.value} content={tip} delay={600} disabled={!opens || reselect.expanded || !reselect.hint}>{toggle}</Tooltip> : toggle;
  };
  return <SlideGroup id={group}><ToggleGroup ref={holdPill} className={cx('ui-segmented', size === 'sm' && 'ui-segmented--sm', block && 'ui-segmented--block', className)} value={[value]} disabled={disabled}
    onValueChange={change} {...aria}>
    {options.map(segment)}
  </ToggleGroup></SlideGroup>;
}

export type TabItem<T extends string> = { value: T; label: ReactNode; count?: ReactNode; href?: string; disabled?: boolean };

/** Underlined tabs across the top of a page or panel. Items with an `href` are page navigation: links in a `nav`,
 *  the current one marked `aria-current="page"`; `onValueChange` runs on a plain click of one (`opensHere`), not on
 *  one that opens the link in another tab or window. Items without one switch a view in place: a Base UI toggle group,
 *  like `SegmentedControl` with the tab look. When the strip is wider than its space (many tabs on a phone) it is a
 *  Base UI ScrollArea viewport, as Base UI's Tabs docs combine them: it scrolls sideways, an edge with more tabs past
 *  it fades out (the viewport's overflow variables drive a mask), and the current tab is kept whole in view clear of
 *  that fade, whenever it changes and whenever the strip or a tab changes size (a rotation, a web font arriving). The
 *  page itself is not scrolled. */
export function Tabs<T extends string>({ items, value, onValueChange, className, ...aria }: {
  items: readonly TabItem<T>[];
  value: T;
  onValueChange?: (value: T) => void;
  className?: string;
  'aria-label': string;
}) {
  const strip = useRef<HTMLElement | null>(null);
  const holdStrip = useCallback((node: HTMLElement | null) => { strip.current = node; }, []);
  // What moves a tab inside the strip: the tabs themselves and their counts, which arrive after the first render.
  const layout = items.map(item => `${item.value}:${typeof item.count === 'number' || typeof item.count === 'string' ? item.count : item.count != null}`).join('|');
  useLayoutEffect(() => {
    const box = strip.current;
    if (!box) return;
    const reveal = () => {
      const current = box.querySelector<HTMLElement>('[aria-current="page"], [data-pressed]');
      if (!current) return;
      // The tab's place in the strip's scroll coordinates, and the scroll positions that show it with the fade's width
      // to spare on each side (the first and last tabs reach the ends, where there is no fade).
      const fade = parseFloat(getComputedStyle(box).getPropertyValue('--ui-tabs-fade')) || 0;
      const left = current.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft, right = left + current.offsetWidth;
      const least = right + fade - box.clientWidth, most = left - fade;
      if (box.scrollLeft > most) box.scrollLeft = Math.max(0, most);
      else if (box.scrollLeft < least) box.scrollLeft = least;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(box);
    for (const tab of box.children) observer.observe(tab);
    return () => observer.disconnect();
  }, [value, layout]);
  // The current tab's underline slides to the tab chosen next (one Motion layout id per strip).
  const group = useId(), slide = useSlide();
  const content = (item: TabItem<T>) => <>{item.label}{item.count != null && <span className="ui-tabs__count">{item.count}</span>}
    {item.value === value && <m.span layoutId="current" className="ui-tabs__underline" transition={slide} aria-hidden="true" />}</>;
  // The strip is the viewport; its own role (navigation, or the toggle group's group) is passed last, over the
  // viewport's presentation role, as Base UI's docs pass Tabs.List's. The viewport sets `overflow: scroll` inline on
  // both axes; `scrollsSideways` is merged after it, so the strip is no vertical scroller (ui.css, Segmented control and tabs).
  return <SlideGroup id={group}><ScrollArea.Root className={cx('ui-tabs-area', className)}>
    {items.some(item => item.href)
      ? <ScrollArea.Viewport ref={holdStrip} className="ui-tabs" style={scrollsSideways} render={<nav />} role="navigation" {...aria}>
        {items.map(item => <a key={item.value} className="ui-tabs__item" href={item.href} aria-current={item.value === value ? 'page' : undefined}
          onClick={event => { if (opensHere(event)) onValueChange?.(item.value); }}>{content(item)}</a>)}
      </ScrollArea.Viewport>
      : <ToggleGroup ref={holdStrip} className="ui-tabs" style={scrollsSideways} render={<ScrollArea.Viewport />} value={[value]} onValueChange={next => pick(value, next, onValueChange)} {...aria}>
        {items.map(item => <Toggle key={item.value} value={item.value} className="ui-tabs__item" disabled={item.disabled}>{content(item)}</Toggle>)}
      </ToggleGroup>}
  </ScrollArea.Root></SlideGroup>;
}

/** Over Base UI ScrollArea.Viewport's inline `overflow: scroll`: the tab strip scrolls sideways only. */
const scrollsSideways = { overflowY: 'hidden' } as const;

/**
 * Whether a click on a link opens it in this page: the main button with no modifier key. Ctrl, Meta and Shift open it
 * in another tab or window, Alt saves it, as the app's own link handling counts them (main.tsx).
 */
export const opensHere = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
