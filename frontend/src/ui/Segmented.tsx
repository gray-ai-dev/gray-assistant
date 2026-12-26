import { cloneElement, useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import { Tabs as BaseTabs } from '@cloudflare/kumo/primitives/tabs';
import { ToggleGroup } from '@cloudflare/kumo/primitives/toggle-group';
import { Toggle } from '@cloudflare/kumo/primitives/toggle';
import { ScrollArea } from '@cloudflare/kumo/primitives/scroll-area';
import { Menu as BaseMenu } from '@cloudflare/kumo/primitives/menu';
import { CaretDown } from '../components/icons';
import { usePopupPositionMethod } from './popup';
import { cx } from './cx';
import { Stack, type Gap } from './Layout';
import { SlideGroup, useSlide } from './motion';
import { VisuallyHidden } from './Text';
import { Tooltip } from './Tooltip';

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

/**
 * Which items of a one-line strip fit its room, for `overflow` (Tabs, SegmentedControl): null while every one does, else
 * the values shown beside the More trigger, the current one always among them. Fitted from a hidden copy (`copy`) that
 * holds every item and then the trigger, before the paint and again whenever the room (`area`) or an item changes.
 */
function useStripFit<T extends string>(overflow: boolean, items: readonly { value: T }[], value: T, layout: string) {
  const copy = useRef<HTMLDivElement | null>(null), area = useRef<HTMLDivElement | null>(null);
  const [fits, setFits] = useState<ReadonlySet<T> | null>(null);
  const fitLayout = `${layout}#${value}`;
  useLayoutEffect(() => {
    if (!overflow) return;
    const box = area.current, measure = copy.current;
    if (!box || !measure) return;
    const fit = () => {
      const parts = [...measure.children] as HTMLElement[];
      const more = parts.pop()!.getBoundingClientRect().width;
      if (parts.length !== items.length) return;
      const widths = parts.map(part => part.getBoundingClientRect().width);
      const style = getComputedStyle(measure), px = (length: string) => parseFloat(length) || 0;
      // The strip's own padding and border (a pill's track) are not room for its items.
      const gap = px(style.columnGap), room = box.clientWidth - px(style.paddingLeft) - px(style.paddingRight) - px(style.borderLeftWidth) - px(style.borderRightWidth);
      const all = widths.reduce((sum, width, index) => sum + width + (index ? gap : 0), 0);
      if (all <= room) { setFits(null); return; }
      // The current item first, then the others in order while they and the More trigger fit.
      const current = items.findIndex(item => item.value === value);
      let used = more + (current >= 0 ? widths[current] + gap : 0);
      const shown = new Set<T>(current >= 0 ? [items[current].value] : []);
      for (let index = 0; index < items.length; index++) {
        if (index === current) continue;
        if (used + widths[index] + gap > room) break;
        used += widths[index] + gap; shown.add(items[index].value);
      }
      setFits(shown);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    // The copy has no height and spans the area, so a wider word (a web font arriving) shows only on its items.
    for (const part of measure.children) observer.observe(part);
    return () => observer.disconnect();
  }, [overflow, fitLayout]);
  return { area, copy, fits };
}

/** A small set of mutually exclusive views or modes, shown as one pill. Base UI ToggleGroup (through Kumo) owns the
 *  pressed state (`aria-pressed`), one tab stop for the group and the arrow keys between segments.
 *
 *  With `reselect`, pressing the pressed segment again (a click, a tap, Enter or Space, or ↓) toggles what it opens: the
 *  segment carries `aria-expanded` and `aria-controls`, and a 12px handle at the foot of its fill shows it opens (on
 *  hover, on keyboard focus, always on touch, and held wider while open). A segment's `mark` slides to the segment that
 *  takes it next, like the fill.
 *
 *  With `overflow` the pill keeps to one line for a list that grows with the data (the Models page's vendors): the
 *  options that do not fit go, in their order, into a More menu at the pill's end, as Tabs' `overflow` does. The pressed
 *  option is always one of those shown. The More trigger is a tab stop of its own beside the group. */
export function SegmentedControl<T extends string>({ options, value, onValueChange, size = 'md', block, disabled, className, reselect, overflow = false, moreLabel = 'More', ...aria }: {
  options: readonly SegmentOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  size?: 'sm' | 'md';
  /** The control spans its column, its segments sharing the width (a choice between two ways inside a form). */
  block?: boolean;
  disabled?: boolean;
  className?: string;
  reselect?: SegmentReselect;
  /** Options past the control's room go into a More menu at its end (see above); give each a text label. */
  overflow?: boolean;
  moreLabel?: string;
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
      {/* Icon and label in one positioned box after the pill, so they paint over the fill by order alone (no negative
          z-index under the button, which a full-page capture could composite above the label). */}
      <span className="ui-segmented__label">{option.icon}{option.label}</span>
      {option.mark && <m.span layoutId={option.mark === 'ring' ? undefined : 'mark-default'} style={{ borderRadius: 9999 }} transition={slide} className="ui-segmented__mark"
        data-dot={option.mark === 'ring' ? undefined : ''} data-ring={option.mark === 'dot' ? undefined : ''} aria-hidden="true" />}
      {option.markLabel && <VisuallyHidden>{`, ${option.markLabel}`}</VisuallyHidden>}
    </Toggle>;
    // With reselect every segment sits in a tooltip, open only on the pressed one while it is closed and has a hint, so
    // the press that moves the fill never remounts a segment (keyboard focus stays on it).
    const tip = reselect && (reselect.hint ?? reselect.hintAria);
    return tip ? <Tooltip key={option.value} content={tip} delay={600} disabled={!opens || reselect.expanded || !reselect.hint}>{toggle}</Tooltip> : toggle;
  };
  const layout = options.map(option => `${option.value}:${typeof option.label === 'string' ? option.label : ''}`).join('|');
  const { area, copy, fits } = useStripFit(overflow, options, value, layout);
  const positionMethod = usePopupPositionMethod();
  const pillClass = cx('ui-segmented', size === 'sm' && 'ui-segmented--sm', block && 'ui-segmented--block', className);
  if (!overflow) return <SlideGroup id={group}><ToggleGroup ref={holdPill} className={pillClass} value={[value]} disabled={disabled}
    onValueChange={change} {...aria}>
    {options.map(segment)}
  </ToggleGroup></SlideGroup>;
  const rest = fits ? options.filter(option => !fits.has(option.value)) : [];
  return <SlideGroup id={group}><div ref={area} className="ui-segmented-area">
    <div className={pillClass}>
      <ToggleGroup className="ui-segmented__group" value={[value]} disabled={disabled} onValueChange={change} {...aria}>
        {(fits ? options.filter(option => fits.has(option.value)) : options).map(segment)}
      </ToggleGroup>
      {rest.length > 0 && <BaseMenu.Root>
        <BaseMenu.Trigger className="ui-segmented__item ui-segmented__more" disabled={disabled} aria-description={aria['aria-label']}>
          {moreLabel}<CaretDown size={14} aria-hidden="true" />
        </BaseMenu.Trigger>
        <BaseMenu.Portal>
          <BaseMenu.Positioner className="ui-menu-positioner" positionMethod={positionMethod} sideOffset={4} align="end" collisionPadding={8}>
            <BaseMenu.Popup className="ui-menu">
              {rest.map(option => <BaseMenu.Item key={option.value} className="ui-menu__item" disabled={option.disabled} onClick={() => onValueChange(option.value)}>
                {option.icon}{option.label}
              </BaseMenu.Item>)}
            </BaseMenu.Popup>
          </BaseMenu.Positioner>
        </BaseMenu.Portal>
      </BaseMenu.Root>}
    </div>
    {/* The copy the pill is fitted from: every option and the More trigger, laid out alike, never seen or reached. */}
    <div ref={copy} className={cx(pillClass, 'ui-segmented__copy')} aria-hidden="true" inert>
      {options.map(option => <span key={option.value} className="ui-segmented__item"><span className="ui-segmented__label">{option.icon}{option.label}</span></span>)}
      <span className="ui-segmented__item ui-segmented__more">{moreLabel}<CaretDown size={14} aria-hidden="true" /></span>
    </div>
  </div></SlideGroup>;
}

export type TabItem<T extends string> = { value: T; label: ReactNode; count?: ReactNode; href?: string; disabled?: boolean };

/** Underlined tabs across the top of a page or panel. Items with an `href` are page navigation: links in a `nav`,
 *  the current one marked `aria-current="page"`; `onValueChange` runs on a plain click of one (`opensHere`), not on
 *  one that opens the link in another tab or window. Items without one switch a view in place: Base UI Tabs (a
 *  `tablist` of `tab`s, the current one `aria-selected`; the arrow keys, Home and End move between them and Enter or
 *  Space opens one). With `id`, the view each tab shows is a `TabPanel` of the same `tabs` id, tied to its tab both ways. When the strip is wider than its space (many tabs on a phone) it is a
 *  Base UI ScrollArea viewport, as Base UI's Tabs docs combine them: it scrolls sideways, an edge with more tabs past
 *  it fades out (the viewport's overflow variables drive a mask), and the current tab is kept whole in view clear of
 *  that fade, whenever it changes and whenever the strip or a tab changes size (a rotation, a web font arriving). The
 *  page itself is not scrolled.
 *
 *  With `overflow` the strip keeps to one line instead: the tabs that do not fit go, in their order, into a More menu
 *  that is a tab of the strip itself (same height, padding and rail as the tabs beside it; Brief 13), carrying the sum
 *  of their numeric counts. The open tab is always one of those shown. The strip is fitted from a hidden copy of every
 *  tab and the More trigger, before it paints and again whenever its room or a tab changes, as OverflowNav fits its row. */
export function Tabs<T extends string>({ items, value, onValueChange, className, overflow = false, moreLabel = 'More', id, ...aria }: {
  items: readonly TabItem<T>[];
  value: T;
  onValueChange?: (value: T) => void;
  className?: string;
  /** Tabs past the strip's room go into a More menu at its end, on the same rail (see above). */
  overflow?: boolean;
  moreLabel?: string;
  /** In-place tabs: the strip's id, which its `TabPanel` names (`tabs`), unique in the page (`useId`). */
  id?: string;
  'aria-label': string;
}) {
  const positionMethod = usePopupPositionMethod();
  const strip = useRef<HTMLElement | null>(null);
  const holdStrip = useCallback((node: HTMLElement | null) => { strip.current = node; }, []);
  // What moves a tab inside the strip: the tabs themselves and their counts, which arrive after the first render.
  const layout = items.map(item => `${item.value}:${typeof item.count === 'number' || typeof item.count === 'string' ? item.count : item.count != null}`).join('|');
  useLayoutEffect(() => {
    const box = strip.current;
    if (!box) return;
    const reveal = () => {
      const current = box.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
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
  // Overflow: which tabs the strip shows (null: every one fits), fitted from the hidden copy.
  const { area, copy, fits } = useStripFit(overflow, items, value, layout);
  const shownItems = overflow && fits ? items.filter(item => fits.has(item.value)) : items;
  const rest = overflow && fits ? items.filter(item => !fits.has(item.value)) : [];
  const held = rest.reduce((sum, item) => sum + (typeof item.count === 'number' ? item.count : 0), 0);
  const moreTrigger = rest.length > 0 && <BaseMenu.Root>
    <BaseMenu.Trigger className="ui-tabs__item ui-tabs__more">
      {moreLabel}{held > 0 && <span className="ui-tabs__count">{held.toLocaleString('en-US')}</span>}<CaretDown size={14} aria-hidden="true" />
    </BaseMenu.Trigger>
    <BaseMenu.Portal>
      <BaseMenu.Positioner className="ui-menu-positioner" positionMethod={positionMethod} sideOffset={4} align="end" collisionPadding={8}>
        <BaseMenu.Popup className="ui-menu">
          {rest.map(item => item.href
            ? <BaseMenu.LinkItem key={item.value} className="ui-menu__item" href={item.href} closeOnClick
              onClick={event => { if (opensHere(event)) onValueChange?.(item.value); }}>
              {item.label}{item.count != null && item.count !== 0 && <span className="ui-tabs__count">{item.count}</span>}
            </BaseMenu.LinkItem>
            : <BaseMenu.Item key={item.value} className="ui-menu__item" disabled={item.disabled} onClick={() => onValueChange?.(item.value)}>
              {item.label}{item.count != null && item.count !== 0 && <span className="ui-tabs__count">{item.count}</span>}
            </BaseMenu.Item>)}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  </BaseMenu.Root>;
  // The current tab's underline slides to the tab chosen next (one Motion layout id per strip).
  const group = useId(), slide = useSlide();
  const content = (item: TabItem<T>) => <>{item.label}{item.count != null && <span className="ui-tabs__count">{item.count}</span>}
    {item.value === value && <m.span layoutId="current" className="ui-tabs__underline" transition={slide} aria-hidden="true" />}</>;
  // The strip is the viewport; its own role (navigation, or the toggle group's group) is passed last, over the
  // viewport's presentation role, as Base UI's docs pass Tabs.List's. The viewport sets `overflow: scroll` inline on
  // both axes; `scrollsSideways` is merged after it, so the strip is no vertical scroller (ui.css, Segmented control and tabs).
  const links = items.some(item => item.href);
  const areaClass = cx('ui-tabs-area', overflow && 'ui-tabs-area--overflow', className);
  // In place, the Base UI Tabs root is the scroll area itself (no element of its own around the strip). It is controlled:
  // the page owns `value`. Base UI may report a null value (no tab active), which a page's tab type has no word for, and
  // a press on the open tab reports it again; neither changes the page's tab.
  const root = links ? <ScrollArea.Root ref={area} className={areaClass} />
    : <BaseTabs.Root ref={area} value={value} onValueChange={next => { if (next != null && next !== value) onValueChange?.(next as T); }}
      render={<ScrollArea.Root className={areaClass} />} />;
  return <SlideGroup id={group}>{cloneElement(root, undefined, <>
    {links
      ? <ScrollArea.Viewport ref={holdStrip} className="ui-tabs" style={scrollsSideways} render={<nav />} role="navigation" {...aria}>
        {shownItems.map(item => <a key={item.value} className="ui-tabs__item" href={item.href} aria-current={item.value === value ? 'page' : undefined}
          onClick={event => { if (opensHere(event)) onValueChange?.(item.value); }}>{content(item)}</a>)}
        {moreTrigger}
      </ScrollArea.Viewport>
      : <BaseTabs.List ref={holdStrip} className="ui-tabs" style={scrollsSideways} render={<ScrollArea.Viewport />} {...aria}>
        {shownItems.map(item => <BaseTabs.Tab key={item.value} value={item.value} className="ui-tabs__item" disabled={item.disabled}
          {...(id ? { id: tabIds(id, item.value).tab, 'aria-controls': item.value === value ? tabIds(id, item.value).panel : undefined } : {})}>{content(item)}</BaseTabs.Tab>)}
        {moreTrigger}
      </BaseTabs.List>}
    {/* The copy the strip is fitted from: every tab and the More trigger, laid out alike, never seen or reached. */}
    {overflow && <div ref={copy} className="ui-tabs ui-tabs__copy" aria-hidden="true" inert>
      {items.map(item => <span key={item.value} className="ui-tabs__item">{item.label}{item.count != null && <span className="ui-tabs__count">{item.count}</span>}</span>)}
      <span className="ui-tabs__item ui-tabs__more">{moreLabel}<span className="ui-tabs__count">00</span><CaretDown size={14} aria-hidden="true" /></span>
    </div>}
  </>)}</SlideGroup>;
}

/**
 * The ids that tie an in-place tab to the view it shows. The panel is our own `TabPanel`, not Base UI's Tabs.Panel: the
 * Tabs root is the strip's ScrollArea, and each page renders its view after the strip, outside that root, where
 * Tabs.Panel cannot reach its context. So the ids are made here from the strip's `id`, and only the open tab carries
 * `aria-controls`: a page renders the open tab's panel alone, and an id on the other tabs would name no element.
 */
function tabIds(tabs: string, value: string) {
  const key = encodeURIComponent(value);
  return { tab: `${tabs}-tab-${key}`, panel: `${tabs}-panel-${key}` };
}

/** The view an in-place `Tabs` strip shows: a `tabpanel` named by its tab. `tabs` is the strip's `id`, `value` the tab
 *  whose view this is; its children are stacked with `gap` (Stack's), as they were beside the strip. */
export function TabPanel({ tabs, value, gap, className, children }: { tabs: string; value: string; gap?: Gap; className?: string; children: ReactNode }) {
  const ids = tabIds(tabs, value);
  return <Stack gap={gap} role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} className={className}>{children}</Stack>;
}

/** Over Base UI ScrollArea.Viewport's inline `overflow: scroll`: the tab strip scrolls sideways only. */
const scrollsSideways = { overflowY: 'hidden' } as const;

/**
 * Whether a click on a link opens it in this page: the main button with no modifier key. Ctrl, Meta and Shift open it
 * in another tab or window, Alt saves it, as the app's own link handling counts them (main.tsx).
 */
export const opensHere = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
