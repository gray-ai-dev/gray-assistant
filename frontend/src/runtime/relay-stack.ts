// The relay stack panel (/provider/stack): the console's /provider/lane-stacks operations
// (workers/console/src/lane-stack/contract.ts; docs/confidential-lane-supply-implementation.md sections 8 and 9 E),
// the words for their values, and the forms' conversions to the bodies the API takes. A relay runs its own software
// as a private image in Gray's confidential VM; this panel holds what the VM serves it, never a secret (S29). Pure data
// and functions, so `node --test` loads it directly.
import type { KmsLeaseOutcome } from '../../../workers/packages/lane-wire/src/stack-health.ts';
import type { PoolPairState, RelayPoolState } from '../../../workers/packages/dark-pool/src/rfq-constants.ts';
import { endpointProtocolLabel } from './endpoint-protocols.ts';
import { formatBoundedClientNames, MAX_CLIENT_TOOLTIP_NAMES } from './i18n/client-names.ts';
import { COMPATIBLE_VENDORS, compatibleRows, type CompatibleVendor } from './lane-vendors.ts';
import type { Locale } from './locale.ts';
import type { Status } from './provider-status.ts';
import { utf8Length } from '../../../workers/packages/control/src/text.ts';
import { formatUtcHour, formatZoneOffset } from '../ui/time.ts';

export type StackVendor = 'anthropic' | 'openai' | 'chatgpt_codex' | CompatibleVendor;
export const STACK_VENDORS: readonly StackVendor[] = ['anthropic', 'openai', 'chatgpt_codex', ...COMPATIBLE_VENDORS.map(v => v.id)];
export const VENDOR_LABEL: Readonly<Record<StackVendor, string>> = { anthropic: 'Anthropic', openai: 'OpenAI', chatgpt_codex: 'ChatGPT Codex', ...compatibleRows(v => v.name) };
export const vendorLabel = (vendor: string | null, lang: Locale = 'en') =>
  vendor && vendor in VENDOR_LABEL ? VENDOR_LABEL[vendor as StackVendor] : vendor ?? (lang === 'zh' ? '未知供应商' : 'Unknown vendor');

export type StackWindow = { seconds: number; max_requests: number; max_tokens: number };
/** `expires_ms` is null when the relay set no expiry for its registry token (relay standard v1.7). */
export type StackIssue = { issue_id: string; issued_ms: number; expires_ms: number | null; compose_hash: string; quote_sha256: string; received_ms: number };
/** A restart of the relay's app it asked for (S53): after `gray-assistant stack rollout`, `rollback` or `restart`. */
export type StackRestartRequest = {
  request_id: string; relay_id: string; app_id: string; reason: 'rollout' | 'rollback' | 'restart'; image: string | null;
  issued_ms: number; received_ms: number; status: 'pending' | 'done' | 'failed' | 'superseded'; settled_ms: number | null; detail: string | null;
};
/** What the panel reads of the relay's health: the VM's latest report, with the image this boot runs (S55). */
export type StackVmHealth = { vm: {
  reported_ms: number; relay_image: string | null;
  /** relay-stack-health.ts `KmsLease` / `VmRefusals` (Brief 23); absent from older consoles. */
  kms_lease?: { serving: boolean; lease_until_s: number | null; last_check_s: number | null; last_outcome: KmsLeaseOutcome | null; refused_reason: string | null; last_error?: string | null } | null;
  vm_refusals?: { total: number; by: { reason: string; route_class: string; count: number }[] } | null;
} | null };
/** A deployment's place in one buyer's private pool (the console's relay record, lane-stack/contract.ts `private_pool`). */
export type StackPrivatePool = {
  rfq_id: string | null;
  /** Being checked, every model ready (the pool starts at go_live_at_ms), serving, or out of it. */
  state: RelayPoolState;
  go_live_at_ms: number | null;
  sla_deadline_ms: number | null;
  models: { model: string; protocol: string }[];
  pairs: { model: string; protocol: string; state: PoolPairState }[];
};

export type StackRelay = {
  relay_id: string; token_url: string | null; registry: string | null; image: string | null;
  /** Reserved for a private pool (Brief 9 P0-C): its prices are the pool's, and its setup ends at ready. */
  private_pool?: StackPrivatePool | null;
  settings: Record<string, unknown>;
  /** Who inserts the relay's appended texts (relay standard v1.7): its container, or Gray's entry in the VM. */
  appends_by: AppendsBy;
  /** Egress's upkeep of each account (`own_calls`): how often it reads rate limits and lists models. */
  own_calls: OwnCalls;
  /**
   * The lane instance's values Gray publishes for the relay's lane.instances (S12): its dstack app ID, origin and node
   * KMS CA key. Null until Gray fills them; the panel shows them and never edits them.
   */
  app_id: string | null; lane_origin: string | null; kms_ca_pubkey: string | null;
  /** Why the lane is not served the configuration as it stands (two routes for one protocol and model, more appended
   *  texts than one request carries); null when it is. */
  config_problem: string | null;
  /** The configuration's version: it grows with every change of what the lane is served, and is each write's precondition. */
  version: number;
  created_ms: number; updated_ms: number;
  /** The workspace's endpoints whose lane record names this relay with mode stack. */
  endpoints: { id: string; name: string; enabled: boolean; vendor: StackVendor | null }[];
  last_pull_token_issue: StackIssue | null;
  /**
   * The first part of the configuration the lane lacks to serve the relay, or `ready` (the console computes it, so the
   * list and the relay's page agree); relay-stack-state.ts laneState adds the gateway's view of the routes.
   */
  lane_state?: 'config_refused' | 'no_endpoint' | 'endpoints_disabled' | 'no_models' | 'no_accounts' | 'accounts_paused' | 'no_account_for_models' | 'ready';
  /** How gray-assistant is paired with this record (S57, relay-stack-pairing.ts); absent from consoles before pairing. */
  pairing?: StackPairing;
  /**
   * 2 when the relay paired with a contract of its own on Base (docs/design/relay-no-always-on-host.md 13.11 P5b): its
   * releases are decided there, on the Releases tab. 1, or absent from consoles before it, otherwise.
   */
  phase?: 1 | 2;
  /** The phase Gray runs the relay on now: a paired relay below it pairs gray-assistant again; absent from consoles before it. */
  phase_wanted?: 1 | 2;
  /**
   * When the registry token gray-assistant hands the VM ends (ms): `registry_expires_at` of the apply or the pairing, then
   * the date `deliver`, `accounts push` or `registry set` reports. Null when the relay set none; absent from consoles before it.
   */
  registry_expires_ms?: number | null;
  /**
   * Gray took the relay out of routing for a non-compliant change to a request or an answer
   * (docs/design/relay-ejection.md); null while it routes, absent from consoles before it.
   */
  ejection?: StackEjection | null;
  /**
   * Where Gray's notices reach the relay's people (the console's contact.ts): `reachable` once an alert e-mail address
   * is confirmed or a webhook is set, `pending` the address that waits for its code, `saved` the address kept
   * unverified where Gray sends no e-mail, `named` when the relay has any address or webhook. Absent from consoles
   * before it.
   */
  contact?: StackContact;
  /** The relay's messages in the console (Gray's notices, on the Messages tab) this member has not seen. Absent from consoles before it. */
  messages?: { unread: number };
};
export type StackContact = { reachable: boolean; pending: string | null; saved?: string | null; named: boolean };
/** An open ejection (`LaneStackEjection`): what the relay's software did, on which request and when; never a value. */
export type StackEjection = {
  violation_id: string;
  kind: 'request' | 'answer';
  code: 'stack_rewrite_refused' | 'stack_header_refused' | 'event_mismatch' | 'event_unrecorded' | 'event_hold_bound' | 'body_mismatch';
  /** The protected body member (`/model`) or the header a request violation named; null for an answer. */
  field: string | null;
  /** Gray's request id (x-request-id) it was found on, or null. */
  request_id: string | null;
  /** When the VM found it, to the minute. */
  at_minute_ms: number;
  ejected_ms: number;
  /** What the relay's software did, in the console's words. */
  reason: string;
  fix: string;
  /** Where the relay asks Gray to restore it (LANE_STACK_EJECTION_CONTACT), null while none is configured; absent from consoles before it. */
  contact?: { text: string; href: string } | null;
};
/** The title over an ejection, the same on Overview and in the alert (@gray/control RELAY_ALERT_WORDS.relay_ejected). */
export const EJECTION_TITLE = 'Gray took your deployment out of routing';
export const ejectionTitle = (lang: Locale = 'en') => lang === 'zh' ? 'Gray 已将您的部署移出路由' : EJECTION_TITLE;

/** Localizes a relay ejection/violation reason when its code is known (workers/console/src/lane-stack/ejection.ts). */
export function ejectionReasonText(
  ejection: { readonly code?: string | null; readonly field?: string | null; readonly reason?: string | null },
  lang: Locale = 'en',
): string {
  const fallback = ejection.reason ?? '';
  if (lang !== 'zh') return fallback;
  switch (ejection.code) {
    case 'stack_rewrite_refused':
      return `您的软件修改了请求中的 ${ejection.field ?? '受保护字段'}。该字段用于保护客户，因此 Gray 运行时拒绝了此修改。`;
    case 'stack_header_refused':
      return `您的软件发送了仅允许 Gray 设置的请求头 ${ejection.field ?? '（未命名）'}，因此 Gray 运行时拒绝了该请求。`;
    case 'body_mismatch':
      return '您的软件返回的响应正文与供应商实际返回的响应不一致。';
    case 'event_mismatch':
    case 'event_unrecorded':
    case 'event_hold_bound':
      return '您的软件在流式响应中返回了供应商在该位置未发送的事件。';
    default: {
      const rewrite = /^Your software changed (.+?) in a request\./.exec(fallback);
      if (rewrite) return `您的软件修改了请求中的 ${rewrite[1]}。该字段用于保护客户，因此 Gray 运行时拒绝了此修改。`;
      const header = /^Your software sent the header (.+?), which only Gray may set/.exec(fallback);
      if (header) return `您的软件发送了仅允许 Gray 设置的请求头 ${header[1]}，因此 Gray 运行时拒绝了该请求。`;
      if (fallback.startsWith('Your software returned an answer whose body differs')) return '您的软件返回的响应正文与供应商实际返回的响应不一致。';
      if (fallback.startsWith('Your software returned a streamed answer with an event')) return '您的软件在流式响应中返回了供应商在该位置未发送的事件。';
      return fallback;
    }
  }
}

/** Localizes an ejection/violation fix sentence in ZH while preserving any configured contact address/URL. */
export function ejectionFixText(
  fix: string | null | undefined,
  contact?: { readonly text: string } | null,
  lang: Locale = 'en',
): string {
  const raw = fix ?? '';
  if (lang !== 'zh' || !raw) return raw;
  const baseFix = '请修复您的软件，确保保留所有受保护字段并原样透传供应商的响应。';
  if (raw.startsWith('Gray recorded it and did not take your deployment out of routing.')) {
    return `Gray 已记录此事，暂未将您的部署移出路由。${baseFix}`;
  }
  const contactMatch = / at (.+?) to restore your relay\./.exec(raw);
  const target = contact?.text || contactMatch?.[1];
  if (target) return `${baseFix}修复后请联系 Gray（${target}）以恢复部署路由。`;
  if (raw.includes('Gray reviews every ejection')) return `${baseFix}Gray 会复核每一次移出路由记录，并与您联系。`;
  if (raw.startsWith('Fix your software so it keeps the protected fields')) return baseFix;
  return raw;
}

