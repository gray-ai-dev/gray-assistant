// The console's motion (DESIGN.md Interaction states): Motion (motion.dev) for the selection marks that slide between
// choices, and what decides it is reduced. Nothing moves where the reader asks for less motion: the mark jumps,
// sections and bars appear at once. The animation features load in their own chunk (`LazyMotion`), so the pages that
// bundle these primitives (the relay's and gray-local's) carry only Motion's small core; until they arrive a mark jumps.
import type { ReactNode } from 'react';
import { LayoutGroup, LazyMotion, useReducedMotion } from 'motion/react';

const features = () => import('./motion-features').then(module => module.default);

/** Where marks may slide: one layout group (`id`), so two controls on a page never trade marks. */
export function SlideGroup({ id, children }: { id: string; children: ReactNode }) {
  return <LazyMotion features={features} strict><LayoutGroup id={id}>{children}</LayoutGroup></LazyMotion>;
}

/** A selection mark's slide to its new place: a short spring with no overshoot, or none where motion is reduced. */
export function useSlide() {
  return useReducedMotion() ? { duration: 0 } : { type: 'spring' as const, bounce: 0, duration: 0.28 };
}
