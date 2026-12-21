// Whether a form holds input not yet saved (a form layer's `dirty`, `useDirtyGuard`): its draft compared with the draft
// it opened with, by value, so a draft rebuilt with the same values is no change.

/** Two drafts of plain data hold the same values: objects member by member (a member set to undefined reads as one
 *  left out), arrays item by item, dates by their time, anything else by identity. */
export function sameDraft(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => sameDraft(item, b[i]));
  }
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (!plain(a) || !plain(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) if (!sameDraft(left[key], right[key])) return false;
  return true;
}

const plain = (value: object) => { const proto = Object.getPrototypeOf(value); return proto === Object.prototype || proto === null; };

/** The draft differs from the one the form opened with. `ignore` names top-level members that hold no input (which
 *  sections are expanded, a key the page stamps). */
export function changedSince<T extends object>(opened: T, current: T, ignore: readonly (keyof T)[] = []): boolean {
  if (!ignore.length) return !sameDraft(opened, current);
  const skip = new Set<PropertyKey>(ignore);
  const kept = (draft: T) => Object.fromEntries(Object.entries(draft).filter(([key]) => !skip.has(key)));
  return !sameDraft(kept(opened), kept(current));
}