/** Localizes common server-generated restart request detail lines in ZH. */
export function restartDetailText(detail: string | null | undefined, lang: Locale = 'en'): string {
  const raw = detail ?? '';
  if (lang !== 'zh' || !raw) return raw;
  const exact: Readonly<Record<string, string>> = {
    'Replaced by a newer request of the relay.': '已被此部署的较新请求替代。',
    'The VM got no pull token: the token service was offline.': 'VM 未获取到拉取令牌：令牌服务离线。',
    'The VM got no pull token.': 'VM 未获取到拉取令牌。',
    'The relay VM was deleted before the request ran.': '该请求执行前部署 VM 已被删除。',
    'The VM is not running.': 'VM 当前未运行。',
  };
  return exact[raw] ?? raw;
}
/** The reasons Gray refused a pairing attempt with one of the relay's codes (@gray/control/stack-pairing PAIR_REFUSALS). */
export type PairingRefusalReason = 'used' | 'expired' | 'replaced' | 'signature' | 'key_taken' | 'key_mismatch' | 'locked' | 'guardian_unavailable' | 'guardian_invalid';
/** The relay record's `pairing`: the latest code (never its value), the key Gray holds, the latest refused attempt, and why no code can be made now. */
export type StackPairing = {
  /** `waiting`: a live code (unused, unexpired, not replaced) exists, even when a key is paired already. */
  state: 'unpaired' | 'waiting' | 'expired' | 'paired';
  code: { created_ms: number; expires_ms: number; used_ms: number | null; replaced_ms: number | null } | null;
  key: { public_key: string; fingerprint: string; source: 'pairing' | 'endpoints'; paired_ms: number | null; paired_from: string | null; agent_version: string | null } | null;
  refusal: { reason: PairingRefusalReason; at_ms: number; from: string | null } | null;
  blocked: { code: 'lane_stack_pairing_locked'; text: string } | null;
};
/** `POST …/pairing-codes`: the code, answered once, the command that pairs with it, and the pairing after it. */
export type PairingCodeAnswer = { code: string; expires_ms: number; command: string; pairing: StackPairing };
export type AccountStatus = 'active' | 'paused';
/** An account's stored client identity (S32a): headers, Anthropic betas and generated ids. Retired 2026-11-18: never sent to the VM. */
export type StackIdentity = { headers: Record<string, string>; betas: string[]; generated: string[] };
export type StackAccount = {
  account_id: string; vendor: StackVendor; labels: string[]; models: string[]; weight: number; max_concurrency: number;
  windows: StackWindow[]; status: AccountStatus; proxy_id: string | null; credential_version: number; created_ms: number; updated_ms: number;
  /** Set through the API (identity and identity_profile are retired: stored, never applied); a save from these pages sends them back as stored. */
  credential_type?: 'api_key' | 'oauth_access_token' | null; identity?: StackIdentity | null; identity_profile?: string | null;
  /** The account's group, a name for the relay's people (docs/design/relay-operator-page.md section 2): never in the lane configuration. */
  group: string | null;
  /** The client applications the account takes: null none of its own, [] every client; and what holds with the models' and the settings' limits. */
  accepted_clients?: string[] | null; effective_accepted_clients?: string[] | null;
  accepted_clients_source?: 'none' | 'route' | 'settings' | 'account' | 'account_constrained_by_settings';
};
/** `GET …/account-clients`: what a vendor's new accounts start with, and why an account's clients cannot be saved now (null: they can). */
export type AccountClientsInfo = { new_account_clients: Partial<Record<StackVendor, string[]>>; hold: 'not_open' | 'vm_upgrade' | null; claude_code_only: boolean };
export type ClientsChoice = 'inherit' | 'all' | 'list';
/** The most client applications one list names (`@gray/client-apps` ACCEPTED_CLIENTS_MAX); every client is the open value, never a full list. */
const CLIENTS_MAX = 64;
export const clientsChoice = (value: readonly string[] | null): ClientsChoice => value === null ? 'inherit' : value.length === 0 ? 'all' : 'list';
export function clientsPayload(choice: ClientsChoice, selected: readonly string[], lang: Locale = 'en'): string[] | null {
  if (choice !== 'list') return choice === 'all' ? [] : null;
  const list = acceptedClientsPayload(selected);
  if (list === null) throw new Error(lang === 'zh' ? '请至少选择一个客户端，或改选“所有客户端”。' : 'Choose at least one client, or All clients.');
  if (list.length > CLIENTS_MAX) throw new Error(lang === 'zh' ? `最多可选择 ${CLIENTS_MAX} 个客户端；如需全部允许，请选“所有客户端”。` : `Choose at most ${CLIENTS_MAX} clients. To accept every client, choose All clients.`);
  return list;
}
/** The refusals' hours, newest first: "14:00 UTC 100+, 13:00 UTC 10–99". */
export const refusalHours = (rows: readonly { hour_ms: number; bucket: string }[], lang: Locale = 'en') =>
  [...rows].sort((a, b) => b.hour_ms - a.hour_ms).map(row => `${formatUtcHour(row.hour_ms)} ${row.bucket.replace('-', '–')}`).join(lang === 'zh' ? '，' : ', ');

// ---------------------------------------------------------------------------
// Account upkeep (docs/relay-changes-v2.md section 6): egress keeps each account up on its own schedule, from Gray's
// vendor table (deploy/tee/egress/vendor-ops-v1.json); the relay sets how often, never what runs. The container reads
// the results with GET $GRAY_EGRESS_URL/v1/relay/account-state.

/** The operations whose cadence the relay sets: reading the vendor's rate limits, and listing its models. */
export type OwnCallOp = 'limits' | 'models';
export const OWN_CALL_OPS: readonly OwnCallOp[] = ['limits', 'models'];
export const OWN_CALL_LABEL: Readonly<Record<OwnCallOp, string>> = { limits: 'Read rate limits', models: 'List models' };
const OWN_CALL_LABEL_ZH: Readonly<Record<OwnCallOp, string>> = { limits: '读取速率限制', models: '获取模型列表' };
export const ownCallLabel = (op: OwnCallOp, lang: Locale = 'en') => (lang === 'zh' ? OWN_CALL_LABEL_ZH : OWN_CALL_LABEL)[op];
/** The relay record's `own_calls`: per operation, seconds between egress's runs for each account; null Gray's default for the vendor, 0 off. */
export type OwnCalls = { every_seconds: Record<OwnCallOp, number | null> };
export const OWN_CALLS_DEFAULT: OwnCalls = { every_seconds: { limits: null, models: null } };
/** What the console takes besides 0: whole seconds within the widest bounds of the vendor table; egress then holds each vendor to its own. */
export const OWN_CALL_BOUNDS: Readonly<Record<OwnCallOp, { min: number; max: number }>> = { limits: { min: 60, max: 86_400 }, models: { min: 300, max: 86_400 } };
export type OwnCallCadence = { default: number; min: number; max: number };
export type StackCredential = 'api_key' | 'oauth_access_token';
const LOGIN_LIMITS: OwnCallCadence = { default: 300, min: 60, max: 3_600 }, KEY_LIMITS: OwnCallCadence = { default: 900, min: 300, max: 86_400 }, MODELS: OwnCallCadence = { default: 3_600, min: 300, max: 86_400 };
const KEY_MODELS = { api_key: { models: MODELS } }, KEY_BOTH = { api_key: { limits: KEY_LIMITS, models: MODELS } };
/** The vendor table's operations per vendor and credential type, with each cadence's default and bounds (vendor-ops-v1.json `every_seconds`). */
export const OWN_CALL_TABLE: Readonly<Record<StackVendor, Partial<Record<StackCredential, Partial<Record<OwnCallOp, OwnCallCadence>>>>>> = {
  anthropic: { api_key: { models: MODELS }, oauth_access_token: { limits: LOGIN_LIMITS } },
  openai: KEY_MODELS,
  chatgpt_codex: { oauth_access_token: { limits: LOGIN_LIMITS, models: MODELS } },
  gemini: KEY_MODELS, deepseek: KEY_BOTH, moonshot: KEY_BOTH, moonshot_cn: KEY_BOTH, zhipu: { api_key: {} }, zhipu_cn: { api_key: {} },
  minimax: KEY_MODELS, minimax_cn: KEY_MODELS, qwen: KEY_MODELS, qwen_cn: KEY_MODELS,
};
/** An account's credential type as egress keys the table: the declared one, else the vendor's only one; null when that is open. */
export function upkeepCredential(vendor: StackVendor, declared: StackCredential | null | undefined): StackCredential | null {
  if (declared) return declared;
  const types = Object.keys(OWN_CALL_TABLE[vendor] ?? {}) as StackCredential[];
  return types.length === 1 ? types[0] : null;
}
/**
 * What egress runs of one operation for an account (deploy/tee/egress/stack_ops.go): `none` when the vendor's table has
 * no such operation, `off` for 0, else every `seconds`: the relay's value held to the vendor's bounds (`held` when that
 * changed it) or the vendor's default. Null when the credential type decides it and is not declared.
 */
export type OwnCallRun = { kind: 'none' } | { kind: 'off' } | { kind: 'every'; seconds: number; from: 'default' | 'relay' | 'held' };
export function ownCallRun(vendor: StackVendor, declared: StackCredential | null | undefined, op: OwnCallOp, setting: number | null): OwnCallRun | null {
  const type = upkeepCredential(vendor, declared);
  if (type === null) return null;
  const cadence = OWN_CALL_TABLE[vendor]?.[type]?.[op];
  if (!cadence) return { kind: 'none' };
  if (setting === 0) return { kind: 'off' };
  if (setting === null) return { kind: 'every', seconds: cadence.default, from: 'default' };
  const seconds = Math.max(cadence.min, Math.min(setting, cadence.max));
  return { kind: 'every', seconds, from: seconds === setting ? 'relay' : 'held' };
}
export type ProxyType = 'http' | 'https' | 'socks5' | 'socks5h';
export const PROXY_TYPES: readonly ProxyType[] = ['http', 'https', 'socks5', 'socks5h'];
export const PROXY_TYPE_LABEL: Readonly<Record<ProxyType, string>> = { http: 'HTTP', https: 'HTTPS', socks5: 'SOCKS5', socks5h: 'SOCKS5h' };
/** A type as the form offers it: SOCKS5h says what the h is. */
export const PROXY_TYPE_OPTION: Readonly<Record<ProxyType, string>> = { ...PROXY_TYPE_LABEL, socks5h: 'SOCKS5h: the proxy resolves host names' };
const PROXY_TYPE_OPTION_ZH: Readonly<Record<ProxyType, string>> = { ...PROXY_TYPE_LABEL, socks5h: 'SOCKS5h：由代理解析主机名' };
export const proxyTypeOption = (type: ProxyType, lang: Locale = 'en') => (lang === 'zh' ? PROXY_TYPE_OPTION_ZH : PROXY_TYPE_OPTION)[type];
/** `last_checks`: the newest answered connection check towards each vendor, newest first. */
export type StackProxy = { proxy_id: string; type: ProxyType; host: string; port: number; credential_version: number; created_ms: number; updated_ms: number; accounts: number; last_checks?: StackProxyCheck[] };
/**
 * A proxy connection check (`…/proxies/{id}/checks`): the lane in the relay's VM dials the proxy with its sealed
 * credential, tunnels to the vendor's API host and completes a TLS handshake, sending no request (@gray/lane-wire
 * `stack.proxy_checks`). `outcome` is null while it is pending; one the VM did not answer within
 * LANE_STACK_PROXY_CHECK_EXPIRY_MS of being queued (120 s by default, configurable) is `expired`, and another can be
 * asked for.
 */
