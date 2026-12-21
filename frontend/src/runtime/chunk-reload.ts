// A console deploy replaces the build's chunk files, whose names carry a hash of their content. A page opened before it
// asks for the old file when a lazy part loads (a chart, the date picker, an article), gets index.html by the
// single-page rule, and the import fails. Vite reports a failed dynamic import as a `vite:preloadError` event on
// `window`, and does not throw the error when the event's `preventDefault()` is called ("Load Error Handling",
// https://vite.dev/guide/build#load-error-handling, docs/guide/build.md at v8.3.3, read 2026-11-16).
//
// The page reloads for it, once per version within RELOAD_AGAIN_AFTER_MS: after the reload the new version's entry asks
// for chunks that exist. A chunk that is really missing (a broken build) fails again right after the reload; that time
// the error is thrown and the page's error state shows (RouteErrorBoundary), so nothing loops. A failure later in the
// same tab (a dropped connection an hour on) may reload again: a mark kept for the tab's whole life left the second
// failure with only the error state (2026-12-08 crash hunt).

/** The reloads done for a failed chunk, one key per version: this prefix, then the entry script's URL, which changes
 *  with every build. In sessionStorage: the mark lives through the reload and ends with the tab. */
export const RELOAD_KEY_PREFIX = 'gray:chunk-reload:';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** How long after a reload for `version` another failed chunk of it is taken as the same failure, and thrown. */
export const RELOAD_AGAIN_AFTER_MS = 60_000;

/** Whether a failed chunk may reload the page: true when `version` has not reloaded within RELOAD_AGAIN_AFTER_MS, which
 *  it records with the time, and false otherwise. False too when the store cannot be read or written (storage turned
 *  off): nothing would stop a loop. */
export function claimReload(store: () => Store, version: string, now: number = Date.now()): boolean {
  try {
    const key = RELOAD_KEY_PREFIX + version;
    const last = store().getItem(key);
    if (last !== null) {
      const at = Number(last);
      if (!Number.isFinite(at) || now - at < RELOAD_AGAIN_AFTER_MS) return false;
    }
    store().setItem(key, String(now));
    return store().getItem(key) === String(now);
  } catch {
    return false;
  }
}

/** A version that starts forgets the reloads of every other version: the reload reached another build, so that
 *  build's next deploy may reload again. Its own mark stays: the reload brought the same build back. */
export function forgetOtherVersions(store: () => Store, version: string): void {
  try {
    const kept = RELOAD_KEY_PREFIX + version;
    const keys = Array.from({ length: store().length }, (_, index) => store().key(index));
    for (const key of keys) if (key !== null && key.startsWith(RELOAD_KEY_PREFIX) && key !== kept) store().removeItem(key);
  } catch {
    // No store: nothing was recorded.
  }
}

let reloading = false;

/** Whether this page is on its way out, reloading for a failed chunk: the error state stays off the screen meanwhile. */
export const chunkReloadPending = () => reloading;

/**
 * Listens for Vite's `vite:preloadError` on `target` (the window) and answers the first failure of this `version`
 * (the entry script's URL) with `reload`. Every failure of a page that is reloading is kept from being thrown; a
 * failure after this version's one reload is left to throw.
 */
export function installChunkReload({ target, store, version, reload, now = Date.now }: {
  target: Pick<EventTarget, 'addEventListener'>;
  store: () => Store;
  version: string;
  reload: () => void;
  now?: () => number;
}): void {
  reloading = false;
  forgetOtherVersions(store, version);
  target.addEventListener('vite:preloadError', event => {
    if (!reloading && !claimReload(store, version, now())) return;
    event.preventDefault();
    if (reloading) return;
    reloading = true;
    reload();
  });
}
