import { bytesToLowerHex, ed25519VerifyHex, lowerHexBytes, sha256BareHex, utf8Bytes } from "@gray/attest";
import { z } from "zod";
import { LANE_RELAY_ID_PATTERN } from "./endpoint.ts";

/**
 * The relay tunnel (docs/relay-tunnel.md): gray-assistant keeps an outbound connection to Gray's rendezvous, and the
 * rendezvous forwards every TLS connection whose SNI is the relay's name, `<label>.<zone>`, over it without
 * terminating TLS. This file is the contract the three parties share:
 *
 * - the relay's name: `tunnelLabel(relay_id)` under the relays zone, the same in relay-kit (which asks for the
 *   certificate), the console (which publishes the relay's label) and the rendezvous (which routes it); a relay the
 *   console marks opaque uses the label the console mints for it (`mintOpaqueTunnelLabel`), and the other two follow
 *   the label the console published;
 * - the login gray-assistant signs with the relay key and sends as the tunnel client's metadata, which the rendezvous's
 *   plugin verifies before the relay may claim its name (`verifyTunnelLogin`);
 * - the agent status's `tunnel` word.
 */

/**
 * frps's shared token (frp's `auth.method = "token"`), the same on the rendezvous and in every gray-assistant. It is not a
 * secret and authenticates nothing: frps needs a value both sides hold, and the plugin verifies every login itself.
 */
export const RENDEZVOUS_FRP_TOKEN = "gray-rendezvous";

/** The agent's tunnel, as the agent status reports it: its one proxy is registered at the rendezvous, or it is not. */
export const TUNNEL_STATES = ["connected", "down"] as const;
export type TunnelState = (typeof TUNNEL_STATES)[number];

/** An LDH label as RFC 1123 §2.1 has it, lower case (DNS compares case-insensitively, so one spelling per name). */
const LDH_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Labels this prefix starts are derived from a relay id (`tunnelLabel`); no relay id is ever one as it is. */
export const TUNNEL_DERIVED_LABEL_PREFIX = "x-";
/** The domain the derived label's hash starts with, so the hash can be read as nothing else. */
export const TUNNEL_LABEL_DOMAIN = "gray-tunnel-label/v1";

/**
 * An opaque label: `x-` and 32 lower-case hex digits (34 octets, an LDH label). Every derived label (`tunnelLabel`) has
 * this form too, so the form alone says only "no readable id here".
 */
export const OPAQUE_TUNNEL_LABEL_PATTERN = /^x-[0-9a-f]{32}$/;

/** The opaque-label key: 32 bytes as 64 lower-case hex digits (`openssl rand -hex 32`). */
export const TUNNEL_LABEL_KEY_PATTERN = /^[0-9a-f]{64}$/;

/**
 * A relay's opaque label: `x-` and the first 32 hex digits of HMAC-SHA256(key, `gray-tunnel-label/v1\n` || id), or null
 * for a string that is no relay id or a key that is not `TUNNEL_LABEL_KEY_PATTERN`.
 *
 * The relay's name, and the certificate it asks for (which Certificate Transparency logs publish), then never spells the
 * relay id, and someone who knows the id cannot compute the label without the key. Only the console holds the key and
 * mints labels; it publishes each relay's label in the relay's tunnel registration and pairing answer, and the
 * rendezvous and relay-kit take the label from there (`tunnelLabelAccepted`).
 *
 * The key never rotates: a new key gives every opaque relay a new name, which breaks the token URL its VM measured at
 * deploy and every link to it.
 */
export async function mintOpaqueTunnelLabel(relayId: string, keyHex: string): Promise<string | null> {
  const keyBytes = TUNNEL_LABEL_KEY_PATTERN.test(keyHex) ? lowerHexBytes(keyHex) : null;
  if (!LANE_RELAY_ID_PATTERN.test(relayId) || keyBytes === null) return null;
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8Bytes(`${TUNNEL_LABEL_DOMAIN}\n${relayId}`)));
  return `${TUNNEL_DERIVED_LABEL_PREFIX}${bytesToLowerHex(mac.subarray(0, 16))}`;
}

