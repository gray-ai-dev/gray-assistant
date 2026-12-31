import type { FormEvent, ReactNode, Ref, RefObject } from 'react';
import { Dialog as BaseDialog } from '@cloudflare/kumo/primitives/dialog';
import { X } from '../components/icons';
import { useLocale } from '../runtime/locale-context';
import { IconButton } from './Button';
import { cx } from './cx';
import { useDirtyGuard, type DiscardWords } from './Confirm';
import { layerClose, useAlertIntoView, useListEscape } from './form-layer';
import { FixedLayer } from './popup';
import './dialog.css';

/**
 * A form over the page, centred, for a task that belongs to the page but should not push its content down: creating
 * or editing one record. Its frame keeps still, as the side sheet's does: the title row and `footer` (the form's
 * submit and Cancel) stay put, and the body between them scrolls when the form is longer than the window. On a phone it
 * rises from the bottom edge as a sheet. The footer sets its buttons at the end: pass Cancel first and the action last. With `onSubmit` its content is a form, so a submit button in the footer submits it; the page checks
 * the values itself (the browser's own checks are off), so its message shows in the form.
 *
 * Base UI Dialog (through Kumo) owns the focus trap, the scroll lock, Escape and the return of focus to the control
 * that was focused before it opened; `finalFocus` sends focus elsewhere on close (to what the form made, say). A press
 * outside does not close it, so a half-filled form is not lost by a stray click: Escape, Cancel and the close button do.
 * The dialog is a `FixedLayer`: popups opened from it (selects, menus, infotips) stay on their triggers. Escape in an
 * open list inside it (a select's), or in a search field that opens one (a model picker's), leaves the form open.
 * A message the form shows in its body (an element with `role="alert"`, its refusal) is scrolled into view when it
 * appears and after each submit: the body may be scrolled down to the end of a long form, on a phone above all.
 *
 * `size="sm"` is a short task (26rem: sign-in, adding a passkey), with no rules under its title and over its footer.
 * `size="page"` gives it a page's width (1184px), for content made for a page: a new API key's setup, whose code
 * blocks then have the room they have on the page. `escapable={false}` keeps it open on Escape too, for a step that shows something
 * only once (a new key): it closes by its own button or the close button. `titleRef` focuses the title when the
 * dialog's step changes, as a panel's heading takes focus. `dismissible` is for a dialog that holds no form (the page
 * search): Escape closes it from anywhere in it, its search field included, and so does a press outside.
 */
export function Dialog({ open, onOpenChange, title, description, footer, onSubmit, initialFocus, finalFocus, size = 'md', escapable = true, dismissible = false, titleRef, closeLabel, closeDisabled = false, dirty = false, discardWords, backdrop = 'dim', className, children }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  onSubmit?(event: FormEvent<HTMLFormElement>): void;
  /** Takes the focus when the dialog opens (its search field), instead of the first control Base UI finds. */
  initialFocus?: RefObject<HTMLElement | null>;
  finalFocus?: RefObject<HTMLElement | null>;
  size?: 'sm' | 'md' | 'page';
  escapable?: boolean;
  dismissible?: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
  /** The close button's name and tooltip; by default "Close" in the page's language. */
  closeLabel?: string;
  /** The dialog cannot close now (a request it waits for is in flight): the close control shows it, and Escape or a
   *  press outside are ignored until the request ends. */
  closeDisabled?: boolean;
  /** The form holds input not yet saved: Escape, Close or a press outside ask before they drop it (`useDirtyGuard`). */
  dirty?: boolean;
  discardWords?: Partial<DiscardWords>;
  /** `opaque` hides everything under the dialog, other dialogs and sheets included: the sign-in over a session that
   *  ended, so a page left signed in shows nothing (a new key, a typed form) to whoever is at the screen. */
  backdrop?: 'dim' | 'opaque';
  className?: string;
  children: ReactNode;
}) {
  const { locale } = useLocale();
  const { onKeyDownCapture, listEscape } = useListEscape();
  const { bodyRef, showAlert } = useAlertIntoView();
  const confirmClose = useDirtyGuard(open && dirty, discardWords);
  return <BaseDialog.Root open={open} onOpenChange={(next, details) => {
    if (next) { onOpenChange(true); return; }
    const decision = layerClose(details.reason, { closeDisabled, dirty, escapable, dismissible, swipeHeld: false,
      inList: details.reason === 'escape-key' && listEscape(details.event) });
    if (decision === 'ask') void confirmClose().then(agreed => { if (agreed) onOpenChange(false); });
    else if (decision === 'close') onOpenChange(false);
  }} disablePointerDismissal={!dismissible}>
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className={cx('ui-dialog-backdrop', backdrop === 'opaque' && 'ui-dialog-backdrop--opaque')} />
      <BaseDialog.Viewport className={cx('ui-dialog-viewport', 'ui-dialog-viewport--form', backdrop === 'opaque' && 'ui-dialog-viewport--opaque')}>
        <BaseDialog.Popup className={cx('ui-dialog', 'ui-dialog--form', size === 'page' && 'ui-dialog--page', size === 'sm' && 'ui-dialog--sm', className)} initialFocus={initialFocus} finalFocus={finalFocus}
          onKeyDownCapture={onKeyDownCapture} render={onSubmit ? <form noValidate onSubmit={event => { event.preventDefault(); onSubmit(event); requestAnimationFrame(showAlert); }} /> : undefined}><FixedLayer>
          <div className="ui-dialog__header">
            <div className="ui-dialog__heading">
              <BaseDialog.Title className="ui-dialog__title" ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</BaseDialog.Title>
              {description != null && <BaseDialog.Description className="ui-dialog__description">{description}</BaseDialog.Description>}
            </div>
            <BaseDialog.Close render={<IconButton size="sm" variant="secondary" label={closeLabel ?? (locale === 'zh' ? '关闭' : 'Close')} disabled={closeDisabled} icon={<X size={17} aria-hidden="true" />} />} />
          </div>
          <div className="ui-dialog__body" ref={bodyRef}>{children}</div>
          {footer && <div className="ui-dialog__footer">{footer}</div>}
        </FixedLayer></BaseDialog.Popup>
      </BaseDialog.Viewport>
    </BaseDialog.Portal>
  </BaseDialog.Root>;
}
