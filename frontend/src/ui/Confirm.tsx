import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertDialog } from '@cloudflare/kumo/primitives/alert-dialog';
import { useLocale } from '../runtime/locale-context';
import { Button } from './Button';
import { FixedLayer } from './popup';
import { ToastRegion } from './Toast';
import { TooltipProvider } from './Tooltip';
import './dialog.css';

export type ConfirmOptions = {
  /** The question, e.g. "Suspend this provider?". */
  title: ReactNode;
  /** What happens if they agree, in a sentence. */
  description?: ReactNode;
  /** The action in its own words ("Suspend provider"), never "OK". */
  confirmLabel: string;
  /** Default "Cancel" in the page's language. */
  cancelLabel?: string;
  /** `danger` for an action that removes or stops something. */
  tone?: 'default' | 'danger';
};

type Ask = (options: ConfirmOptions, owner: object) => Promise<boolean>;
const ConfirmContext = createContext<{ ask: Ask; withdraw(owner: object): void } | null>(null);

/** Asks the user to confirm an action in a dialog; resolves true when they agree. Use it in place of the browser's
 *  `confirm()`: `if (await confirm({ title, confirmLabel })) …`. A question asked by a component that unmounts (its
 *  page left, or remounted for another workspace) is answered false and closed, as useAccountStepUp does. */
export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error('useConfirm needs a UiProvider above it');
  const [owner] = useState(() => ({}));
  useEffect(() => () => context.withdraw(owner), [context, owner]);
  return useCallback((options: ConfirmOptions) => context.ask(options, owner), [context, owner]);
}

/** The words of the question a form layer asks before it drops unsaved input (`useDirtyGuard`), by default in the page's
 *  language; a page that needs others passes its own. */
export type DiscardWords = { title: string; description: string; confirm: string; cancel: string };
const DISCARD_WORDS: DiscardWords = {
  title: 'Discard your changes?',
  description: 'What you entered in this form has not been saved.',
  confirm: 'Discard changes',
  cancel: 'Keep editing',
};
const DISCARD_WORDS_ZH: DiscardWords = {
  title: '放弃当前更改？',
  description: '此表单中输入的内容尚未保存。',
  confirm: '放弃更改',
  cancel: '继续编辑',
};

/**
 * Unsaved input in a form layer (Drawer, Dialog `dirty`): `confirmClose()` asks before the layer closes and resolves
 * whether it may, and while `dirty` the browser asks before the tab is closed or reloaded (`beforeunload`; the
 * browser words that question itself). Without a UiProvider above it (a test page) it lets the layer close.
 */
export function useDirtyGuard(dirty: boolean, words?: Partial<DiscardWords>) {
  const context = useContext(ConfirmContext);
  const { locale } = useLocale();
  const [owner] = useState(() => ({}));
  useEffect(() => () => context?.withdraw(owner), [context, owner]);
  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);
  const latest = useRef(words);
  latest.current = words;
  return useCallback(async () => {
    if (!dirty || !context) return true;
    const w = { ...(locale === 'zh' ? DISCARD_WORDS_ZH : DISCARD_WORDS), ...latest.current };
    return context.ask({ title: w.title, description: w.description, confirmLabel: w.confirm, cancelLabel: w.cancel, tone: 'danger' }, owner);
  }, [dirty, context, owner, locale]);
}

/** Mounted once around the app: the shared tooltip timing, the toast stack and the dialog `useConfirm` opens. Base UI AlertDialog
 *  (through Kumo) owns the focus trap, scroll lock, Escape and the return of focus to the control that asked. */
export function UiProvider({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  const [request, setRequest] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const resolver = useRef<((agreed: boolean) => void) | null>(null);
  const asker = useRef<object | null>(null);
  const settle = (agreed: boolean) => { resolver.current?.(agreed); resolver.current = null; asker.current = null; setOpen(false); };
  const value = useRef<{ ask: Ask; withdraw(owner: object): void } | null>(null);
  value.current ??= {
    ask: (options, owner) => new Promise<boolean>(resolve => {
      resolver.current?.(false);
      resolver.current = resolve; asker.current = owner;
      setRequest(options);
      setOpen(true);
    }),
    withdraw: owner => { if (asker.current === owner) { resolver.current?.(false); resolver.current = null; asker.current = null; setOpen(false); } },
  };
  return <ConfirmContext.Provider value={value.current}>
    <TooltipProvider>{children}</TooltipProvider>
    <ToastRegion />
    <AlertDialog.Root open={open} onOpenChange={next => { if (!next) settle(false); }} onOpenChangeComplete={next => { if (!next) setRequest(null); }}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="ui-dialog-backdrop" />
        <AlertDialog.Viewport className="ui-dialog-viewport">
          <AlertDialog.Popup className="ui-dialog"><FixedLayer>
            <AlertDialog.Title className="ui-dialog__title">{request?.title}</AlertDialog.Title>
            {request?.description != null && <AlertDialog.Description className="ui-dialog__description">{request.description}</AlertDialog.Description>}
            <div className="ui-dialog__actions">
              <AlertDialog.Close render={<Button />}>{request?.cancelLabel ?? (locale === 'zh' ? '取消' : 'Cancel')}</AlertDialog.Close>
              <Button variant={request?.tone === 'danger' ? 'danger' : 'primary'} onClick={() => settle(true)}>{request?.confirmLabel}</Button>
            </div>
          </FixedLayer></AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  </ConfirmContext.Provider>;
}
