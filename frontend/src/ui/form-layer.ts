// What a dialog and a sheet that hold a form share (Dialog.tsx, Drawer.tsx): Escape in an open list inside the form
// closes that list only, and an alert the form adds is brought into view.
import { useCallback, useRef, type KeyboardEvent } from 'react';

/** An expanded trigger of a popup (a select's, a menu's, a date field's calendar button): `aria-haspopup`, or a combobox.
 *  A disclosure's button is expanded too but opens no popup, so Escape on it still closes the layer it sits in. */
const opensPopup = (target: Element) => target.getAttribute('aria-expanded') === 'true'
  && ((target.getAttribute('aria-haspopup') ?? 'false') !== 'false' || target.getAttribute('role') === 'combobox');

/** A list, menu or date calendar that is open. One that is closing (Base UI marks it `data-ending-style` while it fades
 *  out, `data-closed` once shut) is not: right after a menu item opens a sheet, the focus and the Escape can still be
 *  in the fading menu, and that Escape belongs to the sheet. */
const OPEN_POPUP = '[role="listbox"], [role="menu"], .ui-date-popover';
/** Base UI marks the closing part (the popup, or a positioner around the list) and React Aria its exiting popover. */
const CLOSING = '[data-ending-style], [data-closed], [data-exiting]';

/** A target that holds an open list, or is one, or sits in a date field's calendar (DateTimePicker.tsx, a React Aria
 *  popover portalled out of the layer, whose key events still reach the layer through React): Escape there belongs
 *  to the list or calendar. With `triggers` (a layer holding a form), focus on a popup's trigger counts too, and a search field that opens a list (a
 *  model picker's) counts with its list closed too: its list may be fading out as the key comes, and Escape there
 *  clears or closes the search, never the form. */
const inOpenList = (target: EventTarget | null | undefined, triggers: boolean) => target instanceof Element
  && ((!!target.closest(OPEN_POPUP) && !target.closest(CLOSING))
    || (triggers && (opensPopup(target) || (target.tagName === 'INPUT' && target.getAttribute('role') === 'combobox'))));

/**
 * Escape pressed in an open list inside the form (a model picker's, a select's) closes that list only: the layer's own
 * Escape would also close the form under it. The key is read before the list handles it, while it still reads open: in
 * the layer's own handler when that runs first, else in this capture handler on the popup (`onKeyDownCapture`).
 * `listEscape(event)` says whether an Escape that would close the layer was the list's. A layer without a form passes
 * `triggers` false: there only an Escape inside the open list or calendar is the list's, so Escape right after a pick
 * (the select's trigger still reads expanded while its list fades) closes a filter sheet, as before.
 */
export function useListEscape(triggers = true) {
  const pressed = useRef(false);
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !inOpenList(event.target, triggers)) return;
    pressed.current = true;
    setTimeout(() => { pressed.current = false; });
  };
  const listEscape = (event?: Event) => pressed.current || inOpenList(event?.target, triggers);
  return { onKeyDownCapture, listEscape };
}

/** The layer body's alert into view: when one is added (a refusal said once the submit's work is done), and after a
 *  submit (`showAlert`; the same refusal again leaves the alert in place, so nothing is added). */
export function useAlertIntoView() {
  const body = useRef<HTMLDivElement | null>(null), watcher = useRef<MutationObserver | null>(null);
  const showAlert = useCallback(() => body.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' }), []);
  const bodyRef = useCallback((node: HTMLDivElement | null) => {
    watcher.current?.disconnect(); watcher.current = null; body.current = node;
    if (!node || typeof MutationObserver === 'undefined') return;
    const alerting = (added: Node) => added instanceof Element && (added.matches('[role="alert"]') || !!added.querySelector('[role="alert"]'));
    watcher.current = new MutationObserver(records => { if (records.some(record => Array.from(record.addedNodes).some(alerting))) showAlert(); });
    watcher.current.observe(node, { childList: true, subtree: true });
  }, [showAlert]);
  return { bodyRef, showAlert };
}

/**
 * Whether a layer takes a close request. A form's layer keeps an Escape that belongs to an open list inside it
 * (`inList`) and, with `escapable` false, every Escape. A `dismissible` layer holds no form to lose (a page search):
 * Escape closes it from anywhere, its own search field included, as does a press outside.
 */
export function takesClose(reason: string, { escapable, dismissible, inList }: { escapable: boolean; dismissible: boolean; inList: boolean }): boolean {
  if (reason !== 'escape-key') return true;
  if (!escapable) return false;
  return dismissible || !inList;
}

/** What a form layer does with a request to close (Drawer.tsx, Dialog.tsx): close, ignore it, or ask before dropping
 *  unsaved input. In this order, and the order matters:
 *  - `closeDisabled` (a write in flight) ignores every close, so no discard question opens over a request it waits for;
 *  - a close the layer does not take (`takesClose`: Escape in an open list, a layer that is not escapable) or a swipe
 *    on a sheet holding a form (`swipeHeld`) is ignored, with no question either;
 *  - only then does unsaved input (`dirty`) ask first. */
export type LayerClose = 'close' | 'ignore' | 'ask';
export function layerClose(reason: string, o: { closeDisabled: boolean; dirty: boolean; escapable: boolean; dismissible: boolean; inList: boolean; swipeHeld: boolean }): LayerClose {
  if (o.closeDisabled) return 'ignore';
  if (!takesClose(reason, o)) return 'ignore';
  if (reason === 'swipe' && o.swipeHeld) return 'ignore';
  return o.dirty ? 'ask' : 'close';
}
