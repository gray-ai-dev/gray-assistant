import { createContext, forwardRef, useCallback, useContext, useEffect, useRef, useState, type ChangeEvent, type InputHTMLAttributes, type MouseEvent, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react';
import { Field as BaseField } from '@cloudflare/kumo/primitives/field';
import { Input as BaseInput } from '@cloudflare/kumo/primitives/input';
import { NumberField as BaseNumberField } from '@cloudflare/kumo/primitives/number-field';
import { MagnifyingGlass, X } from '../components/icons';
import { useLocale } from '../runtime/locale-context';
import { cx } from './cx';
import { resolveMoneyInputParts } from './money-meter';
import { compactsCleanly } from './number';

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

export type FieldProps = {
  label: ReactNode;
  /** Keeps the label for assistive technology only. */
  hideLabel?: boolean;
  /** Adds a muted "(optional)" (or custom label) after the label. */
  optional?: boolean | string;
  /** Muted text at the right of the label row, e.g. a counter or unit. */
  aside?: ReactNode;
  /** Helper text under the control. */
  hint?: ReactNode;
  /** Error text under the control; also marks the control invalid. */
  error?: ReactNode;
  disabled?: boolean;
  className?: string;
  /** Exactly one control: TextInput, TextArea, NumberInput, SearchInput, SelectField, Picker, Slider… */
  children: ReactNode;
};

const InsideField = createContext(false);
/** Whether a control sits inside a `Field`. One that does not wraps itself in a Base UI field of its own, so it still
 *  follows a disabled `Fieldset`. */
export const useInsideField = () => useContext(InsideField);

/** Label, control, hint and error in one column. Base UI Field (through Kumo) names and describes the control inside
 *  it, marks it invalid and disables it; every `ui` control picks that up without wiring at the call site. The label
 *  is not a native `label`: clicking it focuses the control, and never opens a select's menu. */
export function Field({ label, hideLabel, optional, aside, hint, error, disabled, className, children }: FieldProps) {
  const { locale } = useLocale();
  const optionalText = typeof optional === 'string' ? optional : locale === 'zh' ? '（选填）' : '(optional)';
  return <InsideField.Provider value>
    <BaseField.Root className={cx('ui-field', className)} disabled={disabled} invalid={error ? true : undefined}>
      <div className={hideLabel ? undefined : 'ui-field__label-row'}>
        <BaseField.Label nativeLabel={false} render={<div />} className={hideLabel ? 'ui-sr-only' : 'ui-field__label'}>
          {label}{optional && <>{' '}<span className="ui-field__optional">{optionalText}</span></>}
        </BaseField.Label>
        {aside != null && !hideLabel && <span className="ui-field__aside">{aside}</span>}
      </div>
      {children}
      {hint && <BaseField.Description className="ui-field__hint">{hint}</BaseField.Description>}
      {error && <BaseField.Error match className="ui-field__error" role="alert">{error}</BaseField.Error>}
    </BaseField.Root>
  </InsideField.Provider>;
}

export type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  /** `display` takes the surrounding type (a heading-sized search line); `blank` is a filled gap inside display
   *  type, one line tall, for a sentence whose missing word is the input. */
  size?: 'sm' | 'md' | 'display' | 'blank';
  /** Monospace text for identifiers, keys and addresses. */
  mono?: boolean;
};

/** Single-line text input (Base UI Input). Use inside `Field`, or give it an `aria-label`. A `mono`, `url` or `email`
 *  input is `translate="no"`, so the browser's page translation leaves its placeholder (a model ID, an address) as
 *  written; pass `translate="no"` for another input whose placeholder is a name or an ID. */
export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput({ size = 'md', mono, className, type = 'text', defaultValue, translate, ...rest }, ref) {
  // An identifier or an address, and its placeholder, stay as written under the browser's page translation.
  const keep = translate ?? (mono || type === 'url' || type === 'email' ? 'no' : undefined);
  return <BaseInput ref={ref} type={type} className={cx('ui-input', size !== 'md' && `ui-input--${size}`, mono && 'ui-input--mono', className)}
    defaultValue={defaultValue as string | number | string[] | undefined} translate={keep} {...rest} />;
});

const compactExact: Intl.NumberFormatOptions = { notation: 'compact', maximumSignificantDigits: 21 };
const grouped: Intl.NumberFormatOptions = { maximumFractionDigits: 20 };
const LOCALE = 'en-US';

export type NumberInputProps = {
  /** The number as form state holds it: text, '' when empty. */
  value: string | number;
  /** The new number as text, '' when the field is emptied. */
  onValueChange?: (value: string) => void;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  size?: 'sm' | 'md';
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  name?: string;
  id?: string;
  className?: string;
  autoFocus?: boolean;
  'aria-label'?: string;
  'aria-describedby'?: string;
};

