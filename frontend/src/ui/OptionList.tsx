import { useId, type ReactNode } from 'react';
import './option-list.css';
import { CaretRight } from '../components/icons';

export type OptionListItem<T extends string> = {
  value: T;
  /** The option's name: the row's link and its accessible name. */
  title: string;
  /** One short line under the title, read as the link's description. */
  description?: ReactNode;
  /** A 36px mark before the title: an icon on a tile, or a mark that fills the tile (a brand's logo). */
  media?: ReactNode;
  /** Small marks at the row's end, before its arrow (the card networks an option takes). */
  end?: ReactNode;
} & (
  | { href: string; unavailable?: false; status?: never }
  | { href?: never; unavailable: true; status: ReactNode }
);

export type OptionListGroup<T extends string> = {
  /** A short heading over the group's rows; none for a list of one group. */
  title?: string;
  /** One muted line under the heading, for what every row in the group shares. */
  note?: ReactNode;
  items: readonly OptionListItem<T>[];
};

/** An option's 36px mark on its tile, as `OptionList` draws it: also beside the chosen option's name on its page. */
export function OptionMark({ children }: { children: ReactNode }) {
  return <span className="ui-option-list__media" aria-hidden="true">{children}</span>;
}

/**
 * A choice between a few ways to do one thing, each its own page, as compact rows (in titled groups where there are
 * several): a mark, a title,
 * one short line, and an arrow. The title is the link, its box stretched over the row, so the whole row takes the
 * click. An `unavailable` option is shown without a link: muted, its `status` (a `Badge`, e.g. Coming soon) where the
 * arrow would be. Every group sits in one `nav` named by `aria-label`.
 */
export function OptionList<T extends string>({ groups, 'aria-label': label }: { groups: readonly OptionListGroup<T>[]; 'aria-label': string }) {
  const id = useId();
  return <nav className="ui-option-list" aria-label={label}>
    {groups.filter(group => group.items.length > 0).map((group, index) => {
      const heading = `${id}-g${index}`;
      return <div key={group.title ?? index} className="ui-option-list__group">
        {group.title != null && <div className="ui-option-list__head">
          <h2 className="ui-option-list__title" id={heading}>{group.title}</h2>
          {group.note != null && <p className="ui-option-list__note">{group.note}</p>}
        </div>}
        <ul className="ui-option-list__rows" aria-labelledby={group.title != null ? heading : undefined}>
          {group.items.map(item => {
            const description = `${id}-${item.value}`;
            return <li key={item.value} className="ui-option-list__row" data-unavailable={item.unavailable || undefined}>
              {item.media != null && <OptionMark>{item.media}</OptionMark>}
              <span className="ui-option-list__text">
                {item.unavailable
                  ? <span className="ui-option-list__link">{item.title}</span>
                  : <a className="ui-option-list__link" href={item.href} aria-describedby={item.description != null ? description : undefined}>{item.title}</a>}
                {item.description != null && <span className="ui-option-list__description" id={description}>{item.description}</span>}
              </span>
              {item.end != null && <span className="ui-option-list__end" aria-hidden="true">{item.end}</span>}
              {item.unavailable
                ? <span className="ui-option-list__status">{item.status}</span>
                : <CaretRight className="ui-option-list__arrow" size={16} aria-hidden="true" />}
            </li>;
          })}
        </ul>
      </div>;
    })}
  </nav>;
}
