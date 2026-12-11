/**
 * Relay-signed tunnel ticket client (`POST <stack.report_origin>/v1/lane-stack/tunnel-ticket`):
 *
 * Before opening `wss://<entry>/v1/peer/tunnel/<relay>`, `gray-assistant` signs a short request with the relay's
 * Ed25519 key and asks Gray's console for a fresh 60-second single-use ticket (`x-gray-tunnel-ticket`), which admits
 * the tunnel into the entry's reserved authenticated pool.
 *
 * Graceful fallback: if the console does not have ticket signing configured yet (503), is older than the route (404),
 * or cannot be reached within 5 s, `createTunnelTicketProvider` returns `null` so `openPeerTunnel` falls back to the
 * entry's bounded public pool rather than breaking delivery or doctor checks.
 */
import { randomBytes } from "node:crypto";
import { bytesToLowerHex, ed25519Sign } from "@gray/attest";
import { STACK_PANEL_VIEW_NONCE_PATTERN } from "@gray/control";
import {
  isValidTunnelTicketAudience,
  LANE_STACK_TUNNEL_TICKET_PATH,
  stackTunnelTicketAnswerSchema,
  stackTunnelTicketMessage,
  stackTunnelTicketReportSchema,
  type StackTunnelTicketRequest,
} from "@gray/control/tunnel-ticket";
import { get, isObject, parsePlain, toJsonString, type Json, type JsonObject } from "@gray/json";
import { readCappedText } from "@gray/json/read-capped";
import { RELAY_KIT_VERSION } from "../endpoints.ts";
import { RelayKitError } from "../errors.ts";
import type { LoadedRelayConfig } from "./config-file.ts";
import { httpsRequestOnce } from "./https.ts";
import type { TunnelTicketProvider } from "./peer-tunnel.ts";
import type { StackPost } from "./stack.ts";

export const TUNNEL_TICKET_PATH = LANE_STACK_TUNNEL_TICKET_PATH;

/** Short timeout so an unreachable console never stalls a tunnel open past the public-pool fallback. */
const TUNNEL_TICKET_TIMEOUT_MS = 5_000;
const TUNNEL_TICKET_ANSWER_MAX_BYTES = 8 * 1024;

/** Exponential backoff bounds when the console signals tunnel tickets are unavailable (503 / 404 / 429). */
export const TUNNEL_TICKET_BACKOFF_INITIAL_MS = 5_000;
export const TUNNEL_TICKET_BACKOFF_MAX_MS = 60_000;

/** Returns whether a failed ticket answer should pause follow-up ticket requests instead of retrying every tunnel open. */
export function shouldBackoffTunnelTicketResult(result: TunnelTicketResult): boolean {
  return !result.ok && (result.status === 503 || result.status === 404 || result.status === 429);
}

/** Pure exponential backoff delay (`5 s -> 10 s -> 20 s -> 40 s -> 60 s` cap) for consecutive unavailable answers. */
export function nextTunnelTicketBackoffMs(consecutiveFailures: number): number {
  if (!Number.isFinite(consecutiveFailures) || consecutiveFailures < 1) return 0;
  const shift = Math.min(Math.trunc(consecutiveFailures) - 1, 10);
  return Math.min(TUNNEL_TICKET_BACKOFF_INITIAL_MS * 2 ** shift, TUNNEL_TICKET_BACKOFF_MAX_MS);
}

export type RelayTunnelTicketPurpose = "assistant" | "health";

/** Build one unsigned ticket request for `relayId`. */
export function tunnelTicketRequest(input: {
  readonly relayId: string;
  readonly issuedMs: number;
  readonly purpose: RelayTunnelTicketPurpose;
  readonly aud?: string;
  readonly random: (length: number) => Uint8Array;
}): StackTunnelTicketRequest {
  const nonce = bytesToLowerHex(input.random(16));
  if (!STACK_PANEL_VIEW_NONCE_PATTERN.test(nonce)) throw new RelayKitError("usage", "the tunnel-ticket nonce is not 32 hex digits");
  return {
    relay_id: input.relayId,
    issued_ms: Math.trunc(input.issuedMs),
    nonce,
    purpose: input.purpose,
    ...(input.aud === undefined ? {} : { aud: input.aud }),
  };
}

