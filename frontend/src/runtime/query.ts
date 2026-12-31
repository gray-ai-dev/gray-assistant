import { QueryClient, type Query } from '@tanstack/react-query';
import type { Session } from './api';
import { opsRoleOf } from './ops-observers.ts';

export function createRuntimeQueryClient() {
  return new QueryClient({defaultOptions:{
    // Reads wait while the browser is offline and start again when it is back (`online`); a read that failed is read
    // again on reconnect (`recoverOnReconnect`). A read that answered is not re-read on reconnect unless it asks to be
    // (`live`, `refetchOnReconnect`), so a form edited against it is never replaced under the user.
    queries:{retry:false,staleTime:0,gcTime:5*60_000,refetchOnWindowFocus:false,refetchOnReconnect:recoverOnReconnect,networkMode:'online'},
    // Financial actions explicitly resume their own idempotent intent.
    mutations:{retry:false,networkMode:'always'},
  }});
}
/** The default reconnect rule: a read that failed (offline, a dropped connection) is read again once the network returns. */
export const recoverOnReconnect = (query: Pick<Query, 'state'>) => query.state.status === 'error';
export function resourceScope(session: Session | null) {
  return session ? JSON.stringify([session.principal.user_id,session.principal.workspace_id,session.principal.role,session.team_access?.permission_version ?? 0,session.team_access?.finance ?? false,session.global_admin,opsRoleOf(session)]) : 'anonymous';
}

/** Whether a cached read is of an operator route (`/ops/*`), which the passkey check of the session gates. A passed
 *  check reads these again (step-up.tsx). */
export const isOpsReadKey = (key: readonly unknown[]) => key[0] === 'resource' && typeof key[2] === 'string' && key[2].startsWith('/ops/');
/** Whether a cached paged list is of an operator route (usePages). Kept apart from isOpsReadKey on purpose (2026-12-15):
 *  an operator list is audited, every read writes an access audit row, so a passed check must not read it again by
 *  itself. A list refused until the check passed is read again by the page (useRetryAfterStepUp, or the person's
 *  Search), once. It is still dropped with the other operator reads once no page shows it (removeClosedOpsReads). */
export const isOpsListKey = (key: readonly unknown[]) => key[0] === 'pages' && typeof key[2] === 'string' && key[2].startsWith('/ops/');
/**
 * Drops the cached operator reads no page is showing, once the session's passkey check no longer reaches operator
 * routes (a read was refused, or the session says so). The next Operations page then starts empty behind its check
 * instead of painting the rows it showed before. A page still open keeps its rows under the check's dialog, so its
 * form is not lost.
 */
export function removeClosedOpsReads(client: QueryClient) {
  client.removeQueries({ predicate: query => (isOpsReadKey(query.queryKey) || isOpsListKey(query.queryKey)) && query.getObserversCount() === 0 });
}

/** The cache key of one shared read: the caller's scope, then the path with its query string. */
export const resourceKey = (scope: string, path: string) => ['resource', scope, path] as const;
/** The sidebar badge count of unanswered feedback problems for `scope` (an integer alone, no customer text).
 *  Uses `'resource'` so sign-out/scope changes drop it automatically, without an `/ops/` prefix so
 *  `removeClosedOpsReads` drops the cached feedback list on step-up lapse while keeping only the badge count. */
export const feedbackBadgeKey = (scope: string) => ['resource', scope, 'ops-feedback-badge'] as const;
/** The query parameters that name a page of a list, not the list: `before`, `cursor` (Ops → Card orders) and
 *  `debt_after` (Ops → Held funds). */
export const PAGE_PARAMS = ['before', 'cursor', 'debt_after'] as const;
/** A paged list without its page: the path with its page cursor (`PAGE_PARAMS`) taken out of the query string. */
export function listOf(path: string) {
  const at = path.indexOf('?'), params = new URLSearchParams(at < 0 ? '' : path.slice(at + 1));
  for (const name of PAGE_PARAMS) params.delete(name);
  const rest = params.toString();
  return `${at < 0 ? path : path.slice(0, at)}${rest ? `?${rest}` : ''}`;
}
/**
 * What a read shows while its answer is on the way: the page it showed before, when the new path is another page
 * of the same list for the same caller (same scope, same path and filters, another page cursor). Anything else starts
 * empty: another workspace's data, or rows that a changed filter no longer describes, are never shown as current.
 */
export function previousPage(scope: string, path: string) {
  return <T>(previous: T | undefined, query: Pick<Query, 'queryKey'> | undefined): T | undefined => {
    const [kind, was, from] = query?.queryKey ?? [];
    return kind === 'resource' && was === scope && typeof from === 'string' && from !== path && listOf(from) === listOf(path) ? previous : undefined;
  };
}
/**
 * What a read whose path changed (new terms, another model) shows while its answer is on the way: the last answer of
 * this read, when it was read for the same caller. Another workspace's data is never shown as current.
 */
