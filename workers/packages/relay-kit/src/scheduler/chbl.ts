/**
 * Consistent Hashing with Bounded Loads (CHBL) account selection for sticky `X-Gray-Conversation`
 * routing.
 *
 * Pure, zero-I/O helper shared by the reference scheduler (`ReferenceScheduler` in `"chbl"` mode)
 * and direct library callers. Uses weighted Rendezvous (HRW) hashing over SHA-256 so:
 * - A conversation deterministically maps to the same account for a `(vendor, model)` pool, keeping
 *   the vendor's prompt cache warm across turns.
 * - Account weights are honored proportionally (`-ln(u) / weight` exponential racing).
 * - Removing or cooling one account preserves the exact relative order of all remaining accounts
 *   and returns traffic to the primary account as soon as it recovers.
 * - Per-account bounded-load ceilings (`ceil(loadFactor * (totalInFlight + 1) * weight / totalWeight)`)
 *   spill hot bursts deterministically to the next account in hash order without rejecting while
 *   capacity exists.
 *
 * Raw conversation values are never included in errors or returned metadata.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";

/** The HTTP header carrying Gray's opaque per-conversation affinity token. */
export const CONVERSATION_HEADER = "x-gray-conversation";

/** Default CHBL bounded-load factor (25% headroom above weighted mean load). */
export const DEFAULT_CHBL_LOAD_FACTOR = 1.25;

/** Valid inclusive bounds for the CHBL bounded-load factor. */
export const MIN_CHBL_LOAD_FACTOR = 1;
export const MAX_CHBL_LOAD_FACTOR = 10;

/** Maximum accepted length (ASCII bytes) for an opaque conversation identifier. */
export const MAX_CONVERSATION_ID_LENGTH = 256;

const CHBL_DOMAIN = "gray-chbl-v1";
const TWO_POW_32 = 4_294_967_296;
const TWO_POW_52 = 4_503_599_627_370_496;
const CEIL_EPSILON = 1e-12;

/** Minimal account snapshot needed to rank and load-bound candidates. */
export interface ChblCandidate {
  readonly id: string;
  readonly weight: number | bigint;
  readonly inFlight: number;
  readonly maxConcurrency: number | bigint;
}

/** Tuning knobs for {@link selectAccountChbl}. */
export interface ChblSelectOptions {
  /** Bounded-load multiplier (`>= 1`, default {@link DEFAULT_CHBL_LOAD_FACTOR}). */
  readonly loadFactor?: number;
}

/**
 * Validate and normalize an opaque `X-Gray-Conversation` value.
 *
 * Accepts a single trimmed non-empty printable ASCII token up to {@link MAX_CONVERSATION_ID_LENGTH}
 * characters. Returns `null` when absent, empty, repeated/non-string, oversized, or containing
 * whitespace/control bytes, signaling callers to fall back to non-sticky selection.
 */
export function normalizeConversationId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_CONVERSATION_ID_LENGTH) return null;
  for (let index = 0; index < trimmed.length; index += 1) {
    const code = trimmed.charCodeAt(index);
    if (code < 0x21 || code > 0x7e) return null;
  }
  return trimmed;
}

/** Validate a CHBL bounded-load factor; throws `RangeError` if outside `[1, 10]` or non-finite. */
export function assertValidChblLoadFactor(loadFactor: number): number {
  if (typeof loadFactor !== "number" || !Number.isFinite(loadFactor) || loadFactor < MIN_CHBL_LOAD_FACTOR || loadFactor > MAX_CHBL_LOAD_FACTOR) {
    throw new RangeError(`chblLoadFactor must be a finite number in [${MIN_CHBL_LOAD_FACTOR}, ${MAX_CHBL_LOAD_FACTOR}]`);
  }
  return loadFactor;
}

/**
 * Compute the bounded-load ceiling for one eligible account after admitting the incoming request.
 *
 * For equal weights (`weight / totalWeight === 1 / eligibleCount`), this simplifies identically to
 * `ceil(loadFactor * (totalInFlight + 1) / eligibleCount)`. Always at least `1`.
 */
export function chblCeiling(totalInFlight: number, weight: number, totalWeight: number, loadFactor: number = DEFAULT_CHBL_LOAD_FACTOR): number {
  const raw = (loadFactor * (totalInFlight + 1) * weight) / totalWeight;
  return Math.max(1, Math.ceil(raw - CEIL_EPSILON));
}

/**
 * Rank candidates in deterministic weighted Rendezvous (HRW) hash order for `(poolKey, conversationId)`.
 *
 * Input order does not affect output order; equal scores tie-break lexicographically by `id`.
 */
