import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_LOCALE,
  htmlLangOf,
  LOCALE_STORAGE_KEY,
  parseLocale,
  readInitialLocale,
  resolveBrowserLocale,
  writeStoredLocale,
  type Locale,
} from './locale';

type LocaleContextValue = {
  locale: Locale;
  setLocale: (next: Locale) => void;
};

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
});

/** Holds the active Console/Login language preference in localStorage (defaulting to browser language) and syncs across tabs. */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => readInitialLocale());

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== LOCALE_STORAGE_KEY) return;
      setLocaleState(parseLocale(event.newValue) ?? resolveBrowserLocale());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeStoredLocale(next);
  }, []);

  const value = useMemo<LocaleContextValue>(() => ({ locale, setLocale }), [locale, setLocale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

/** Reads and updates the active Console/UI locale (uses only `useContext`, zero extra hook state). */
export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

/**
 * Keeps `<html lang="...">` synchronized with the active surface's language, and opts interactive
 * Console/Login surfaces out of browser auto-translation when `noTranslate` is set (leaving the
 * English landing/content pages browser-translatable).
 */
export function DocumentLang({ lang, noTranslate = false }: { lang: Locale; noTranslate?: boolean }) {
  useEffect(() => {
    const root = document.documentElement;
    root.lang = htmlLangOf(lang);
    if (noTranslate) {
      root.setAttribute('translate', 'no');
      root.classList.add('notranslate');
    } else {
      root.removeAttribute('translate');
      root.classList.remove('notranslate');
    }
    return () => {
      if (noTranslate) {
        root.removeAttribute('translate');
        root.classList.remove('notranslate');
      }
    };
  }, [lang, noTranslate]);
  return null;
}