export type StackProxyCheck = {
  check_id: string; proxy_id: string; vendor: StackVendor; state: 'pending' | 'answered' | 'expired'; requested_ms: number; requested_by: string;
  outcome: 'ok' | 'failed' | null; code: string | null; latency_ms: number | null; checked_ms: number | null; answered_ms: number | null;
};
export type StackClientOption = { id: string; name: string };
export type StackRoute = {
  endpoint_id: string; endpoint_enabled: boolean; requested_model: string; upstream_model: string; vendor: StackVendor; protocol: string; visible: boolean;
  /** Confirmed client app ids admitted on this route; null/undefined allows all clients (unless deployment settings restrict it). */
  accepted_clients?: string[] | null;
  /** Effective confirmed client app ids enforced on this route (explicit per-route override or inherited from deployment settings); null when unrestricted. */
  readonly effective_accepted_clients?: readonly string[] | null;
  /** Source of `effective_accepted_clients`: per-route override (`route`), deployment settings (`settings`), or null when unrestricted. */
  readonly accepted_clients_source?: 'route' | 'settings' | 'accounts' | null;
  /** Confirmed client app ids declared by deployment settings for this route even when overridden by a per-route list; null when settings impose none. */
  readonly settings_accepted_clients?: readonly string[] | null;
};
export type AppendPosition = 'system_start' | 'system_end' | 'instructions_before' | 'instructions_after';
export type StackAppend = { append_id: string; position: AppendPosition; text: string; sha256: string; created_ms: number; updated_ms: number };
export type StackUsageRow = {
  /** With `bucket`: the start of the UTC hour or day the row covers. */
  bucket_ms?: number;
  account_id: string; model: string; requests: number; completed: number; success_rate: number | null;
  input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number;
  mean_duration_ms: number | null; mean_ttft_ms: number | null;
};
/** `bucket_ms` is the step of a read with `bucket` (an hour or a day), null without one. */
export type StackUsage = { from_ms: number; to_ms: number; bucket_ms?: number | null; rows: StackUsageRow[] };
export type StackConfigWindow = StackWindow & { used_requests: number; used_tokens: number };
/**
 * `GET …/config`: the configuration the lane would be served now, with each window's used counters (S31), and when
 * each window at a maximum frees if no request comes meanwhile (`limits`; null when the kept minutes cannot say).
 */
export type StackConfigAnswer = {
  relay_id: string; version: number; digest: string;
  config: { accounts: { id: string; windows: StackConfigWindow[] }[]; used_at_ms: number } | null;
  limits?: { account_id: string; seconds: number; frees_at_ms: number | null }[];
};
/** An entry of a relay's change history (`GET …/audit`). */
export type StackAuditEntry = { id: string; actor_user_id: string; action: string; target: string; details: Record<string, unknown> | null; created_ms: number };
/** The relay kit Gray published (RELAY_KIT_URL, RELAY_KIT_SHA256, RELAY_CONFORMANCE_IMAGE); null until it is. */
export type StackKit = { url: string; sha256: string; conformance_image: string | null };
/** `GET /provider/lane-stacks`: the workspace's relays, the kit and where the standard is (RELAY_STANDARD_URL). */
export type StackList = { relays: StackRelay[]; kit?: StackKit | null; standard_url?: string | null };

/**
 * What "Copy agent instructions" in Build your image copies: a prompt for the relay's coding agent (Claude Code, Codex,
 * …) to port the software in its current directory from the standard (Gray ships no ready-made port), following the
 * kit's AGENTS.md stages 1 to 3 (port, conformance,
 * push), and to report the pushed image by digest, which the operator pins in Pin your image. AGENTS.md has the rest.
 * With a provider setup code (`setup`), the agent claims it first and then sets the relay up on Gray itself through
 * relay-stack.md (register, pair, pin, models, prices, VM), so one paste covers the whole flow.
 */
/** A relay a private pool connected (`buildInstructions`): its relay_id and the models with their APIs the pool requests. */
export type PoolRelay = { relayId: string; models: readonly { model: string; protocol: string }[] };

/** The pool a relay serves, for its agent instructions; null for a public relay. */
export const poolRelayOf = (relay: Pick<StackRelay, 'relay_id' | 'private_pool'>): PoolRelay | null =>
  relay.private_pool ? { relayId: relay.relay_id, models: relay.private_pool.models } : null;

