import { createElement, use, type ComponentType } from 'react';

// A component whose code is a chunk of its own: each console page (src/pages.ts) and the heavier parts of a page (a
// chart, the date picker, an article). Its chunk is loaded when it first renders (React suspends it meanwhile) or
// earlier by `preload`, e.g. when the pointer rests on a link to the page.
//
// React.lazy keeps a failed import for good, so after a dropped connection the part stays broken until a reload, and an
// error boundary's Try again throws the same failure again. A component made here tries the import again after a short
// wait, and keeps a failure until an error boundary renders its part afresh (`retryFailedLoads`: the page's Try again,
// or the next navigation), which imports again. Forgetting the failure at once kept a page that cannot load in its
// skeleton for good: React renders a part that threw once more before it gives the error to the boundary, and that
// render started the import again and waited for it (2026-12-09, a chunk aborted in a browser test).
//
// The makers are marked free of side effects, as React.lazy is, so a bundle that never renders a component drops the
// module that made it (the relay page and gray-client import ../ui and use few of its parts).

/** Waits before the second and third attempt of a page's import. */
export const PAGE_IMPORT_RETRY_MS = [400, 1500] as const;

export type LazyPage<P> = ComponentType<P> & { preload(): Promise<unknown> };

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** How each failed load is forgotten, until the next retryFailedLoads. */
const failures = new Set<() => void>();
/** Keeps a failed load until retryFailedLoads, which runs `forget` (the reference catalog keeps its failure here too). */
export function forgetOnRetry(forget: () => void) {
  failures.add(forget);
}
/** Forgets every failed load, so the parts that failed load afresh when they next render: an error boundary calls this
 *  before it renders its children again. */
export function retryFailedLoads() {
  const forgets = [...failures];
  failures.clear();
  for (const forget of forgets) forget();
}

/** `load()`, tried again after each wait of `delays` while it fails. */
export async function withRetries<T>(load: () => Promise<T>, delays: readonly number[] = PAGE_IMPORT_RETRY_MS, sleep = wait): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await load();
    } catch (error) {
      if (attempt >= delays.length) throw error;
      await sleep(delays[attempt]!);
    }
  }
}

/** A component whose code is in its own chunk. `load` resolves to the component, e.g.
 *  `() => import('./Docs').then(m => m.Docs)`. */
/* @__NO_SIDE_EFFECTS__ */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>): LazyPage<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const preload = () => {
    if (pending) return pending;
    const attempt: Promise<ComponentType<P>> = withRetries(async () => {
      const component = await load();
      // Vite resolves a failed import to undefined when chunk-reload.ts took the failure for a reload.
      if (typeof component !== 'function' && (typeof component !== 'object' || component === null)) throw new Error('A page chunk did not load.');
      return component;
    }).then(
      component => (loaded = component),
      (error: unknown) => {
        forgetOnRetry(() => { if (pending === attempt) pending = null; });
        throw error;
      },
    );
    return pending = attempt;
  };
  function Page(props: P) {
    return createElement(loaded ?? use(preload()), props);
  }
  return Object.assign(Page, { preload });
}

/** `lazyPage` for a module's named export: `lazyNamed(() => import('./Docs'), 'Docs')`. */
/* @__NO_SIDE_EFFECTS__ */
export function lazyNamed<M, K extends keyof M>(load: () => Promise<M>, name: K): M[K] extends ComponentType<infer P> ? LazyPage<P & object> : never {
  return lazyPage(() => load().then(module => (module as M)[name] as ComponentType<object>)) as never;
}

/** `lazyPage` for a module's default export: `lazyDefault(() => import('./ChartPlot'))`. */
/* @__NO_SIDE_EFFECTS__ */
export function lazyDefault<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): LazyPage<P> {
  return lazyPage(() => load().then(module => module.default));
}
