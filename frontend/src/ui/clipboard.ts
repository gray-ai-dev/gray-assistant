// The one place page code writes to the clipboard (design-system rule "clipboard", design-system-rules.mjs).
// A copy fails in ordinary use: the browser denies the permission, the page is not a secure context (no
// `navigator.clipboard` at all), or the document lost focus. Every caller shows that failure in its own words, so
// this module only makes the failure a rejected promise every time, never a synchronous TypeError or a silent no-op.

// The desktop console can supply a write-only host implementation at startup.
type HostWriter = (text: string) => Promise<boolean>;
let hostWriter: HostWriter | undefined;

export function setClipboardWriter(writer: HostWriter | undefined) {
  hostWriter = writer;
}

async function writeToHost(writer: HostWriter, text: string | Promise<string>) {
  const value = typeof text === 'string' ? text : await text;
  if (await writer(value) !== true) throw new Error('The host could not copy the text.');
}

/**
 * Writes `text` to the clipboard; rejects when the browser refuses or has no clipboard.
 *
 * A text still being made (a `Promise`) goes in as a pending `ClipboardItem` where the browser has one, so the write
 * keeps the click's user activation while the text loads (Safari drops the activation across an `await`). A text that
 * fails to load rejects with its own error, and nothing is copied.
 */
export function copyText(text: string | Promise<string>): Promise<void> {
  if (hostWriter) return writeToHost(hostWriter, text);
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (!clipboard) {
    return Promise.resolve(text).then(() => { throw new Error('This browser gives the page no clipboard.'); });
  }
  if (typeof text === 'string') {
    try { return Promise.resolve(clipboard.writeText(text)); }
    catch (error) { return Promise.reject(error); }
  }
  if (typeof ClipboardItem !== 'undefined' && typeof clipboard.write === 'function') {
    try { return Promise.resolve(clipboard.write([new ClipboardItem({ 'text/plain': text.then(value => new Blob([value], { type: 'text/plain' })) })])); }
    catch (error) { return Promise.reject(error); }
  }
  return text.then(value => clipboard.writeText(value));
}
