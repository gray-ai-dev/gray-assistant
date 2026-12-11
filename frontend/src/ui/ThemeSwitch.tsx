import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Monitor, Moon, Sun } from '../components/icons';
import { ChoiceMenu, ChoiceMenuRadioGroup, ChoiceMenuRadioItem } from './ChoiceMenu';
import { cx } from './cx';
import {
  nextThemePreference,
  parseThemePreference,
  resolveTheme,
  THEME_OPTIONS,
  type ResolvedTheme,
  type ThemePreference,
} from './shell-logic';
import { Tooltip } from './Tooltip';
import './shell.css';

export type { ResolvedTheme, ThemePreference };

function readStoredTheme(storageKey: string): ThemePreference {
  try {
    return parseThemePreference(window.localStorage.getItem(storageKey));
  } catch {
    return 'system';
  }
}

function readSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Manages the console's `light | system | dark` preference in `localStorage` (`gray-theme`),
 * resolves `system` against `prefers-color-scheme`, keeps `document.documentElement.dataset.theme`
 * and `<meta name="theme-color">` synchronized, and follows cross-tab changes.
 */
export function useThemePreference(storageKey = 'gray-theme'): {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  dark: boolean;
  setPreference: (next: ThemePreference) => void;
  toggleResolved: () => void;
} {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => readStoredTheme(storageKey));
  const [systemDark, setSystemDark] = useState<boolean>(readSystemDark);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    setSystemDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) setPreferenceState(parseThemePreference(event.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey]);

  const resolved = resolveTheme(preference, systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    try {
      window.localStorage.setItem(storageKey, preference);
    } catch {
      // Storage blocked: still apply theme to the document.
    }
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  }, [preference, resolved, storageKey]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
  }, []);

  const toggleResolved = useCallback(() => {
    setPreferenceState(current => (resolveTheme(current, readSystemDark()) === 'dark' ? 'light' : 'dark'));
  }, []);

  return { preference, resolved, dark: resolved === 'dark', setPreference, toggleResolved };
}

const OPTION_META: Readonly<Record<ThemePreference, { label: string; Icon: typeof Sun }>> = {
  light: { label: 'Light', Icon: Sun },
  system: { label: 'System', Icon: Monitor },
  dark: { label: 'Dark', Icon: Moon },
};

export type ThemeSwitchProps = {
  value: ThemePreference;
  onValueChange: (next: ThemePreference) => void;
  options?: readonly ThemePreference[];
  /** For the collapsed 64px icon rail: one button showing the theme in use, which opens the three as a menu, so the
   *  rail's footer stays two buttons tall and its links fit a 768px window. */
  compact?: boolean;
  label?: string;
  className?: string;
};

/**
 * Accessible Light / System / Dark theme control implementing the full WAI-ARIA
 * `radiogroup` keyboard contract: roving `tabIndex`, Left/Right/Up/Down/Home/End
 * navigation, immediate selection with focus transfer, and WCAG >= 3:1 focus rings.
 */
export function ThemeSwitch({
  value,
  onValueChange,
  options = THEME_OPTIONS,
  compact = false,
  label = 'Theme',
  className,
}: ThemeSwitchProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeOption = options.includes(value) ? value : options[0] ?? 'light';

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: ThemePreference) => {
    const next = nextThemePreference(current, event.key, options);
    if (!next) return;
    event.preventDefault();
    onValueChange(next);
    const nextIndex = options.indexOf(next);
    if (nextIndex >= 0) refs.current[nextIndex]?.focus();
  };

  if (compact) {
    const { label: currentLabel, Icon: CurrentIcon } = OPTION_META[activeOption];
    return (
      <div className={cx('ui-theme-switch', 'ui-theme-switch--compact', className)}>
        <ChoiceMenu
          trigger={<CurrentIcon size={14} aria-hidden="true" />}
          triggerLabel={`${label}: ${currentLabel}`}
          triggerClassName="ui-theme-switch__option"
          align="start"
        >
          <ChoiceMenuRadioGroup value={activeOption} onValueChange={next => onValueChange(next as ThemePreference)}>
            {options.map(option => {
              const { label: optionLabel, Icon } = OPTION_META[option];
              return <ChoiceMenuRadioItem key={option} value={option} label={optionLabel}>
                <span className="ui-theme-switch__choice"><Icon size={14} aria-hidden="true" />{optionLabel}</span>
              </ChoiceMenuRadioItem>;
            })}
          </ChoiceMenuRadioGroup>
        </ChoiceMenu>
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx('ui-theme-switch', className)}
    >
      {options.map((option, index) => {
        const selected = option === activeOption;
        const { label: optionLabel, Icon } = OPTION_META[option];
        return (
          <Tooltip key={option} content={optionLabel} side="top">
            <button
              ref={node => { refs.current[index] = node; }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={optionLabel}
              tabIndex={selected ? 0 : -1}
              className={cx('ui-theme-switch__option', selected && 'ui-theme-switch__option--active')}
              onClick={() => onValueChange(option)}
              onKeyDown={event => handleKeyDown(event, option)}
            >
              <Icon size={14} aria-hidden="true" />
              <span className="ui-theme-switch__label">{optionLabel}</span>
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
