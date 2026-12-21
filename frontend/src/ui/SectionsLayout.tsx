import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx } from './cx';
import { focusHeading } from './focus';
import { OnThisPage, useSectionMark } from './OnThisPage';
import { FixedLayer } from './popup';
import { SideNav } from './SideNav';
import './sections-layout.css';

type Item = { id: string; label: string };
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
const same = (a: readonly Item[], b: readonly Item[]) => a.length === b.length && a.every((item, i) => item.id === b[i]!.id && item.label === b[i]!.label);
/** The section an address names: `?section=<id>` after the route, else a plain `#<id>` fragment (`/app/docs#gray-client`). */
const asked = () => {
  const section = new URLSearchParams(location.hash.startsWith('#/') ? (location.hash.split('?')[1] ?? '') : location.search).get('section');
  if (section) return section;
  if (location.hash.length < 2 || location.hash.startsWith('#/')) return null;
  try { return decodeURIComponent(location.hash.slice(1)); } catch { return null; }
};
/**
 * How long a section the address named is held where it was brought, while the page above it is still filling in
 * (the Quickstart's base URLs arrive with the configuration). Chromium keeps the view on its own (scroll anchoring);
 * Safari does not, and there the section slid down by the height that arrived above it, at 390 px below the fold.
 * Any scroll, key or press of the visitor's own lets it go at once.
 */
const HOLD_MS = 5000;

/**
 * A long page whose sections are listed in a sticky column beside them, the one in view marked (a page of reports or
 * queues that sets its sections out one under another: Operations). The list is read from the page itself: each of its
 * own sections (`Section`, not one inside another) by its heading, so a section a component adds or drops while its
 * data loads comes and goes from the list. A link is the page's address with `?section=<id>`, so a section can be
 * opened and shared; following one brings the section into view and focuses its heading, as the model page's do.
 * Below 1100px the column is left out and the page reads straight down. A document (`document`, the Docs Quickstart)
 * sets its sections apart by a rule, their headings at the document's size, and lists them after the text as
 * `OnThisPage`: numbered, a line down the list filled to the section in view, Back to top at its foot.
 */
export function SectionsLayout({ label, title, document: isDocument, children }: {
  label: string;
  /** A short heading over the list ("On this page"). */
  title?: string;
  /** A document's layout: rules between the sections and the list after the text (`OnThisPage`). */
  document?: boolean;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [current, setCurrent] = useSectionMark(items.map(item => item.id));
  const pending = useRef<string | null>(asked());
  const held = useRef<{ id: string; top: number; until: number } | null>(null);

  /** Brings section `id` into view and focuses its heading; `fromAddress`: the address named it, so it is held (HOLD_MS). */
  const jump = useCallback((id: string, fromAddress = false) => {
    const section = document.getElementById(id);
    if (!section) return false;
    section.scrollIntoView({ block: 'start' });
    const heading = section.querySelector<HTMLElement>('h2, h3');
    if (heading) { if (!heading.id) heading.id = `${id}-title`; focusHeading(heading.id); }
    setCurrent(id);
    held.current = fromAddress ? { id, top: section.getBoundingClientRect().top, until: performance.now() + HOLD_MS } : null;
    return true;
  }, [setCurrent]);

  /** A section the visitor picked from the list: not held, the visitor is already scrolling. */
  const select = useCallback((id: string) => { jump(id); }, [jump]);

  // The list: the page's own sections, read again whenever the page changes.
  useEffect(() => {
    const root = body.current;
    if (!root) return;
    const read = () => {
      const sections = [...root.querySelectorAll<HTMLElement>('.ui-section')].filter(section => !section.parentElement?.closest('.ui-section'));
      const next = sections.map(section => {
        const text = section.querySelector('h2, h3')?.textContent?.trim() ?? '';
        if (!section.id) section.id = `section-${slug(text)}`;
        return { id: section.id, label: text };
      }).filter(item => item.label);
      setItems(prev => same(prev, next) ? prev : next);
      // A section the address named that was not on the page yet (its data still loading) is gone to once it is.
      if (pending.current && jump(pending.current, true)) pending.current = null;
      else keep();
    };
    // The held section moved because something above it changed size: put it back.
    const keep = () => {
      const hold = held.current;
      if (!hold) return;
      if (performance.now() > hold.until) { held.current = null; return; }
      const section = document.getElementById(hold.id);
      if (section && Math.abs(section.getBoundingClientRect().top - hold.top) > 2) section.scrollIntoView({ block: 'start' });
    };
    const release = () => { held.current = null; };
    const own = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { childList: true, subtree: true });
    const resized = new ResizeObserver(keep);
    resized.observe(root);
    for (const type of own) addEventListener(type, release, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      resized.disconnect();
      for (const type of own) removeEventListener(type, release, { capture: true });
    };
  }, [jump]);

  // A new address naming a section: the app puts the page at its top at once on the change, before this frame (not on
  // the browser's Back/Forward: route-nav.ts applyNavigation), then this goes there.
  useEffect(() => {
    let frame = 0;
    // An address that names no section (Back to the page's plain address) ends any hold and pending jump: the app put the
    // page at its top, and nothing may pull it down again when content arrives.
    const follow = () => { frame ||= requestAnimationFrame(() => { frame = 0; const id = asked(); if (!id) { held.current = null; pending.current = null; } else if (!jump(id, true)) pending.current = id; }); };
    addEventListener('hashchange', follow);
    addEventListener('popstate', follow);
    return () => { removeEventListener('hashchange', follow); removeEventListener('popstate', follow); cancelAnimationFrame(frame); };
  }, [jump]);

  const route = location.hash.startsWith('#/') ? location.hash.split('?')[0] : location.pathname || '/';
  const rail = items.length > 1;
  // One list per items and route, so the rail's SideNav and OnThisPage do not see new links on every scroll render.
  const links = useMemo(() => items.map(item => ({ value: item.id, label: item.label, href: `${route}?section=${encodeURIComponent(item.id)}` })), [items, route]);
  return <div className={cx('ui-sections', !rail && 'ui-sections--plain', isDocument && 'ui-sections--document')}>
    {rail && !isDocument && <aside className="ui-sections__rail"><FixedLayer>
      {title && <p className="ui-sections__title" aria-hidden="true">{title}</p>}
      <SideNav label={label} value={current} onSelect={select} items={links} />
    </FixedLayer></aside>}
    <div ref={body} className="ui-sections__body">{children}</div>
    {rail && isDocument && <aside className="ui-sections__rail"><FixedLayer>
      <OnThisPage label={label} title={title} value={current} onSelect={select} items={links} />
    </FixedLayer></aside>}
  </div>;
}
