import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from '../components/icons';
import './link-cards.css';

export type PageLink = { href: string; label: ReactNode };

/**
 * The previous and the next page of a set read in order (the Docs pages), as two cards at the foot of a page: a
 * caption ("Previous", "Next") over the page's name and an arrow toward it. Each card is one link. A page at either
 * end of the set has one card, kept on its own side. `labels` give the words in the page's language.
 */
export function Pager({ previous, next, labels }: {
  previous?: PageLink;
  next?: PageLink;
  labels?: { nav?: string; previous?: string; next?: string };
}) {
  if (!previous && !next) return null;
  return <nav aria-label={labels?.nav ?? 'Pages'} className="ui-pager">
    {previous && <a className="ui-pager__link ui-pager__link--previous" href={previous.href}>
      <span className="ui-pager__caption">{labels?.previous ?? 'Previous'}</span>
      <span className="ui-pager__title"><ArrowLeft size={16} aria-hidden="true" /><span>{previous.label}</span></span>
    </a>}
    {next && <a className="ui-pager__link ui-pager__link--next" href={next.href}>
      <span className="ui-pager__caption">{labels?.next ?? 'Next'}</span>
      <span className="ui-pager__title"><span>{next.label}</span><ArrowRight size={16} aria-hidden="true" /></span>
    </a>}
  </nav>;
}

export type LinkTile = { href: string; title: ReactNode; description: ReactNode };

/**
 * Links to other pages, each a card with its name and one line on what the page holds (Docs › Provide models: the
 * guides). The whole card is the link; an arrow at its foot says it goes somewhere. Cards sit side by side, one a row
 * once a card would be under 16rem. A list, named by `label` when the heading above it does not name it.
 */
export function LinkTiles({ items, label }: { items: readonly LinkTile[]; label?: string }) {
  return <ul className="ui-link-tiles" aria-label={label}>
    {items.map(item => <li key={item.href}>
      <a className="ui-link-tile" href={item.href}>
        <span className="ui-link-tile__title">{item.title}</span>
        <span className="ui-link-tile__description">{item.description}</span>
        <ArrowRight className="ui-link-tile__arrow" size={16} aria-hidden="true" />
      </a>
    </li>)}
  </ul>;
}
