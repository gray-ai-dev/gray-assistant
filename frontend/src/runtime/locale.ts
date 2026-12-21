// Shared UI locale definitions and persistence helpers. Pure TypeScript (no React/DOM)
// so both UI components and `node --test` route/copy suites can import it directly.

export type Locale = 'en' | 'zh';

export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_STORAGE_KEY = 'gray-lang';

export type LocaleSpec = {
  value: Locale;
  /** Endonym displayed inside the language picker dropdown. */
  nativeLabel: string;
  /** Short label displayed on the top-bar language picker trigger. */
  shortLabel: string;
  /** BCP 47 language tag applied to `<html lang="...">`. */
  htmlLang: string;
};

export const LOCALES: readonly LocaleSpec[] = [
  { value: 'en', nativeLabel: 'English', shortLabel: 'English', htmlLang: 'en' },
  { value: 'zh', nativeLabel: '简体中文', shortLabel: '中文', htmlLang: 'zh-CN' },
];

export const LANGUAGE_OPTIONS = LOCALES.map(({ value, nativeLabel, shortLabel, htmlLang }) => ({
  value,
  nativeLabel,
  shortLabel,
  lang: htmlLang,
}));

export function parseLocale(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  const tag = raw.trim().toLowerCase();
  if (tag === 'en' || tag.startsWith('en-')) return 'en';
  if (tag === 'zh' || tag.startsWith('zh-')) return 'zh';
  return null;
}

type StorageReader = { getItem(key: string): string | null };
type StorageWriter = { setItem(key: string, value: string): void };
type NavigatorLanguagesLike = { languages?: readonly string[]; language?: string };

function browserLocalStorage(): (StorageReader & StorageWriter) | null {
  const win = (globalThis as { window?: { localStorage?: StorageReader & StorageWriter } }).window;
  return win?.localStorage ?? null;
}

function browserLanguages(): readonly string[] {
  const win = (globalThis as { window?: { navigator?: NavigatorLanguagesLike } }).window;
  const nav = win?.navigator;
  if (!nav) return [];
  if (nav.languages && nav.languages.length > 0) return nav.languages;
  return nav.language ? [nav.language] : [];
}

/** Detects a supported UI locale from browser language preferences, falling back to `DEFAULT_LOCALE`. */
export function resolveBrowserLocale(languages?: readonly string[] | null): Locale {
  const candidates = languages !== undefined ? (languages ?? []) : browserLanguages();
  for (const raw of candidates) {
    const parsed = parseLocale(raw);
    if (parsed) return parsed;
  }
  return DEFAULT_LOCALE;
}

/** Reads an explicitly saved `gray-lang` preference, or `null` when unset or invalid. */
export function readStoredLocale(storage?: StorageReader | null): Locale | null {
  try {
    const store = storage ?? browserLocalStorage();
    return parseLocale(store?.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

/**
 * Resolves the initial Console/Login locale: an explicit `gray-lang` preference in `localStorage`
 * always wins; when unset, falls back to the browser's preferred language (`zh*` -> `'zh'`, else `'en'`).
 */
export function readInitialLocale(
  storage?: StorageReader | null,
  languages?: readonly string[] | null,
): Locale {
  return readStoredLocale(storage) ?? resolveBrowserLocale(languages);
}

export function writeStoredLocale(locale: Locale, storage?: StorageWriter | null): void {
  try {
    const store = storage ?? browserLocalStorage();
    store?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage blocked: continue with in-memory selection.
  }
}

export function htmlLangOf(locale: Locale): string {
  return LOCALES.find(item => item.value === locale)?.htmlLang ?? 'en';
}

/** Picks the localized entry from a map keyed by supported locales, falling back cleanly to English. */
export function pickLocale<T>(locale: Locale, entries: { readonly en: T } & Partial<Record<Locale, T>>): T {
  return entries[locale] ?? entries.en;
}

export function formatText(template: string, params?: Readonly<Record<string, string | number>>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    params[key] !== undefined ? String(params[key]) : `{${key}}`,
  );
}