export function buildInstructions(kit: StackKit, standardUrl: string | null, setup?: { code: string; until: string; guideUrl: string } | null, pool?: PoolRelay | null, lang: Locale = 'en'): string {
  if (lang === 'zh') {
    if (setup && pool) {
      const models = pool.models.map(m => `${m.model} (${m.protocol})`).join('、');
      return [
        '请将当前目录中的软件适配至 Gray 集成标准，构建可在 Gray 机密 VM 中运行的私有 Docker 镜像，然后将其配置到 Gray 上用于专属算力池。',
        '',
        `1. 首先请按照 ${setup.guideUrl} 第 1 步的说明，优先认领一次性供应商配置码 ${setup.code}（有效期至 ${setup.until}，限用一次）。`,
        `2. 如果我已经有通过 Gray 一致性工具测试并推送的镜像，请向我询问其摘要（digest），然后直接从第 5 步继续。否则请将 Gray 工具包从 ${kit.url} 下载到本仓库外的新目录中，校验其 SHA-256 为 ${kit.sha256}（使用 sha256sum，或在 macOS 上使用 shasum -a 256），若不一致请立即停止；校验通过后解压到该目录。`,
        `3. 阅读工具包中的 AGENTS.md（位于解压后的 deploy/relay/kit/AGENTS.md）${standardUrl ? `以及其中指向的标准文档 ${standardUrl}` : ''}。按阶段 1 至 3 对当前软件进行适配：自行按标准改造代码、通过 Gray 一致性测试工具${kit.conformance_image ? `（镜像 ${kit.conformance_image}，对应 AGENTS.md 中的 gray-conformance）` : ''}，并将镜像推送到我的私有镜像仓库。`,
        '4. 切勿向任何地方发送凭据、令牌或密钥，也不要将其打入镜像或打印输出。若推送镜像需要登录仓库，请在不读取密码文件的前提下使用 docker login --password-stdin 登录，或提示我手动登录。',
        `5. 一致性测试通过且镜像推送完成后，请按照 ${setup.guideUrl} 从第 3 步起及其“Private-pool relays”章节继续：该部署已为算力池预注册，请使用 relay_id ${pool.relayId}，不要另行注册。请按指南在独立的空目录中完成配置；若我机器上还运行着其他 Gray 部署，请勿修改、升级或重新配对它们的目录与工具包，也绝对不要在 Gray 提供的命令中添加 --force。请列出以下模型（无需设置报价，价格由算力池统一决定）：${models}。向我询问可用于接收此部署通知的电子邮箱（若 Gray 向其发送 6 位验证码，请向我索取并提交）；然后按摘要固定镜像，在本地配对 gray-assistant，连接仅服务此算力池的账户，在同一次 apply 中向 Gray 申请 VM，并持续查看状态的 private_pool 步骤直到变为 ready。完成后即可停止：此时你的工作已结束，算力池将在 go_live_at 自动启动；请按指南结束配置并向我汇报部署名称、模型列表及算力池启动时间。每次查看指南中的状态时，先读取其中消息并向我转述 Gray 的通知内容，转述后按指南将其标记为已读。如果仅允许在单一目录写入文件，请先将 HOME 指向该目录内的子目录。切勿向我索要账户密钥。`,
      ].join('\n');
    }
    if (setup) {
      return [
        '请将当前目录中的软件适配至 Gray 集成标准，构建可在 Gray 机密 VM 中运行的私有 Docker 镜像，然后在 Gray 上完成部署配置。',
        '',
        `1. 首先请按照 ${setup.guideUrl} 第 1 步的说明，优先认领一次性供应商配置码 ${setup.code}（有效期至 ${setup.until}，限用一次）。`,
        `2. 将 Gray 工具包从 ${kit.url} 下载到本仓库外的新目录中，校验其 SHA-256 为 ${kit.sha256}（使用 sha256sum，或在 macOS 上使用 shasum -a 256），若不一致请立即停止；校验通过后解压到该目录。`,
        `3. 阅读工具包中的 AGENTS.md（位于解压后的 deploy/relay/kit/AGENTS.md）${standardUrl ? `以及其中指向的标准文档 ${standardUrl}` : ''}。按阶段 1 至 3 对当前软件进行适配：自行按标准改造代码、通过 Gray 一致性测试工具${kit.conformance_image ? `（镜像 ${kit.conformance_image}，对应 AGENTS.md 中的 gray-conformance）` : ''}，并将镜像推送到我的私有镜像仓库。`,
        '4. 切勿向任何地方发送凭据、令牌或密钥，也不要将其打入镜像或打印输出。若推送镜像需要登录仓库，请在不读取密码文件的前提下使用 docker login --password-stdin 登录，或提示我手动登录。',
        `5. 一致性测试通过且镜像推送完成后，请按照 ${setup.guideUrl} 从第 3 步继续：向我询问部署名称、可用于接收此部署通知的电子邮箱（发布提议、流量窗口、VM 及账户异常均会发往该邮箱；若 Gray 向其发送 6 位验证码，请向我索取并提交）以及 Gray 新版本等待我否决的发布延迟时间；以只读方式读取该软件已配置的模型与价格，结合指南中的 relay-models.json 确定 Gray 模型 ID 与参考价格，草拟完整的模型表格（Gray 模型 ID、供应商、供应商侧模型名、价格），一次性展示给我确认（我可能会统一调价或删减行）后再提交；随后注册部署、按摘要固定镜像、在本地配对 gray-assistant、连接该软件的账户、添加已确认的模型与价格、向 Gray 申请 VM 并等待 Gray 审批。每次查看指南中的状态时，先读取其中消息并向我转述 Gray 的通知（如待批准的发布、可执行 Deploy 的提示或异常问题），转述后按指南将其标记为已读，避免重复播报。若部署在 Gray 上已存在，指南的状态会提示仍需完成的步骤（例如旧配对需重新配对 gray-assistant）。如果仅允许在单一目录写入文件，请先将 HOME 指向该目录内的子目录。切勿向我索要账户密钥。`,
      ].join('\n');
    }
    return [
      '请将当前目录中的软件适配至 Gray 集成标准，构建可在 Gray 机密 VM 中运行的私有 Docker 镜像。',
      '',
      `1. 将 Gray 工具包从 ${kit.url} 下载到本仓库外的新目录中，校验其 SHA-256 为 ${kit.sha256}（使用 sha256sum，或在 macOS 上使用 shasum -a 256），若不一致请立即停止；校验通过后解压到该目录。`,
      `2. 阅读工具包中的 AGENTS.md（位于解压后的 deploy/relay/kit/AGENTS.md）${standardUrl ? `以及其中指向的标准文档 ${standardUrl}` : ''}。按阶段 1 至 3 对当前软件进行适配：自行按标准改造代码、通过 Gray 一致性测试工具${kit.conformance_image ? `（镜像 ${kit.conformance_image}，对应 AGENTS.md 中的 gray-conformance）` : ''}，并将镜像推送到我的私有镜像仓库。`,
      '3. 切勿向任何地方发送凭据、令牌或密钥，也不要将其打入镜像或打印输出。若推送镜像需要登录仓库，请在不读取密码文件的前提下使用 docker login --password-stdin 登录，或提示我手动登录。',
      '4. 一致性测试通过并推送镜像后，请告知我其按摘要引用的镜像地址（registry/path@sha256:...）及一致性测试结果。我会将该引用粘贴到 Gray 控制台的“固定镜像”步骤中。',
    ].join('\n');
  }
  if (setup && pool) {
    const models = pool.models.map(m => `${m.model} (${m.protocol})`).join(', ');
    return [
      'Port the software in the current directory to Gray\'s integration standard, as a private Docker image that runs in Gray\'s confidential VM, then set it up on Gray for a private pool.',
      '',
      `1. First claim the one-time provider setup code ${setup.code} (valid until ${setup.until}, single use) as ${setup.guideUrl} step 1 says, before anything else.`,
      `2. If I already have an image pushed that passed Gray's conformance tool, ask me for its digest and go on at step 5 with it. Otherwise download Gray's kit from ${kit.url} into a new directory outside this repository. Check that its SHA-256 is ${kit.sha256} (sha256sum, or shasum -a 256 on macOS) and stop if it is not. Then unpack it there.`,
      `3. Read the kit's AGENTS.md (deploy/relay/kit/AGENTS.md in the unpacked kit)${standardUrl ? ` and the standard it points to, ${standardUrl}` : ''}. Follow its stages 1 to 3 on the software here: port it to the standard yourself, pass Gray's conformance tool${kit.conformance_image ? ` (the image ${kit.conformance_image}, where AGENTS.md says gray-conformance)` : ''}, and push the image to my private registry.`,
      '4. Never send a credential, token or key anywhere, never put one in the image, and never print one. If pushing needs a registry login, log in with docker login --password-stdin from the registry-password file without reading it, or ask me to log in.',
      `5. When conformance passes on the pushed image, follow ${setup.guideUrl} from step 3 and its section "Private-pool relays". The deployment is already registered for the pool: use relay_id ${pool.relayId} and do not register another. Set it up in a new, empty directory of its own, as the guide says; if my machine runs other Gray deployments, leave their directories and kits as they are (do not upgrade, pair or change them), and never add --force to a command Gray gives. List these models, each without offer (the pool sets the prices): ${models}. Ask me for an e-mail address Gray may write to about this deployment (if Gray sends it a 6-digit code, ask me for it and apply it); then pin the image by digest, pair gray-assistant on my machine, connect accounts that serve this pool only, ask Gray for the VM in the same apply, and follow the status's private_pool step until it says ready. Then stop: your part is done, and the pool starts at its go_live_at without you; end the setup as the guide says and tell me the deployment, its models and when the pool starts. Every time you read the guide's status, read its messages first and tell me what Gray says in them; once you told me, mark them seen as the guide says. If you may write only in one directory, point HOME at a directory inside it first. Never ask me for an account key.`,
    ].join('\n');
  }
  if (setup) {
    return [
      'Port the software in the current directory to Gray\'s integration standard, as a private Docker image that runs in Gray\'s confidential VM, then set it up on Gray.',
      '',
      `1. First claim the one-time provider setup code ${setup.code} (valid until ${setup.until}, single use) as ${setup.guideUrl} step 1 says, before anything else.`,
      `2. Download Gray's kit from ${kit.url} into a new directory outside this repository. Check that its SHA-256 is ${kit.sha256} (sha256sum, or shasum -a 256 on macOS) and stop if it is not. Then unpack it there.`,
      `3. Read the kit's AGENTS.md (deploy/relay/kit/AGENTS.md in the unpacked kit)${standardUrl ? ` and the standard it points to, ${standardUrl}` : ''}. Follow its stages 1 to 3 on the software here: port it to the standard yourself, pass Gray's conformance tool${kit.conformance_image ? ` (the image ${kit.conformance_image}, where AGENTS.md says gray-conformance)` : ''}, and push the image to my private registry.`,
      '4. Never send a credential, token or key anywhere, never put one in the image, and never print one. If pushing needs a registry login, log in with docker login --password-stdin from the registry-password file without reading it, or ask me to log in.',
      `5. When conformance passes on the pushed image, follow ${setup.guideUrl} from step 3: ask me for the deployment's name, an e-mail address Gray may write to about this deployment (release proposals, the traffic window, VM and account problems go there; if Gray sends it a 6-digit code, ask me for it and apply it) and how long a Gray release should wait for my veto (its release delay); draft the model table (Gray model ID, vendor, the vendor's name, price) from the models and prices this software already has configured, read-only, with the guide's relay-models.json for Gray's model IDs and reference prices, and show me the whole table to confirm once (I may change all prices at once or drop rows) before you apply it; then register the deployment, pin the image by digest, pair gray-assistant on my machine, connect gray-assistant to this software's accounts, add the models and prices I confirmed, ask Gray for the VM, and wait for Gray. Every time you read the guide's status, read its messages first and tell me what Gray says in them (a release to approve, a Deploy I can make now, a problem); once you told me, mark them seen as the guide says, so you do not tell me the same ones again. If the deployment already exists on Gray, the guide's status says what it needs (an older pairing pairs gray-assistant again). If you may write only in one directory, point HOME at a directory inside it first. Never ask me for an account key.`,
    ].join('\n');
  }
  return [
    'Port the software in the current directory to Gray\'s integration standard, as a private Docker image that runs in Gray\'s confidential VM.',
    '',
    `1. Download Gray's kit from ${kit.url} into a new directory outside this repository. Check that its SHA-256 is ${kit.sha256} (sha256sum, or shasum -a 256 on macOS) and stop if it is not. Then unpack it there.`,
    `2. Read the kit's AGENTS.md (deploy/relay/kit/AGENTS.md in the unpacked kit)${standardUrl ? ` and the standard it points to, ${standardUrl}` : ''}. Follow its stages 1 to 3 on the software here: port it to the standard yourself, pass Gray's conformance tool${kit.conformance_image ? ` (the image ${kit.conformance_image}, where AGENTS.md says gray-conformance)` : ''}, and push the image to my private registry.`,
    '3. Never send a credential, token or key anywhere, never put one in the image, and never print one. If pushing needs a registry login, log in with docker login --password-stdin from the registry-password file without reading it, or ask me to log in.',
    '4. When conformance passes on the pushed image, tell me its reference by digest (registry/path@sha256:...) and the conformance result. I paste the reference into "Pin your image" on Gray\'s console.',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Addresses and the write precondition

const BASE = '/provider/lane-stacks';
export const STACKS_PATH = BASE;
/** A relay's operation path under /api/v1: `stackPath('relay-1', 'accounts', 'acct')`. */
export const stackPath = (relayId: string, ...rest: string[]) => [BASE, ...[relayId, ...rest].map(encodeURIComponent)].join('/');
/** The panel's own address: `/provider/stack/<relay>/<tab>`. */
export const stackHref = (relayId?: string, tab?: string) => `/provider/stack${relayId ? `/${encodeURIComponent(relayId)}${tab && tab !== 'overview' ? `/${tab}` : ''}` : ''}`;
/**
 * A write's precondition: the relay's configuration version the edit started from, as an RFC 9110 entity tag (the
 * console's translation rules send theirs the same way). A write against a version that moved on is refused with 412.
 */
export const ifMatch = (version: number): Record<string, string> => ({ 'If-Match': `"${version}"` });
/** A relay deletion refused while an endpoint is enabled, a VM still exists, an enforced ejection is open, a prepaid VM charge is settling, or the relay has unpaid VM hours (409). */
export const RELAY_IN_USE = 'lane_stack_relay_in_use';
/** The five machine-readable `error.cause` values on `409 lane_stack_relay_in_use` (store.ts `deleteRelay`). */
export const RELAY_DELETE_IN_USE = {
  endpoints: 'An endpoint that uses this deployment is enabled, so the lane may still be serving it. Disable the deployment’s endpoints on Endpoints, then delete it.',
  live_vm: 'This deployment still has a VM. Delete the VM on the VM tab first, then delete the deployment.',
  open_ejection: 'Gray took this deployment out of routing after a rule violation, so it cannot be deleted until Gray restores it.',
  pending_vm_charge: 'A prepaid VM charge is still settling for this deployment. Wait a minute for it to finish, then delete the deployment.',
  unpaid_vm_debt: 'This deployment has unpaid VM hours. Deploy it again to pay for them (the charge includes those hours), then delete the VM and the deployment.',
} as const;
export type RelayDeleteInUseCause = keyof typeof RELAY_DELETE_IN_USE;
const RELAY_DELETE_IN_USE_ZH: Readonly<Record<RelayDeleteInUseCause, string>> = {
  endpoints: '使用此部署的某个端点仍处于启用状态，通道可能仍在为其提供服务。请先在“接口端点”中禁用该部署的端点，然后再删除部署。',
  live_vm: '此部署仍有关联的 VM。请先在“VM”标签页删除 VM，然后再删除部署。',
  open_ejection: 'Gray 因检测到违规修改已将此部署移出路由，在 Gray 恢复前无法删除。',
  pending_vm_charge: '此部署有一笔预付费 VM 扣款仍在结算中。请等待一分钟结算完成后再删除部署。',
  unpaid_vm_debt: '此部署有未结清的 VM 运行时长费用。请重新部署以结清费用（下次扣款会包含该部分时长），然后再删除 VM 和部署。',
};
/** Generic fallback when an unknown or omitted `cause` is received on `409 lane_stack_relay_in_use`. */
export const RELAY_DELETE_IN_USE_FALLBACK = 'This deployment is still in use and cannot be deleted yet.';
/**
 * Maps a `409 lane_stack_relay_in_use` response's machine-readable `cause` to distinct user copy.
 * Switches strictly on `cause` (never matching English text), falling back to the server message or a
 * safe generic message when `cause` is unrecognized or absent.
 */
export function relayDeleteInUseMessage(cause: string | undefined, serverMessage?: string | null, lang: Locale = 'en'): string {
  if (lang === 'zh') {
    switch (cause) {
      case 'endpoints':
      case 'live_vm':
      case 'open_ejection':
      case 'pending_vm_charge':
      case 'unpaid_vm_debt':
        return RELAY_DELETE_IN_USE_ZH[cause];
      default: {
        const text = (serverMessage ?? '').trim();
        return text || '此部署仍在使用中，暂无法删除。';
      }
    }
  }
  switch (cause) {
    case 'endpoints':
      return RELAY_DELETE_IN_USE.endpoints;
    case 'live_vm':
      return RELAY_DELETE_IN_USE.live_vm;
    case 'open_ejection':
      return RELAY_DELETE_IN_USE.open_ejection;
    case 'pending_vm_charge':
      return RELAY_DELETE_IN_USE.pending_vm_charge;
    case 'unpaid_vm_debt':
      return RELAY_DELETE_IN_USE.unpaid_vm_debt;
    default: {
      const text = (serverMessage ?? '').trim();
      return text || RELAY_DELETE_IN_USE_FALLBACK;
    }
  }
}
/** A registration refused because the relay ID's tunnel label reads as Gray's own or a mail or network service (S60). */
export const RELAY_ID_RESERVED = 'lane_stack_relay_id_reserved';
/** A registration refused because the workspace has a relay with this ID already (409). */
export const RELAY_EXISTS = 'lane_stack_relay_exists';
/** A registration refused because another workspace previously owned and retired this relay ID (409). */
export const RELAY_ID_OWNED_BY_ANOTHER_WORKSPACE = 'relay_id_owned_by_another_workspace';
/** A relay ID's rule (@gray/control stack.ts): 1 to 128 of A-Z a-z 0-9 . _ : -. */
export const RELAY_ID = /^[A-Za-z0-9._:-]{1,128}$/;
/**
 * The relay ID a name gives: its letters and digits, accents dropped (Unicode NFKD), lower case, every other run as one
 * hyphen, at most 63 characters (one DNS label: the relay tunnel's name is the ID). '' when nothing is left.
 */
export function relayIdFrom(name: string): string {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63).replace(/-+$/, '');
}
/** `id`, or the first of `id-2`, `id-3`, … that `taken` does not hold. */
export function freeRelayId(id: string, taken: ReadonlySet<string>): string {
  if (!taken.has(id)) return id;
  for (let n = 2; ; n++) { const next = `${id.slice(0, 63 - String(n).length - 1)}-${n}`; if (!taken.has(next)) return next; }
}
/**
 * Handles a 409 conflict on `POST /provider/lane-stacks`: records `relayId` as unavailable, computes an available
 * alternative via `freeRelayId`, and returns actionable field copy plus the next custom-ID input value (`null` when
 * following the derived name). Returns null for unrelated error codes.
 */
export function relayRegistrationConflict(
  code: string | undefined,
  relayId: string,
  derived: string,
  custom: string | null,
  used: ReadonlySet<string>,
  lang: Locale = 'en',
): { readonly nextRefused: string; readonly suggested: string; readonly nextCustom: string | null; readonly message: string } | null {
  if (code !== RELAY_EXISTS && code !== RELAY_ID_OWNED_BY_ANOTHER_WORKSPACE) return null;
  const nextUsed = new Set(used);
  nextUsed.add(relayId);
  const customStem = relayId.replace(/-\d+$/, (suffix) => (nextUsed.has(relayId.slice(0, -suffix.length)) ? '' : suffix));
  const base = custom === null && derived ? derived : customStem;
  const suggested = freeRelayId(base, nextUsed);
  const nextCustom = custom === null ? null : suggested;
  if (code === RELAY_ID_OWNED_BY_ANOTHER_WORKSPACE) {
    return {
      nextRefused: relayId,
      suggested,
      nextCustom,
      message: lang === 'zh'
        ? `部署 ID ${relayId} 曾属于其他工作区且已停用。请尝试使用 ${suggested}。`
        : `Deployment ID ${relayId} belonged to another workspace and has been retired. Try ${suggested}.`,
    };
  }
  return {
    nextRefused: relayId,
    suggested,
    nextCustom,
    message: lang === 'zh'
      ? `此工作区已存在名为 ${relayId} 的部署。请尝试使用 ${suggested}。`
      : `This workspace has a deployment ${relayId} already. Try ${suggested}.`,
  };
}
/** Where anyone reads the texts a relay may append, on the model API's host (no session or key). */
export const publicAppendsUrl = (apiOrigin: string, relayId: string) => `${apiOrigin}/v1/lane-stack/relays/${encodeURIComponent(relayId)}/appends`;

// ---------------------------------------------------------------------------
// Words

export const STATUS_WORDS: Readonly<Record<AccountStatus, Status>> = { active: { label: 'Active', tone: 'success' }, paused: { label: 'Paused', tone: 'neutral' } };
export const POSITION_LABEL: Readonly<Record<AppendPosition, string>> = {
  system_start: 'Start of the system prompt',
  system_end: 'End of the system prompt',
  instructions_before: 'Before the instructions',
  instructions_after: 'After the instructions',
};
const POSITION_LABEL_ZH: Readonly<Record<AppendPosition, string>> = {
  system_start: '系统提示词开头',
  system_end: '系统提示词末尾',
  instructions_before: '指令之前',
  instructions_after: '指令之后',
};
export const positionLabel = (pos: AppendPosition, lang: Locale = 'en') => (lang === 'zh' ? POSITION_LABEL_ZH : POSITION_LABEL)[pos];
/** Which client APIs each position applies to (@gray/lane protocol.ts). */
export const POSITION_APIS: Readonly<Record<AppendPosition, string>> = {
  system_start: 'Anthropic Messages', system_end: 'Anthropic Messages',
  instructions_before: 'OpenAI Chat and Responses', instructions_after: 'OpenAI Chat and Responses',
};
const POSITION_APIS_ZH: Readonly<Record<AppendPosition, string>> = {
  system_start: 'Anthropic Messages', system_end: 'Anthropic Messages',
  instructions_before: 'OpenAI Chat 与 Responses', instructions_after: 'OpenAI Chat 与 Responses',
};
export const positionApis = (pos: AppendPosition, lang: Locale = 'en') => (lang === 'zh' ? POSITION_APIS_ZH : POSITION_APIS)[pos];
export const APPEND_POSITIONS = Object.keys(POSITION_LABEL) as AppendPosition[];
/** An appended text's bound: everything one request may have appended (@gray/lane DEFAULT_MAX_TOTAL_BYTES). */
export const APPEND_MAX_BYTES = 8192;
/** S30: the relay's own settings are a JSON object of at most 64 KiB. */
export const SETTINGS_MAX_BYTES = 64 * 1024;
/** The longest limit window: 7 days, the subscriptions' weekly limits (@gray/control LANE_STACK_WINDOW_MAX_SECONDS). */
export const WINDOW_MAX_SECONDS = 7 * 86_400;

export { utf8Length };
/** A credential version: 0 lets the lane take any sealed version. */
export const credentialText = (version: number, lang: Locale = 'en') =>
  version === 0 ? (lang === 'zh' ? '任意版本' : 'Any version') : (lang === 'zh' ? `版本 ${version}` : `Version ${version}`);
/** The first 12 digits of a hash (after its `sha256:` when it names one), for a cell; the whole hash goes in its tooltip and copy button. */
export function shortHash(hash: string) {
  const prefix = hash.startsWith('sha256:') ? 'sha256:' : '', hex = hash.slice(prefix.length);
  return hex.length > 12 ? `${prefix}${hex.slice(0, 12)}…` : hash;
}
/** `repo@sha256:<64 hex>` as its repository and digest. */
export function imageParts(image: string): { repository: string; digest: string } {
  const at = image.lastIndexOf('@');
  return at < 0 ? { repository: image, digest: '' } : { repository: image.slice(0, at), digest: image.slice(at + 1) };
}
export const routeLabel = (route: Pick<StackRoute, 'protocol'>) => endpointProtocolLabel(route.protocol);

/**
 * A model the relay adds on Models (`PUT …/models`, workers/console/src/lane-stack/models.ts): the Gray model ID
 * customers call, the vendor's own name for it, and the vendor. Gray makes the vendor's stack endpoint and fills its
 * address, paths and protocols; the relay names none of them.
 */
export type ModelForm = { vendor: StackVendor; model: string; upstream: string };
export type StackModelAnswer = { endpoint_id: string; created: boolean; changed: boolean };
/** Whose catalog models each vendor serves: the Codex backend serves OpenAI's, an OpenAI-compatible vendor its own. */
export const VENDOR_PUBLISHER: Readonly<Record<StackVendor, string>> = { anthropic: 'anthropic', openai: 'openai', chatgpt_codex: 'openai', ...compatibleRows(v => v.publisher) };
/** The vendor's name suggested for a Gray model ID (vendor-model-name.ts, which the console's relay-models.json shares). */
export { stackServes, vendorModelName, vendorRetired } from './vendor-model-name.ts';
/** `PUT …/models`'s body; throws the sentence to show for a field left empty. */
export function modelInput(form: ModelForm, lang: Locale = 'en'): { vendor: StackVendor; requested_model: string; upstream_model: string } {
  const requested = form.model.trim(), upstream = form.upstream.trim();
  if (!requested) throw new Error(lang === 'zh' ? '请选择客户调用的 Gray 模型。' : 'Choose the Gray model customers call.');
  if (!upstream) throw new Error(lang === 'zh' ? '请填写供应商侧的模型名称（即您的账户调用的名称）。' : 'Give the vendor’s name for the model, the one your accounts call.');
  return { vendor: form.vendor, requested_model: requested, upstream_model: upstream };
}

const UNITS = [['day', 86_400], ['hour', 3600], ['minute', 60], ['second', 1]] as const;
const UNITS_ZH: Readonly<Record<(typeof UNITS)[number][0], string>> = { day: '天', hour: '小时', minute: '分钟', second: '秒' };
/** A window's length in the largest unit that holds it whole: "5 hours", "7 days", "90 minutes". */
export function windowName(seconds: number, lang: Locale = 'en') {
  const [unit, size] = UNITS.find(([, size]) => seconds % size === 0) ?? UNITS[3];
  const n = seconds / size;
  if (lang === 'zh') return `${n.toLocaleString('en-US')} ${UNITS_ZH[unit]}`;
  return `${n.toLocaleString('en-US')} ${unit}${n === 1 ? '' : 's'}`;
}
/** Why a proxy check failed, in words (@gray/lane-wire PROXY_CHECK_CODES). */
export const CHECK_FAILURE: Readonly<Record<string, string>> = {
  // The lane holds a proxy's credential only through a sealed account that uses the proxy.
  credential_missing: 'The lane has no credential for this proxy yet. Check it after an account that uses it has been sent with gray-assistant.',
  // A proxy at a private or internal address is refused at egress's dial and reads as this (deploy/tee/egress dial_guard.go).
  proxy_unreachable: 'The VM could not connect to the proxy. Use its public address: private and internal addresses (such as 10.x, 192.168.x, 127.x) are not allowed.',
  proxy_auth_failed: 'The proxy refused its user name and password.',
  proxy_refused: 'The proxy refused to open a tunnel to the vendor.',
  upstream_unreachable: 'The proxy could not reach the vendor.',
  tls_failed: 'The vendor’s TLS handshake failed or its certificate did not verify.',
  timeout: 'No answer in time.',
};
export const CHECK_FAILURE_ZH: Readonly<Record<string, string>> = {
  credential_missing: '通道尚无此代理的凭据。请在使用此代理的账户通过 gray-assistant 上传后再进行检查。',
  proxy_unreachable: 'VM 无法连接到该代理。请使用公网地址：不允许使用私有或内网地址（如 10.x、192.168.x、127.x）。',
  proxy_auth_failed: '代理拒绝了用户名和密码。',
  proxy_refused: '代理拒绝建立通往供应商的隧道。',
  upstream_unreachable: '代理无法连接至供应商。',
  tls_failed: '与供应商的 TLS 握手失败，或证书校验未通过。',
  timeout: '请求超时未响应。',
};
/** A check's state and what it found, in words. */
export function checkResult(check: Pick<StackProxyCheck, 'vendor' | 'state' | 'outcome' | 'code' | 'latency_ms'>, lang: Locale = 'en'): { status: Status; detail: string } {
  const zh = lang === 'zh';
  if (check.state === 'expired') return { status: { label: zh ? '无响应' : 'No answer', tone: 'warning' }, detail: zh ? '您的 VM 未按时响应。请确认它是否在运行，然后重新检查。' : 'Your VM did not answer in time. Is it running? Run the check again.' };
  if (check.outcome === null) return { status: { label: zh ? '检查中' : 'Pending', tone: 'info' }, detail: zh ? '正在等待您的 VM 执行检查。' : 'Waiting for your VM to run it.' };
  if (check.outcome === 'ok') return { status: { label: zh ? '正常' : 'OK', tone: 'success' }, detail: zh ? `已成功连通 ${VENDOR_LABEL[check.vendor]}${check.latency_ms == null ? '' : `（延迟 ${check.latency_ms.toLocaleString('en-US')} ms）`}。` : `Reached ${VENDOR_LABEL[check.vendor]}${check.latency_ms == null ? '' : ` in ${check.latency_ms.toLocaleString('en-US')} ms`}.` };
  return { status: { label: zh ? '失败' : 'Failed', tone: 'danger' }, detail: (check.code && (zh ? CHECK_FAILURE_ZH[check.code] : CHECK_FAILURE[check.code])) ?? (zh ? `检查失败（${check.code ?? '未给出原因'}）。` : `The check failed (${check.code ?? 'no reason given'}).`) };
}

/** A limit's use: "120 of 500", or "120 · no limit" for a maximum of 0. */
export const usedText = (used: number, max: number, lang: Locale = 'en') =>
  max === 0 ? `${used.toLocaleString('en-US')} · ${lang === 'zh' ? '无限制' : 'no limit'}` : lang === 'zh' ? `${used.toLocaleString('en-US')} / ${max.toLocaleString('en-US')}` : `${used.toLocaleString('en-US')} of ${max.toLocaleString('en-US')}`;

// ---------------------------------------------------------------------------
// Form values → request bodies. Each conversion throws an Error whose message the form shows.

const ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const ID_RULE = '1 to 128 letters, digits and . _ : -';
const ID_RULE_ZH = '1 到 128 个字符，支持字母、数字以及 . _ : -';
function checkId(value: string, what: string, lang: Locale = 'en') {
  if (!ID_PATTERN.test(value)) throw new Error(lang === 'zh' ? `${what}：请使用 ${ID_RULE_ZH}。` : `${what}: use ${ID_RULE}.`);
  return value;
}
/** A whole number typed in a field ('' is `empty`), from `min`. */
function whole(text: string, what: string, { min = 0, max = Number.MAX_SAFE_INTEGER, empty, lang = 'en' }: { min?: number; max?: number; empty?: number; lang?: Locale } = {}) {
  const value = text.replace(/,/g, '').trim();
  if (value === '' && empty !== undefined) return empty;
  if (lang === 'zh') {
    const range = max <= 1_000_000 ? `（范围 ${min.toLocaleString('en-US')} 至 ${max.toLocaleString('en-US')}）` : min > 0 ? `（不小于 ${min}）` : '';
    if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) throw new Error(`${what}必须是整数${range}。`);
    return Number(value);
  }
  // A bound far beyond any real value (a u32) is not worth naming.
  const range = max <= 1_000_000 ? ` from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}` : min > 0 ? ` from ${min}` : '';
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) throw new Error(`${what} is a whole number${range}.`);
  return Number(value);
}
/** Comma-separated labels. */
export const labelList = (text: string) => text.split(',').map(label => label.trim()).filter(Boolean);
const optional = (text: string) => text.trim() === '' ? null : text.trim();

