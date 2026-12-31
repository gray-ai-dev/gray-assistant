import type { ReactNode } from 'react';
import { Toaster, toast as sonner } from 'sonner';
import { CheckCircle, Info, WarningCircle, X, XCircle } from '../components/icons';
import { useLocale } from '../runtime/locale-context';
import { usePhone } from './phone';
import './toast.css';

/**
 * The stack `toast` adds to, mounted once by `UiProvider`. Sonner's stacking, expand on hover and focus, swipe to
 * dismiss, motion, polite live region and Alt+T shortcut are as shipped; the design system only skins it, through
 * Sonner's own `classNames` on unstyled toasts. The region is named for what it holds: results of the user's actions.
 *
 * Layer: above sheets (200) and dialogs (210), below the popups a person opens (menus, selects, pickers: 250),
 * tooltips (300) and the opaque sign-in over an ended session (260). Sonner's own sheet puts the stack above everything
 * (z-index 999999999), and a row menu opened near the bottom-right sat under a toast for its few seconds: the click
 * meant for "Edit" landed on the toast. `TOAST_LAYER` overrides it inline (Sonner's sheet is unlayered, so a rule in
 * the ui layer does not).
 *
 * Desktop toasts sit at `bottom-center` so right-aligned table row `Actions` controls and right-hand sheet footers
 * never sit under a toast (nor keep the pointer parked over the toast stack after clicking Save in a sheet footer).
 * On phones (`usePhone()`, <= 600px) toasts appear at `top-center` below the sticky `TopBar` (`--appbar-height`)
 * so neither header controls nor lower action buttons / sheet footers are covered.
 */
/** The toast stack's z-index: between dialogs (210/211) and popups (250). */
export const TOAST_LAYER = 240;

export function ToastRegion() {
  const phone = usePhone();
  const { locale } = useLocale();
  return <Toaster position={phone ? 'top-center' : 'bottom-center'} gap={10} visibleToasts={4} closeButton containerAriaLabel={locale === 'zh' ? '操作结果' : 'Action results'} style={{ zIndex: TOAST_LAYER }}
    mobileOffset={{ top: 'calc(var(--appbar-height, 0px) + 12px)', right: 16, left: 16 }}
    icons={{ success: <CheckCircle size={18} aria-hidden="true" />, info: <Info size={18} aria-hidden="true" />, warning: <WarningCircle size={18} aria-hidden="true" />, error: <XCircle size={18} aria-hidden="true" />, close: <X size={14} aria-hidden="true" /> }}
    toastOptions={{ unstyled: true, classNames: { toast: 'ui-toast', content: 'ui-toast__content', title: 'ui-toast__title', description: 'ui-toast__description', icon: 'ui-toast__icon', closeButton: 'ui-toast__close', actionButton: 'ui-toast__action' } }} />;
}

type ToastOptions = {
  /** A second, muted line. */
  description?: ReactNode;
  /** One follow-up the result invites, e.g. Undo. */
  action?: { label: string; onClick(): void };
  /** How long it stays, when an action needs longer than usual. */
  duration?: number;
};
// The same result again (same kind and title) updates the toast still on screen instead of stacking a copy of it:
// Sonner updates a toast by its id. A toast with an action stays its own, because its action belongs to that one result.
const show = (kind: 'success' | 'info' | 'warning' | 'error') => (title: string, { description, action, duration }: ToastOptions = {}) => {
  sonner[kind](title, { id: action ? undefined : `${kind}:${title}`, description, action, duration });
};

/**
 * Says what an action just did, without moving the page: "Key revoked.", "Draft saved.". It appears wherever the user
 * is on the page and leaves by itself, so it suits a result that needs no further step. What the user must still act
 * on, or read later (a failed check, a payment being verified, the next step of a flow), stays in the page as a
 * `Notice`; an error that blocks the task is a `Notice role="alert"` beside it.
 */
export const toast = { success: show('success'), info: show('info'), warning: show('warning'), error: show('error') };