export function chblOrder<T extends Pick<ChblCandidate, "id" | "weight">>(
  candidates: readonly T[],
  poolKey: string,
  conversationId: string,
): T[] {
  const scored: { readonly item: T; readonly score: number }[] = [];
  for (const item of candidates) {
    const weight = positiveWeight(item.weight);
    if (weight === null) continue;
    scored.push({ item, score: weightedRendezvousScore(poolKey, conversationId, item.id, weight) });
  }
  scored.sort((left, right) => {
    if (left.score !== right.score) return left.score - right.score;
    return left.item.id < right.item.id ? -1 : left.item.id > right.item.id ? 1 : 0;
  });
  return scored.map((entry) => entry.item);
}

/**
 * Select one account from `candidates` using Consistent Hashing with Bounded Loads.
 *
 * - Returns `undefined` when `rawConversationId` is absent/invalid (caller falls back to non-sticky
 *   selection) or when no candidate has a positive weight and a free `maxConcurrency` slot.
 * - Otherwise walks eligible candidates in deterministic weighted Rendezvous hash order for
 *   `(poolKey, conversationId)` and returns the first candidate strictly below its bounded-load
 *   ceiling (`inFlight < ceiling`).
 * - If every candidate were at or above its bounded-load ceiling while still below hard cap, falls
 *   back to the least-loaded eligible candidate (by `inFlight / weight`, then `inFlight`, then hash
 *   order) so capacity is never spuriously declined.
 */
export function selectAccountChbl<T extends ChblCandidate>(
  candidates: readonly T[],
  poolKey: string,
  rawConversationId: unknown,
  options: ChblSelectOptions = {},
): T | undefined {
  const loadFactor = assertValidChblLoadFactor(options.loadFactor ?? DEFAULT_CHBL_LOAD_FACTOR);
  const conversationId = normalizeConversationId(rawConversationId);
  if (conversationId === null) return undefined;

  const eligible: { readonly item: T; readonly weight: number; readonly score: number }[] = [];
  let totalInFlight = 0;
  let totalWeight = 0;
  for (const item of candidates) {
    const weight = positiveWeight(item.weight);
    if (weight === null) continue;
    if (!belowHardCap(item.inFlight, item.maxConcurrency)) continue;
    eligible.push({
      item,
      weight,
      score: weightedRendezvousScore(poolKey, conversationId, item.id, weight),
    });
    totalInFlight += item.inFlight;
    totalWeight += weight;
  }
  if (eligible.length === 0) return undefined;

  eligible.sort((left, right) => {
    if (left.score !== right.score) return left.score - right.score;
    return left.item.id < right.item.id ? -1 : left.item.id > right.item.id ? 1 : 0;
  });

  for (const entry of eligible) {
    const ceiling = chblCeiling(totalInFlight, entry.weight, totalWeight, loadFactor);
    if (entry.item.inFlight < ceiling) return entry.item;
  }

  // Defensive least-loaded fallback: guarantees no spurious decline while capacity exists.
  let best = eligible[0]!;
  let bestRatio = best.item.inFlight / best.weight;
  for (let index = 1; index < eligible.length; index += 1) {
    const candidate = eligible[index]!;
    const ratio = candidate.item.inFlight / candidate.weight;
    if (ratio < bestRatio || (ratio === bestRatio && candidate.item.inFlight < best.item.inFlight)) {
      best = candidate;
      bestRatio = ratio;
    }
  }
  return best.item;
}

function positiveWeight(weight: number | bigint): number | null {
  if (typeof weight === "bigint") {
    if (weight < 1n) return null;
    const num = Number(weight);
    return Number.isFinite(num) ? num : Number.MAX_VALUE;
  }
  if (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0) return null;
  return weight;
}

function belowHardCap(inFlight: number, maxConcurrency: number | bigint): boolean {
  if (!Number.isSafeInteger(inFlight) || inFlight < 0) return false;
  if (typeof maxConcurrency === "bigint") {
    return maxConcurrency >= 1n && BigInt(inFlight) < maxConcurrency;
  }
  return Number.isFinite(maxConcurrency) && maxConcurrency >= 1 && inFlight < maxConcurrency;
}

function lengthPrefixed(value: string): string {
  return `${utf8ToBytes(value).length}:${value}`;
}

function weightedRendezvousScore(poolKey: string, conversationId: string, accountId: string, weight: number): number {
  const preimage = `${CHBL_DOMAIN}\0${lengthPrefixed(poolKey)}\0${lengthPrefixed(conversationId)}\0${lengthPrefixed(accountId)}`;
  const digest = sha256(utf8ToBytes(preimage));
  // 52-bit uniform in (0, 1): (uint52 + 0.5) / 2^52 is exact in float64 and strictly inside (0, 1).
  const hi20 = ((digest[0]! << 12) | (digest[1]! << 4) | (digest[2]! >>> 4)) >>> 0;
  const lo32 = ((digest[3]! << 24) | (digest[4]! << 16) | (digest[5]! << 8) | digest[6]!) >>> 0;
  const uint52 = hi20 * TWO_POW_32 + lo32;
  const uniform = (uint52 + 0.5) / TWO_POW_52;
  return -Math.log(uniform) / weight;
}
