// Whether the reader asks for less motion, followed as it changes. Motion's own `useReducedMotion` reads the preference
// once, when a component mounts, so a row already on the page kept sliding after Reduce Motion was turned on. This
// source feeds `useSyncExternalStore` (motion.tsx), so every mounted row jumps from the next change of place on.
const QUERY = '(prefers-reduced-motion: reduce)';

type MediaList = Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>;

/** `media` is `matchMedia`; none (a server, a test without one) reads as full motion. */
export function reducedMotionSource(media: ((query: string) => MediaList) | undefined) {
  return {
    subscribe(onChange: () => void) {
      if (!media) return () => {};
      const list = media(QUERY);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    read: () => !!media && media(QUERY).matches,
  };
}