/** Whether `label` is the opaque label `keyHex` mints for `relayId` (`mintOpaqueTunnelLabel`); false without a valid key. */
export async function isOpaqueTunnelLabelFor(relayId: string, label: string, keyHex: string): Promise<boolean> {
  if (!OPAQUE_TUNNEL_LABEL_PATTERN.test(label)) return false;
  return (await mintOpaqueTunnelLabel(relayId, keyHex)) === label;
}

/**
 * The relay's own DNS label under the relays zone, or null for a string that is no relay id. A relay id that is a
 * lower-case LDH label is its own label. Every other id (upper case, `_`, `.`, `:`, more than 63 characters) gets
 * `x-` and the first 32 hex digits of SHA-256(`gray-tunnel-label/v1\n` || id), so two relays never share a name:
 * - an id starting `x-` is never its own label, so no relay can pick an id equal to another's derived label;
 * - nor is an R-LDH label (hyphens in the third and fourth places, RFC 5890 §2.3.1), which includes the `xn--`
 *   A-labels a browser shows as Unicode: a relay's name must read in the address bar as it is.
 * A relay the console marks opaque uses its minted label instead (`mintOpaqueTunnelLabel`).
 */
export function tunnelLabel(relayId: string): string | null {
  if (!LANE_RELAY_ID_PATTERN.test(relayId)) return null;
  if (LDH_LABEL.test(relayId) && !relayId.startsWith(TUNNEL_DERIVED_LABEL_PREFIX) && relayId.slice(2, 4) !== "--") return relayId;
  return `${TUNNEL_DERIVED_LABEL_PREFIX}${sha256BareHex(utf8Bytes(`${TUNNEL_LABEL_DOMAIN}\n${relayId}`)).slice(0, 32)}`;
}

/**
 * Whether a party without the key (the rendezvous, relay-kit) takes `label` as the one the console issued `relayId`:
 * its own label (`tunnelLabel`), or an opaque one (`OPAQUE_TUNNEL_LABEL_PATTERN`). Any other label, a readable one in
 * particular, is refused. Which opaque label belongs to which relay is the console's to say: it mints from the relay id,
 * and the rendezvous takes the label only from the console's registration for that relay id.
 */
export function tunnelLabelAccepted(relayId: string, label: string): boolean {
  const own = tunnelLabel(relayId);
  return own !== null && (label === own || OPAQUE_TUNNEL_LABEL_PATTERN.test(label));
}

/**
 * Labels no relay may hold (owner, 2026-10-29: every relay shares one zone, `provider.usefallback.com`, so a relay's
 * name must never read as one of Gray's own or as a mail or network service). No maintained list fits: the npm
 * candidates (`reserved-subdomains` 1.0.4, last released 2021-01; `reserved-usernames` 1.1.6, 2019-03) are unmaintained
 * multi-tenant word lists, so the list is short and each group has its reason:
 *
 * - Gray's own service names, and those it may use: a page at `console.<zone>` or `login.<zone>` would pass for Gray's;
 * - mail role names (RFC 2142 §4–§5) and mail clients' discovery names (`autodiscover`, `autoconfig`): a certificate
 *   or a page for them reads as the zone's mail service;
 * - network services found by name: `wpad` (a browser whose DNS search domain is the zone asks `wpad.<zone>` for its
 *   proxy), `isatap`, name servers and `localhost` (RFC 6761 §6.3).
 *
 * Exact labels only: a prefix rule (`gray-…`) would refuse Gray-prefixed relay names (e.g. `gray-relay-1`) and many honest names.
 */
