import { useEffect } from 'react';

/** Moves focus to a heading rendered by a design-system `Section` (`headingId`),
 *  e.g. a review step that just opened. Those headings are not tab stops, so the
 *  heading is made programmatically focusable first. */
export function focusHeading(id: string) {
  const heading = document.getElementById(id);
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus();
}

/** Keeps a list's active option (by element id, as `aria-activedescendant` names it) in view while the keyboard moves
 *  it, or when options inserted above it shift its position: focus stays in the search field, so the browser does not
 *  scroll the list by itself. */
export function useActiveOptionInView(id: string | undefined, position?: number) {
  useEffect(() => {
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
  }, [id, position]);
}
