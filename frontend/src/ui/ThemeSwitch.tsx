import { useCallback, useEffect, useState } from 'react';
import { RadioGroup } from '@cloudflare/kumo/primitives/radio-group';
import { Radio } from '@cloudflare/kumo/primitives/radio';
import { Monitor, Moon, Sun } from '../components/icons';
import { ChoiceMenu, ChoiceMenuRadioGroup, ChoiceMenuRadioItem } from './ChoiceMenu';
import { cx } from './cx';
import {
  parseThemePreference,
  resolveTheme,
  THEME_OPTIONS,
  type ResolvedTheme,
  type ThemePreference,
} from './shell-logic';
import { Tooltip } from './Tooltip';
import { setThemeColor } from '../runtime/theme-color';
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
    if (bg) setThemeColor(bg);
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
  optionLabels?: Partial<Record<ThemePreference, string>>;
  className?: string;
};

/**
 * The Light / System / Dark choice: a Base UI RadioGroup (through Kumo), which owns the checked state, the one tab stop
 * on the chosen theme and the arrow keys (each moves to a theme and chooses it). Base UI leaves Home and End off for a
 * radio group; here they choose the first and the last theme, as the switch did before.
 * Each theme is an icon and a word, with its name as a tooltip where the word is cut off.
 */
export function ThemeSwitch({
  value,
  onValueChange,
  options = THEME_OPTIONS,
  compact = false,
  label = 'Theme',
  optionLabels,
  className,
}: ThemeSwitchProps) {
  const activeOption = options.includes(value) ? value : options[0] ?? 'light';
  const labelOf = (option: ThemePreference) => optionLabels?.[option] ?? OPTION_META[option].label;

  if (compact) {
    const currentLabel = labelOf(activeOption);
    const { Icon: CurrentIcon } = OPTION_META[activeOption];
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
              const optionLabel = labelOf(option);
              const { Icon } = OPTION_META[option];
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
    <RadioGroup
      aria-label={label}
      className={cx('ui-theme-switch', className)}
      value={activeOption}
      onValueChange={next => { if (options.includes(next as ThemePreference)) onValueChange(next as ThemePreference); }}
      onKeyDown={event => {
        if (event.key !== 'Home' && event.key !== 'End') return;
        const radios = event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]');
        const index = event.key === 'Home' ? 0 : options.length - 1;
        if (!options[index]) return;
        event.preventDefault();
        onValueChange(options[index]);
        radios[index]?.focus();
      }}
    >
      {options.map(option => {
        const optionLabel = labelOf(option);
        const { Icon } = OPTION_META[option];
        return (
          <Tooltip key={option} content={optionLabel} side="top">
            <Radio.Root
              value={option}
              aria-label={optionLabel}
              className={cx('ui-theme-switch__option', option === activeOption && 'ui-theme-switch__option--active')}
            >
              <Icon size={14} aria-hidden="true" />
              <span className="ui-theme-switch__label">{optionLabel}</span>
            </Radio.Root>
          </Tooltip>
        );
      })}
    </RadioGroup>
  );
}