export const TUNNEL_RESERVED_LABELS: readonly string[] = Object.freeze([
  // Gray's own and its likely service, brand, and infrastructure names.
  "www", "api", "app", "console", "dashboard", "panel", "portal", "login", "signin", "signup", "auth", "oauth", "sso",
  "account", "accounts", "admin", "ops", "status", "docs", "help", "support", "billing", "pay", "payments", "wallet",
  "credit", "credits", "gray", "usefallback", "fallback", "provider", "providers", "relay", "relays", "tunnel",
  "rendezvous", "lane", "lanes", "gateway", "gw", "entry", "bridge", "agent", "assistant", "releases", "verify",
  "attest", "receipt", "receipts", "model", "models", "catalog", "cdn", "static", "assets", "blog", "security", "trust",
  "staging", "prod", "production", "dev", "test", "internal", "root", "system", "metrics", "health", "healthz",
  "readyz", "well-known",
  // Mail role names (RFC 2142) and discovery names.
  "mail", "email", "smtp", "imap", "pop", "pop3", "mx", "webmail", "autodiscover", "autoconfig", "postmaster", "hostmaster",
  "webmaster", "abuse", "noc",
  // Network services found by name.
  "wpad", "isatap", "ns", "ns1", "ns2", "dns", "localhost",
]);
const RESERVED_LABEL_SET = new Set(TUNNEL_RESERVED_LABELS);

/**
 * The canonical lower-case label form of `relayId` for reservation checks: lower-cased with leading and trailing
 * relay-id punctuation (`.`, `_`, `:`, `-`) stripped. Returns null for strings that are not valid relay ids or strip
 * to empty.
 */
export function canonicalRelayLabel(relayId: string): string | null {
  if (!LANE_RELAY_ID_PATTERN.test(relayId)) return null;
  const canonical = relayId.toLowerCase().replace(/^[._:-]+|[._:-]+$/g, "");
  return canonical === "" ? null : canonical;
}

/** Whether no relay may hold `label` under the shared zone (`TUNNEL_RESERVED_LABELS`), case-insensitively. */
export function tunnelLabelReserved(label: string): boolean {
  return RESERVED_LABEL_SET.has(label.toLowerCase());
}

/**
 * Whether `relayId` names a reserved label (`TUNNEL_RESERVED_LABELS`), either directly as its tunnel label or after
 * case-folding and stripping leading/trailing relay-id punctuation (so `"WwW"`, `"www."`, `"Panel"`, `"AGENT"`,
 * `"Admin"`, and `"Api"` are refused alongside lowercase exact labels). The console refuses such a relay id when
 * creating a new relay stack or assigning a new relay id on an endpoint (`lane_stack_relay_id_reserved`), while
 * keeping pre-existing `lane_stack_relays` rows working across edits and tunnel registrations.
 */
export function relayIdReserved(relayId: string): boolean {
  const label = tunnelLabel(relayId);
  if (label === null) return false;
  if (tunnelLabelReserved(label)) return true;
  const canonical = canonicalRelayLabel(relayId);
  return canonical !== null && tunnelLabelReserved(canonical);
}

/**
 * A relays zone: a lower-case DNS name of at least two LDH labels, short enough that every name under it fits
 * (253 octets with a 63-octet label in front, RFC 1035 §2.3.4).
 */
export function isTunnelZone(zone: string): boolean {
  if (zone.length < 3 || zone.length > 253 - 64) return false;
  const labels = zone.split(".");
  return labels.length >= 2 && labels.every((label) => LDH_LABEL.test(label));
}

/** The relay's name, `<label>.<zone>`; null for a relay id with no label or a zone that is none. */
export function tunnelName(relayId: string, zone: string): string | null {
  const label = tunnelLabel(relayId);
  return label === null ? null : tunnelNameOf(label, zone);
}

/** `<label>.<zone>` for a label the console issued (its own or a minted one); null for a zone that is none or a label that is no LDH label. */
export function tunnelNameOf(label: string, zone: string): string | null {
  return LDH_LABEL.test(label) && isTunnelZone(zone) ? `${label}.${zone}` : null;
}

/** Retired Gray relay-tunnel zones replaced by `provider.gray.ai` and `provider-staging.gray.ai`. */
export const RETIRED_TUNNEL_ZONES: Readonly<Record<string, string>> = Object.freeze({
  "provider.usefallback.com": "provider.gray.ai",
  "provider-staging.usefallback.com": "provider-staging.gray.ai",
});

