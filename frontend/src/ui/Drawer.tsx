import type { FormEvent, ReactNode, Ref, RefObject } from 'react';
import { Drawer as BaseDrawer } from '@cloudflare/kumo/primitives/drawer';
import { X } from '../components/icons';
import { useLocale } from '../runtime/locale-context';
import { IconButton } from './Button';
import { cx } from './cx';
import { useDirtyGuard, type DiscardWords } from './Confirm';
import { layerClose, useAlertIntoView, useListEscape } from './form-layer';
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
 * close it (only Escape, Close or the form's own buttons do), and the page checks the values itself (the browser's
 * own checks are off unless `noValidate={false}`). On every sheet, form or not, Escape in an open list or calendar
 * inside it closes that list only, and an alert it adds comes into view, on a bottom sheet too. `closeDisabled` holds
 * the sheet open while a request it waits for is in flight: the close button shows as unavailable, and Escape, a
 * swipe or a press outside are ignored, so a save is never cut off from the form that shows its answer. `dirty`
 * (input not yet saved) makes those closes ask first (`useDirtyGuard`); the form's own Cancel is its choice. `escapable={false}` keeps Escape from closing it at all (a step whose content
 * is shown once, a new key). `finalFocus` takes the focus when it closes (the control that opened a step since
 * replaced); `titleRef` reaches its title, to move the focus there between steps. `canvas` lays an `end` sheet's body on
 * the canvas fill, for a sheet whose sections are `Panel`s: each section a card, as on a page. `closeLabel` names the
 * close button; by default "Close" in the page's language.
 */
export function Drawer({ open, onOpenChange, title, header, description, actions, footer, onSubmit, side = 'bottom', size = 'md', escapable = true, noValidate = true, closeDisabled = false, dirty = false, discardWords, finalFocus, titleRef, canvas = false, headerRule = true, closeLabel, className, children }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  header?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  onSubmit?(event: FormEvent<HTMLFormElement>): void;
  side?: 'bottom' | 'start' | 'end';
  size?: 'md' | 'lg';
  escapable?: boolean;
  /** The form validates its own fields and says what is wrong (as a form dialog does), not the browser. */
  noValidate?: boolean;
  /** A request the sheet waits for is in flight: nothing closes it until it ends. */
  closeDisabled?: boolean;
  /** The form holds input not yet saved: Escape, Close, a swipe or a press outside ask before they drop it. */
  dirty?: boolean;
  discardWords?: Partial<DiscardWords>;
  finalFocus?: RefObject<HTMLElement | null>;
  titleRef?: Ref<HTMLHeadingElement>;
  /** The body on the canvas fill, its sections `Panel`s (an `end` sheet). */
  canvas?: boolean;
  /** Hairline rule under a side sheet's header (default true). */
  headerRule?: boolean;
  /** The close button's name and tooltip. */
  closeLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  const { locale } = useLocale();
  const start = side === 'start';
  const end = side === 'end';
  const sheetSide = start || end;
  const form = !!onSubmit;
  const { onKeyDownCapture, listEscape } = useListEscape(form);
  const { bodyRef, showAlert } = useAlertIntoView();
  const confirmClose = useDirtyGuard(open && dirty, discardWords);
  // Base UI DrawerViewport only applies its 6px touch slop when a cross-axis scroll/ignore target exists; without one
  // (e.g. a side sheet whose body does not overflow, or fixed header/footer bars), the first 1px touchmove calls
  // preventDefault(), which suppresses the synthetic click on iOS Safari. Marking Content with the cross-axis token
  // keeps swipe-to-dismiss intact past the 6px slop while preserving taps; form/busy sheets and pinned action bars
  // ignore swipe outright.
  const contentSwipeIgnore = form || closeDisabled ? '' : sheetSide ? 'y' : 'x';
  return <BaseDrawer.Root open={open} disablePointerDismissal={form || closeDisabled} onOpenChange={(next, details) => {
    if (next) { onOpenChange(true); return; }
    const decision = layerClose(details.reason, { closeDisabled, dirty, escapable, dismissible: false, swipeHeld: form,
      inList: details.reason === 'escape-key' && listEscape(details.event) });
    if (decision === 'ask') void confirmClose().then(agreed => { if (agreed) onOpenChange(false); });
    else if (decision === 'close') onOpenChange(false);
  }} swipeDirection={start ? 'left' : end ? 'right' : 'down'}>
    <BaseDrawer.Portal>
      <BaseDrawer.Backdrop className="ui-drawer-backdrop" />
      <BaseDrawer.Viewport className={cx('ui-drawer-viewport', start && 'ui-drawer-viewport--start', end && 'ui-drawer-viewport--end')}>
        <BaseDrawer.Popup className={cx('ui-drawer', start && 'ui-drawer--start', end && 'ui-drawer--end', size === 'lg' && 'ui-drawer--lg', canvas && 'ui-drawer--canvas', !headerRule && 'ui-drawer--no-header-rule', className)} finalFocus={finalFocus} onKeyDownCapture={onKeyDownCapture}>
          {!sheetSide && <div className="ui-drawer__handle" aria-hidden="true" />}
          <BaseDrawer.Content className="ui-drawer__content" data-base-ui-swipe-ignore={contentSwipeIgnore} render={onSubmit ? <form noValidate={noValidate} onSubmit={event => { event.preventDefault(); onSubmit(event); requestAnimationFrame(showAlert); }} /> : undefined}><FixedLayer>
            <div className="ui-drawer__header">
              <div className="ui-drawer__heading">
                <BaseDrawer.Title className={header ? 'ui-sr-only' : 'ui-drawer__title'} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</BaseDrawer.Title>
                {header && <div className="ui-drawer__header-content" data-base-ui-swipe-ignore="">{header}</div>}
                {description && <BaseDrawer.Description className="ui-drawer__description">{description}</BaseDrawer.Description>}
              </div>
              <div className="ui-drawer__actions" data-base-ui-swipe-ignore="">{actions}<BaseDrawer.Close render={<IconButton size="sm" variant="secondary" label={closeLabel ?? (locale === 'zh' ? '关闭' : 'Close')} disabled={closeDisabled} icon={<X size={17} aria-hidden="true" />} />} /></div>
            </div>
            {/* A bottom sheet lays its content out in the sheet itself: its wrapper takes no box (display: contents),
                and is there so an alert it adds is brought into view on a phone as in a side sheet. */}
            <div className={sheetSide ? 'ui-drawer__body' : 'ui-drawer__flow'} ref={bodyRef}>{children}</div>
            {footer && <div className="ui-drawer__footer" data-base-ui-swipe-ignore="">{footer}</div>}
          </FixedLayer></BaseDrawer.Content>
        </BaseDrawer.Popup>
      </BaseDrawer.Viewport>
    </BaseDrawer.Portal>
  </BaseDrawer.Root>;
}