/** Sign the ticket request with the relay key's seed and validate against the console's own schema. */
export async function signedTunnelTicketRequest(request: StackTunnelTicketRequest, seed: Uint8Array): Promise<JsonObject> {
  const signature = bytesToLowerHex(await ed25519Sign(seed, stackTunnelTicketMessage(request)));
  if (!stackTunnelTicketReportSchema.safeParse({ request, signature }).success) {
    throw new RelayKitError("usage", "the tunnel-ticket request is not the console's shape");
  }
  return {
    request: {
      relay_id: request.relay_id,
      issued_ms: BigInt(request.issued_ms),
      nonce: request.nonce,
      purpose: request.purpose,
      ...(request.aud === undefined ? {} : { aud: request.aud }),
    },
    signature,
  };
}

export type TunnelTicketResult =
  | { readonly ok: true; readonly ticket: string; readonly expiresAt: number }
  | { readonly ok: false; readonly code: string; readonly status: number | null };

export interface FetchTunnelTicketOptions {
  readonly config: LoadedRelayConfig;
  readonly seed: Uint8Array;
  readonly purpose: RelayTunnelTicketPurpose;
  readonly aud?: string;
  readonly nowMs: number;
  readonly random: (length: number) => Uint8Array;
  /** Optional private CA when the console uses a private certificate (used only when `post` is omitted). */
  readonly ca?: string;
  /** One POST; uses fetch (or pinned-CA HTTPS) when omitted. */
  readonly post?: StackPost;
}

function errorCodeOf(text: string): string | null {
  try {
    const error = get(parsePlain(text) as Json, "error");
    const code = isObject(error) ? get(error, "code") : null;
    return typeof code === "string" && /^[a-z0-9_]{1,64}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

function defaultTicketPost(ca?: string): StackPost {
  return async (url, body) => {
    if (ca !== undefined && url.startsWith("https:")) {
      const response = await httpsRequestOnce({
        url,
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", "user-agent": `gray-assistant/${RELAY_KIT_VERSION}` },
        body: new TextEncoder().encode(body),
        ca,
        timeoutMs: TUNNEL_TICKET_TIMEOUT_MS,
        maxResponseBytes: TUNNEL_TICKET_ANSWER_MAX_BYTES,
      });
      return { status: response.status, text: new TextDecoder("utf-8", { fatal: false, ignoreBOM: false }).decode(response.body) };
    }
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "user-agent": `gray-assistant/${RELAY_KIT_VERSION}` },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(TUNNEL_TICKET_TIMEOUT_MS),
    });
    return { status: response.status, text: await readCappedText(response, TUNNEL_TICKET_ANSWER_MAX_BYTES) };
  };
}

/** Request one fresh 60-second tunnel ticket from Gray's console. Never throws for network or console refusals. */
export async function fetchTunnelTicket(options: FetchTunnelTicketOptions): Promise<TunnelTicketResult> {
  const stack = options.config.daemon.stack;
  if (stack === null) return { ok: false, code: "no_stack", status: null };
  let body: string;
  try {
    const req = tunnelTicketRequest({
      relayId: options.config.daemon.relayId,
      issuedMs: options.nowMs,
      purpose: options.purpose,
      ...(options.aud === undefined ? {} : { aud: options.aud }),
      random: options.random,
    });
    body = toJsonString(await signedTunnelTicketRequest(req, options.seed));
  } catch {
    return { ok: false, code: "request_invalid", status: null };
  }
  let answer: { readonly status: number; readonly text: string };
  try {
    answer = await (options.post ?? defaultTicketPost(options.ca))(`${stack.reportOrigin}${TUNNEL_TICKET_PATH}`, body);
  } catch {
    return { ok: false, code: "unreachable", status: null };
  }
  if (answer.status !== 200) {
    return { ok: false, code: errorCodeOf(answer.text) ?? `http_${answer.status}`, status: answer.status };
  }
  let parsedJson: unknown;
  try {
    parsedJson = parsePlain(answer.text);
  } catch {
    return { ok: false, code: "bad_answer", status: 200 };
  }
  const checked = stackTunnelTicketAnswerSchema.safeParse(parsedJson);
  if (!checked.success) return { ok: false, code: "bad_answer", status: 200 };
  return { ok: true, ticket: checked.data.ticket, expiresAt: checked.data.expires_at };
}