/** The first line of the signed login: what the signature is for, so it can be read as nothing else. */
export const TUNNEL_LOGIN_DOMAIN = "gray-tunnel-login/v1";
/**
 * The longest a login may be valid for. The tunnel client sends the same login again on each reconnect, and
 * gray-assistant starts it afresh with a new login once a reconnect is refused; ten minutes keeps a short network break
 * a reconnect, while a login copied out of the rendezvous's memory or logs claims the name for that long at most.
 */
export const TUNNEL_LOGIN_MAX_LIFETIME_MS = 10 * 60_000;
/** How far ahead of the rendezvous's clock `issued_ms` may be (the agent status allows five minutes; this is tighter). */
export const TUNNEL_LOGIN_MAX_FUTURE_MS = 60_000;

/**
 * The login, as the tunnel client's metadata carries it (frp `metadatas`: a map of strings, sent with the login and
 * kept with the session): one member per field, so nothing in it needs quoting in the client's config.
 */
export const TUNNEL_LOGIN_METAS = {
  relayId: "gray_relay_id",
  name: "gray_name",
  issuedMs: "gray_issued_ms",
  expiresMs: "gray_expires_ms",
  nonce: "gray_nonce",
  signature: "gray_signature",
} as const;

/**
 * The login's optional ticket meta: a console-signed tunnel ticket (`@gray/control/tunnel-ticket`, purpose `assistant`,
 * audience the rendezvous's host) that an opaque relay's agent fetches before each login. The rendezvous sends it on
 * with its registry read, the one read the console answers for such a relay. It is outside the signed login: the
 * console signed it, and it names the relay.
 */
export const TUNNEL_LOGIN_TICKET_META = "gray_ticket";

/** The login's ticket (`TUNNEL_LOGIN_TICKET_META`), or null when there is none or it is not a ticket's shape. */
export function tunnelLoginTicket(metas: unknown): string | null {
  if (typeof metas !== "object" || metas === null) return null;
  const value = (metas as Record<string, unknown>)[TUNNEL_LOGIN_TICKET_META];
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,1024}$/.test(value) ? value : null;
}

export interface TunnelLogin {
  readonly relay_id: string;
  /** The name the relay claims, `<label>.<zone>`. */
  readonly name: string;
  readonly issued_ms: number;
  readonly expires_ms: number;
  /** 16 random bytes in hex, so no two logins are the same bytes. */
  readonly nonce: string;
}

const msSchema = z.string().regex(/^(0|[1-9][0-9]{0,15})$/).transform(Number);
const metasSchema = z.object({
  [TUNNEL_LOGIN_METAS.relayId]: z.string().regex(LANE_RELAY_ID_PATTERN),
  [TUNNEL_LOGIN_METAS.name]: z.string().min(1).max(253).regex(/^[a-z0-9.-]+$/),
  [TUNNEL_LOGIN_METAS.issuedMs]: msSchema,
  [TUNNEL_LOGIN_METAS.expiresMs]: msSchema,
  [TUNNEL_LOGIN_METAS.nonce]: z.string().regex(/^[0-9a-f]{32}$/),
  [TUNNEL_LOGIN_METAS.signature]: z.string().regex(/^[0-9a-f]{128}$/),
});

/** The bytes the relay signs: the domain and each field on a line of its own, integers in decimal. No field holds a newline. */
export function tunnelLoginMessage(login: TunnelLogin): Uint8Array {
  return utf8Bytes([TUNNEL_LOGIN_DOMAIN, login.relay_id, login.name, String(login.issued_ms), String(login.expires_ms), login.nonce].join("\n"));
}

/** The client's metadata for a login and its signature (128 hex). */
export function tunnelLoginMetas(login: TunnelLogin, signatureHex: string): Record<string, string> {
  return {
    [TUNNEL_LOGIN_METAS.relayId]: login.relay_id,
    [TUNNEL_LOGIN_METAS.name]: login.name,
    [TUNNEL_LOGIN_METAS.issuedMs]: String(login.issued_ms),
    [TUNNEL_LOGIN_METAS.expiresMs]: String(login.expires_ms),
    [TUNNEL_LOGIN_METAS.nonce]: login.nonce,
    [TUNNEL_LOGIN_METAS.signature]: signatureHex,
  };
}

