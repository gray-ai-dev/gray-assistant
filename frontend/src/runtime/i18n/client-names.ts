import type { Locale } from '../locale.ts';

// relay-stack.ts imports these from here, not from catalog.ts: the public source export follows imports, and catalog.ts would
// bring the console's other UI modules into it (ruled 2026-12-21).

/** Maximum client names written into a tooltip before summarizing the remainder. */
export const MAX_CLIENT_TOOLTIP_NAMES = 10;

/** Maximum client names written inline into a notice sentence before summarizing the remainder. */
export const MAX_CLIENT_NOTICE_NAMES = 5;

/**
 * Formats a list of client names bounded to `limit` items so popovers and inline notices stay readable:
 * - 1: `"Alpha"`
 * - 2: EN `"Alpha and Beta"`, ZH `"Alpha、Beta"`
 * - 3..limit: EN `"Alpha, Beta and Gamma"`, ZH `"Alpha、Beta、Gamma"`
 * - >limit: EN `"<first limit> and <remaining> more"`, ZH `"<first limit> 等 <total> 个客户端"`
 */
export function formatBoundedClientNames(
  names: readonly string[],
  lang: Locale,
  limit = MAX_CLIENT_TOOLTIP_NAMES,
): string {
  const clean = names.map(name => name.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0]!;
  if (lang === 'zh') {
    if (clean.length <= limit) return clean.join('、');
    return `${clean.slice(0, limit).join('、')} 等 ${clean.length} 个客户端`;
  }
  if (clean.length <= limit) return `${clean.slice(0, -1).join(', ')} and ${clean.at(-1)}`;
  return `${clean.slice(0, limit).join(', ')} and ${clean.length - limit} more`;
}