export interface TunnelTicketProviderOptions {
  readonly config: LoadedRelayConfig;
  readonly seed: Uint8Array;
  readonly purpose: RelayTunnelTicketPurpose;
  readonly now?: () => number;
  /** Optional monotonic clock for backoff windows; defaults to `now` when provided, else `performance.now()`. */
  readonly monoNow?: () => number;
  readonly random?: (length: number) => Uint8Array;
  readonly ca?: string;
  readonly post?: StackPost;
}

/**
 * Returns a per-upgrade `TunnelTicketProvider` that mints a fresh single-use ticket scoped to the entry hostname
 * being dialed, and degrades cleanly to `null` (public tunnel pool) whenever the console does not issue one.
 *
 * When the console answers 503 / 404 / 429 (e.g. `lane_stack_tunnel_ticket_unavailable` when ticket signing is not
 * enabled yet), follow-up ticket requests back off exponentially from 5 s up to 60 s and immediately fall back to
 * `null` during the window; a subsequent 200 resets the backoff.
 */
export function createTunnelTicketProvider(options: TunnelTicketProviderOptions): TunnelTicketProvider {
  const now = options.now ?? (() => Date.now());
  const monoNow = options.monoNow ?? (options.now !== undefined ? options.now : () => performance.now());
  const random = options.random ?? ((length: number) => new Uint8Array(randomBytes(length)));
  let consecutiveBackoffFailures = 0;
  let backoffUntilMonoMs: number | null = null;
  let recoveryProbeInFlight = false;

  return async (tunnel) => {
    if (options.config.daemon.stack === null) return null;
    if (tunnel.relayId !== options.config.daemon.relayId) return null;
    const beforeMonoMs = monoNow();
    if (backoffUntilMonoMs !== null) {
      const remainingMs = backoffUntilMonoMs - beforeMonoMs;
      if (remainingMs > 0 && remainingMs <= TUNNEL_TICKET_BACKOFF_MAX_MS) return null;
      // Window elapsed or wall-clock stepped backward past the max backoff bound; allow one probe.
      backoffUntilMonoMs = null;
    }
    const isRecoveryProbe = consecutiveBackoffFailures > 0;
    if (isRecoveryProbe && recoveryProbeInFlight) return null;
    if (isRecoveryProbe) recoveryProbeInFlight = true;

    let aud = "lane";
    try {
      const host = new URL(tunnel.entry).hostname.toLowerCase();
      if (isValidTunnelTicketAudience(host)) aud = host;
    } catch {
      aud = "lane";
    }
    try {
      const result = await fetchTunnelTicket({
        config: options.config,
        seed: options.seed,
        purpose: options.purpose,
        aud,
        nowMs: now(),
        random,
        ...(options.ca === undefined ? {} : { ca: options.ca }),
        ...(options.post === undefined ? {} : { post: options.post }),
      });
      if (result.ok) {
        consecutiveBackoffFailures = 0;
        backoffUntilMonoMs = null;
        return result.ticket;
      }
      if (shouldBackoffTunnelTicketResult(result)) {
        consecutiveBackoffFailures += 1;
        backoffUntilMonoMs = monoNow() + nextTunnelTicketBackoffMs(consecutiveBackoffFailures);
      } else if (isRecoveryProbe) {
        backoffUntilMonoMs = monoNow() + nextTunnelTicketBackoffMs(consecutiveBackoffFailures);
      }
      return null;
    } finally {
      if (isRecoveryProbe) recoveryProbeInFlight = false;
    }
  };
}