/** Why a login is refused; each is one word the rendezvous returns and logs, never a value from the login. */
export const TUNNEL_LOGIN_REFUSALS = ["malformed", "unknown_relay", "name_mismatch", "not_yet_valid", "expired", "lifetime", "signature"] as const;
export type TunnelLoginRefusal = (typeof TUNNEL_LOGIN_REFUSALS)[number];

export type TunnelLoginVerdict =
  | { readonly ok: true; readonly relayId: string; readonly label: string; readonly name: string }
  | { readonly ok: false; readonly code: TunnelLoginRefusal };

/** The login's relay id, for the caller that looks up the key before it verifies; null for metadata that is no login. */
export function tunnelLoginRelayId(metas: unknown): string | null {
  const parsed = metasSchema.safeParse(metas);
  return parsed.success ? parsed.data[TUNNEL_LOGIN_METAS.relayId] : null;
}

/**
 * Verify a login against the relay's Ed25519 key (its stack endpoints' lane record, `signing_public_key`, 64 hex),
 * the rendezvous's zone and clock. The relay may claim exactly `<label>.<zone>`, where `label` is the one its registration
 * names (`tunnelRegistrationSchema`), else `tunnelLabel(relay_id)`; a registered label neither the relay's own nor
 * opaque (`tunnelLabelAccepted`) is refused as `name_mismatch`. `publicKeyHex` null is a relay the registry does not have.
 */
export async function verifyTunnelLogin(
  metas: unknown,
  options: { readonly publicKeyHex: string | null; readonly zone: string; readonly nowMs: number; readonly label?: string },
): Promise<TunnelLoginVerdict> {
  const parsed = metasSchema.safeParse(metas);
  if (!parsed.success) return { ok: false, code: "malformed" };
  const login: TunnelLogin = {
    relay_id: parsed.data[TUNNEL_LOGIN_METAS.relayId],
    name: parsed.data[TUNNEL_LOGIN_METAS.name],
    issued_ms: parsed.data[TUNNEL_LOGIN_METAS.issuedMs],
    expires_ms: parsed.data[TUNNEL_LOGIN_METAS.expiresMs],
    nonce: parsed.data[TUNNEL_LOGIN_METAS.nonce],
  };
  if (options.publicKeyHex === null) return { ok: false, code: "unknown_relay" };
  const label = options.label ?? tunnelLabel(login.relay_id);
  if (label === null || !tunnelLabelAccepted(login.relay_id, label) || !isTunnelZone(options.zone)) return { ok: false, code: "name_mismatch" };
  const name = `${label}.${options.zone}`;
  if (login.name !== name) return { ok: false, code: "name_mismatch" };
  if (login.expires_ms <= login.issued_ms || login.expires_ms - login.issued_ms > TUNNEL_LOGIN_MAX_LIFETIME_MS) return { ok: false, code: "lifetime" };
  if (login.issued_ms > options.nowMs + TUNNEL_LOGIN_MAX_FUTURE_MS) return { ok: false, code: "not_yet_valid" };
  if (login.expires_ms <= options.nowMs) return { ok: false, code: "expired" };
  const valid = await ed25519VerifyHex(options.publicKeyHex, tunnelLoginMessage(login), parsed.data[TUNNEL_LOGIN_METAS.signature]).catch(() => false);
  if (!valid) return { ok: false, code: "signature" };
  return { ok: true, relayId: login.relay_id, label, name };
}

/** What the console publishes for one relay at `GET /v1/lane-stack/relays/{relay_id}/tunnel`: public values only. */
export const tunnelRegistrationSchema = z
  .object({
    relay_id: z.string().regex(LANE_RELAY_ID_PATTERN),
    label: z.string().regex(LDH_LABEL),
    signing_public_key: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type TunnelRegistration = z.infer<typeof tunnelRegistrationSchema>;
