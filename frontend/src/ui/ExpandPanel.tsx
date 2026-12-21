import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { LazyMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { cx } from './cx';
import { motionFeatures, useSlide } from './motion';

/** The element directly under `body` that holds `node`: the page's own root, or one popup's portal. */
function layerOf(node: Element): Element {
  let at = node;
  while (at.parentElement && at.parentElement !== document.body) at = at.parentElement;
  return at;
}

const SPRING_OPEN = { type: 'spring' as const, stiffness: 460, damping: 36, mass: 0.8 };
const CLOSE_EASE = [0.32, 0.72, 0, 1] as const;
const ENTER_EASE = [0.22, 1, 0.36, 1] as const;
const EXIT_EASE = [0.4, 0, 1, 1] as const;

/**
 * A region that opens in the page below the control that opens it, e.g. a mode's parameters under its segment
 * (`SegmentedControl` `reselect`). It has no trigger of its own: the page owns `open`, and the opening control names it
 * by `aria-controls={id}`. A Motion physics spring drives its measured height (via ResizeObserver, keeping the top
 * breathing gap inside the measured block so opening and closing land smoothly at 0px), while the recessed inset tray
 * enters with subtle optical blur and scale and dissolves quickly on close before the height collapses—eliminating the
 * accordion "clipping chop" while supporting smooth mid-flight reversals.
 *
 * It closes like a popup (`onDismiss`): on Escape pressed in it or on what `keep` names (ignored while a pointer is
 * held in it, as on a slider's thumb), focus going back to the control that opens it; and on a press anywhere else in
 * the page. Base UI has no outside dismissal for a region in the page, so this is the one written here. A press inside
 * a popup (a portal of its own under `body`: a definition opened from the panel, a menu, a toast) or on what `keep`
 * names (the opening control, controls whose change the panel should outlive) does not close it.
 */
export function ExpandPanel({ id, open, onDismiss, keep = [], status, actions, className, children, ...aria }: {
  id: string;
  open: boolean;
  onDismiss: () => void;
  keep?: readonly RefObject<HTMLElement | null>[];
  /** The foot row's start: a short status in the meta size. */
  status?: ReactNode;
  /** The foot row's end: the panel's actions, its commit last. */
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
}) {
  const slide = useSlide();
  const reduced = 'duration' in slide && slide.duration === 0;
  const panel = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(0);
  // a pointer held down in the panel (a slider being dragged): Escape waits until it is let go
  const held = useRef(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const keeps = useRef(keep);
  keeps.current = keep;

  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el) return;
    const read = () => setHeight(el.getBoundingClientRect().height);
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const within = (target: EventTarget | null) => target instanceof Node && [panel, ...keeps.current].some(ref => ref.current?.contains(target));
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || held.current) return;
      // Focus on the body (the panel's control removed under it) counts as inside, unless a dialog is open: then
      // the Escape is that dialog's.
      if (!within(event.target) && (event.target !== document.body || document.querySelector('[role="dialog"], [role="alertdialog"]'))) return;
      event.preventDefault();
      event.stopPropagation();
      const focusWasIn = panel.current?.contains(document.activeElement) ?? false;
      dismiss.current();
      if (focusWasIn) document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`)?.focus();
    };
    const onPress = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || within(target) || !panel.current) return;
      // a popup's portal, or the page's scrollbar (the root element): not a press in the page
      if (target === document.documentElement || layerOf(target) !== layerOf(panel.current)) return;
      dismiss.current();
    };
    const letGo = () => { held.current = false; };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('pointerup', letGo, true);
    document.addEventListener('pointercancel', letGo, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
      document.removeEventListener('pointerup', letGo, true);
      document.removeEventListener('pointercancel', letGo, true);
    };
  }, [open, id]);

  const heightTransition = reduced
    ? { duration: 0 }
    : open
      ? SPRING_OPEN
      : { duration: 0.19, ease: CLOSE_EASE, delay: 0.03 };

  const trayTransition = reduced
    ? { duration: 0 }
    : open
      ? { duration: 0.22, ease: ENTER_EASE, delay: 0.02 }
      : { duration: 0.095, ease: EXIT_EASE };

  return <LazyMotion features={motionFeatures} strict>
    <m.div ref={panel} id={id} role="region" aria-hidden={!open || undefined} inert={!open || undefined}
      className={cx('ui-expand-panel', className)} {...aria}
      onPointerDown={() => { held.current = true; }}
      initial={false}
      animate={{ height: open ? height : 0 }}
      transition={heightTransition}>
      <div ref={measureRef} className="ui-expand-panel__measure">
        <m.div className="ui-expand-panel__tray"
          initial={false}
          animate={open
            ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
            : reduced
              ? { opacity: 0 }
              : { opacity: 0, y: -6, scale: 0.985, filter: 'blur(4px)' }}
          transition={trayTransition}
          style={{ transformOrigin: 'top center' }}>
          {children}
          {(status != null || actions != null) && <div className="ui-expand-panel__foot">
            <div className="ui-expand-panel__status">{status}</div>
            <div className="ui-expand-panel__actions">{actions}</div>
          </div>}
        </m.div>
      </div>
    </m.div>
  </LazyMotion>;
}