export type AccountInput = {
  vendor: StackVendor; labels: string[]; models: string[]; weight: number; max_concurrency: number;
  windows: StackWindow[]; status: AccountStatus; proxy_id: string | null; credential_version: number;
  credential_type: 'api_key' | 'oauth_access_token' | null; identity: StackIdentity | null; identity_profile: string | null;
};
/** What a save keeps of the stored account besides the form's fields: the API replaces an account whole. */
export type AccountKept = { credential_type: AccountInput['credential_type']; identity: StackIdentity | null; identity_profile: string | null };
export const keptOf = (a: StackAccount | undefined): AccountKept => ({ credential_type: a?.credential_type ?? null, identity: a?.identity ?? null, identity_profile: a?.identity_profile ?? null });
export type AccountForm = { id: string; vendor: StackVendor; models: string[]; labels: string; weight: string; concurrency: string; proxy: string; credentialVersion: string; status: AccountStatus };
export const blankAccount: AccountForm = { id: '', vendor: 'anthropic', models: [], labels: '', weight: '1', concurrency: '', proxy: '', credentialVersion: '0', status: 'active' };
export const accountForm = (a: StackAccount): AccountForm => ({
  id: a.account_id, vendor: a.vendor, models: [...a.models], labels: a.labels.join(', '), weight: String(a.weight), concurrency: String(a.max_concurrency),
  proxy: a.proxy_id ?? '', credentialVersion: String(a.credential_version), status: a.status,
});
/** An account's whole body: the API replaces an account whole, so a change of one part sends the rest as stored. */
export const accountBody = (a: StackAccount, change: Partial<AccountInput> = {}): AccountInput => ({
  vendor: a.vendor, labels: a.labels, models: a.models, weight: a.weight, max_concurrency: a.max_concurrency, windows: a.windows,
  status: a.status, proxy_id: a.proxy_id, credential_version: a.credential_version, ...keptOf(a), ...change,
});
/** The account form's body; `windows` are the account's as stored (they are edited under Limits), and so is `kept`. */
export function accountInput(form: AccountForm, windows: StackWindow[], kept: AccountKept = keptOf(undefined), lang: Locale = 'en'): { id: string; input: AccountInput } {
  const zh = lang === 'zh';
  const id = checkId(form.id.trim(), zh ? '账户 ID' : 'Account ID', lang);
  const labels = labelList(form.labels);
  if (!labels.every(label => ID_PATTERN.test(label)) || new Set(labels).size !== labels.length) {
    throw new Error(zh ? `标签：每项需符合 ${ID_RULE_ZH}，且不能重复。` : `Labels: each is ${ID_RULE}, with no label twice.`);
  }
  return {
    id,
    input: {
      vendor: form.vendor, labels, models: [...new Set(form.models)],
      weight: whole(form.weight, zh ? '权重' : 'Weight', { min: 1, max: 4_294_967_295, lang }),
      max_concurrency: whole(form.concurrency, zh ? '并发数' : 'Concurrency', { min: 1, max: 4_294_967_295, lang }),
      windows, status: form.status, proxy_id: form.proxy || null,
      credential_version: whole(form.credentialVersion, zh ? '凭据版本' : 'Credential version', { empty: 0, lang }),
      ...kept,
    },
  };
}

