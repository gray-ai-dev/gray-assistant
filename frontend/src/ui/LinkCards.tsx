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
