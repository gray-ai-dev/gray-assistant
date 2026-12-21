import { Button, Calendar, CalendarCell, CalendarGrid, DateInput, DatePicker, DateSegment, Dialog, FieldError, Group, Heading, I18nProvider, Label, Popover, Text } from 'react-aria-components';
import type { ZonedDateTime } from '@internationalized/date';
import { CalendarBlank, CaretLeft, CaretRight } from '../components/icons';
import { useLocale } from '../runtime/locale-context';
import { cx } from './cx';
import './date-time-zone.css';
import { fromZoned, placeholderZoned, toZoned } from './date-value';
import type { DateTimeFieldProps } from './DateTimeField';
import { browserHourCycle, consoleLocale } from './time';

/**
 * The React Aria parts of `DateTimeField`, loaded with the first date field a page shows. It reads and writes in the
 * reader's zone, in the active console language and the reader's own clock (17:00 or 5:00 PM), and names the zone
 * after the time (GMT+7) unless `showTimeZone` is false.
 */
export default function DateTimePicker({ label, hideLabel, optional, hint, error, value, onValueChange, min, max, required, disabled, granularity = 'minute', showTimeZone = true, className }: DateTimeFieldProps) {
  const { locale } = useLocale();
  const zh = locale === 'zh';
  const optionalText = typeof optional === 'string' ? optional : zh ? '（选填）' : '(optional)';
  const cycle = browserHourCycle();
  return <I18nProvider locale={consoleLocale(locale)}><DatePicker className={cx('ui-field ui-date-field', className)} value={toZoned(value)} placeholderValue={placeholderZoned()} onChange={next => onValueChange(fromZoned(next as ZonedDateTime | null))}
    minValue={toZoned(min) ?? undefined} maxValue={toZoned(max) ?? undefined} granularity={granularity} isRequired={required} isDisabled={disabled} isInvalid={error ? true : undefined}
    hourCycle={cycle === 'h23' || cycle === 'h24' ? 24 : 12} shouldForceLeadingZeros hideTimeZone={!showTimeZone}>
    <div className={hideLabel ? undefined : 'ui-field__label-row'}>
      <Label className={hideLabel ? 'ui-sr-only' : 'ui-field__label'}>{label}{optional && <>{' '}<span className="ui-field__optional">{optionalText}</span></>}</Label>
    </div>
    <Group className="ui-date-field__group">
      <DateInput className="ui-date-field__input">{segment => <DateSegment segment={segment} className="ui-date-field__segment" />}</DateInput>
      <Button className="ui-date-field__button" aria-label={zh ? '选择日期' : 'Choose a date'}><CalendarBlank size={16} aria-hidden="true" /></Button>
    </Group>
    {hint && <Text slot="description" elementType="p" className="ui-field__hint">{hint}</Text>}
    {error && <FieldError className="ui-field__error">{error}</FieldError>}
    <Popover className="ui-date-popover" offset={4} placement="bottom start">
      <Dialog className="ui-date-dialog">
        <Calendar className="ui-calendar">
          <header className="ui-calendar__header">
            <Button slot="previous" className="ui-calendar__nav" aria-label={zh ? '上个月' : 'Previous month'}><CaretLeft size={16} aria-hidden="true" /></Button>
            <Heading className="ui-calendar__heading" />
            <Button slot="next" className="ui-calendar__nav" aria-label={zh ? '下个月' : 'Next month'}><CaretRight size={16} aria-hidden="true" /></Button>
          </header>
          <CalendarGrid className="ui-calendar__grid">{date => <CalendarCell date={date} className="ui-calendar__cell" />}</CalendarGrid>
        </Calendar>
      </Dialog>
    </Popover>
  </DatePicker></I18nProvider>;
}