export function sameScope(scope: string) {
  return <T>(previous: T | undefined, query: Pick<Query, 'queryKey'> | undefined): T | undefined => {
    const [kind, was] = query?.queryKey ?? [];
    return kind === 'resource' && was === scope ? previous : undefined;
  };
}
/** The part of a query's result the shared read hook (useResource) shows. */
export type ReadResult = { data: unknown; error: unknown; isLoading: boolean; isFetching: boolean; isPlaceholderData: boolean; isPaused?: boolean };
/**
 * What a read shows: `loading` only for a first read, a reload the page asked for (`reloading`) or another page of a
 * list, `error` its failure. A failed read with nothing to show that is read again goes back to `pending` in TanStack
 * Query, its error cleared, until it answers; `lastError` (the failure shown before) stays on screen meanwhile, so a
 * page that polls a record still missing keeps saying so and never flickers to its loading state, as data stays while
 * it is read again (stale-while-revalidate).
 */
export function readView(result: ReadResult, lastError: unknown, reloading: number): { loading: boolean; error: unknown } {
  const kept = !result.error && result.data === undefined && (result.isFetching || !!result.isPaused) && reloading === 0 ? lastError ?? null : null;
  // A first read that waits for the network (offline, `networkMode: 'online'`) is still a first read: it shows as one
  // and starts by itself when the browser is back online, rather than showing an empty page as if nothing were there.
  const waiting = !!result.isPaused && result.data === undefined && !result.error;
  return { loading: ((result.isLoading || waiting) && kept === null) || result.isPlaceholderData || reloading > 0, error: result.error ?? kept };
}
/** How often a live read is repeated while its page is open and visible. */
export const LIVE_INTERVAL_MS = 30_000;

/**
 * What keeps a read current without a Refresh button: TanStack Query repeats it on an interval while the tab is
 * visible, and at once when the tab regains focus or the network returns. Pass it for views that only show data.
 * Leave it out for a read a form edits against a version: there a silent refresh would let a save go through over a
 * change the user never saw. When `paused` is true, background interval, focus and reconnect refetches pause while
 * cached data and explicit actions remain intact.
 */
export const liveQuery = (interval = LIVE_INTERVAL_MS, paused = false) =>
  paused
    ? ({ refetchInterval: false, refetchOnWindowFocus: false, refetchOnReconnect: false } as const)
    : ({ refetchInterval: interval, refetchOnWindowFocus: true, refetchOnReconnect: true } as const);

/**
 * How often a read repeats itself: `true` every LIVE_INTERVAL_MS, a number of milliseconds, or a function of the value
 * shown (undefined before the first answer) and of how many answers it has had, that returns the next interval or
 * `false` to stop, e.g. fast while an order settles and not at all once it has.
 */
export type Live<T> = boolean | number | ((data: T | undefined, answers: number) => number | false);
/** What keeps one read current: `live`, and explicit focus and reconnect rules that win over what `live` implies. */
export type Freshness<T> = { live?: Live<T>; refetchOnWindowFocus?: boolean; refetchOnReconnect?: boolean };
/**
 * The TanStack Query options of a read's freshness (`liveQuery` for a fixed interval). A live read repeats on its
 * interval and on focus and reconnect; `refetchOnWindowFocus` / `refetchOnReconnect` given explicitly decide those two
 * (a form being edited passes false). `paused` (an enclosing gate) stops all three; explicit actions still read.
 */
export function freshness<T>({ live, refetchOnWindowFocus, refetchOnReconnect }: Freshness<T>, paused = false) {
  if (paused) return { refetchInterval: false, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
  const interval: number | false | ((query: Pick<Query<T>, 'state'>) => number | false) = typeof live === 'function'
    ? (query: Pick<Query<T>, 'state'>) => live(query.state.data, query.state.dataUpdateCount + query.state.errorUpdateCount)
    : live === true ? LIVE_INTERVAL_MS : typeof live === 'number' ? (live > 0 ? live : false) : false;
  const repeats = interval !== false;
  return {
    refetchInterval: interval,
    ...(refetchOnWindowFocus !== undefined || repeats ? { refetchOnWindowFocus: refetchOnWindowFocus ?? true } : null),
    ...(refetchOnReconnect !== undefined || repeats ? { refetchOnReconnect: refetchOnReconnect ?? true } : null),
  };
}

/** The options of one shared read. `read` fetches the path; the hook passes the API client. */
export function resourceQuery<T>(scope: string, path: string, read: (path: string, signal: AbortSignal) => Promise<T>) {
  return { queryKey: resourceKey(scope, path), queryFn: ({ signal }: { signal: AbortSignal }) => read(path, signal), placeholderData: previousPage(scope, path) };
}