/**
 * A number (Base UI NumberField): digits only, arrow keys step by `step`, tabular figures. At rest it reads as
 * `formatCount` writes it: a large round number short ("1M", "2.5K", "1T"), any other with thousands separators
 * ("32,768"). While it has focus it is always the complete number, because compact text cannot be parsed back. A value outside `min`–`max` stays as
 * typed, so the page's own validation can name the range.
 */
export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput({ value, onValueChange, min, max, step, size = 'md', required, disabled, placeholder, name, id, className, autoFocus, ...aria }, ref) {
  const [focused, setFocused] = useState(false);
  const number = value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);
  const bound = (limit: number | string | undefined) => limit === undefined || limit === '' ? undefined : Number(limit);
  return <BaseNumberField.Root value={number} onValueChange={next => onValueChange?.(next === null ? '' : String(next))} min={bound(min)} max={bound(max)} step={bound(step) ?? 1}
    allowOutOfRange locale={LOCALE} format={!focused && number !== null && compactsCleanly(number) ? compactExact : grouped} required={required} disabled={disabled} name={name} id={id}>
    <BaseNumberField.Input ref={ref} className={cx('ui-input ui-input--number', size === 'sm' && 'ui-input--sm', className)} placeholder={placeholder} autoFocus={autoFocus}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} {...aria} />
  </BaseNumberField.Root>;
});

export type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'type'> & {
  /** Compact (32px) or default (40px) control height; 44px on phones. */
  size?: 'sm' | 'md';
  /** Leading currency symbol; derived from `currency` when omitted (defaults to `$`). Pass `null` or `""` to omit. */
  symbol?: ReactNode;
  /** Trailing currency code (e.g. `USD`, `EUR`, `USDM`). Pass `null` or `""` to omit the suffix. */
  currency?: string | null;
  /** Optional trailing unit or rate label (e.g. `"/ 1M"`, `"/ call"`); overrides `currency` as the displayed suffix while preserving `currency` for symbol derivation. Pass `null` or `""` to omit. */
  suffix?: ReactNode;
  /** Explicit invalid state; inside a `Field` with `error`, invalid styling applies automatically. */
  invalid?: boolean;
  /** Convenience change callback receiving the raw text value alongside `onChange`. */
  onValueChange?: (value: string) => void;
};

/**
 * Currency amount input with a leading symbol prefix, tabular monospace digits, optional currency/unit suffix, and full
 * `Field` validation/disabled integration. Matches `--control-height` so it aligns beside `SelectField` and `Button`.
 */
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput({
  size = 'md',
  symbol,
  currency = 'USD',
  suffix,
  invalid,
  disabled,
  readOnly,
  className,
  inputMode = 'decimal',
  autoComplete = 'off',
  defaultValue,
  onChange,
  onValueChange,
  ...rest
}, ref) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const setRef = useCallback((node: HTMLInputElement | null) => {
    inputRef.current = node;
    assignRef(ref, node);
  }, [ref]);
  const { prefix: resolvedSymbol, suffix: resolvedSuffix } = resolveMoneyInputParts({ symbol, currency, suffix });
  const handleShellMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (disabled || inputRef.current?.disabled || event.target === inputRef.current) return;
    event.preventDefault();
    inputRef.current?.focus();
  };
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onChange?.(event);
    onValueChange?.(event.target.value);
  };
  return (
    <div
      className={cx(
        'ui-money',
        size === 'sm' && 'ui-money--sm',
        invalid && 'ui-money--invalid',
        disabled && 'ui-money--disabled',
        readOnly && 'ui-money--readonly',
        className,
      )}
      onMouseDown={handleShellMouseDown}
    >
      {resolvedSymbol != null && (
        <span className="ui-money__prefix" aria-hidden="true">{resolvedSymbol}</span>
      )}
      <BaseInput
        ref={setRef}
        type="text"
        inputMode={inputMode}
        autoComplete={autoComplete}
        translate="no"
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={invalid ? true : rest['aria-invalid']}
        className="ui-input ui-input--mono ui-input--number ui-money__input"
        defaultValue={defaultValue as string | number | string[] | undefined}
        onChange={handleChange}
        {...rest}
      />
      {resolvedSuffix != null && (
        <span className="ui-money__suffix" aria-hidden="true">{resolvedSuffix}</span>
      )}
    </div>
  );
});

/** A keyboard shortcut as keys on caps, e.g. `['⌘', 'K']`. Hidden from assistive technology: the control it
 *  triggers names the shortcut with `aria-keyshortcuts`. */
