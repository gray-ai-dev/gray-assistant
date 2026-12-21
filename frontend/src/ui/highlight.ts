// Shiki for CodeBlock: the highlighter core with the two GitHub themes (a block carries both, the page's theme picks
// one), made once, and each language's grammar fetched the first time a block in that language renders. Every grammar
// is a chunk of its own: loading all five with the core made a page of shell commands (the relay page, Quickstart)
// download the JavaScript, Python, JSON and TOML grammars as well.
import type { HighlighterCore } from 'shiki/core';

export type HighlightLanguage = 'bash' | 'javascript' | 'python' | 'json' | 'toml';

/** Shiki's name for each language's grammar. */
export const GRAMMAR: Record<HighlightLanguage, string> = { bash: 'shellscript', javascript: 'javascript', python: 'python', json: 'json', toml: 'toml' };

type Grammar = Parameters<HighlighterCore['loadLanguage']>[0];

/**
 * `load(language)`: the highlighter with that language's grammar in it. `core` makes the highlighter (once), `grammars`
 * imports one language's grammar (once per language). A failed download is not kept: the next block asks again, and the
 * block that failed stays plain text.
 */
/* @__NO_SIDE_EFFECTS__ */
export function highlightLoader(core: () => Promise<HighlighterCore>, grammars: Record<HighlightLanguage, () => Promise<{ default: Grammar }>>) {
  let highlighter: Promise<HighlighterCore> | undefined;
  const languages = new Map<HighlightLanguage, Promise<HighlighterCore>>();
  function base() {
    if (!highlighter) {
      const loading = core();
      highlighter = loading;
      loading.catch(() => { if (highlighter === loading) highlighter = undefined; });
    }
    return highlighter;
  }
  return function load(language: HighlightLanguage): Promise<HighlighterCore> {
    const known = languages.get(language);
    if (known) return known;
    const loading = Promise.all([base(), grammars[language]()]).then(async ([shiki, grammar]) => { await shiki.loadLanguage(grammar.default); return shiki; });
    languages.set(language, loading);
    loading.catch(() => { if (languages.get(language) === loading) languages.delete(language); });
    return loading;
  };
}

export const loadHighlighter = highlightLoader(
  () => Promise.all([import('shiki/core'), import('shiki/engine/javascript')]).then(([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) => createHighlighterCore({
    themes: [import('shiki/themes/github-light-default.mjs'), import('shiki/themes/github-dark-default.mjs')],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  })),
  {
    bash: () => import('shiki/langs/shellscript.mjs'),
    javascript: () => import('shiki/langs/javascript.mjs'),
    python: () => import('shiki/langs/python.mjs'),
    json: () => import('shiki/langs/json.mjs'),
    toml: () => import('shiki/langs/toml.mjs'),
  },
);
