// What a button does while its action runs, shared by Button and IconButton so neither can be clicked twice:
// it is disabled, says it is busy, and shows a spinner in place of its icon.

/** The props a button takes from `loading` and its own `disabled`. */
export function busyProps(loading: boolean | undefined, disabled: boolean | undefined): { disabled: boolean; 'aria-busy': true | undefined } {
  return { disabled: Boolean(disabled || loading), 'aria-busy': loading ? true : undefined };
}
