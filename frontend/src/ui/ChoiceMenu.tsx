import type { ReactNode } from 'react';
import { Menu as BaseMenu } from '@cloudflare/kumo/primitives/menu';
import { Check } from '../components/icons';
import { cx } from './cx';
import { usePopupPositionMethod } from './popup';
import './menu.css';
import './select-field.css';

/**
 * A menu opened from a custom trigger (e.g. the header's workspace switcher) that holds a radio choice group and
 * optional link and button actions. Base UI Menu (through Kumo) owns opening, focus, arrow keys, typeahead, Escape and ARIA
 * roles; `usePopupPositionMethod()` keeps the popup on its trigger whether it sits in the page or a `FixedLayer`.
 */
export function ChoiceMenu({
  trigger,
  triggerLabel,
  triggerClassName,
  busy,
  align = 'end',
  modal = false,
  popupClassName,
  children,
}: {
  trigger: ReactNode;
  triggerLabel: string;
  triggerClassName?: string;
  busy?: boolean;
  align?: 'start' | 'center' | 'end';
  modal?: boolean;
  popupClassName?: string;
  children: ReactNode;
}) {
  const positionMethod = usePopupPositionMethod();
  return <BaseMenu.Root modal={modal}>
    <BaseMenu.Trigger className={triggerClassName} aria-label={triggerLabel} aria-busy={busy || undefined}>
      {trigger}
    </BaseMenu.Trigger>
    <BaseMenu.Portal>
      <BaseMenu.Positioner className="select-positioner" positionMethod={positionMethod} sideOffset={4} align={align} collisionPadding={8}>
        <BaseMenu.Popup className={cx('select-popup', popupClassName)}>{children}</BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  </BaseMenu.Root>;
}

/** A titled, scrollable group of items inside a `ChoiceMenu`. */
export function ChoiceMenuGroup({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <BaseMenu.Group className="select-list">
    <BaseMenu.GroupLabel className="select-group-label">{label}</BaseMenu.GroupLabel>
    {children}
  </BaseMenu.Group>;
}

/** A single-choice radio group inside a `ChoiceMenu`. */
export function ChoiceMenuRadioGroup({ value, onValueChange, children }: { value: string; onValueChange(value: string): void; children: ReactNode }) {
  return <BaseMenu.RadioGroup value={value} onValueChange={next => onValueChange(String(next))}>{children}</BaseMenu.RadioGroup>;
}

/** One selectable radio option inside a `ChoiceMenuRadioGroup`, with a check indicator when selected. */
export function ChoiceMenuRadioItem({ value, label, disabled, className, children }: { value: string; label?: string; disabled?: boolean; className?: string; children: ReactNode }) {
  return <BaseMenu.RadioItem value={value} label={label} disabled={disabled} closeOnClick className={cx('select-option', className)}>
    {children}
    <BaseMenu.RadioItemIndicator className="select-check"><Check size={14} aria-hidden="true" /></BaseMenu.RadioItemIndicator>
  </BaseMenu.RadioItem>;
}

/** A link action inside a `ChoiceMenu`. */
export function ChoiceMenuLinkItem({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return <BaseMenu.LinkItem href={href} closeOnClick className={cx('select-option', className)}>{children}</BaseMenu.LinkItem>;
}

/** A button action inside a `ChoiceMenu` (one that opens a dialog, say); the menu closes when it is chosen. */
export function ChoiceMenuItem({ onClick, disabled, className, children }: { onClick(): void; disabled?: boolean; className?: string; children: ReactNode }) {
  return <BaseMenu.Item onClick={onClick} disabled={disabled} closeOnClick className={cx('select-option', className)}>{children}</BaseMenu.Item>;
}

/** A horizontal divider between sections of a `ChoiceMenu`. */
export function ChoiceMenuSeparator({ className }: { className?: string }) {
  return <BaseMenu.Separator className={cx('ui-menu__separator', className)} />;
}
