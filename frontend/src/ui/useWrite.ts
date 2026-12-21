import { useEffect, useRef, useState } from 'react';
import { createWriteRunner, fieldErrorAt, formError, IDLE_WRITE, isPreconditionFailed, type WriteHooks, type WriteRunner, type WriteState } from './write';

export type WriteOptions = Partial<Pick<WriteHooks, 'withStepUp' | 'isCancelled' | 'isStale'>> & {
  /** The refusal in the page's words; by default the error's own message. */
  errorMessage?(error: unknown): string;
};

const ownMessage = (error: unknown) => error instanceof Error && error.message ? error.message : 'Something went wrong. Try again.';

/**
 * One write at a time for a form or an action button (write.ts): `run(work)` sends once however fast it is pressed,
 * and says whether it went through; `busy`, `error`, `fieldErrors` and `stale` describe the last run. A run that ends
 * after the component unmounted changes nothing. The options are read at each run, so they may change between
 * renders (a step-up context that mounts later).
 *
 * Wire `busy` to the form's submit button (`loading`) and to the layer's `closeDisabled`, `fieldError(name)` to the
 * named `<Field error>`, and `formError([...names])` to the notice above the buttons.
 */
export function useWrite(options: WriteOptions = {}) {
  const [state, setState] = useState<WriteState>(IDLE_WRITE);
  const latest = useRef(options);
  latest.current = options;
  const runner = useRef<WriteRunner | null>(null);
  runner.current ??= createWriteRunner({
    update: setState,
    errorMessage: error => (latest.current.errorMessage ?? ownMessage)(error),
    withStepUp: work => latest.current.withStepUp ? latest.current.withStepUp(work) : work(),
    isCancelled: error => latest.current.isCancelled?.(error) ?? false,
    isStale: error => (latest.current.isStale ?? isPreconditionFailed)(error),
  });
  const write = runner.current;
  useEffect(() => () => write.reset(), [write]);
  return {
    ...state,
    run: write.run,
    fail: write.fail,
    clear: write.clear,
    fieldError: (name: string): string | undefined => fieldErrorAt(state.fieldErrors, name),
    formError: (fields: readonly string[]) => formError(state, fields),
  };
}

export type Write = ReturnType<typeof useWrite>;
