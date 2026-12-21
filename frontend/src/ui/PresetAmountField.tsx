import { forwardRef, useCallback, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { Field as BaseField } from '@cloudflare/kumo/primitives/field';
import { useLocale } from '../runtime/locale-context';
import { cx } from './cx';
import { MoneyInput, type MoneyInputProps } from './Field';
import {
  amountPresetSegmentValue,
  formatPresetAmount,
  resolveAmountPresetMode,
  resolveMoneyInputParts,
} from './money-meter';
import { SegmentedControl } from './Segmented';

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

export type PresetAmountFieldProps = Omit<MoneyInputProps, 'value' | 'onValueChange'> & {
  /** Visible field label (connects to the amount input via `aria-labelledby`, and focuses it on click). */
  label: ReactNode;
  /** Keeps the label for assistive technology only. */
  hideLabel?: boolean;
  /** Adds a muted "(optional)" (or custom label) after the label. */
  optional?: boolean | string;
  /** Muted text at the right of the label row. */
  aside?: ReactNode;
  /** Helper text under the amount input. */
  hint?: ReactNode;
  /** Error text under the amount input; also marks the input invalid. */
  error?: ReactNode;
  /** Preset whole-unit amounts shown in the segmented picker above the input (e.g. `[10, 25, 50, 100]`). */
  presets: readonly number[];
  /** Accessible name for the preset `SegmentedControl` (`role="group"`). */
  presetsLabel: string;
  /** Label for the trailing custom segment (e.g. `"Custom"`). */
  customLabel: ReactNode;
  /** Current text amount in the input. */
  value: string;
  /** Called when the user types in the amount input (and on preset selection unless `onPresetSelect` is provided). */
  onValueChange: (value: string) => void;
  /** Optional controlled custom-mode state; when omitted, owned internally so clicking Custom highlights Custom at once. */
  customSelected?: boolean;
  /** Called when a preset segment is chosen; overrides the default `onValueChange(formatPresetAmount(preset))`. */
  onPresetSelect?: (preset: number) => void;
  /** Called when the Custom segment is chosen. */
  onCustomSelect?: () => void;
};

/**
 * Labelled currency amount input paired with a Base UI `SegmentedControl` of quick-amount presets plus `Custom`.
 * Owns an explicit discriminated mode (`preset` vs `custom`) so clicking `Custom` immediately highlights `Custom`
 * and focuses/selects the input before the user types, while keeping `BaseField.Root` bound strictly to the single
 * `MoneyInput` control (no multi-control nesting inside a Field).
 */
export const PresetAmountField = forwardRef<HTMLInputElement, PresetAmountFieldProps>(function PresetAmountField({
  label,
  hideLabel,
  optional,
  aside,
  hint,
  error,
  presets,
  presetsLabel,
  customLabel,
  value,
  onValueChange,
  customSelected,
  onPresetSelect,
  onCustomSelect,
  disabled,
  className,
  symbol,
  currency = 'USD',
  suffix,
  ...inputProps
}, ref) {
  const { locale } = useLocale();
  const optionalText = typeof optional === 'string' ? optional : locale === 'zh' ? '（选填）' : '(optional)';
  const labelId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const setRef = useCallback((node: HTMLInputElement | null) => {
    inputRef.current = node;
    assignRef(ref, node);
  }, [ref]);

  const controlledCustom = customSelected !== undefined;
  const [internalCustom, setInternalCustom] = useState(false);
  const isCustom = controlledCustom ? customSelected : internalCustom;

  const mode = resolveAmountPresetMode(value, presets, isCustom);
  const activeSegment = amountPresetSegmentValue(mode);
  const { prefix: resolvedSymbol } = resolveMoneyInputParts({ symbol, currency, suffix });
  const presetPrefix = typeof resolvedSymbol === 'string' ? resolvedSymbol : '$';

  const handleSegmentChange = (next: string) => {
    if (next === 'custom') {
      if (!controlledCustom) setInternalCustom(true);
      onCustomSelect?.();
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    const preset = Number(next);
    if (!Number.isSafeInteger(preset)) return;
    if (!controlledCustom) setInternalCustom(false);
    if (onPresetSelect) onPresetSelect(preset);
    else onValueChange(formatPresetAmount(preset));
  };

  return (
    <div className={cx('ui-field', 'ui-preset-amount', className)}>
      <div className={hideLabel ? undefined : 'ui-field__label-row'}>
        <div
          id={labelId}
          className={hideLabel ? 'ui-sr-only' : 'ui-field__label'}
          onClick={() => { if (!disabled) inputRef.current?.focus(); }}
        >
          {label}{optional && <>{' '}<span className="ui-field__optional">{optionalText}</span></>}
        </div>
        {aside != null && !hideLabel && <span className="ui-field__aside">{aside}</span>}
      </div>
      <div className="ui-preset-amount__group">
        {presets.length > 0 && (
          <SegmentedControl
            aria-label={presetsLabel}
            size="sm"
            disabled={disabled}
            value={activeSegment}
            onValueChange={handleSegmentChange}
            options={[
              ...presets.map(preset => ({ value: String(preset), label: `${presetPrefix}${preset}` })),
              { value: 'custom', label: customLabel },
            ]}
          />
        )}
        <BaseField.Root className="ui-field" disabled={disabled} invalid={error ? true : undefined}>
          <MoneyInput
            ref={setRef}
            aria-labelledby={labelId}
            symbol={symbol}
            currency={currency}
            suffix={suffix}
            value={value}
            disabled={disabled}
            onValueChange={onValueChange}
            {...inputProps}
          />
          {hint && <BaseField.Description className="ui-field__hint">{hint}</BaseField.Description>}
          {error && <BaseField.Error match className="ui-field__error" role="alert">{error}</BaseField.Error>}
        </BaseField.Root>
      </div>
    </div>
  );
});
