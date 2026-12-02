import { createContext, useContext, useId, type ReactNode } from 'react';
import { RadioGroup as BaseRadioGroup } from '@cloudflare/kumo/primitives/radio-group';
import { Radio as BaseRadio } from '@cloudflare/kumo/primitives/radio';
import { cx } from './cx';

type RadioVariant = 'default' | 'row';

const RadioGroupVariant = /* @__PURE__ */ createContext<RadioVariant>('default');

export type RadioGroupProps = {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  /** `row` renders every child `Radio` as a full-width selectable list row. */
  variant?: RadioVariant;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
  children: ReactNode;
};

/** A mutually exclusive group of `Radio` options. Base UI owns roving focus, arrow keys and form submission. */
export function RadioGroup({ variant = 'default', onValueChange, className, children, ...rest }: RadioGroupProps) {
  return <RadioGroupVariant.Provider value={variant}>
    <BaseRadioGroup
      className={cx('ui-radio-group', variant === 'row' && 'ui-radio-group--row', className)}
      onValueChange={next => { if (typeof next === 'string') onValueChange?.(next); }}
      {...rest}
    >
      {children}
    </BaseRadioGroup>
  </RadioGroupVariant.Provider>;
}

export type RadioProps = {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
  variant?: RadioVariant;
  className?: string;
};

/** One option inside a `RadioGroup`. Supports inline (`default`) and full-width selectable list (`row`) styling. */
export function Radio({ value, label, description, disabled, id, variant, className }: RadioProps) {
  const inherited = useContext(RadioGroupVariant);
  const resolvedVariant = variant ?? inherited;
  const descriptionId = useId();
  return <label className={cx('ui-choice ui-choice--radio', resolvedVariant === 'row' && 'ui-choice--row', className)}>
    <BaseRadio.Root className="ui-radio" value={value} disabled={disabled} id={id} aria-describedby={description != null ? descriptionId : undefined}>
      <BaseRadio.Indicator className="ui-radio__dot" />
    </BaseRadio.Root>
    <span className="ui-choice__content">
      <span className="ui-choice__text">{label}</span>
      {description != null && <span id={descriptionId} className="ui-choice__description">{description}</span>}
    </span>
  </label>;
}
