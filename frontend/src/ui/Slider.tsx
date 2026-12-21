import { Slider as BaseSlider } from '@cloudflare/kumo/primitives/slider';
import { cx } from './cx';
import './slider.css';

/**
 * A number picked from a short range where the position matters more than the digits, e.g. a temperature from 0 to 2.
 * Base UI Slider (through Kumo) owns dragging, the arrow, Page and Home/End keys and the range input assistive
 * technology reads; the current value is written beside the track. Like `NumberInput` it speaks text: `value` and
 * `onValueChange` carry the number as form state holds it. Inside a `Field` the field's label names it.
 */
export function Slider({ value, onValueChange, onValueCommitted, min = 0, max = 100, step = 1, disabled, format, valueText, bare = false, fill = true, className, ...aria }: {
  value: string | number;
  onValueChange(value: string): void;
  /** The value the reader let go on: the thumb released, the track pressed, or a key pressed. */
  onValueCommitted?(value: string): void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  /** How the value beside the track is written, e.g. `{ minimumFractionDigits: 1 }`. */
  format?: Intl.NumberFormatOptions;
  /** The value in words where its number does not say it, e.g. "No limit" at the end of a cap's track: written beside the track and read out. */
  valueText?(value: number): string;
  /** No value beside the track: the page writes it elsewhere, e.g. under the slider's label. */
  bare?: boolean;
  /** The track filled up to the thumb; false where the thumb's place alone says it, e.g. a limit whose "no limit" is the track's far end. */
  fill?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  const number = Number(value);
  return <BaseSlider.Root className={cx('ui-slider', className)} value={value !== '' && Number.isFinite(number) ? number : min} onValueChange={next => onValueChange(String(next))}
    onValueCommitted={onValueCommitted && (next => onValueCommitted(String(next)))}
    min={min} max={max} step={step} disabled={disabled} format={format} locale="en-US">
    <BaseSlider.Control className="ui-slider__control" data-base-ui-swipe-ignore="">
      <BaseSlider.Track className="ui-slider__track">
        {fill && <BaseSlider.Indicator className="ui-slider__fill" />}
        <BaseSlider.Thumb className="ui-slider__thumb" aria-label={aria['aria-label']} getAriaValueText={valueText && ((_text, n) => valueText(n))} />
      </BaseSlider.Track>
    </BaseSlider.Control>
    {!bare && <BaseSlider.Value className="ui-slider__value">{valueText && ((_texts, values) => valueText(values[0] ?? min))}</BaseSlider.Value>}
  </BaseSlider.Root>;
}