export type WindowUnit = 'seconds' | 'minutes' | 'hours' | 'days';
export const WINDOW_UNITS: readonly WindowUnit[] = ['minutes', 'hours', 'days', 'seconds'];
const UNIT_SECONDS: Readonly<Record<WindowUnit, number>> = { seconds: 1, minutes: 60, hours: 3600, days: 86_400 };
const WINDOW_UNIT_LABEL_ZH: Readonly<Record<WindowUnit, string>> = { seconds: '秒', minutes: '分钟', hours: '小时', days: '天' };
export const windowUnitLabel = (unit: WindowUnit, lang: Locale = 'en') =>
  lang === 'zh' ? WINDOW_UNIT_LABEL_ZH[unit] : unit.charAt(0).toUpperCase() + unit.slice(1);
export type WindowForm = { length: string; unit: WindowUnit; requests: string; tokens: string };
export const blankWindow: WindowForm = { length: '', unit: 'hours', requests: '', tokens: '' };
export function windowForm(w: StackWindow): WindowForm {
  const unit = (['days', 'hours', 'minutes', 'seconds'] as const).find(u => w.seconds % UNIT_SECONDS[u] === 0) ?? 'seconds';
  return { length: String(w.seconds / UNIT_SECONDS[unit]), unit, requests: w.max_requests ? String(w.max_requests) : '', tokens: w.max_tokens ? String(w.max_tokens) : '' };
}
/** A typed window's length in seconds, or null while it is not a whole number. */
export const windowSeconds = (form: Pick<WindowForm, 'length' | 'unit'>) => /^\d+$/.test(form.length.replace(/,/g, '').trim()) ? Number(form.length.replace(/,/g, '').trim()) * UNIT_SECONDS[form.unit] : null;
/** The windows typed: lengths from 1 second to 7 days, each length once; a blank maximum is none (0). */
export function windowsInput(forms: WindowForm[], lang: Locale = 'en'): StackWindow[] {
  const zh = lang === 'zh';
  const windows = forms.map((form, index) => {
    const what = forms.length > 1 ? (zh ? `窗口 ${index + 1}：` : `Window ${index + 1}: `) : '';
    const seconds = whole(form.length, `${what}${zh ? '时长' : 'Length'}`, { min: 1, lang }) * UNIT_SECONDS[form.unit];
    if (seconds > WINDOW_MAX_SECONDS) throw new Error(zh ? `${what}单个窗口最长不能超过 7 天。` : `${what}A window is at most 7 days long.`);
    return {
      seconds,
      max_requests: whole(form.requests, `${what}${zh ? '最大请求数' : 'Max requests'}`, { empty: 0, lang }),
      max_tokens: whole(form.tokens, `${what}${zh ? '最大 Token 数' : 'Max tokens'}`, { empty: 0, lang }),
    };
  });
  if (new Set(windows.map(w => w.seconds)).size !== windows.length) throw new Error(zh ? '存在两个相同长度的窗口；请为每个窗口设置不同的长度。' : 'Two windows have the same length; give each window its own length.');
  return windows;
}

const windowSignature = (windows: readonly StackWindow[]) =>
  [...windows].sort((a, b) => a.seconds - b.seconds).map(w => `${w.seconds}:${w.max_requests}:${w.max_tokens}`).join(',');

/** The limit windows every listed account shares (sorted by length), or [] when they differ or have none. */
export function sharedWindows(accounts: readonly Pick<StackAccount, 'windows'>[]): WindowForm[] {
  const first = accounts[0]?.windows;
  if (!first || first.length === 0) return [];
  const key = windowSignature(first);
  return accounts.every(a => windowSignature(a.windows) === key) ? [...first].sort((a, b) => a.seconds - b.seconds).map(windowForm) : [];
}

export type BulkSettingsBody = { account_ids: string[]; models?: string[]; weight?: number; max_concurrency?: number; windows?: StackWindow[] };

/** Builds a `PATCH …/accounts` settings body; fields left unset stay omitted so each account keeps its own. */
export function bulkSettingsInput(fields: {
  accountIds: string[];
  setModels: boolean;
  vendor: StackVendor | null;
  offered: readonly string[];
  models: readonly string[];
  modelsText: string;
  weight: string;
  concurrency: string;
  setWindows: boolean;
  windows: WindowForm[];
}, lang: Locale = 'en'): BulkSettingsBody {
  const zh = lang === 'zh';
  const body: BulkSettingsBody = { account_ids: fields.accountIds };
  if (fields.setModels && fields.vendor) body.models = [...new Set(fields.offered.length ? fields.models : labelList(fields.modelsText))];
  if (body.models && !body.models.length) throw new Error(zh ? '请至少选择一个模型，或取消勾选“替换其上游模型”。' : 'Choose at least one model, or uncheck “Replace their upstream models”.');
  if (fields.weight.trim()) body.weight = whole(fields.weight, zh ? '权重' : 'Weight', { min: 1, max: 4_294_967_295, lang });
  if (fields.concurrency.trim()) body.max_concurrency = whole(fields.concurrency, zh ? '并发数' : 'Concurrency', { min: 1, max: 4_294_967_295, lang });
  if (fields.setWindows) body.windows = windowsInput(fields.windows, lang);
  if (body.models === undefined && body.weight === undefined && body.max_concurrency === undefined && body.windows === undefined) {
    throw new Error(zh ? '请至少修改一项设置，或点击取消。' : 'Change at least one setting, or cancel.');
  }
  return body;
}

export type ProxyInput = { type: ProxyType; host: string; port: number; credential_version: number };
export type ProxyForm = { id: string; type: ProxyType; host: string; port: string; credentialVersion: string };
export const blankProxy: ProxyForm = { id: '', type: 'socks5', host: '', port: '', credentialVersion: '0' };
export const proxyForm = (p: StackProxy): ProxyForm => ({ id: p.proxy_id, type: p.type, host: p.host, port: String(p.port), credentialVersion: String(p.credential_version) });
export function proxyInput(form: ProxyForm, lang: Locale = 'en'): { id: string; input: ProxyInput } {
  const zh = lang === 'zh';
  const id = checkId(form.id.trim(), zh ? '代理 ID' : 'Proxy ID', lang), host = form.host.trim();
  // The sidecar's own rule (@gray/relay-connector isValidEgressHost) is the server's; this catches a pasted URL.
  if (!host || /[\s/@[\]]/.test(host) || host.includes('://')) throw new Error(zh ? '主机地址：请填写域名或 IP 地址，不要包含协议、用户名、端口或路径。' : 'Host: a name or an IP address, without a scheme, user, port or path.');
  return { id, input: { type: form.type, host, port: whole(form.port, zh ? '端口' : 'Port', { min: 1, max: 65_535, lang }), credential_version: whole(form.credentialVersion, zh ? '凭据版本' : 'Credential version', { empty: 0, lang }) } };
}

export type AppendInput = { position: AppendPosition; text: string };
export type AppendForm = { id: string; position: AppendPosition; text: string };
export const blankAppend: AppendForm = { id: '', position: 'system_end', text: '' };
export const appendForm = (a: StackAppend): AppendForm => ({ id: a.append_id, position: a.position, text: a.text });
export function appendInput(form: AppendForm, lang: Locale = 'en'): { id: string; input: AppendInput } {
  const zh = lang === 'zh';
  const id = checkId(form.id.trim(), zh ? '文本 ID' : 'Text ID', lang);
  if (form.text === '') throw new Error(zh ? '请填写要追加的文本内容。' : 'Write the text to append.');
  if (utf8Length(form.text) > APPEND_MAX_BYTES) throw new Error(zh ? `当前文本大小为 ${utf8Length(form.text).toLocaleString('en-US')} 字节，已超过 ${APPEND_MAX_BYTES.toLocaleString('en-US')} 字节的上限。` : `The text is ${utf8Length(form.text).toLocaleString('en-US')} bytes; the limit is ${APPEND_MAX_BYTES.toLocaleString('en-US')}.`);
  return { id, input: { position: form.position, text: form.text } };
}

