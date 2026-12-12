// The console's motion (DESIGN.md Interaction states): Motion (motion.dev) for the selection marks that slide between
// choices and for the rows of a list put in a new order, and what decides it is reduced. Nothing moves where the
// reader asks for less motion: the mark jumps, a row jumps, sections and bars appear at once. The animation features
// load in their own chunk (`LazyMotion`), so the pages that bundle these primitives (the relay's and gray-client's)
// carry only Motion's small core; until they arrive a mark or a row jumps.
import { useState, useSyncExternalStore, type HTMLAttributes, type ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, LazyMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { cx } from './cx';
import { reducedMotionSource } from './reduced-motion';

export const motionFeatures = () => import('./motion-features').then(module => module.default);

/** Where marks may slide: one layout group (`id`), so two controls on a page never trade marks. */
export function SlideGroup({ id, children }: { id: string; children: ReactNode }) {
  return <LazyMotion features={motionFeatures} strict><LayoutGroup id={id}>{children}</LayoutGroup></LazyMotion>;
}

const reduced = reducedMotionSource(typeof matchMedia === 'function' ? query => matchMedia(query) : undefined);

/** A selection mark's slide to its new place: a crisp critically-damped physical spring, or none where motion is
 *  reduced. It follows the preference as it changes, so a mark or a row already on the page jumps from the next change on. */
export function useSlide() {
  const still = useSyncExternalStore(reduced.subscribe, reduced.read, () => false);
  return still ? { duration: 0 } : { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.72 };
}

/**
 * One item of a list put in a new order, inside a `SlideGroup`: when its `place` (its index) changes it slides from
 * where it was to where it is, with the marks' spring. Position only, and only on a change of place: a list that grows
 * above it, a panel that opens beside it or a window resized moves nothing, and a row's tone changes at once. Key it
 * by the item, not by its index. A table's rows take `TableRow moves` instead.
 */
export function Moves({ place, className, children, ...rest }: { place: number; className?: string; children: ReactNode } & Pick<HTMLAttributes<HTMLDivElement>, 'role' | 'aria-label'>) {
  const slide = useSlide();
  return <m.div layout="position" layoutDependency={place} transition={slide} className={className} {...rest}>{children}</m.div>;
}

/** The handlers Motion's elements type their own way (an animation's or a drag's): a table row never has them. */
type MotionOwn = 'onAnimationStart' | 'onAnimationEnd' | 'onAnimationIteration' | 'onDrag' | 'onDragStart' | 'onDragEnd' | 'onDragEnter' | 'onDragLeave' | 'onDragOver' | 'onDrop';

/** `TableRow moves`: the row element of `Moves`. */
export function MovingRow({ place, ...rest }: { place: number } & HTMLAttributes<HTMLTableRowElement>) {
  const slide = useSlide();
  return <m.tr layout="position" layoutDependency={place} transition={slide} {...(rest as Omit<typeof rest, MotionOwn>)} />;
}

const VIEW_ENTER_EASE = [0.22, 1, 0.36, 1] as const;
const VIEW_EXIT_EASE = [0.4, 0, 1, 1] as const;

/**
 * A direction-aware optical cross-glide between peer views under `Tabs` (e.g. Routing's Overview and Sessions).
 * Entering views glide subtly from the newly picked tab's direction while clearing a soft 2px blur; exiting views pop
 * out of flow (`popLayout`) and dissolve quickly over 110ms so there is never a blank flash or height jump, staying
 * in sync with the sliding tab underline. Clears `filter` at rest for sharp text and honours reduced motion.
 */
export function ViewSwitch({ activeKey, index, className, children }: {
  activeKey: string;
  index: number;
  className?: string;
  children: ReactNode;
}) {
  const slide = useSlide();
  const reduced = 'duration' in slide && slide.duration === 0;
  const [track, setTrack] = useState({ key: activeKey, index, dir: 1 });
  let dir = track.dir;
  if (track.key !== activeKey) {
    dir = index >= track.index ? 1 : -1;
    setTrack({ key: activeKey, index, dir });
  }
  const variants = reduced
    ? {
        enter: { opacity: 1 },
        center: { opacity: 1, transition: { duration: 0 } },
        exit: { opacity: 0, transition: { duration: 0 } },
      }
    : {
        enter: (d: number) => ({ opacity: 0, x: d * 16, filter: 'blur(2px)' }),
        center: {
          opacity: 1,
          x: 0,
          filter: 'blur(0px)',
          transition: { duration: 0.24, ease: VIEW_ENTER_EASE, delay: 0.03 },
          transitionEnd: { filter: 'none' },
        },
        exit: (d: number) => ({
          opacity: 0,
          x: -d * 12,
          filter: 'blur(2px)',
          transition: { duration: 0.11, ease: VIEW_EXIT_EASE },
        }),
      };

  return <LazyMotion features={motionFeatures} strict>
    <div className={cx('ui-view-switch', className)}>
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        <m.div key={activeKey} custom={dir} className="ui-view-switch__pane"
          variants={variants} initial="enter" animate="center" exit="exit">
          {children}
        </m.div>
      </AnimatePresence>
    </div>
  </LazyMotion>;
}
