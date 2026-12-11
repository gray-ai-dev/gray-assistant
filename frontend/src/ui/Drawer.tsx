import type { FormEvent, ReactNode, Ref, RefObject } from 'react';
import { Drawer as BaseDrawer } from '@cloudflare/kumo/primitives/drawer';
import { X } from '../components/icons';
import { IconButton } from './Button';
import { cx } from './cx';
import { useAlertIntoView, useListEscape } from './form-layer';
import { FixedLayer } from './popup';
import './drawer.css';

/**
 * A sheet over the page. `side="bottom"` (the default) rises from the bottom edge of a phone: the navigation menu, a
 * page's filters. `side="end"` slides in from the right edge: an editor opened from a table row, so the row stays in
 * the page beside it; on a phone it takes the whole width. Base UI Drawer (through Kumo) owns the focus trap, the
 * scroll lock, Escape, the swipe that dismisses it (down, or right for `end`) and the return of focus to the control
 * that opened it. The sheet is a `FixedLayer`: popups opened from it stay on their triggers while the page under it
 * scrolls. The page holds `open`; any control may set it. `title` names the sheet; `header` replaces it on screen when
 * the sheet's first row is a control (the workspace switcher), the title then naming it for assistive technology only.
 * `actions` sit beside the close button, e.g. Reset. `description` is a muted line under the title.
 *
 * An `end` sheet keeps its frame still, as Base UI's drawer guide advises: the header and `footer` (the form's Save and
 * Cancel) stay put and the body between them scrolls. With `onSubmit` the sheet's content is a form, so a submit
 * button in the footer submits it; a form sheet behaves as a form dialog does: a press outside it or a swipe does not
 * close it (only Escape, Close or the form's own buttons do), Escape in an open list inside it closes that list only,
 * and an alert it adds comes into view. `escapable={false}` keeps Escape from closing it at all (a step whose content
 * is shown once, a new key). `finalFocus` takes the focus when it closes (the control that opened a step since
 * replaced); `titleRef` reaches its title, to move the focus there between steps. `canvas` lays an `end` sheet's body on
 * the canvas fill, for a sheet whose sections are `Panel`s: each section a card, as on a page. `closeLabel` names the
 * close button in the page's language (default "Close").
 */
export function Drawer({ open, onOpenChange, title, header, description, actions, footer, onSubmit, side = 'bottom', escapable = true, noValidate, finalFocus, titleRef, canvas = false, closeLabel = 'Close', className, children }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  header?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  onSubmit?(event: FormEvent<HTMLFormElement>): void;
  side?: 'bottom' | 'start' | 'end';
  escapable?: boolean;
  /** The form validates its own fields and says what is wrong (as a form dialog does), not the browser. */
  noValidate?: boolean;
  finalFocus?: RefObject<HTMLElement | null>;
  titleRef?: Ref<HTMLHeadingElement>;
  /** The body on the canvas fill, its sections `Panel`s (an `end` sheet). */
  canvas?: boolean;
  /** The close button's name and tooltip. */
  closeLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  const start = side === 'start';
  const end = side === 'end';
  const sheetSide = start || end;
  const form = !!onSubmit;
  const { onKeyDownCapture, listEscape } = useListEscape();
  const { bodyRef, showAlert } = useAlertIntoView();
  return <BaseDrawer.Root open={open} disablePointerDismissal={form} onOpenChange={(next, details) => {
    if (!next && details.reason === 'escape-key' && (!escapable || (form && listEscape(details.event)))) return;
    if (!next && form && details.reason === 'swipe') return;
    onOpenChange(next);
  }} swipeDirection={start ? 'left' : end ? 'right' : 'down'}>
    <BaseDrawer.Portal>
      <BaseDrawer.Backdrop className="ui-drawer-backdrop" />
      <BaseDrawer.Viewport className={cx('ui-drawer-viewport', start && 'ui-drawer-viewport--start', end && 'ui-drawer-viewport--end')}>
        <BaseDrawer.Popup className={cx('ui-drawer', start && 'ui-drawer--start', end && 'ui-drawer--end', canvas && 'ui-drawer--canvas', className)} finalFocus={finalFocus} onKeyDownCapture={onKeyDownCapture}>
          {!sheetSide && <div className="ui-drawer__handle" aria-hidden="true" />}
          <BaseDrawer.Content className="ui-drawer__content" render={onSubmit ? <form noValidate={noValidate} onSubmit={event => { event.preventDefault(); onSubmit(event); requestAnimationFrame(showAlert); }} /> : undefined}><FixedLayer>
            <div className="ui-drawer__header">
              <div className="ui-drawer__heading">
                <BaseDrawer.Title className={header ? 'ui-sr-only' : 'ui-drawer__title'} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</BaseDrawer.Title>
                {header && <div className="ui-drawer__header-content">{header}</div>}
                {description && <BaseDrawer.Description className="ui-drawer__description">{description}</BaseDrawer.Description>}
              </div>
              <div className="ui-drawer__actions">{actions}<BaseDrawer.Close render={<IconButton size="sm" variant="secondary" label={closeLabel} icon={<X size={17} aria-hidden="true" />} />} /></div>
            </div>
            {sheetSide ? <div className="ui-drawer__body" ref={bodyRef}>{children}</div> : children}
            {footer && <div className="ui-drawer__footer">{footer}</div>}
          </FixedLayer></BaseDrawer.Content>
        </BaseDrawer.Popup>
      </BaseDrawer.Viewport>
    </BaseDrawer.Portal>
  </BaseDrawer.Root>;
}
