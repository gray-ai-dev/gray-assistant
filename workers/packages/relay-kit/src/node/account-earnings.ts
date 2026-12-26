/**
 * The relay's read of its own per-account net earnings and official list-price spend on Gray:
 *
 * `POST <stack.report_origin>/v1/lane-stack/account-earnings` with
 * `{"request": {"relay_id", "issued_ms", "nonce", "range"}, "signature": "<128 hex>"}`: the relay key's Ed25519 over
 * `stackAccountEarningsMessage(request)` (`@gray/control`), the construction of `panel-view.ts`.
 * `issued_ms` is this machine's clock, which Gray takes within five minutes of its own; `nonce` is 32 hex digits of
 * randomness and is not stored (a read).
 *
 * Nothing here throws for what Gray or the network does: the result says it with a closed code so the local page keeps
 * working when Gray does not answer or runs an older console.
 */
import { bytesToLowerHex, ed25519Sign } from "@gray/attest";
import {
  STACK_PANEL_VIEW_NONCE_PATTERN,
  stackAccountEarningsMessage,
  stackAccountEarningsReportSchema,
  stackAccountEarningsSignedSchema,
  type StackAccountEarningsRange,
  type StackAccountEarningsReport,
  type StackAccountEarningsRequest,
} from "@gray/control";
import { get, isObject, parsePlain, toJsonString, type Json, type JsonObject } from "@gray/json";
import { RelayKitError } from "../errors.ts";
import type { LoadedRelayConfig } from "./config-file.ts";
import { defaultPost, type StackPost } from "./stack.ts";

export const ACCOUNT_EARNINGS_PATH = "/v1/lane-stack/account-earnings";

/** The request a read sends: the relay, this machine's clock, a fresh nonce, and the requested lookback range. */
export function accountEarningsRequest(input: {
  readonly relayId: string;
  readonly issuedMs: number;
  readonly random: (length: number) => Uint8Array;
  readonly range: StackAccountEarningsRange;
}): StackAccountEarningsRequest {
  const nonce = bytesToLowerHex(input.random(16));
  if (!STACK_PANEL_VIEW_NONCE_PATTERN.test(nonce)) throw new RelayKitError("usage", "the account-earnings nonce is not 32 hex digits");
  return { relay_id: input.relayId, issued_ms: Math.trunc(input.issuedMs), nonce, range: input.range };
}

/** The signed request body, checked against the console's own schema before it is sent. */
export async function signedAccountEarningsRequest(request: StackAccountEarningsRequest, seed: Uint8Array): Promise<JsonObject> {
  const signature = bytesToLowerHex(await ed25519Sign(seed, stackAccountEarningsMessage(request)));
  if (!stackAccountEarningsSignedSchema.safeParse({ request, signature }).success) throw new RelayKitError("usage", "the account-earnings request is not the console's shape");
  return { request: { ...request, issued_ms: BigInt(request.issued_ms) }, signature };
}

export type AccountEarningsResult =
  | { readonly ok: true; readonly report: StackAccountEarningsReport }
  | { readonly ok: false; readonly code: string; readonly status: number | null };

export interface AccountEarningsOptions {
  readonly config: LoadedRelayConfig;
  /** The relay key's seed. */
  readonly seed: Uint8Array;
  readonly nowMs: number;
  readonly random: (length: number) => Uint8Array;
  readonly range: StackAccountEarningsRange;
  /** One POST; global `fetch` when absent, a fake in the tests. */
  readonly post?: StackPost;
}

/** Gray's error code (`{"error": {"code": …}}`), or null. Only a closed lower-case word is passed on. */
function errorCodeOf(text: string): string | null {
  try {
    const error = get(parsePlain(text) as Json, "error");
    const code = isObject(error) ? get(error, "code") : null;
    return typeof code === "string" && /^[a-z0-9_]{1,64}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** Read the relay's per-account earnings and official list-price spend from Gray, once. */
export async function readAccountEarnings(options: AccountEarningsOptions): Promise<AccountEarningsResult> {
  const stack = options.config.daemon.stack;
  if (stack === null) return { ok: false, code: "no_stack", status: null };
  let body: string;
  try {
    body = toJsonString(
      await signedAccountEarningsRequest(
        accountEarningsRequest({ relayId: options.config.daemon.relayId, issuedMs: options.nowMs, random: options.random, range: options.range }),
        options.seed,
      ),
    );
  } catch {
    return { ok: false, code: "request_invalid", status: null };
  }
  let answer: { readonly status: number; readonly text: string };
  try {
    answer = await (options.post ?? defaultPost)(`${stack.reportOrigin}${ACCOUNT_EARNINGS_PATH}`, body);
  } catch {
    return { ok: false, code: "unreachable", status: null };
  }
  if (answer.status !== 200) return { ok: false, code: errorCodeOf(answer.text) ?? `http_${answer.status}`, status: answer.status };
  let value: unknown;
  try {
    value = parsePlain(answer.text);
  } catch {
    return { ok: false, code: "bad_answer", status: 200 };
  }
  const parsed = stackAccountEarningsReportSchema.safeParse(value);
  if (!parsed.success) return { ok: false, code: "bad_answer", status: 200 };
  return { ok: true, report: parsed.data };
}