export type AppendsBy = 'relay' | 'gray';
export const APPENDS_BY_LABEL: Record<AppendsBy, string> = { relay: 'Your software', gray: 'Gray, before your software' };
const APPENDS_BY_LABEL_ZH: Record<AppendsBy, string> = { relay: '您的软件', gray: 'Gray（在您的软件处理之前）' };
export const appendsByLabel = (by: AppendsBy, lang: Locale = 'en') => (lang === 'zh' ? APPENDS_BY_LABEL_ZH : APPENDS_BY_LABEL)[by];

/** The relay's own record. The lane app ID, origin and KMS key are Gray's (set by Gray's operators), not in it. */
export type RelayInput = { token_url: string | null; registry: string | null; image: string | null; settings: Record<string, unknown>; appends_by: AppendsBy; own_calls: OwnCalls };
/** One operation's cadence as the form holds it: Gray's default, off, or every `seconds` the relay typed. */
export type OwnCallForm = { mode: 'default' | 'off' | 'every'; seconds: string };
export const ownCallForm = (value: number | null | undefined): OwnCallForm =>
  value === null || value === undefined ? { mode: 'default', seconds: '' } : value === 0 ? { mode: 'off', seconds: '' } : { mode: 'every', seconds: String(value) };
export type RelayForm = { relayId: string; tokenUrl: string; registry: string; image: string; settings: string; appendsBy: AppendsBy; ownCalls: Record<OwnCallOp, OwnCallForm> };
/** Days before a registry token's end that the panel warns, as the relay's alert does (console alerts.ts REGISTRY_WARN_DAYS). */
export const REGISTRY_WARN_DAYS = 14;
/**
 * The registry token's end as the panel shows it: null when the relay set none; `ended` once it is past (no boot gets the
 * token then), `soon` within REGISTRY_WARN_DAYS, else `ok`.
 */
export function registryExpiry(relay: Pick<StackRelay, 'registry_expires_ms'>, now: number): { ms: number; state: 'ok' | 'soon' | 'ended' } | null {
  const ms = relay.registry_expires_ms ?? null;
  if (ms === null) return null;
  return { ms, state: ms <= now ? 'ended' : ms - now < REGISTRY_WARN_DAYS * 86_400_000 ? 'soon' : 'ok' };
}
/** The command that seals a new registry token's login and reports its new end (phase 2, in the kit directory). */
export const REGISTRY_SET_COMMAND = 'docker compose run --rm --no-deps agent registry set';

