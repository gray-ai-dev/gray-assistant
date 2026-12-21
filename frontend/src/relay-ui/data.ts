// Reads of the local page: TanStack Query over `read`, as the console's `useResource` is. A view that only shows data
// keeps itself current (`live`), faster while something is on its way (a seal, a sign-in, a doctor run), so the page
// needs no Refresh button. A read that comes back signed out sends the whole page to its sign-in screen.
import { useRef, useState } from 'react';
import { QueryClient, useQuery, useQueryClient, type Query } from '@tanstack/react-query';
import { readView } from '../runtime/query.ts';
import { ApiError, read, type Session, type SignInView } from './api.ts';

/** How often a view refreshes while nothing is in flight. */
export const LIVE_MS = 15_000;
/** And while it waits for gray-assistant to finish something it started. */
export const BUSY_MS = 2_000;

/** The part of a read's result its screen shows (TanStack Query's result, or a QueryObserver's). */
export type LocalResult<T> = { data: T | undefined; error: ApiError | null; isLoading: boolean; isFetching: boolean };

/**
 * What a read shows: `loading` for its first read, or a retry the operator asked for while it has nothing to show
 * (`reloading`), and `error` its failure. A failed read repeated in the background goes back to pending in TanStack
 * Query, its error cleared; the failure shown before (`lastError`) stays on screen meanwhile, so the view never flickers
 * to its skeleton (runtime/query.ts readView). A reload after a write, with data on screen, stays quiet: the data stays.
 */
export function localView<T>(result: LocalResult<T>, lastError: ApiError | null, reloading: number): { loading: boolean; error: ApiError | null } {
  const view = readView({ ...result, isPlaceholderData: false }, lastError, result.data === undefined ? reloading : 0);
  return { loading: view.loading, error: (view.error as ApiError | null) ?? null };
}

/** The failure a read keeps showing: its own while it has one, none once it has data. */
export const keptError = <T>(result: LocalResult<T>, previous: ApiError | null): ApiError | null => result.error ?? (result.data !== undefined ? null : previous);

/**
 * The page's session read (App). Signed out is an answer (null), not a failure: a failed read with no data goes back to
 * pending each time it is repeated, which unmounted the sign-in screen into a skeleton every 15 s and whenever the
 * operator came back to the tab, and wiped a pasted sign-in code. Signed out, the read is not repeated on a timer or on
 * focus: this tab moves on when it signs in (the sign-in invalidates every read) or is reloaded, so a sign-in in another
 * tab shows here only then.
 */
export function sessionQuery(readSession: (signal: AbortSignal) => Promise<Session> = signal => read<Session>('session', signal)) {
  return {
    queryKey: ['session'],
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Session | null> => {
      try {
        return await readSession(signal);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'signed_out') return null;
        throw error;
      }
    },
    refetchInterval: (query: Query<Session | null, ApiError>) => (query.state.data === null ? false : LIVE_MS),
    refetchOnWindowFocus: (query: Query<Session | null, ApiError>) => query.state.data !== null,
  } as const;
}

export type SessionScreen = 'loading' | 'sign-in' | 'unreachable' | 'signed-in';

/** Which screen the session read puts up: loading, the sign-in, gray-assistant unreachable, or the page itself. */
export function sessionScreen(result: LocalResult<Session | null>, lastError: ApiError | null, authLoading: boolean): SessionScreen {
  const view = localView(result, lastError, 0);
  const signedOut = result.data === null;
  if (view.loading || (signedOut && authLoading)) return 'loading';
  if (signedOut) return 'sign-in';
  if (view.error || !result.data) return 'unreachable';
  return 'signed-in';
}

/**
 * How often an account's sign-in is read: fast while gray-assistant works on it, not at all once it has settled or is
 * gone (404: gray-assistant restarted, or it ended long ago), where reading it every 2 s swapped "That sign-in ended"
 * and the steps on screen.
 */
export const signInPoll = (data: SignInView | undefined, error: ApiError | null): number | false =>
  error?.status === 404 ? false : !data || data.state === 'starting' || data.state === 'prompt' || data.state === 'working' ? BUSY_MS : false;

/**
 * A reload the page asks for (Try again, or after a write) starts a fresh read: a background read already in flight is
 * cancelled, since it may have been answered before the write and would show the old answer until the next poll.
 */
export const reloadRead = (query: { refetch(options?: { cancelRefetch?: boolean }): Promise<unknown> }): Promise<unknown> => query.refetch({ cancelRefetch: true });

export function useLocal<T>(path: string, options: { live?: number | ((data: T | undefined, error: ApiError | null) => number | false); enabled?: boolean } = {}) {
  const client = useQueryClient();
  const query = useQuery<T, ApiError>({
    queryKey: [path],
    queryFn: async ({ signal }) => {
      try {
        return await read<T>(path, signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) void client.invalidateQueries({ queryKey: ['session'] });
        throw error;
      }
    },
    refetchInterval: typeof options.live === 'function' ? query => (options.live as (data: T | undefined, error: ApiError | null) => number | false)(query.state.data, query.state.error) : options.live ?? LIVE_MS,
    refetchOnWindowFocus: true,
    enabled: options.enabled ?? true,
  });
  // A failure stays on screen while the read is repeated in the background (localView), for this path only.
  const [reloading, setReloading] = useState(0);
  const shown = useRef<{ path: string; error: ApiError | null }>({ path, error: null });
  if (shown.current.path !== path) shown.current = { path, error: null };
  const view = localView(query, shown.current.error, reloading);
  shown.current.error = keptError(query, shown.current.error);
  return {
    data: query.data ?? null,
    /** The first read only: a background refresh keeps the data on screen. */
    loading: view.loading,
    error: view.error,
    updatedAt: query.dataUpdatedAt || null,
    reload: async () => {
      setReloading(count => count + 1);
      try { await reloadRead(query); } finally { setReloading(count => count - 1); }
    },
    set: (data: T) => client.setQueryData([path], data),
  };
}

/**
 * After a write: the account file changed and gray-assistant started sending it to the VM, so the reads of the accounts,
 * the proxies and the push start over (the push's state shows in the shell at once).
 */
export function useChanged(): () => Promise<void> {
  const client = useQueryClient();
  return async () => {
    await Promise.all(['accounts', 'proxies', 'push'].map(key => client.invalidateQueries({ queryKey: [key] })));
  };
}

// A sign-in under way belongs to the page, not to one screen: leaving an account and coming back finds it again, and
// the add form hands a new subscription account to its sign-in steps. Kept in memory only (a reload starts over).
const signInSessions = new Map<string, string>();
const signInWanted = new Set<string>();
export const signInSession = (accountId: string): string | null => signInSessions.get(accountId) ?? null;
export function keepSignInSession(accountId: string, session: string | null) {
  if (session === null) signInSessions.delete(accountId);
  else signInSessions.set(accountId, session);
}
/** The add form asks for the new account's sign-in to start once its screen opens; the screen takes the request once. */
export const wantSignIn = (accountId: string) => { signInWanted.add(accountId); };
export const takeSignIn = (accountId: string): boolean => signInWanted.delete(accountId);

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // A signed-out or refused read is an answer, not a network blip; only a missing server is retried.
        retry: (count: number, error: unknown) => error instanceof ApiError && error.code === 'unreachable' && count < 2,
        staleTime: 1_000,
      },
    },
  });
}

/** Now, from the one clock of every page (src/ui/useNow.ts): it ticks on each whole `everyMs` while the tab is visible. */
export { useNow } from '../ui/useNow.ts';
