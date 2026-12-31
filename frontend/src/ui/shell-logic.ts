// Pure logic for the console shell: theme preference resolution, WAI-ARIA
// radiogroup keyboard navigation, Cmd+K route jump filtering, and breadcrumb
// compaction on narrow viewports. Zero DOM or React dependencies so Node tests
// exercise every edge case directly.

export type ThemePreference = 'light' | 'system' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_OPTIONS: readonly ThemePreference[] = ['light', 'system', 'dark'];

/** Parses a stored `gray-theme` preference safely. Unknown or absent values fall back to `'system'`. */
export function parseThemePreference(stored: string | null | undefined): ThemePreference {
  if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  return 'system';
}

/** Resolves a theme preference against the current OS color scheme. */
export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemDark ? 'dark' : 'light';
}

export type ShellJumpItem = {
  id: string;
  label: string;
  href: string;
  group: string;
  keywords?: readonly string[];
  badge?: string;
  current?: boolean;
};

function matchScore(item: ShellJumpItem, rawQuery: string, tokens: readonly string[]): number {
  const label = item.label.toLowerCase();
  const group = item.group.toLowerCase();
  const href = item.href.toLowerCase();
  const keywords = (item.keywords ?? []).map(k => k.toLowerCase());
  const haystack = [label, group, href, ...keywords];

  for (const token of tokens) {
    if (!haystack.some(part => part.includes(token))) return -1;
  }

  if (label === rawQuery) return 0;
  if (label.startsWith(rawQuery)) return 1;
  if (label.includes(rawQuery)) return 2;
  if (keywords.some(k => k.startsWith(rawQuery))) return 3;
  if (keywords.some(k => k.includes(rawQuery))) return 4;
  if (group.startsWith(rawQuery)) return 5;
  return 6;
}

/**
 * Filters and ranks jumpable routes across Customer, Provide, and Ops surfaces.
 * Multi-word queries require every token to match the label, group, href, or keywords.
 */
export function filterJumpItems<T extends ShellJumpItem>(items: readonly T[], query: string): T[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...items];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const scored: { item: T; score: number; order: number }[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const score = matchScore(item, normalized, tokens);
    if (score >= 0) scored.push({ item, score, order: i });
  }
  scored.sort((a, b) => a.score - b.score || a.order - b.order);
  return scored.map(entry => entry.item);
}

/** Computes the next highlighted index in a Cmd+K route-jump list. */
export function nextJumpIndex(current: number, key: string, count: number): number {
  if (count <= 0) return -1;
  switch (key) {
    case 'ArrowDown':
      return current < 0 ? 0 : (current + 1) % count;
    case 'ArrowUp':
      return current <= 0 ? count - 1 : current - 1;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return current;
  }
}

/**
 * Resolves the highlighted index in a Cmd+K route-jump list by item id so async list updates
 * (such as `private_pools_ui` arriving from `/config`) preserve the active selection instead
 * of jumping back to the first option. Falls back to `0` when the active id is unset or gone.
 */
export function resolveJumpIndex<T extends Pick<ShellJumpItem, 'id'>>(
  matches: readonly T[],
  activeId: string | null,
): number {
  if (matches.length === 0) return -1;
  if (activeId !== null) {
    const found = matches.findIndex(item => item.id === activeId);
    if (found >= 0) return found;
  }
  return 0;
}

export type TopBarCrumb = {
  id: string;
  label: string;
  href?: string;
};

/**
 * Keeps parent context visible on narrow viewports via a compact back-crumb
 * instead of hiding every ancestor crumb.
 */
export function compactCrumbs(
  crumbs: readonly TopBarCrumb[],
  narrow: boolean,
): { back: TopBarCrumb | null; items: readonly TopBarCrumb[] } {
  if (!narrow || crumbs.length <= 1) return { back: null, items: crumbs };
  return {
    back: crumbs[crumbs.length - 2]!,
    items: [crumbs[crumbs.length - 1]!],
  };
}