export const blankRelay: RelayForm = { relayId: '', tokenUrl: '', registry: '', image: '', settings: '{}', appendsBy: 'relay', ownCalls: { limits: ownCallForm(null), models: ownCallForm(null) } };
export const relayForm = (r: StackRelay): RelayForm => ({
  relayId: r.relay_id, tokenUrl: r.token_url ?? '', registry: r.registry ?? '', image: r.image ?? '', settings: JSON.stringify(r.settings ?? {}, null, 2), appendsBy: r.appends_by ?? 'relay',
  ownCalls: { limits: ownCallForm(r.own_calls?.every_seconds.limits), models: ownCallForm(r.own_calls?.every_seconds.models) },
});
/** The form's cadences: null for Gray's default, 0 for off, else whole seconds within OWN_CALL_BOUNDS. */
export function ownCallsInput(form: Record<OwnCallOp, OwnCallForm>, lang: Locale = 'en'): OwnCalls {
  const zh = lang === 'zh';
  const one = (op: OwnCallOp) => {
    const { mode, seconds } = form[op];
    if (mode === 'default') return null;
    if (mode === 'off') return 0;
    const { min, max } = OWN_CALL_BOUNDS[op], value = seconds.replace(/,/g, '').trim();
    if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
      throw new Error(zh
        ? `${ownCallLabel(op, 'zh')}间隔：请填写 ${min.toLocaleString('en-US')} 至 ${max.toLocaleString('en-US')} 之间的整数秒，或选择关闭。`
        : `${OWN_CALL_LABEL[op]} every: a whole number of seconds from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}, or choose Off.`);
    }
    return Number(value);
  };
  return { every_seconds: { limits: one('limits'), models: one('models') } };
}
/** The relay's own record; blank fields are not named yet (null). The server holds the exact rules (@gray/control stack.ts). */
export function relayInput(form: RelayForm, lang: Locale = 'en'): RelayInput {
  const zh = lang === 'zh';
  const token_url = optional(form.tokenUrl), registry = optional(form.registry), image = optional(form.image);
  if (token_url !== null && !/^https:\/\/[^/?#\s]+\/?$/.test(token_url)) throw new Error(zh ? '拉取令牌服务：请填写 https 源站（如 https://tokens.example.com），不要带路径；若使用隧道请留空。' : 'Pull-token service: an https origin such as https://tokens.example.com, without a path, or leave it empty to use the tunnel.');
  if (registry !== null && /[/\s@]|:\/\//.test(registry)) throw new Error(zh ? '镜像仓库：请填写主机名（可带端口），格式与 docker login 相同，不要包含协议或路径。' : 'Registry: a host name with an optional port, as docker login takes it, without a scheme or path.');
  if (image !== null && !/@sha256:[0-9a-f]{64}$/.test(image)) throw new Error(zh ? '镜像：必须按摘要固定，格式为 <repository>@sha256:<64位十六进制>。' : 'Image: pin it by digest, <repository>@sha256:<64 hex digits>.');
  let settings: unknown;
  try { settings = JSON.parse(form.settings.trim() || '{}'); } catch { throw new Error(zh ? '设置：不是有效的 JSON。' : 'Settings: not valid JSON.'); }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error(zh ? '设置：必须是一个 JSON 对象（{…}）。' : 'Settings: a JSON object, {…}.');
  if (utf8Length(JSON.stringify(settings)) > SETTINGS_MAX_BYTES) throw new Error(zh ? '设置：大小不能超过 64 KiB。' : 'Settings: at most 64 KiB.');
  return { token_url, registry, image, settings: settings as Record<string, unknown>, appends_by: form.appendsBy, own_calls: ownCallsInput(form.ownCalls, lang) };
}

// ---------------------------------------------------------------------------
// The lane's state

/** The upstream models the relay's routes call for `vendor`: the models an account of that vendor can list. */
export function upstreamModels(routes: readonly StackRoute[], vendor: StackVendor) {
  return [...new Set(routes.filter(route => route.vendor === vendor).map(route => route.upstream_model))].sort();
}
/** The active accounts that can serve a route: same vendor, and its upstream model in their list. */
export const servingAccounts = (route: StackRoute, accounts: readonly StackAccount[]) =>
  accounts.filter(a => a.status === 'active' && a.vendor === route.vendor && a.models.includes(route.upstream_model));

// ---------------------------------------------------------------------------
// Usage

/**
 * The usage ranges: the last hour, and calendar days in the reader's time zone (C9): today so far, yesterday, and the
 * last seven days with today so far. Each is compared with the span just before it of the same length, today with
 * yesterday up to the same time.
 */
export type UsageRange = '1h' | 'today' | 'yesterday' | '7d';
export const USAGE_RANGES: readonly { value: UsageRange; label: string }[] = [
  { value: '1h', label: 'Last hour' }, { value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: '7d', label: 'Last 7 days' },
];
const USAGE_RANGES_ZH: readonly { value: UsageRange; label: string }[] = [
  { value: '1h', label: '最近 1 小时' }, { value: 'today', label: '今天' }, { value: 'yesterday', label: '昨天' }, { value: '7d', label: '最近 7 天' },
];
export const usageRanges = (lang: Locale = 'en') => (lang === 'zh' ? USAGE_RANGES_ZH : USAGE_RANGES);
const HOUR = 3_600_000;
/** The reader's midnight `back` days before the day holding `now`. */
export function dayStart(now: number, back = 0) {
  const day = new Date(now);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - back).getTime();
}
export type UsageSpan = {
  from: number; to: number;
  /** The span compared with: the same length just before (today: yesterday up to the same time). */
  previous: { from: number; to: number };
  /** The chart's step: hours over one day, the reader's days over seven, none over an hour. */
  bucket: 'hour' | 'day' | null;
  /** Whether the span ends now, in the middle of a day. */
  partial: boolean;
  /** "the last hour", "today so far", "yesterday", "the last 7 days". */
  period: string;
  /** "vs previous hour", "vs yesterday at this time". */
  versus: string;
};
export function usageSpan(range: UsageRange, now: number, lang: Locale = 'en'): UsageSpan {
  const today = dayStart(now), sinceMidnight = now - today;
  const zh = lang === 'zh';
  switch (range) {
    case '1h': return { from: now - HOUR, to: now, previous: { from: now - 2 * HOUR, to: now - HOUR }, bucket: null, partial: false, period: zh ? '最近 1 小时' : 'the last hour', versus: zh ? '较前 1 小时' : 'vs the hour before' };
    case 'today': return { from: today, to: now, previous: { from: dayStart(now, 1), to: dayStart(now, 1) + sinceMidnight }, bucket: 'hour', partial: true, period: zh ? '今日至今' : 'today so far', versus: zh ? '较昨日同时段' : 'vs yesterday at this time' };
    case 'yesterday': return { from: dayStart(now, 1), to: today - 1, previous: { from: dayStart(now, 2), to: dayStart(now, 1) - 1 }, bucket: 'hour', partial: false, period: zh ? '昨日' : 'yesterday', versus: zh ? '较前一日' : 'vs the day before' };
    case '7d': return { from: dayStart(now, 6), to: now, previous: { from: dayStart(now, 13), to: dayStart(now, 7) + sinceMidnight }, bucket: 'day', partial: true, period: zh ? '最近 7 天' : 'the last 7 days', versus: zh ? '较前 7 天' : 'vs the 7 days before' };
  }
}
/** The usage read of `[from, to]`, by hour with `bucket`. The server counts the minute that holds `to`, so a whole day
 *  ends a millisecond before the next midnight. */
export const usageTarget = (relayId: string, from: number, to: number, bucket?: 'hour') =>
  `${stackPath(relayId, 'usage')}?from_ms=${from}&to_ms=${to}${bucket ? `&bucket=${bucket}` : ''}`;
/** The seven days of the 7-day range, oldest first: each the reader's whole day, today up to now. */
export const usageDays = (now: number) => Array.from({ length: 7 }, (_, index) => ({ from: dayStart(now, 6 - index), to: index === 6 ? now : dayStart(now, 5 - index) - 1, today: index === 6 }));
/** Whether an answer covers the span asked for: the server starts at the oldest minute it keeps. */
export const coversSpan = (usage: StackUsage, from: number) => usage.from_ms <= from - (from % 60_000);
/** The reader's time zone as charts and ranges name it: "GMT+8". */
export function timeZoneLabel(now: number) {
  return formatZoneOffset(now);
}

export type UsageTotals = { requests: number; completed: number; input: number; output: number; cacheRead: number; cacheWrite: number; durationMs: number | null };
/** Sums of rows; the mean duration is weighted by each row's completed requests, which its mean is over. */
export function usageTotals(rows: readonly StackUsageRow[]): UsageTotals {
  let requests = 0, completed = 0, input = 0, output = 0, cacheRead = 0, cacheWrite = 0, duration = 0, timed = 0;
  for (const row of rows) {
    requests += row.requests; completed += row.completed; input += row.input_tokens; output += row.output_tokens;
    cacheRead += row.cache_read_tokens; cacheWrite += row.cache_write_tokens;
    if (row.mean_duration_ms != null) { duration += row.mean_duration_ms * row.completed; timed += row.completed; }
  }
  return { requests, completed, input, output, cacheRead, cacheWrite, durationMs: timed ? duration / timed : null };
}
/** Rows summed per account or per model, most requests first. */
export function usageBy(rows: readonly StackUsageRow[], key: 'account_id' | 'model'): (UsageTotals & { key: string })[] {
  const groups = new Map<string, StackUsageRow[]>();
  for (const row of rows) groups.set(row[key], [...groups.get(row[key]) ?? [], row]);
  return [...groups].map(([name, list]) => ({ key: name, ...usageTotals(list) })).sort((a, b) => b.requests - a.requests || a.key.localeCompare(b.key));
}
/**
 * A duration as the request logs write one (request-logs.ts durationText): milliseconds under a second, seconds with
 * one decimal from there ("820 ms", "12.2 s"); "—" when nothing was measured.
 */
export function secondsText(ms: number | null | undefined) {
  if (ms == null || !Number.isFinite(ms)) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
}

export type UsagePoint = { start_ms: number; requests: number; completed: number; input: number; output: number };
/**
 * One point per bucket of the answer's range, empty buckets included (the server leaves them out), each the sum of
 * its rows. Buckets are UTC hours from the one holding `from_ms`: the reader's hours wherever the offset is whole hours.
 */
export function usageSeries(usage: StackUsage): UsagePoint[] {
  const step = usage.bucket_ms;
  if (!step) return [];
  const sums = new Map<number, UsagePoint>();
  for (const row of usage.rows) {
    if (row.bucket_ms == null) continue;
    const point = sums.get(row.bucket_ms) ?? { start_ms: row.bucket_ms, requests: 0, completed: 0, input: 0, output: 0 };
    point.requests += row.requests; point.completed += row.completed; point.input += row.input_tokens; point.output += row.output_tokens;
    sums.set(row.bucket_ms, point);
  }
  const points: UsagePoint[] = [];
  for (let start = usage.from_ms - (usage.from_ms % step); start < usage.to_ms; start += step) points.push(sums.get(start) ?? { start_ms: start, requests: 0, completed: 0, input: 0, output: 0 });
  return points;
}

/** A rate as a percentage, "—" without requests. */
export const rateText = (part: number, whole: number) => whole ? new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(part / whole) : '—';
/** The change against an earlier figure, null when there is none to compare with. */
export const change = (now: number, before: number | undefined) => before == null || before === 0 ? null : (now - before) / before;

// ---------------------------------------------------------------------------
// Income (S61)

/**
 * One row of `GET …/income`: what the requests one account served with one model earned (in one UTC hour or day with
 * `bucket`), in micro-dollars, as Earnings classifies it: paid on chain, accrued (owed, not yet paid on chain) and
 * withheld (its charge did not reach the chain); requests without a supplier quote are counted apart and earn nothing.
 * `account_id` is null for income from before Gray recorded each request's account.
 */
export type StackIncomeRow = {
  bucket_ms?: number;
  account_id: string | null; model: string;
  paid_microusd: number; accrued_microusd: number; withheld_microusd: number; unquoted_requests: number;
};
/** The requests that arrived in `[from_ms, to_ms]`; `accounts_from_ms` is the stack's first request with a recorded account. */
export type StackIncome = { from_ms: number; to_ms: number; bucket_ms: number | null; accounts_from_ms: number | null; rows: StackIncomeRow[] };
/** The income read of `[from, to]` (both ends counted, as the usage read's spans give them), by hour with `bucket`. */
export const incomeTarget = (relayId: string, from: number, to: number, bucket?: 'hour') =>
  `${stackPath(relayId, 'income')}?from_ms=${from}&to_ms=${to}${bucket ? `&bucket=${bucket}` : ''}`;

export type IncomeTotals = { total: number; paid: number; accrued: number; withheld: number; unquoted: number };
const noIncome = (): IncomeTotals => ({ total: 0, paid: 0, accrued: 0, withheld: 0, unquoted: 0 });
function addIncome(sum: IncomeTotals, row: StackIncomeRow) {
  sum.paid += row.paid_microusd; sum.accrued += row.accrued_microusd; sum.withheld += row.withheld_microusd; sum.unquoted += row.unquoted_requests;
  sum.total = sum.paid + sum.accrued + sum.withheld;
  return sum;
}
/** Sums of rows; `total` is what the requests earned, paid or not. */
export const incomeTotals = (rows: readonly StackIncomeRow[]): IncomeTotals => rows.reduce(addIncome, noIncome());
/** Rows summed per account or per model, most income first; income with no recorded account last. */
export function incomeBy(rows: readonly StackIncomeRow[], key: 'account_id' | 'model'): (IncomeTotals & { key: string | null })[] {
  const groups = new Map<string | null, IncomeTotals>();
  for (const row of rows) groups.set(row[key], addIncome(groups.get(row[key]) ?? noIncome(), row));
  return [...groups].map(([name, sum]) => ({ key: name, ...sum }))
    .sort((a, b) => Number(a.key === null) - Number(b.key === null) || b.total - a.total || (a.key ?? '').localeCompare(b.key ?? ''));
}
/** A bucketed read's sums by the bucket's start. */
export function incomeByBucket(income: StackIncome): Map<number, IncomeTotals> {
  const sums = new Map<number, IncomeTotals>();
  for (const row of income.rows) if (row.bucket_ms != null) sums.set(row.bucket_ms, addIncome(sums.get(row.bucket_ms) ?? noIncome(), row));
  return sums;
}
/**
 * Where the split by account of an answer starts, when part of its income has no account: the stack's first request
 * with one (null when none has one yet). Undefined when every row names its account.
 */
export const accountsSplitFrom = (income: StackIncome): number | null | undefined => income.rows.some(row => row.account_id === null) ? income.accounts_from_ms : undefined;

// ---------------------------------------------------------------------------
// gray-assistant

/** Names in a sentence: "a", "a and b", "a, b and c". */
export const listText = (names: readonly string[], lang: Locale = 'en') =>
  names.length < 2 ? names.join('') : lang === 'zh' ? names.join('、') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
/** What the commands need from Gray (the lane instance's values) and does not have yet, by name. */
export function missingInstance(relay: Pick<StackRelay, 'app_id' | 'lane_origin' | 'kms_ca_pubkey'>, lang: Locale = 'en'): string[] {
  const zh = lang === 'zh';
  return [
    [relay.lane_origin, zh ? '通道源站' : 'lane origin'],
    [relay.app_id, zh ? 'App ID' : 'app ID'],
    [relay.kms_ca_pubkey, zh ? 'KMS CA 公钥' : 'KMS CA key'],
  ].filter(([value]) => value === null).map(([, name]) => name as string);
}
/** The token types a vendor's accounts take: an API key for OpenAI and the OpenAI-compatible vendors, an OAuth access token for ChatGPT Codex, either for Anthropic. */
const TOKEN_TYPE: Readonly<Record<StackVendor, string>> = { anthropic: '<api_key|oauth_access_token>', openai: 'api_key', chatgpt_codex: 'oauth_access_token', ...compatibleRows(() => 'api_key') };

/**
 * The commands that seal one account's credential to the lane's VM by hand, from the relay's own machine (gray-assistant's
 * agent does it by itself when it runs with the relay's stack section): gray-assistant verifies the lane's attestation
 * against Gray's published values, seals the token for that VM and uploads the sealed envelope. The instance values are
 * Gray's (null until published: `missingInstance` says which, and no command is given). The relay's own files stay
 * placeholders in angle brackets. No version: gray-assistant picks it (the time now, in ms) and prints it, and the panel
 * shows the version the VM reports it holds.
 */
export function pushTokenCommands({ relayId, accountId, vendor, laneOrigin, appId, kmsCaPubkey }: {
  relayId: string; accountId: string; vendor: StackVendor; laneOrigin: string; appId: string; kmsCaPubkey: string;
}) {
  return [
    '# On your own machine. The token file holds the secret; it never leaves this machine unsealed.',
    `gray-assistant attest ${laneOrigin} --allow <release-list.json> --release-key <release key> \\`,
    `  --app-id ${appId} --kms-ca-pubkey ${kmsCaPubkey} --out verified-report.json`,
    'gray-assistant credentials push-token --report verified-report.json \\',
    `  --relay-id ${relayId} --key relay-key.json \\`,
    `  --account ${accountId || '<account id>'} --vendor ${vendor} --type ${TOKEN_TYPE[vendor]} --token-file <token file> \\`,
    '  --out sealed-credential.json',
    `gray-assistant upload ${laneOrigin} sealed-credential.json --report verified-report.json`,
  ].join('\n');
}

/** A restart request's reason and status in the panel's words, with each status's badge tone. */
export const RESTART_REASONS: Record<StackRestartRequest['reason'], string> = { rollout: 'Rollout', rollback: 'Rollback', restart: 'Restart' };
const RESTART_REASONS_ZH: Record<StackRestartRequest['reason'], string> = { rollout: '滚动发布', rollback: '回滚', restart: '重启' };
export const restartReasonLabel = (reason: StackRestartRequest['reason'], lang: Locale = 'en') => (lang === 'zh' ? RESTART_REASONS_ZH : RESTART_REASONS)[reason];
export const RESTART_STATUSES: Record<StackRestartRequest['status'], { label: string; tone: 'info' | 'success' | 'danger' | 'neutral' }> = {
  pending: { label: 'Waiting for Gray', tone: 'info' },
  done: { label: 'Restarted', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  superseded: { label: 'Superseded', tone: 'neutral' },
};
const RESTART_STATUSES_ZH: Record<StackRestartRequest['status'], { label: string; tone: 'info' | 'success' | 'danger' | 'neutral' }> = {
  pending: { label: '等待 Gray 处理', tone: 'info' },
  done: { label: '已重启', tone: 'success' },
  failed: { label: '失败', tone: 'danger' },
  superseded: { label: '已被替代', tone: 'neutral' },
};
export const restartStatus = (status: StackRestartRequest['status'], lang: Locale = 'en') => (lang === 'zh' ? RESTART_STATUSES_ZH : RESTART_STATUSES)[status];

/**
 * The image the VM runs, from its latest report (S55): `none` before any report, `unreported` from a lane that does not
 * report its image yet, else the image and whether it is the one registered on the relay (the relay chooses its image
 * at boot, so the two can differ until the record is updated).
 */
export function runningImage(health: StackVmHealth | null | undefined, registered: string | null):
  | { kind: 'loading' } | { kind: 'none' } | { kind: 'unreported'; reportedMs: number }
  | { kind: 'image'; image: string; reportedMs: number; registered: boolean } {
  if (!health) return { kind: 'loading' };
  if (!health.vm) return { kind: 'none' };
  if (!health.vm.relay_image) return { kind: 'unreported', reportedMs: health.vm.reported_ms };
  return { kind: 'image', image: health.vm.relay_image, reportedMs: health.vm.reported_ms, registered: registered === health.vm.relay_image };
}

/** Human-readable summary of a route's accepted_clients policy for the Models table. */
export function acceptedClientsSummary(accepted: readonly string[] | null | undefined, labels: ReadonlyMap<string, string>, lang: Locale = 'en'): string {
  if (!accepted || accepted.length === 0) return lang === 'zh' ? '所有客户端' : 'All clients';
  const names = accepted.map(id => labels.get(id) ?? id);
  const sep = lang === 'zh' ? '、' : ', ';
  return names.length <= 2 ? names.join(sep) : `${names.slice(0, 2).join(sep)} +${names.length - 2}`;
}

/** Bounded popover detail listing client names when `acceptedClientsSummary` collapses 3+ clients into `+N`. */
export function acceptedClientsTitle(accepted: readonly string[] | null | undefined, labels: ReadonlyMap<string, string>, lang: Locale = 'en'): string | undefined {
  if (!accepted || accepted.length <= 2) return undefined;
  const names = accepted.map(id => labels.get(id) ?? id);
  return formatBoundedClientNames(names, lang, MAX_CLIENT_TOOLTIP_NAMES) || undefined;
}

/** Canonicalizes a MultiSelectField selection to the API's accepted_clients payload (empty -> null). */
export function acceptedClientsPayload(selected: readonly string[]): string[] | null {
  const unique = [...new Set(selected.filter(Boolean))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return unique.length === 0 ? null : unique;
}
