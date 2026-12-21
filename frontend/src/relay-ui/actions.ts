// How the local page's buttons start their work: one action at a time, and an answer that arrives after a later action
// started is no longer the screen's. Kept apart from the pages so node tests reach them.
import { useRef, useState } from 'react';

/**
 * One action at a time: a press while the last is on its way (a second click, Enter held down) does nothing and answers
 * undefined. A ref, not state, so two presses in one frame see it.
 */
export function actionLock() {
  let busy = false;
  return {
    async run<R>(work: () => Promise<R>): Promise<R | undefined> {
      if (busy) return undefined;
      busy = true;
      try {
        return await work();
      } finally {
        busy = false;
      }
    },
  };
}

/** Which answer still belongs to the screen. */
export function generations() {
  let at = 0;
  return {
    /** A ticket for the action starting now. */
    take: () => ++at,
    /** Whether the action with `ticket` is still the screen's. */
    current: (ticket: number) => ticket === at,
  };
}

/** The key of the move drawer for one opening of it: each opening starts with nothing chosen or refused. */
export const moveDrawerKey = (proxyId: string, opening: number) => `${proxyId}:${opening}`;

/** The move drawer opened for `proxy`: a new opening, counted on from the last. */
export const nextMove = <P>(previous: { opening: number } | null, proxy: P): { proxy: P; opening: number } => ({ proxy, opening: (previous?.opening ?? 0) + 1 });

/** One object for the component's life, made on its first render. Not state: changing it renders nothing. */
export function useOnce<T>(make: () => T): T {
  const held = useRef<{ value: T } | null>(null);
  held.current ??= { value: make() };
  return held.current.value;
}

/**
 * A button's action: it runs one at a time (actionLock) and `busy` says it is on its way, for the button's loading
 * state. The lock is held in a ref, not state; only `busy` renders.
 */
export function useAction<A extends unknown[], R>(work: (...args: A) => Promise<R>): { run: (...args: A) => Promise<R | undefined>; busy: boolean } {
  const lock = useOnce(actionLock);
  const [busy, setBusy] = useState(false);
  const run = (...args: A) => lock.run(async () => {
    setBusy(true);
    try { return await work(...args); } finally { setBusy(false); }
  });
  return { run, busy };
}
