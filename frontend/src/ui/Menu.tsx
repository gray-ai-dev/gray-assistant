import type { ReactNode } from 'react';
import { Menu as BaseMenu } from '@cloudflare/kumo/primitives/menu';
import { CaretDown, Check, DotsThree } from '../components/icons';
import { buttonClass, type ButtonSize } from './Button';
import { cx } from './cx';
import { usePopupPositionMethod } from './popup';
import { Tooltip } from './Tooltip';
import './menu.css';

/** The button a `Menu` opens from: an icon (`label` names it and is its tooltip), words (`trigger`), or a custom
 *  styled button body (`customTrigger` + `label`). */
type MenuTrigger =
  | { label: string; icon?: ReactNode; trigger?: undefined; customTrigger?: undefined }
  | { trigger: ReactNode; label?: undefined; icon?: undefined; customTrigger?: undefined }
  | { label: string; customTrigger: ReactNode; icon?: undefined; trigger?: undefined };

/** A menu of actions behind one icon button, e.g. the actions of a table row.
 *  `label` names the trigger ("Actions for Staging worker"). Base UI Menu (through
 *  Kumo) owns opening, focus, arrow keys, typeahead, Escape and the ARIA roles.
 *  `trigger` opens it from a secondary button of words with a chevron instead, e.g.
 *  a filter that says what it holds ("5 of 8 providers"); its words are its name. */
export function Menu({ label, icon, trigger, customTrigger, tooltip, size = 'sm', align = 'end', children, className }: MenuTrigger & {
  /** Optional tooltip for a `customTrigger` (e.g. a collapsed icon-rail account button). */
  tooltip?: string;
  size?: ButtonSize;
  align?: 'start' | 'center' | 'end';
  /** `MenuItem`, `MenuCheckboxItem` and `MenuSeparator` children. */
  children: ReactNode;
  className?: string;
}) {
  const positionMethod = usePopupPositionMethod();
  const customButton = customTrigger != null ? (
    <BaseMenu.Trigger className={className} aria-label={label}>
      {customTrigger}
    </BaseMenu.Trigger>
  ) : null;
  return <BaseMenu.Root>
    {customButton != null
      ? (tooltip ? <Tooltip content={tooltip} side="right">{customButton}</Tooltip> : customButton)
      : trigger != null
        ? <BaseMenu.Trigger className={buttonClass({ variant: 'secondary', size }, className)}>{trigger}<CaretDown size={16} aria-hidden="true" /></BaseMenu.Trigger>
        : <Tooltip content={label}>
          <BaseMenu.Trigger className={buttonClass({ variant: 'ghost', size, iconOnly: true }, className)} aria-label={label}>
            {icon ?? <DotsThree size={16} aria-hidden="true" />}
          </BaseMenu.Trigger>
        </Tooltip>}
    <BaseMenu.Portal>
      <BaseMenu.Positioner className="ui-menu-positioner" positionMethod={positionMethod} sideOffset={4} align={align} collisionPadding={8}>
        <BaseMenu.Popup className="ui-menu">{children}</BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  </BaseMenu.Root>;
}

/** One action in a `Menu`. `tone="danger"` for destructive actions; the menu closes after `onSelect`. */
export function MenuItem({ onSelect, tone = 'default', disabled, icon, children }: { onSelect(): void; tone?: 'default' | 'danger'; disabled?: boolean; icon?: ReactNode; children: ReactNode }) {
  return <BaseMenu.Item className={cx('ui-menu__item', tone === 'danger' && 'ui-menu__item--danger')} disabled={disabled} onClick={onSelect}>
    {icon && <span className="ui-menu__icon" aria-hidden="true">{icon}</span>}{children}
  </BaseMenu.Item>;
}

/** A menu item that is a link (Base UI Menu.LinkItem): `newTab` opens it in a new tab, e.g. a page on another origin. */
export function MenuLinkItem({ href, newTab, icon, children }: { href: string; newTab?: boolean; icon?: ReactNode; children: ReactNode }) {
  return <BaseMenu.LinkItem className="ui-menu__item ui-menu__item--link" href={href} closeOnClick {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
    {icon && <span className="ui-menu__icon" aria-hidden="true">{icon}</span>}{children}
  </BaseMenu.LinkItem>;
}

/**
 * A choice in a `Menu` that is on or off, with a check box before its words, e.g. a provider a chart draws. The menu
 * stays open when it is toggled, so several are chosen in one visit; Escape, a press outside or the trigger closes it.
 * `disabled` for a choice that cannot be added now (the most a chart draws are on).
 */
export function MenuCheckboxItem({ checked, onCheckedChange, disabled, children }: { checked: boolean; onCheckedChange(checked: boolean): void; disabled?: boolean; children: ReactNode }) {
  return <BaseMenu.CheckboxItem className="ui-menu__item ui-menu__item--check" checked={checked} onCheckedChange={next => onCheckedChange(next)} disabled={disabled}>
    <span className="ui-checkbox ui-menu__check" data-checked={checked || undefined} aria-hidden="true">
      <BaseMenu.CheckboxItemIndicator className="ui-checkbox__mark"><Check size={12} weight="bold" aria-hidden="true" /></BaseMenu.CheckboxItemIndicator>
    </span>
    <span className="ui-menu__text">{children}</span>
  </BaseMenu.CheckboxItem>;
}

/** Items that belong together under a quiet label that says what they share ("On your relay’s page"). `action`, a
 *  `MenuItem`, sits at the label's end, e.g. a reset of the choices below ("Top 5"). */
export function MenuGroup({ label, action, children }: { label: ReactNode; action?: ReactNode; children: ReactNode }) {
  const name = <BaseMenu.GroupLabel className="ui-menu__label">{label}</BaseMenu.GroupLabel>;
  return <BaseMenu.Group>
    {action ? <div className="ui-menu__head">{name}{action}</div> : name}
    {children}
  </BaseMenu.Group>;
}

/** A single compact horizontal row inside a `Menu`: a quiet label on the left and icon-only actions on the right. */
export function MenuIconRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <BaseMenu.Group className="ui-menu__icon-row">
    <BaseMenu.GroupLabel className="ui-menu__icon-row-label">{label}</BaseMenu.GroupLabel>
    <div className="ui-menu__icon-row-actions">{children}</div>
  </BaseMenu.Group>;
}

/** An icon-only link inside `MenuIconRow` (Base UI Menu.LinkItem with an accessible name and Tooltip). */
export function MenuIconLink({ href, newTab, label, icon }: { href: string; newTab?: boolean; label: string; icon: ReactNode }) {
  return <Tooltip content={label}>
    <BaseMenu.LinkItem
      className="ui-menu__icon-link"
      href={href}
      aria-label={label}
      closeOnClick
      {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {icon}
    </BaseMenu.LinkItem>
  </Tooltip>;
}

/** A rule between groups of menu items. */
export function MenuSeparator() { return <BaseMenu.Separator className="ui-menu__separator" />; }
