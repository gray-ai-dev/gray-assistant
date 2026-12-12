/**
 * index.html declares two `<meta name="theme-color">`, one for each `prefers-color-scheme`. A page that knows the colour
 * at its top writes it to both, so the browser's bar matches the page whatever the system scheme is. Returns a function
 * that puts the previous values back.
 */
export function setThemeColor(content: string): () => void {
  const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
  const previous = metas.map(meta => meta.getAttribute('content'));
  for (const meta of metas) meta.setAttribute('content', content);
  return () => metas.forEach((meta, i) => {
    const value = previous[i];
    if (value !== null && value !== undefined) meta.setAttribute('content', value);
  });
}
