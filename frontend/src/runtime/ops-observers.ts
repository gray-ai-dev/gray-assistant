export type OpsRole = 'admin' | 'observer' | null;

/** Operations role of the signed-in session: `'admin'` for a global administrator, `'observer'` for a read-only Operations Business Observer, or `null`. */
export function opsRoleOf(session: { readonly global_admin?: boolean; readonly ops_role?: OpsRole } | null | undefined): OpsRole {
  if (!session) return null;
  if (session.global_admin === true) return 'admin';
  return session.ops_role === 'admin' || session.ops_role === 'observer' ? session.ops_role : null;
}

export interface ObserverSuggestion {
  readonly value: string;
  readonly label?: string;
}

export interface OpsObserverEntry {
  readonly user_id: string;
  readonly email: string | null;
  readonly display_name: string | null;
  readonly granted_by: string;
  readonly granted_by_email: string | null;
  readonly reason: string;
  readonly created_at_ms: number;
}

export interface ObserverMemberCandidate {
  readonly user_id: string;
  readonly email?: string | null;
  readonly display_name?: string | null;
}

export type ObserverTargetResolution =
  | { readonly ok: true; readonly userId: string }
  | { readonly ok: false; readonly error: 'empty' | 'email_not_found' };

/**
 * Resolves an operator's target input (an account email looked up from loaded members, or a direct user ID)
 * to a canonical `user_id`. Pure helper so unit tests verify lookup behavior without a DOM.
 */
export function resolveObserverTargetUserId(
  rawInput: string,
  members: readonly ObserverMemberCandidate[],
): ObserverTargetResolution {
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: false, error: 'empty' };
  if (trimmed.includes('@')) {
    const needle = trimmed.toLowerCase();
    const match = members.find((m) => typeof m.email === 'string' && m.email.trim().toLowerCase() === needle);
    if (!match) return { ok: false, error: 'email_not_found' };
    return { ok: true, userId: match.user_id };
  }
  return { ok: true, userId: trimmed };
}

/**
 * Builds deduplicated autocomplete suggestions from loaded console members, excluding users who already hold
 * observer access. Caps at 12 entries so the popup stays scannable.
 */
export function buildObserverSuggestions(
  rawQuery: string,
  members: readonly ObserverMemberCandidate[],
  existingObserverIds: ReadonlySet<string>,
): ObserverSuggestion[] {
  const q = rawQuery.trim().toLowerCase();
  const byUser = new Map<string, ObserverMemberCandidate>();
  for (const m of members) {
    if (existingObserverIds.has(m.user_id)) continue;
    const prev = byUser.get(m.user_id);
    if (!prev || (!prev.email && m.email)) byUser.set(m.user_id, m);
  }
  const suggestions: ObserverSuggestion[] = [];
  for (const user of byUser.values()) {
    const email = user.email?.trim() ?? '';
    const displayName = user.display_name?.trim() ?? '';
    const value = email || user.user_id;
    const searchable = `${email} ${displayName} ${user.user_id}`.toLowerCase();
    if (q && !searchable.includes(q)) continue;
    const labelParts = email ? [displayName, user.user_id].filter(Boolean) : [displayName].filter(Boolean);
    suggestions.push({
      value,
      ...(labelParts.length > 0 ? { label: labelParts.join(' · ') } : {}),
    });
    if (suggestions.length >= 12) break;
  }
  return suggestions;
}
