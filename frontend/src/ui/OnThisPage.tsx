import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import * as m from 'motion/react-m';
import { ArrowUp } from '../components/icons';
import { Button } from './Button';
import { SlideGroup, useSlide } from './motion';
import { opensHere } from './Segmented';
import './on-this-page.css';

export type OnThisPageItem = { value: string; label: string; href: string };

/**
 * The section in view among `ids` (elements of the page, by id): the last one whose top has passed under the app bar;
 * at the page's end, the last one. Read on scroll and resize. `set` marks a section at once, for a jump.
 */
export function useSectionMark(ids: readonly string[]) {
  const [current, set] = useState('');
  const key = ids.join('\n');
  useEffect(() => {
    const list = key ? key.split('\n') : [];
    if (!list.length) return;
    const mark = () => {
      const line = (document.querySelector('.ui-topbar')?.getBoundingClientRect().bottom ?? 0) + 48;
      let now = list[0]!;
      for (const id of list) if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line) now = id;
      set(scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2 ? list.at(-1)! : now);
    };
    let frame = 0;
    const later = () => { frame ||= requestAnimationFrame(() => { frame = 0; mark(); }); };
    mark();
    addEventListener('scroll', later, { passive: true });
    addEventListener('resize', later);
    return () => { removeEventListener('scroll', later); removeEventListener('resize', later); cancelAnimationFrame(frame); };
  }, [key]);
  return [current, set] as const;
}

/** Where the dots sit down the list: the progress line runs from the first dot's centre to the current one's. */
type Geometry = { centres: number[] };

/**
 * A document's sections as a numbered list beside its text (the Docs pages): a dot, the section's name and its index
 * (01, 02, …) a row, a line down the dots that is filled from the first to the section in view, and Back to top at its
 * foot. A list whose names carry their own numbers ("1. Address") shows no second index. The line moves to the new
 * section with the selection marks' spring (`useSlide`), and jumps where motion is reduced. Each link is the section's
 * own address; `onSelect` runs on a plain click only, as `SideNav`'s does, and may take the event to handle the jump
 * itself. The page places the list (a sticky column) and says which section is in view (`useSectionMark`).
 */
export function OnThisPage({ label, title, items, value, onSelect, topLabel = 'Back to top' }: {
  /** Names the landmark. */
  label: string;
  /** The short heading over the list ("On this page"). */
  title?: string;
  items: readonly OnThisPageItem[];
  value: string;
  onSelect?(value: string, event: MouseEvent<HTMLAnchorElement>): void;
  /** Back to top's words, in the page's language. */
  topLabel?: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [geometry, setGeometry] = useState<Geometry>({ centres: [] });
  const slide = useSlide();
  const indexed = !items.some(item => /^\d+[.)]\s/.test(item.label));
  const at = Math.max(0, items.findIndex(item => item.value === value));

  useLayoutEffect(() => {
    const root = list.current;
    if (!root) return;
    const measure = () => {
      const base = root.getBoundingClientRect().top;
      const centres = [...root.querySelectorAll<HTMLElement>('.ui-toc__dot')].map(dot => {
        const box = dot.getBoundingClientRect();
        return Math.round((box.top - base + box.height / 2) * 2) / 2;
      });
      setGeometry(prev => prev.centres.length === centres.length && prev.centres.every((c, i) => c === centres[i]) ? prev : { centres });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [items]);

  const first = geometry.centres[0] ?? 0, last = geometry.centres.at(-1) ?? 0;
  const length = Math.max(0, last - first);
  const filled = length ? ((geometry.centres[at] ?? first) - first) / length : 0;

  function toTop() {
    scrollTo({ top: 0 });
    const heading = document.querySelector<HTMLElement>('main h1');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }

  return <nav aria-label={label} className="ui-toc">
    {title && <p className="ui-toc__title" aria-hidden="true">{title}</p>}
    <div className="ui-toc__rail">
      {length > 0 && <>
        <span className="ui-toc__track" aria-hidden="true" style={{ top: first, height: length }} />
        <SlideGroup id="on-this-page">
          <m.span className="ui-toc__progress" aria-hidden="true" style={{ top: first, height: length }}
            initial={false} animate={{ scaleY: filled }} transition={slide} />
        </SlideGroup>
      </>}
      <ol ref={list} className="ui-toc__list">
        {items.map((item, i) => <li key={item.value}>
          <a href={item.href} className="ui-toc__link" aria-current={i === at && value ? 'location' : undefined}
            data-state={!value ? undefined : i < at ? 'passed' : i === at ? 'current' : undefined}
            onClick={event => { if (opensHere(event)) onSelect?.(item.value, event); }}>
            <span className="ui-toc__dot" aria-hidden="true" />
            <span className="ui-toc__label">{item.label}</span>
            {indexed && <span className="ui-toc__index" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>}
          </a>
        </li>)}
      </ol>
    </div>
    <span className="ui-toc__top">
      <Button variant="ghost" size="sm" tone="muted" icon={<ArrowUp size={16} aria-hidden="true" />} onClick={toTop}>{topLabel}</Button>
    </span>
  </nav>;
}
