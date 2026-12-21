// Reading a wire value's words from a table. The server's enums grow before every page learns the new value, and a
// value such as "constructor" names an inherited property, not a row: `table[value]` would hand back undefined or a
// function, and `.label` or `.toLowerCase()` on it takes the page down. Only the table's own rows count.

/** The table's own entry for `key`, or `fallback` when `key` is not one of its rows. */
export function entryOf<K extends string, V, F = V>(table: Readonly<Record<K, V>>, key: string | null | undefined, fallback: F): V | F {
  return typeof key === 'string' && Object.hasOwn(table, key) ? table[key as K] : fallback;
}