export function Keycap({ keys, className }: { keys: string | readonly string[]; className?: string }) {
  const list = typeof keys === 'string' ? [keys] : keys;
  return <span className={cx('ui-keycaps', className)} aria-hidden="true">
    {list.map((key, index) => <kbd key={`${key}-${index}`} className="ui-keycap">{key}</kbd>)}
  </span>;
}

export type SearchInputProps = TextInputProps & {
  /** Optional keyboard shortcut badge shown at the trailing edge while empty (e.g. `['⌘', 'K']` or `'/'`). */
  shortcut?: string | readonly string[];
  /** Focus this field on `⌘K`/`Ctrl+K` (`true` or `'mod+k'`) or `'/'` when focus is outside editable fields. */
  hotkey?: boolean | 'mod+k' | '/';
  /** Show a clear button while the field has text (defaults to `true` on standard inputs). */
  clearable?: boolean;
  /** Convenience change callback receiving the updated query text. */
  onValueChange?: (value: string) => void;
  /** Called when the clear button is clicked. */
  onClear?: () => void;
  /** Accessible name for the clear button (by default "Clear search" in the page's language). */
  clearLabel?: string;
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/** Text input with a leading search icon, optional shortcut badge, clear button and merged ref forwarding. */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput({
  className,
  size = 'md',
  shortcut,
  hotkey,
  clearable = true,
  onValueChange,
  onClear,
  clearLabel,
  value,
  defaultValue,
  onChange,
  disabled,
  readOnly,
  ...rest
}, ref) {
  const { locale } = useLocale();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const setRef = useCallback((node: HTMLInputElement | null) => {
    inputRef.current = node;
    assignRef(ref, node);
  }, [ref]);
  const controlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState(() => (defaultValue == null ? '' : String(defaultValue)));
  const text = controlled ? (value == null ? '' : String(value)) : uncontrolledValue;

  useEffect(() => {
    if (!hotkey || disabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (hotkey === '/') {
        if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditableTarget(event.target)) {
          event.preventDefault();
          inputRef.current?.focus();
        }
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hotkey, disabled]);

  const isInlineDisplay = size === 'display' || size === 'blank';
  const keys = !isInlineDisplay && shortcut ? (Array.isArray(shortcut) ? shortcut : [shortcut]).filter(Boolean) : [];
  const showClear = !isInlineDisplay && clearable && !disabled && !readOnly && text.length > 0;
  const showKeys = !showClear && keys.length > 0;
  const trailingMode = showClear ? 'clear' : showKeys ? (keys.length > 1 ? 'keys-wide' : 'keys') : null;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!controlled) setUncontrolledValue(event.target.value);
    onChange?.(event);
    onValueChange?.(event.target.value);
  };

  const handleClear = () => {
    if (!controlled) setUncontrolledValue('');
    onClear?.();
    onValueChange?.('');
    const el = inputRef.current;
    if (el) {
      if (!onClear && !onValueChange && onChange) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(el, '');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (!controlled) {
        el.value = '';
      }
      el.focus();
    }
  };

  return (
    <span className={cx(
      'ui-input-group',
      size === 'display' && 'ui-input-group--display',
      size === 'sm' && 'ui-input-group--sm',
      disabled && 'ui-input-group--disabled',
      trailingMode && `ui-input-group--${trailingMode}`,
      className,
    )}>
      <MagnifyingGlass className="ui-input-group__icon" size={16} aria-hidden="true" />
      <TextInput
        ref={setRef}
        type="search"
        size={size}
        value={controlled ? value : undefined}
        defaultValue={controlled ? undefined : defaultValue}
        disabled={disabled}
        readOnly={readOnly}
        onChange={handleChange}
        className="ui-search-input"
        {...rest}
      />
      {showClear && (
        <span className="ui-input-group__trailing">
          <button type="button" className="ui-input-group__clear" aria-label={clearLabel ?? (locale === 'zh' ? '清除搜索' : 'Clear search')} onClick={handleClear}>
            <X size={14} aria-hidden="true" />
          </button>
        </span>
      )}
      {showKeys && (
        <Keycap keys={keys} className="ui-input-group__trailing ui-input-group__keys" />
      )}
    </span>
  );
});

export type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  /** Larger type and padding for the main prompt or document editor. */
  size?: 'md' | 'lg';
  mono?: boolean;
};

/** Multi-line text: a native textarea that Base UI's field control names, describes and marks invalid. */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea({ size = 'md', mono, className, ...rest }, ref) {
  return <BaseField.Control render={<textarea ref={ref} className={cx('ui-textarea', size === 'lg' && 'ui-textarea--lg', mono && 'ui-textarea--mono', className)} {...rest} />} />;
});
