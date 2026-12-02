import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { focusHeading } from './focus';
import { FixedLayer } from './popup';
import { SideNav } from './SideNav';
import './sections-layout.css';

type Item = { id: string; label: string };
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
const same = (a: readonly Item[], b: readonly Item[]) => a.length === b.length && a.every((item, i) => item.id === b[i]!.id && item.label === b[i]!.label);
/** The section an address names: `?section=<id>` after the route. */
const asked = () => new URLSearchParams(location.hash.split('?')[1] ?? location.search).get('section');

/**
 * A long page whose sections are listed in a sticky column beside them, the one in view marked (a page of reports or
 * queues that sets its sections out one under another: Operations). The list is read from the page itself: each of its
 * own sections (`Section`, not one inside another) by its heading, so a section a component adds or drops while its
 * data loads comes and goes from the list. A link is the page's address with `?section=<id>`, so a section can be
 * opened and shared; following one brings the section into view and focuses its heading, as the model page's do.
 * Below 1100px the column is left out and the page reads straight down.
 */
export function SectionsLayout({ label, children }: { label: string; children: ReactNode }) {
  const body = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [current, setCurrent] = useState('');
  const pending = useRef<string | null>(asked());

  const jump = useCallback((id: string) => {
    const section = document.getElementById(id);
    if (!section) return false;
    section.scrollIntoView({ block: 'start' });
    const heading = section.querySelector<HTMLElement>('h2, h3');
    if (heading) { if (!heading.id) heading.id = `${id}-title`; focusHeading(heading.id); }
    setCurrent(id);
    return true;
  }, []);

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
      if (pending.current && jump(pending.current)) pending.current = null;
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [jump]);

  // A new address naming a section: the app puts the page at its top on the change (main.tsx), then this goes there.
  useEffect(() => {
    let frame = 0;
    const follow = () => { frame ||= requestAnimationFrame(() => { frame = 0; const id = asked(); if (id && !jump(id)) pending.current = id; }); };
    addEventListener('hashchange', follow);
    addEventListener('popstate', follow);
    return () => { removeEventListener('hashchange', follow); removeEventListener('popstate', follow); cancelAnimationFrame(frame); };
  }, [jump]);

  // The mark: the last section whose top has passed under the app bar; at the page's end, the last one.
  useEffect(() => {
    if (!items.length) return;
    const mark = () => {
      const line = (document.querySelector('.ui-topbar')?.getBoundingClientRect().bottom ?? 0) + 48;
      let now = items[0]!.id;
      for (const item of items) if ((document.getElementById(item.id)?.getBoundingClientRect().top ?? Infinity) <= line) now = item.id;
      setCurrent(scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2 ? items.at(-1)!.id : now);
    };
    let frame = 0;
    const later = () => { frame ||= requestAnimationFrame(() => { frame = 0; mark(); }); };
    mark();
    addEventListener('scroll', later, { passive: true });
    addEventListener('resize', later);
    return () => { removeEventListener('scroll', later); removeEventListener('resize', later); cancelAnimationFrame(frame); };
  }, [items]);

  const route = location.hash.split('?')[0] || '#/';
  return <div className={items.length > 1 ? 'ui-sections' : 'ui-sections ui-sections--plain'}>
    {items.length > 1 && <aside className="ui-sections__rail"><FixedLayer>
      <SideNav label={label} value={current} onSelect={jump} items={items.map(item => ({ value: item.id, label: item.label, href: `${route}?section=${encodeURIComponent(item.id)}` }))} />
    </FixedLayer></aside>}
    <div ref={body} className="ui-sections__body">{children}</div>
  </div>;
}
