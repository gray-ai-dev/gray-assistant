import { CaretDown, Globe } from '../components/icons';
import { buttonClass } from './Button';
import { ChoiceMenu, ChoiceMenuRadioGroup, ChoiceMenuRadioItem } from './ChoiceMenu';

export type LanguageOption<T extends string = string> = {
  value: T;
  /** Endonym displayed inside the dropdown menu (e.g. `English`, `简体中文`, `日本語`). */
  nativeLabel: string;
  /** Compact label for the top-bar trigger; defaults to `nativeLabel`. */
  shortLabel?: string;
  /** BCP 47 tag for the option's `lang` attribute; defaults to `value`. */
  lang?: string;
};

export type LanguagePickerProps<T extends string = string> = {
  value: T;
  options: readonly LanguageOption<T>[];
  onValueChange: (next: T) => void;
  label?: string;
  align?: 'start' | 'center' | 'end';
};

/** Scalable top-bar language dropdown powered by ChoiceMenu (supports adding future languages cleanly). */
export function LanguagePicker<T extends string = string>({
  value,
  options,
  onValueChange,
  label = 'Language',
  align = 'end',
}: LanguagePickerProps<T>) {
  const active = options.find(opt => opt.value === value) ?? options[0];
  if (!active) return null;
  const triggerText = active.shortLabel ?? active.nativeLabel;

  return (
    <ChoiceMenu
      align={align}
      triggerClassName={buttonClass({ size: 'sm', variant: 'ghost' }, 'ui-lang-trigger')}
      triggerLabel={`${label}: ${active.nativeLabel}`}
      popupClassName="ui-lang-popup"
      trigger={
        <>
          <Globe size={15} aria-hidden="true" />
          <span className="ui-lang-trigger__label">{triggerText}</span>
          <CaretDown size={13} aria-hidden="true" />
        </>
      }
    >
      <ChoiceMenuRadioGroup value={active.value} onValueChange={next => onValueChange(next as T)}>
        {options.map(opt => (
          <ChoiceMenuRadioItem key={opt.value} value={opt.value} label={opt.nativeLabel}>
            <span lang={opt.lang ?? opt.value} className="select-option-label">
              {opt.nativeLabel}
            </span>
          </ChoiceMenuRadioItem>
        ))}
      </ChoiceMenuRadioGroup>
    </ChoiceMenu>
  );
}
