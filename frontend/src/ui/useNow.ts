import { useSyncExternalStore } from 'react';
import { nextTickDelay } from './time.ts';

// The one clock for every live time on a page ("4 min ago", a countdown to a deadline, a code's seconds left). Each
// period (a minute by default, a second for a countdown) has one shared timer, set to the next whole period while
// something listens and the tab is visible; a hidden tab stops it, and showing the tab again reads the time at once.
// Pages read `useNow()` instead of `Date.now()` in render, which froze a relative time at its first paint, and never
// start an interval of their own for the time.

const MINUTE = 60_000;

/** Whether a clock ticks now: only while its page is visible. */
export const clockRuns = (visibility: DocumentVisibilityState | undefined) => visibility !== 'hidden';

export type Clock = { listeners: Set<() => void>; current: number; timer: ReturnType<typeof setTimeout> | undefined; read: () => number; subscribe: (listener: () => void) => () => void };
const clocks = new Map<number, Clock>();
const visible = () => typeof document === 'undefined' || clockRuns(document.visibilityState);

function clockOf(period: number): Clock {
  const found = clocks.get(period);
  if (found) return found;
  const clock: Clock = {
    listeners: new Set(),
    current: Date.now(),
    timer: undefined,
    // Read afresh when a second old or more, also while listening: a render between two ticks (a poll brought an
    // event that just happened) sees the time now, so the event reads "just now", not "in 1 min". Within a second the
    // value is the same, as useSyncExternalStore needs.
    read: () => {
      if (Date.now() - clock.current >= 1000) clock.current = Date.now();
      return clock.current;
    },
    subscribe: listener => {
      clock.listeners.add(listener);
      if (clock.listeners.size === 1 && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
      schedule();
      return () => {
        clock.listeners.delete(listener);
        if (clock.listeners.size) return;
        stop();
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      };
    },
  };
  const stop = () => { if (clock.timer !== undefined) clearTimeout(clock.timer); clock.timer = undefined; };
  const schedule = () => { stop(); if (clock.listeners.size && visible()) clock.timer = setTimeout(tick, nextTickDelay(Date.now(), period)); };
  const tick = () => { clock.current = Date.now(); for (const listener of [...clock.listeners]) listener(); schedule(); };
  const onVisibility = () => { if (visible()) tick(); else stop(); };
  clocks.set(period, clock);
  return clock;
}

/** The shared clock of one period (tests read it; components call useNow). */
export const sharedClock = (everyMs: number) => clockOf(everyMs);

/**
 * The clock a `useNow(everyMs)` reader shares: one per whole period, so every reader of a period shares one timer and
 * one visibility listener. A period under a second, or not a number, takes the minute clock.
 */
export const clockFor = (everyMs: number): Clock => clockOf(Number.isFinite(everyMs) && everyMs >= 1000 ? Math.round(everyMs) : MINUTE);

const unsubscribed = () => () => {};

/**
 * Now, re-rendering on each whole `everyMs` (a minute by default) while the tab is visible. `running: false` reads the
 * time without re-rendering, for a moment whose words do not change with it or a countdown that is not running.
 */
export function useNow(everyMs: number = MINUTE, running = true): number {
  const clock = clockFor(everyMs);
  return useSyncExternalStore(running ? clock.subscribe : unsubscribed, clock.read, clock.read);
}
