// What a dialog and a sheet that hold a form share (Dialog.tsx, Drawer.tsx): Escape in an open list inside the form
// closes that list only, and an alert the form adds is brought into view.
import { useCallback, useRef, type KeyboardEvent } from 'react';

/** A target that holds an open list, or is one: Escape there belongs to the list. A search field that opens a list (a
 *  model picker's) counts with its list closed too: its list may be fading out as the key comes, and Escape there
 *  clears or closes the search, never the form. */
const inOpenList = (target: EventTarget | null | undefined) => target instanceof Element
  && (target.getAttribute('aria-expanded') === 'true' || !!target.closest('[role="listbox"], [role="menu"]')
    || (target.tagName === 'INPUT' && target.getAttribute('role') === 'combobox'));

/**
 * Escape pressed in an open list inside the form (a model picker's, a select's) closes that list only: the layer's own
 * Escape would also close the form under it. The key is read before the list handles it, while it still reads open: in
 * the layer's own handler when that runs first, else in this capture handler on the popup (`onKeyDownCapture`).
 * `listEscape(event)` says whether an Escape that would close the layer was the list's.
 */
export function useListEscape() {
  const pressed = useRef(false);
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !inOpenList(event.target)) return;
    pressed.current = true;
    setTimeout(() => { pressed.current = false; });
  };
  const listEscape = (event?: Event) => pressed.current || inOpenList(event?.target);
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
