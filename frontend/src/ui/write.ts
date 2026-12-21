// One write at a time for a form or a button that changes something on the server: the state it shows (busy, the
// refusal in words, the field the refusal names, a 412 conflict) and the runner that keeps it. Pure: no React, so
// node --test reads it directly (write.test.mjs); useWrite.ts holds it in a component.

/** What a form shows about its write. `failure` is the refusal as thrown, for a page that words it itself. */
export type WriteState = {
  readonly busy: boolean;
  /** The refusal in words; '' while there is none. Set also when the refusal names a field (see `formError`). */
  readonly error: string;
  /** The refusal's words by the form field it names (`error.field` of a 422), so the form marks that field. */
  readonly fieldErrors: Readonly<Record<string, string>>;
  /** The server refused because the record changed after the form read it (412). */
  readonly stale: boolean;
  readonly failure: unknown;
};

export const IDLE_WRITE: WriteState = Object.freeze({ busy: false, error: '', fieldErrors: Object.freeze({}), stale: false, failure: null });

/** A 412: the write named the version it read, and the record has moved on since. */
export const isPreconditionFailed = (error: unknown) => (error as { status?: unknown } | null)?.status === 412;

/**
 * The refusal's words under the field it names. Both API clients (runtime/api.ts, relay-ui/api.ts) put a 422's
 * `error.field` on the error they throw; a refusal without one names no field.
 */
export function fieldErrorsOf(error: unknown, message: string): Readonly<Record<string, string>> {
  const field = (error as { field?: unknown } | null)?.field;
  return typeof field === 'string' && field !== '' && message !== '' ? { [field]: message } : {};
}

/**
 * The refusal under the input for `field`: one naming the field itself, or a part of it (`windows.0.seconds` under
 * `windows`, `accepted_clients.1` under `accepted_clients`), as the console names a refused member of a list or
 * object by its path.
 */
export function fieldErrorAt(fieldErrors: Readonly<Record<string, string>>, field: string): string | undefined {
  if (fieldErrors[field] !== undefined) return fieldErrors[field];
  const key = Object.keys(fieldErrors).find(name => name.startsWith(`${field}.`));
  return key === undefined ? undefined : fieldErrors[key];
}

/**
 * The refusal a form shows above its buttons: none when the refusal names one of `fields`, which the form shows
 * under that field instead. A refusal naming a field the form does not render still shows here, so no refusal is
 * lost.
 */
export function formError(state: Pick<WriteState, 'error' | 'fieldErrors'>, fields: readonly string[]): string {
  return fields.some(field => fieldErrorAt(state.fieldErrors, field) !== undefined) ? '' : state.error;
}

export type WriteHooks = {
  update(state: WriteState): void;
  errorMessage(error: unknown): string;
  /** Runs the work behind a passkey check when the server asks for one, and again after it (step-up.tsx). */
  withStepUp?: <T>(work: () => Promise<T>) => Promise<T>;
  /** The person closed the passkey check: nothing was sent, so nothing is said. */
  isCancelled?(error: unknown): boolean;
  isStale?(error: unknown): boolean;
};

export type WriteRunner = {
  /**
   * Runs `work` unless a run is in flight: true when it finished and this run still owns the form. A second call in
   * the same frame (a double click, Enter twice) returns false at once, before React has rendered `busy`: the lock is
   * a value, not state.
   */
  run(work: () => Promise<void>): Promise<boolean>;
  /** The component went away (or StrictMode's trial unmount): a run in flight no longer writes the state. */
  reset(): void;
  /** A refusal the form found itself, before sending (a missing value). */
  fail(message: string, field?: string): void;
  clear(): void;
};

export function createWriteRunner(hooks: WriteHooks): WriteRunner {
  let state: WriteState = IDLE_WRITE;
  // Each run gets its own token; a run whose token is no longer `active` (the form was reset or unmounted while it
  // ran) changes nothing when it ends, so an old answer never overwrites a newer run's state.
  let active: symbol | null = null;
  const set = (next: WriteState) => { state = next; hooks.update(next); };
  const isStale = hooks.isStale ?? isPreconditionFailed;
  return {
    reset() {
      active = null;
      if (state.busy) set({ ...state, busy: false });
    },
    fail(message, field) {
      set({ ...IDLE_WRITE, busy: state.busy, error: message, fieldErrors: field ? { [field]: message } : {} });
    },
    clear() {
      if (state.error !== '' || state.stale || Object.keys(state.fieldErrors).length > 0 || state.failure !== null) set({ ...IDLE_WRITE, busy: state.busy });
    },
    async run(work) {
      if (active !== null) return false;
      const token = Symbol('write');
      active = token;
      set({ ...IDLE_WRITE, busy: true });
      try {
        await (hooks.withStepUp ? hooks.withStepUp(work) : work());
        if (active !== token) return false;
        set(IDLE_WRITE);
        return true;
      } catch (error) {
        if (active !== token) return false;
        if (hooks.isCancelled?.(error)) set(IDLE_WRITE);
        else if (isStale(error)) set({ ...IDLE_WRITE, stale: true, failure: error });
        else {
          const message = hooks.errorMessage(error);
          set({ ...IDLE_WRITE, error: message, fieldErrors: fieldErrorsOf(error, message), failure: error });
        }
        return false;
      } finally {
        if (active === token) active = null;
      }
    },
  };
}
