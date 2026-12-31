// Account health in the relay stack panel (step 2, docs/confidential-lane-supply-implementation.md S33–S48): the shapes
// of the console's health operations (workers/console/src/lane-stack/health-contract.ts) and the pure functions that
// turn their closed words into the panel's sentences. The words are @gray/lane-wire's (stack-health.ts): every state,
// reason, attempt class, vendor code and window key the console may answer has a sentence here, so nothing reaches the
// page as a code. relay-stack-state.ts maps the server's one state per account onto the panel's state words.
// `node --test` loads this file directly.
import type { KmsLeaseOutcome } from '../../../workers/packages/lane-wire/src/stack-health.ts';
import type { Locale } from './locale.ts';
import { entryOf } from './lookup.ts';
import { relayPageOrigin } from './relay-page.ts';
import type { RelayDebugShare } from './debug-share.ts';
import {
  OWN_CALL_OPS, OWN_CALL_TABLE, ownCallRun, STACK_VENDORS, upkeepCredential, VENDOR_LABEL, vendorLabel,
  type OwnCallOp, type OwnCalls, type StackAccount, type StackCredential, type StackPrivatePool, type StackRelay, type StackRoute, type StackVendor,
} from './relay-stack.ts';
import { formatDateTime } from '../ui/time.ts';

const timeLocale = (lang: Locale): string | undefined => (lang === 'zh' ? 'zh-CN' : undefined);
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const n = (value: number) => value.toLocaleString('en-US');
const plural = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
const lowerFirst = (text: string) => text.replace(/^./, c => c.toLowerCase());

// ---------------------------------------------------------------------------
// Shapes (health-contract.ts)

export const SERVER_STATES = ['not_served', 'waiting_credential', 'paused', 'held', 'at_limit', 'cooling', 'proxy_failing', 'credential_expiring', 'failing', 'serving'] as const;
export type ServerState = typeof SERVER_STATES[number];
export const ATTEMPT_CLASSES = [
  'ok', 'stream_error', 'vendor_reset', 'relay_closed', 'gray_ended', 'egress_limit', 'client_error', 'auth', 'forbidden', 'billing', 'restricted', 'account_block', 'window_exhausted', 'rate_limit',
  'overloaded', 'unavailable', 'vendor_5xx', 'challenge', 'connect', 'proxy', 'proxy_rest', 'relay_refused', 'cooling', 'credential_unknown', 'container_fault',
  'relay_declined',
] as const;
export type AttemptClass = typeof ATTEMPT_CLASSES[number];
export type CoolingMode = 'off' | 'observe' | 'enforce';
export type CredentialType = 'api_key' | 'oauth_access_token';
export type WindowKey = 'unified' | '5h' | '7d' | '7d_oi' | 'primary' | 'secondary';

/** A cooling entry of the VM's report (S42): ends are whole minutes, `observed` ones refused nothing. */
export type CoolingEntry = {
  model: string | null; kind: 'cool' | 'hold'; until_minute_ms: number | null; rule_id: string; class: AttemptClass; vendor_code: string;
  set_minute_ms: number; gen: number; observed: boolean; clears: ('credential' | 'test')[]; cred_gen?: number;
};
/** A vendor rate-limit window as egress last read it from the vendor's headers (S36). */
export type WindowState = {
  key: WindowKey; window_minutes: number | null; used_percent: number | null; status: 'allowed' | 'allowed_warning' | 'rejected' | null;
  claim: string | null; resets_at_minute_ms: number | null; observed_minute_ms: number;
};
export type SealedCredential = { version: number; type: CredentialType; expires_at_s: number | null };
/** Why a token exchange inside the VM gave no token (egress's closed words). */
export type LoginCode =
  | 'vendor_rejected'
  | 'invalid_answer'
  | 'proxy_failed'
  | 'connect_failed'
  | 'timeout'
  | 'egress_error'
  | 'stack_hello_refused'
  | 'login_held'
  | 'login_rate_limited'
  | 'login_host_refused'
  | 'login_path_refused'
  | 'login_header_refused'
  | 'login_busy'
  | 'login_body_refused'
  | 'login_grant_refused'
  | 'login_refresh_stale'
  | 'login_no_session'
  | 'login_persist_pending';
/**
 * A subscription account's sign-in inside the VM (the report's `login`, docs/design/relay-sign-in-in-vm.md and
 * relay-in-cvm-login.md): the relay's software signs it in and refreshes it through egress. `requested`: a person is
 * signing it in now with `gray-assistant login`. Its times are whole hours.
 */
export type LoginReport = {
  by: 'relay'; state: 'signed_in' | 'needed' | 'requested'; failures: number;
  last: { outcome: 'ok' | 'failed'; code: LoginCode | null; hour_ms: number } | null; last_ok_hour_ms: number | null;
  /** Sealed to be signed in inside the VM (`sign_in` or a password); absent otherwise. */
  vm_sign_in?: true;
  /** Whether egress currently holds a non-empty refresh_token (boolean only; absent from older VMs). */
  has_refresh_token?: boolean;
  /** The vendor's word for its first refusal of a renewal, from a closed list; absent when none and from older VMs. */
  vendor_error?: string;
  /** Renewals without a usable answer since Gray runtime started; absent when none. */
  lost_answers?: number;
};
/**
 * Whether the panel treats the account as signed in inside the VM: sealed for it, or its last token exchange was a
 * sign-in there. A plain OAuth token the relay's software or Gray refreshes is not, even when egress reports its state.
 */
export function signsInInVm(login: LoginReport | null | undefined): login is LoginReport {
  return !!login && (login.vm_sign_in === true || login.last !== null);
}
export type ReportAccount = {
  account_id: string; served: 'served' | 'paused' | 'excluded'; reason: string | null; sealed: SealedCredential | null; proxy_id: string | null;
  client_refusals?: { hour_ms: number; bucket: string }[];
  in_flight_peak: { minute_ms: number; value: number } | null; cooling: CoolingEntry[]; windows: WindowState[];
  /** For a subscription account the relay's software signs in inside the VM; absent from a VM older than it. */
  login?: LoginReport | null;
};
export type VmReport = {
  reported_ms: number; seq: number;
  boot: { started_minute_ms: number; egress_started_minute_ms: number | null; lease_expires_at_s: number | null };
  config: { console_version: number | null; fetched_current: boolean; fetched_minute_ms: number | null; absent: 'unknown_relay' | 'stack_config_refused' | null };
  cooling: { mode: CoolingMode | null; digest: string | null };
  counters: { request_unknown: number; attempts_exceeded: number } | null;
  sealed_unnamed: number;
  routes_excluded: { protocol: string; requested_model: string; reason: 'route_unserved' | 'route_conflict' }[];
  appends_excluded: { append_id: string; reason: 'append_digest_mismatch' | 'appends_over_limit' }[];
  /** The KMS lease of a VM on an on-chain KMS (relay-stack-vm.ts `kmsLeaseWords`); null without one, absent from older consoles. */
  kms_lease?: KmsLease | null;
  /** The requests the VM's entry refused before the relay's software, since boot, by reason; null from older VMs. */
  vm_refusals?: VmRefusals | null;
};
export type KmsLease = { serving: boolean; lease_until_s: number | null; last_check_s: number | null; last_outcome: KmsLeaseOutcome | null; refused_reason: string | null; last_error?: string | null };
export type VmRefusals = { total: number; by: { reason: string; route_class: string; count: number }[] };
export type AccountHealth = {
  /** Absent on older consoles, null when the latest report cannot establish current availability. */
  answering?: boolean | null;
  model_answers?: readonly { model: string; covered: boolean; answering: boolean | null }[];
  account_id: string; vendor: StackVendor; status: 'active' | 'paused'; state: ServerState; reason: string; until_ms: number | null; model: string | null;
  as_of_ms: number | null; clear_gen: number; last_success_minute_ms: number | null; last_error: { class: AttemptClass; minute_ms: number } | null; report: ReportAccount | null;
};
/** `GET …/health`: one state per account, the VM's latest report (null before its first), the cooling served. */
export type StackHealth = {
  relay_id: string; as_of_ms: number; vm: VmReport | null;
  cooling: { mode: CoolingMode; version: number; digest: string; applied: boolean | null };
  accounts: AccountHealth[];
  /** The calls of the last hour and day by why they failed (relay-stack-calls.ts); absent from consoles before it. */
  calls?: import('./relay-stack-calls').StackCalls;
  /** The accounts that hold the connection reset warning, as the console worked it out (relay-stack-calls.ts); absent from consoles before it. */
  connection_resets?: import('./relay-stack-calls').ConnectionReset[];
};
export type AttemptsRow = { bucket_ms?: number; account_id: string; proxy_id: string; model: string; class: AttemptClass; attempts: number; retried: number; retried_other: number };
export type StackAttempts = { from_ms: number; to_ms: number; bucket_ms: number | null; rows: AttemptsRow[] };
export type TraceAttempt = {
  n: number; account_id: string | null; proxy_id: string | null; class: AttemptClass; code: string | null; status: number | null; vendor_code: string | null;
  end: string | null; bytes: number | null; at_ms: number; first_byte_ms: number | null; ms: number | null;
  /** The call went out on a connection that had carried one before; absent without one and on older requests. */
  conn_reused?: boolean;
};
/**
 * `GET …/traces/{request}`. `trace` is null when Gray kept no trace of the request's calls but its customer shared it
 * for debugging (`debug_share`, debug-share.ts); `debug_share` is null when they did not, and absent from a console that
 * does not record shares yet.
 */
export type StackTrace = {
  request_id: string; created_ms: number;
  trace: { relay_id: string; truncated: boolean; calls: { endpoint_id: string; upstream_model: string; at_ms: number; fault: { by: string; why: string } | null; attempts: TraceAttempt[] }[] } | null;
  debug_share?: RelayDebugShare | null;
};
export type CoolingRule = {
  id: string; vendors: StackVendor[]; credential: 'any' | CredentialType; status: number[]; codes: string[]; action: 'cool' | 'hold';
  until: 'fixed' | 'stated' | null; seconds: number | null; max_seconds: number | null; scope: 'account' | 'model'; clears: ('credential' | 'test')[];
};
export type WindowRule = { id: string; window: 'short' | 'long' | 'model'; at_percent: number; scope: 'account' | 'model' };
export type StackCooling = {
  mode: CoolingMode; defaults: 'gray-cooling-v2' | null; rules: CoolingRule[]; windows: WindowRule[]; version: number; digest: string; applied: boolean | null; presets: CoolingRule[];
  /** Gray's current defaults, whatever the relay runs: what "Use Gray's defaults" puts back. */
  gray_defaults: { rules: CoolingRule[]; windows: WindowRule[] };
};
export type TestProtocol = 'anthropic_messages' | 'open_ai_responses' | 'open_ai_chat';
export type StackTest = {
  test_id: string; account_id: string; model: string; protocol: TestProtocol; state: 'pending' | 'answered' | 'expired'; requested_ms: number; requested_by: string;
  outcome: 'ok' | 'failed' | null; code: string | null; status: number | null; class: AttemptClass | null; vendor_code: string | null;
  first_byte_ms: number | null; first_token_ms: number | null; total_ms: number | null; windows: WindowState[] | null; cleared: number | null; checked_ms: number | null; answered_ms: number | null;
};
export type TestSchedule = { mode: 'off' | 'held' | 'all'; every_minutes: number };
export type CredentialIssueKind = 'credential_expiring' | 'not_sealed' | 'credential_waiting' | 'not_in_source' | 'lease_expiring' | 'agent_silent';
export type CredentialIssue = { kind: CredentialIssueKind; account_ids: string[]; since_ms: number | null; detail: string | null; credential_version: number | null };
export type AgentReplica = {
  origin: string; stack: boolean; phase: string; credential_version: string | number | null; lease_expires_at_ms: number | null;
  sealed_account_ids: string[] | null; last_push_ms: number | null; last_error: string | null;
};
/** An account gray-assistant found in its credential source (no credential): what the panel can adopt. */
/** `proxy`: the proxy the source declares (type, host, port), null for none; absent from an older gray-assistant. */
export type AgentSource = { account_id: string; vendor: StackVendor; credential_type: CredentialType | null; proxy?: { type: string; host: string; port: number } | null };
export type AgentStatusBody = {
  relay_id: string; issued_ms: number; agent_version: string; replicas: AgentReplica[]; parked: { account_id: string; reason: string }[];
  /** Absent from agents before 2026-10-29; null when the agent could not read its source. */
  sources?: AgentSource[] | null;
  /** Where gray-assistant's own page runs (`gray-assistant ui`; absent while it runs nowhere): relay-page.ts makes the address. */
  ui_mode?: 'loopback' | 'public' | 'tunnel';
  /** The page's port on the relay's 127.0.0.1, with `loopback` only. */
  ui_port?: number;
  /** The page's public https origin (gray-assistant's `ui.origin`), with `public` only; absent from a kit before 1.7.0. */
  ui_origin?: string;
  /** The relay tunnel (docs/relay-tunnel.md): `connected` while the rendezvous holds the relay's name; absent without one. */
  tunnel?: 'connected' | 'down';
};
/** `GET …/agent-status`: the newest status gray-assistant's agent signed, null before its first. */
export type StackAgentStatus = {
  status: AgentStatusBody | null; issued_ms: number | null; received_ms: number | null;
  /** The relay's tunnel origin, https://<label>.<relays zone>, where this deployment runs a rendezvous; else null. */
  tunnel_origin?: string | null;
};
export type IdentityValue = { headers: Record<string, string>; betas: string[]; generated: string[] };
export type ApiTokenScope = 'read' | 'manage';
export type ApiToken = {
  token_id: string; name: string; scope: ApiTokenScope; token_prefix: string; created_by: string; created_ms: number;
  /** At most 365 days after `created_ms`; the console derives it for a token stored before every token had one. */
  expires_ms: number; last_used_ms: number | null; revoked_ms: number | null;
};

// ---------------------------------------------------------------------------
// Times

/** The panel says "as of" past this (S46): the VM reports at least every minute. */
export const STALE_AFTER_MS = 3 * MIN;
/** Whether a state's report is old enough to say when it is from. */
export const isStaleReport = (asOf: number | null, now: number) => asOf !== null && now - asOf > STALE_AFTER_MS;
/** A span behind, in its largest whole unit: "just now", "4 min ago", "2 h ago", "3 d ago". */
export function agoText(ms: number, now: number, lang: Locale = 'en') {
  const past = Math.max(0, now - ms);
  if (lang === 'zh') {
    if (past < MIN) return '刚刚';
    if (past < HOUR) return `${Math.round(past / MIN)} 分钟前`;
    if (past < DAY) return `${Math.round(past / HOUR)} 小时前`;
    return `${Math.round(past / DAY)} 天前`;
  }
  if (past < MIN) return 'just now';
  if (past < HOUR) return `${Math.round(past / MIN)} min ago`;
  if (past < DAY) return `${Math.round(past / HOUR)} h ago`;
  return `${Math.round(past / DAY)} d ago`;
}
/** A duration in its largest units: "5 s", "10 min", "1 h", "8 d", "1 h 30 min". */
export function durationText(seconds: number, lang: Locale = 'en') {
  if (lang === 'zh') {
    if (seconds < 60) return `${n(seconds)} 秒`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${n(minutes)} 分钟`;
    const hours = Math.floor(minutes / 60), rest = minutes % 60;
    if (hours < 48) return rest ? `${n(hours)} 小时 ${rest} 分钟` : `${n(hours)} 小时`;
    const days = Math.round(hours / 24);
    return `${n(days)} 天`;
  }
  if (seconds < 60) return `${n(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${n(minutes)} min`;
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (hours < 48) return rest ? `${n(hours)} h ${rest} min` : `${n(hours)} h`;
  const days = Math.round(hours / 24);
  return `${n(days)} d`;
}
/** Milliseconds as a reader takes them: "320 ms", "1.4 s", "12 s". */
export const msText = (ms: number, lang: Locale = 'en') =>
  ms < 1000 ? `${n(Math.round(ms))} ms` : ms < 10_000 ? `${(ms / 1000).toFixed(1)} ${lang === 'zh' ? '秒' : 's'}` : `${n(Math.round(ms / 1000))} ${lang === 'zh' ? '秒' : 's'}`;

// ---------------------------------------------------------------------------
// Words

/** What an attempt's class means, as a phrase that completes "… failed:" or labels a breakdown row. */
// Not exported: a page reads these words through classWords or classPhrase, which take a class this page does not
// know yet; `CLASS_WORDS[c]` on a newer lane's class is undefined, and `.toLowerCase()` on it took the page down.
const CLASS_WORDS: Readonly<Record<AttemptClass, string>> = {
  ok: 'Completed', stream_error: 'Stream error', vendor_reset: 'Connection reset by the vendor', relay_closed: 'Closed by your container', gray_ended: 'Ended by Gray',
  egress_limit: 'Over Gray runtime limit', client_error: 'Client error (4xx)', auth: 'Credential rejected (401)', forbidden: 'Forbidden (403)', billing: 'Billing problem',
  restricted: 'Account restricted', account_block: 'Blocked by the vendor', window_exhausted: 'Limit used up', rate_limit: 'Rate limited (429)', overloaded: 'Overloaded (529)', unavailable: 'Unavailable (503)',
  vendor_5xx: 'Vendor error (5xx)', challenge: 'Challenge page (IP or proxy check)', connect: 'Couldn’t connect', proxy: 'Proxy failed', proxy_rest: 'Refused while proxy is down', relay_refused: 'Refused by Gray',
  cooling: 'Refused while cooling', credential_unknown: 'Unknown credential', container_fault: 'Container fault', relay_declined: 'Declined by your software',
};
const CLASS_WORDS_ZH: Readonly<Record<AttemptClass, string>> = {
  ok: '已完成', stream_error: '流错误', vendor_reset: '供应商重置连接', relay_closed: '由您的容器关闭', gray_ended: '由 Gray 终止',
  egress_limit: '超出 Gray 运行时限制', client_error: '客户端错误 (4xx)', auth: '凭据被拒 (401)', forbidden: '禁止访问 (403)', billing: '计费问题',
  restricted: '账户受限', account_block: '被供应商拦截', window_exhausted: '额度已用尽', rate_limit: '触发限流 (429)', overloaded: '过载 (529)', unavailable: '服务不可用 (503)',
  vendor_5xx: '供应商错误 (5xx)', challenge: '验证页拦截（IP 或代理检查）', connect: '无法连接', proxy: '代理失败', proxy_rest: '代理故障期间被拒', relay_refused: '被 Gray 拒绝',
  cooling: '冷却期间被拒', credential_unknown: '未知凭据', container_fault: '容器故障', relay_declined: '已被您的软件拒接',
};
/** An attempt class's words; a class this page does not know yet (a newer lane) reads as its code. */
export const classWords = (c: string, lang: Locale = 'en') => entryOf(lang === 'zh' ? CLASS_WORDS_ZH : CLASS_WORDS, c, c);
/** An attempt class as words inside a sentence ("… failed: connection reset by the vendor"): first letter lowered, a
 *  class this page does not know yet as its code in words ("brand_new" -> "brand new"). */
export const classPhrase = (c: string, lang: Locale = 'en') => lowerFirst(classWords(c, lang).replaceAll('_', ' '));
/** The classes that are the vendor's or the network's failures (the console's FAILURE_CLASSES, state.ts). */
export const FAILURE_CLASSES: ReadonlySet<AttemptClass> = new Set<AttemptClass>(['stream_error', 'vendor_reset', 'auth', 'forbidden', 'billing', 'restricted', 'account_block', 'window_exhausted', 'rate_limit', 'overloaded', 'unavailable', 'vendor_5xx', 'challenge', 'connect', 'proxy']);
/** Vendor codes in words; one not listed reads as its words. */
const VENDOR_CODE_WORDS: Readonly<Record<string, string>> = {
  billing_error: 'billing error', insufficient_quota: 'quota used up', billing_not_active: 'billing not active', insufficient_balance: 'balance too low', credit_balance_too_low: 'credit balance too low',
  token_revoked: 'token revoked', token_invalidated: 'token invalidated', deactivated_workspace: 'workspace deactivated', usage_not_included: 'usage not included in the plan',
  account_state: 'account suspended', organization_disabled: 'organization disabled', identity_verification_required: 'identity verification required', account_block: 'requests of this kind blocked on the account', detail_unauthorized: 'unauthorized',
  invalid_api_key: 'invalid API key', usage_limit_reached: 'usage limit reached', window_exhausted: 'window used up', model_window_exhausted: 'model window used up', html_challenge: 'challenge page',
  overloaded_error: 'overloaded', rate_limit_error: 'rate limited', rate_limit_exceeded: 'rate limit exceeded', authentication_error: 'authentication error', permission_error: 'permission error',
};
const VENDOR_CODE_WORDS_ZH: Readonly<Record<string, string>> = {
  billing_error: '计费错误', insufficient_quota: '配额已用尽', billing_not_active: '计费未激活', insufficient_balance: '余额不足', credit_balance_too_low: '额度余额过低',
  token_revoked: '令牌已吊销', token_invalidated: '令牌已失效', deactivated_workspace: '工作区已停用', usage_not_included: '套餐未包含该用量',
  account_state: '账户已停用', organization_disabled: '组织已禁用', identity_verification_required: '需要身份验证', account_block: '此类请求在该账户上被拦截', detail_unauthorized: '未授权',
  invalid_api_key: 'API 密钥无效', usage_limit_reached: '达到用量上限', window_exhausted: '时间窗口已用尽', model_window_exhausted: '模型时间窗口已用尽', html_challenge: '验证页拦截',
  overloaded_error: '服务过载', rate_limit_error: '触发限流', rate_limit_exceeded: '超出速率限制', authentication_error: '认证错误', permission_error: '权限错误',
};
export const vendorCodeText = (code: string | null, lang: Locale = 'en') =>
  !code || code === 'other' ? null : (lang === 'zh' ? VENDOR_CODE_WORDS_ZH[code] : VENDOR_CODE_WORDS[code]) ?? code.replaceAll('_', ' ');

/** A vendor window's name: Codex windows by their length (S36: their primary/secondary names swap). */
export function windowLabel(w: Pick<WindowState, 'key' | 'window_minutes'>, lang: Locale = 'en') {
  const zh = lang === 'zh';
  if (w.key === '5h') return zh ? '5 小时' : '5-hour';
  if (w.key === '7d') return zh ? '每周' : 'Weekly';
  if (w.key === '7d_oi') return zh ? '每周（按模型）' : 'Weekly (per model)';
  if (w.key === 'unified') return zh ? '总计' : 'Overall';
  if (w.window_minutes === null) return w.key === 'primary' ? (zh ? '主窗口' : 'Primary') : (zh ? '次窗口' : 'Secondary');
  return w.window_minutes <= 360 ? (zh ? '5 小时' : '5-hour') : (zh ? '每周' : 'Weekly');
}
/** The windows worth a meter, tightest first: those with a share the vendor reported. */
export function vendorWindows(report: Pick<ReportAccount, 'windows'> | null): WindowState[] {
  return [...(report?.windows ?? [])].filter(w => w.used_percent !== null || w.status === 'rejected')
    .sort((a, b) => (b.status === 'rejected' ? 1000 : b.used_percent ?? 0) - (a.status === 'rejected' ? 1000 : a.used_percent ?? 0));
}

/** A sealed version reads as when gray-assistant sealed it: its versions are the wall clock in ms (relay-kit versions.ts). */
export const isClockVersion = (version: number) => version >= 1_000_000_000_000;
export function sealedVersionText(version: number, clock: (ms: number) => string, lang: Locale = 'en') {
  return isClockVersion(version) ? (lang === 'zh' ? `封存于 ${clock(version)}` : `sealed ${clock(version)}`) : (lang === 'zh' ? `版本 ${n(version)}` : `version ${n(version)}`);
}
export const CREDENTIAL_TYPE_WORDS: Readonly<Record<CredentialType, string>> = { api_key: 'API key', oauth_access_token: 'Account sign-in' };
const CREDENTIAL_TYPE_WORDS_ZH: Readonly<Record<CredentialType, string>> = { api_key: 'API 密钥', oauth_access_token: '账号登录 (OAuth)' };
export const credentialTypeWord = (type: CredentialType, lang: Locale = 'en') => (lang === 'zh' ? CREDENTIAL_TYPE_WORDS_ZH : CREDENTIAL_TYPE_WORDS)[type];

// ---------------------------------------------------------------------------
// One account's state from the server (S46)

/** Held for these classes means the vendor refuses the account itself: the panel says "banned · replace". */
export const BANNED_CLASSES: ReadonlySet<string> = new Set(['forbidden', 'restricted', 'billing', 'auth']);
/**
 * The rule id of the hold the VM makes by itself, whatever the rules say: the vendor answered that a route's upstream
 * model does not exist (S38's fixed rule; egress `stackModelGoneRule`). The hold is that model's and a passing test ends it.
 */
export const MODEL_GONE_RULE = 'model_not_found';
/**
 * The rule id of the rest the VM gives an account by itself, whatever the rules say: a call it carried through its proxy
 * ended with the connection reset before any answer (egress `stackProxyResetRule`). It rests that account alone, for 30
 * seconds after a reused connection and 2 minutes after a new one, and the relay's next calls go to its other accounts.
 */
export const PROXY_RESET_RULE = 'proxy_reset';
/** The panel's words for a `PROXY_RESET_RULE` rest. */
const PROXY_RESET_WORDS = 'Rested after its proxy reset a connection';
const PROXY_RESET_WORDS_ZH = '因代理重置连接而进入休息';
const proxyResetWords = (lang: Locale = 'en') => (lang === 'zh' ? PROXY_RESET_WORDS_ZH : PROXY_RESET_WORDS);
/** The enforced entry an account's state is about: the one of the state's model, else the first; null without a report's entries. */
function stateEntry(h: Pick<AccountHealth, 'model' | 'report'>) {
  const entries: readonly CoolingEntry[] = h.report?.cooling ?? [];
  return entries.find(e => !e.observed && (e.model ?? null) === (h.model ?? null)) ?? entries.find(e => !e.observed) ?? null;
}

/** Vendor codes that egress's window-threshold rule loop can emit (deploy/tee/egress/stack_cooling.go). */
const WINDOW_ENTRY_CODES: ReadonlySet<string> = new Set(['window_exhausted', 'model_window_exhausted']);
const WINDOW_RULE_SHORT: Readonly<Record<WindowRule['window'], string>> = { short: '5-hour', long: 'Weekly', model: 'Model weekly' };
const WINDOW_RULE_SHORT_ZH: Readonly<Record<WindowRule['window'], string>> = { short: '5 小时', long: '每周', model: '模型每周' };
const WINDOW_RULE_PHRASE: Readonly<Record<WindowRule['window'], string>> = { short: '5-hour', long: 'weekly', model: 'model weekly' };
const WINDOW_RULE_PHRASE_ZH: Readonly<Record<WindowRule['window'], string>> = { short: '5 小时', long: '每周', model: '模型每周' };
type WindowEntryCandidate = Pick<CoolingEntry, 'class' | 'rule_id'> & Partial<Pick<CoolingEntry, 'kind' | 'vendor_code' | 'clears'>>;
export type StatusRuleIds = ReadonlySet<string> | readonly string[];

const hasStatusRuleId = (statusRuleIds: StatusRuleIds | null | undefined, id: string): boolean =>
  !statusRuleIds ? false : statusRuleIds instanceof Set ? statusRuleIds.has(id) : (statusRuleIds as readonly string[]).includes(id);
const hasFinitePercent = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const windowRuleShortName = (window: unknown, lang: Locale = 'en'): string | null =>
  typeof window === 'string' && Object.hasOwn(WINDOW_RULE_SHORT, window) ? (lang === 'zh' ? WINDOW_RULE_SHORT_ZH : WINDOW_RULE_SHORT)[window as WindowRule['window']] : null;
const windowRulePhrase = (window: unknown, lang: Locale = 'en'): string | null =>
  typeof window === 'string' && Object.hasOwn(WINDOW_RULE_PHRASE, window) ? (lang === 'zh' ? WINDOW_RULE_PHRASE_ZH : WINDOW_RULE_PHRASE)[window as WindowRule['window']] : null;

/** Whether a cooling entry came from a custom window-threshold rule rather than a status rule or built-in 100% limit. */
export function isCustomWindowEntry(
  entry: WindowEntryCandidate | null | undefined,
  windows?: readonly WindowRule[] | null,
  statusRuleIds?: StatusRuleIds | null,
): boolean {
  if (!entry?.rule_id) return false;
  if (entry.class !== 'window_exhausted') return false;
  if (entry.kind !== undefined && entry.kind !== 'cool') return false;
  if ((entry.clears?.length ?? 0) > 0) return false;
  if (entry.vendor_code !== undefined && !WINDOW_ENTRY_CODES.has(entry.vendor_code)) return false;
  if (hasStatusRuleId(statusRuleIds, entry.rule_id)) return false;
  if (windows?.some(w => w.id === entry.rule_id)) return true;
  return !Object.hasOwn(RULE_TITLES, entry.rule_id);
}

/** The enforced custom window-rule entry governing a `window_exhausted` state (`at_limit` or `cooling`), if any. */
function matchingCustomWindowEntry(
  h: (Pick<AccountHealth, 'state' | 'reason' | 'model' | 'report'> & { until_ms?: number | null }) | null | undefined,
  windows?: readonly WindowRule[] | null,
  statusRuleIds?: StatusRuleIds | null,
): CoolingEntry | null {
  if (!h || h.reason !== 'window_exhausted') return null;
  const entries = (h.report?.cooling ?? []).filter(e => !e.observed && e.kind === 'cool' && e.class === h.reason);
  if (!entries.length) return null;
  const scoped = entries.filter(e => (e.model ?? null) === (h.model ?? null));
  const pool = scoped.length ? scoped : entries;
  const entry = h.until_ms != null
    ? (pool.find(e => e.until_minute_ms === h.until_ms) ?? null)
    : (pool.find(e => e.until_minute_ms === null) ?? pool[0] ?? null);
  return isCustomWindowEntry(entry, windows, statusRuleIds) ? entry : null;
}

/** The enforced custom window-rule entry behind an account's `at_limit` state, if any. */
export function customWindowLimitEntry(
  h: (Pick<AccountHealth, 'state' | 'reason' | 'model' | 'report'> & { until_ms?: number | null }) | null | undefined,
  windows?: readonly WindowRule[] | null,
  statusRuleIds?: StatusRuleIds | null,
): CoolingEntry | null {
  if (!h || h.state !== 'at_limit') return null;
  return matchingCustomWindowEntry(h, windows, statusRuleIds);
}

/** A cooling entry's short label: distinguishes custom window-threshold rules from 100% vendor exhaustion. */
export function coolingEntryShort(
  entry: WindowEntryCandidate,
  windows?: readonly WindowRule[] | null,
  statusRuleIds?: StatusRuleIds | null,
  lang: Locale = 'en',
): string {
  if (!isCustomWindowEntry(entry, windows, statusRuleIds)) return coolingShort(entry.class, lang);
  const rule = windows?.find(w => w.id === entry.rule_id);
  const shortName = rule ? windowRuleShortName(rule.window, lang) : null;
  const pct = rule && hasFinitePercent(rule.at_percent) ? `${n(rule.at_percent)}%` : null;
  if (lang === 'zh') {
    if (shortName && pct) return `${shortName} 休息规则（${pct}）`;
    if (shortName) return `${shortName} 休息规则（${entry.rule_id}）`;
    if (pct) return `自定义窗口规则（${pct}）`;
    return `自定义窗口规则（${entry.rule_id}）`;
  }
  if (shortName && pct) return `${shortName} rest rule (${pct})`;
  if (shortName) return `${shortName} rest rule (${entry.rule_id})`;
  if (pct) return `Custom window rule (${pct})`;
  return `Custom window rule (${entry.rule_id})`;
}

/** How an observe-mode entry names its rule inside "Observe mode: <rule> would rest …". */
export function observedRuleLabel(
  entry: WindowEntryCandidate,
  windows?: readonly WindowRule[] | null,
  statusRuleIds?: StatusRuleIds | null,
  lang: Locale = 'en',
): string {
  if (!isCustomWindowEntry(entry, windows, statusRuleIds)) return lang === 'zh' ? `规则 ${entry.rule_id}` : `rule ${entry.rule_id}`;
  const rule = windows?.find(w => w.id === entry.rule_id);
  const phrase = rule ? windowRulePhrase(rule.window, lang) : null;
  if (lang === 'zh') {
    const pct = rule && hasFinitePercent(rule.at_percent) ? `（达到 ${n(rule.at_percent)}%）` : '';
    return phrase ? `${phrase} 休息规则 ${entry.rule_id}${pct}` : `自定义窗口规则 ${entry.rule_id}${pct}`;
  }
  const pct = rule && hasFinitePercent(rule.at_percent) ? ` at ${n(rule.at_percent)}%` : '';
  return phrase ? `${phrase} rest rule ${entry.rule_id}${pct}` : `custom window rule ${entry.rule_id}${pct}`;
}

function customWindowReason(entry: Pick<CoolingEntry, 'rule_id'>, { windows, on, until, lang = 'en' }: { windows?: readonly WindowRule[] | null; on: string; until: string | null; lang?: Locale }): string {
  const rule = windows?.find(w => w.id === entry.rule_id);
  const phrase = rule ? windowRulePhrase(rule.window, lang) : null;
  const pct = rule && hasFinitePercent(rule.at_percent) ? `${n(rule.at_percent)}%` : null;
  if (lang === 'zh') {
    const why = phrase && pct
      ? `${on}已触发 ${pct} ${phrase}规则（${entry.rule_id}），正在休息`
      : phrase
        ? `${on}已触发 ${phrase}规则（${entry.rule_id}），正在休息`
        : pct
          ? `${on}已触发 ${pct} 自定义窗口规则（${entry.rule_id}），正在休息`
          : `${on}已触发自定义窗口规则（${entry.rule_id}），正在休息`;
    return `${why}${until ? `；将于 ${until} 恢复接收请求` : ''}。`;
  }
  const why = phrase && pct
    ? `Resting${on} at your ${pct} ${phrase} rule (${entry.rule_id})`
    : phrase
      ? `Resting${on} under your ${phrase} rule (${entry.rule_id})`
      : pct
        ? `Resting${on} at your ${pct} custom window rule (${entry.rule_id})`
        : `Resting${on} under your custom window rule (${entry.rule_id})`;
  return `${why}${until ? `; it takes requests again at ${until}` : ''}.`;
}

/**
 * Whether an account cools for a reason time does not end (one of `BANNED_CLASSES`): the console's alert reads the same
 * (alerts.ts `accountAlert`). Class `auth` is egress's word for a vendor's 401 to a call made with the account's
 * credential (a customer's request, an account test, egress's own limits or model-list call): Gray signs nothing in and
 * knows nothing of a sign-in, so no word here says a login was tried or rejected. A sign-in account's hold is more than one 401 (`signInRefused`).
 */
export const credentialCooling = (h: Pick<AccountHealth, 'state' | 'reason'> | null | undefined): boolean => h?.state === 'cooling' && BANNED_CLASSES.has(h.reason);
/** Why an account cools, as a sentence without its full stop ("The vendor answered 401 to a call made with this account’s credential"). */
export const coolingWhy = (reason: string, lang: Locale = 'en'): string =>
  lang === 'zh'
    ? entryOf(COOLING_WORDS_ZH, reason, undefined) ?? entryOf(HELD_WORDS_ZH, reason, undefined) ?? `供应商返回了 ${classPhrase(reason, 'zh')}`
    : entryOf(COOLING_WORDS, reason, undefined) ?? entryOf(HELD_WORDS, reason, undefined) ?? `The vendor answered ${classPhrase(reason)}`;
/** A cooling's reason in a few words ("Credential rejected (401)"). */
export const coolingShort = (reason: string, lang: Locale = 'en'): string =>
  lang === 'zh'
    ? entryOf(COOLING_SHORT_ZH, reason, undefined) ?? classWords(reason, 'zh')
    : entryOf(COOLING_SHORT, reason, undefined) ?? classWords(reason).replaceAll('_', ' ');

/**
 * Where an account's credential is renewed, for what to do when the vendor refuses it: `sign_in`, the relay's software
 * signs it in inside the VM (`signsInInVm`); `source`, the account source holds it (an API key, or a token the source
 * renews); `unknown`, no report of the VM says. The console reads the same (failure-reasons.ts `credentialKindOf`).
 */
export type CredentialKind = 'sign_in' | 'source' | 'unknown';
export const credentialKind = (report: Pick<ReportAccount, 'sealed' | 'login'> | null | undefined): CredentialKind => signsInInVm(report?.login) ? 'sign_in' : report?.sealed ? 'source' : 'unknown';
/**
 * The holds the VM makes by itself on an account that signs in, whatever the relay's rules say: made once a renewed
 * token was refused too, or none could be had (egress stack_auth_state.go); the second is an older VM's.
 */
const SIGN_IN_HOLDS: ReadonlySet<string> = new Set(['oauth_auth_hold', 'oauth_auth']);
/** Whether the vendor no longer accepts an account's sign-in. A relay's own rule may hold after one 401: that says less. */
const signInRefused = (h: Pick<AccountHealth, 'state' | 'reason' | 'model' | 'report'>): boolean =>
  h.state === 'held' && h.reason === 'auth' && !h.model && credentialKind(h.report) === 'sign_in' && SIGN_IN_HOLDS.has(stateEntry(h)?.rule_id ?? '');
/** What to do about a credential the vendor answered 401 to, by where it is renewed; the console's messages say the same. */
export const CREDENTIAL_SOURCE_FIX = 'Replace the credential in your account source, then run accounts push.';
const CREDENTIAL_SOURCE_FIX_ZH = '请在账户来源中更换凭据，然后运行 accounts push。';
export const credentialSignInFix = (accountId = '', lang: Locale = 'en'): string =>
  lang === 'zh'
    ? `请重新登录（${signInCommand(accountId)}），或在账户来源中更换凭据后运行 accounts push。`
    : `Sign it in again (${signInCommand(accountId)}), or replace it in your account source, then run accounts push.`;
/** `below`: the sign-in command is shown in a code block under the sentence, so the sentence does not repeat it. */
export function credentialFix(kind: CredentialKind, accountId = '', command: 'inline' | 'below' = 'inline', lang: Locale = 'en'): string {
  if (lang === 'zh') {
    if (kind === 'source') return CREDENTIAL_SOURCE_FIX_ZH;
    if (kind === 'sign_in') return command === 'below' ? '请使用下方命令重新登录，或在账户来源中更换凭据后运行 accounts push。' : credentialSignInFix(accountId, 'zh');
    return `若为 API 密钥：${CREDENTIAL_SOURCE_FIX_ZH} 若为需要登录的账户：${credentialSignInFix(accountId, 'zh')}`;
  }
  if (kind === 'source') return CREDENTIAL_SOURCE_FIX;
  if (kind === 'sign_in') return command === 'below' ? 'Sign it in again with the command below, or replace it in your account source, then run accounts push.' : credentialSignInFix(accountId);
  // Which of the two it is is not known: both, each for its kind of account.
  return `An API key: ${lowerFirst(CREDENTIAL_SOURCE_FIX)} An account that signs in: ${lowerFirst(credentialSignInFix(accountId))}`;
}
/** What to do about a refusal of one of `BANNED_CLASSES`: the credential for a 401, the account for the others. */
export const refusalFix = (reason: string, kind: CredentialKind, accountId = '', command: 'inline' | 'below' = 'inline', lang: Locale = 'en'): string =>
  reason === 'auth' ? credentialFix(kind, accountId, command, lang) : (lang === 'zh' ? '请更换该账户，或在供应商恢复其可用性后重新测试。' : 'Replace the account, or test it once the vendor lets it work again.');

/**
 * The accounts an open alert names as refused over their credential (the console's `credential_cooling`), those of one
 * reason and one kind of credential together, each group with what to do:
 * "a, b: Credential rejected (401). Replace the credential in your account source, then run accounts push."
 */
export function refusedAccountsText(list: readonly { account_id?: unknown; reason?: unknown; credential?: unknown }[], lang: Locale = 'en'): string {
  const groups = new Map<string, { reason: string; kind: CredentialKind; ids: string[] }>();
  for (const a of list) {
    const reason = String(a.reason ?? ''), kind: CredentialKind = a.credential === 'sign_in' || a.credential === 'source' ? a.credential : 'unknown';
    const group = groups.get(`${reason}\n${kind}`) ?? { reason, kind, ids: [] };
    group.ids.push(String(a.account_id ?? ''));
    groups.set(`${reason}\n${kind}`, group);
  }
  if (lang === 'zh') {
    return [...groups.values()].map(g => `${g.ids.join('、')}：${coolingShort(g.reason, 'zh')}。${refusalFix(g.reason, g.kind, g.ids.length === 1 ? g.ids[0] : '', 'inline', 'zh')}`).join(' ');
  }
  return [...groups.values()].map(g => `${g.ids.join(', ')}: ${coolingShort(g.reason)}. ${refusalFix(g.reason, g.kind, g.ids.length === 1 ? g.ids[0] : '')}`).join(' ');
}

/** An account state's label in an `account_health` alert, as the console's message writes it (failure-reasons.ts `PROBLEM_STATE_WORDS`). */
export const PROBLEM_STATE_WORDS: Readonly<Record<string, string>> = {
  held: 'Held', failing: 'Failing', proxy_failing: 'Proxy failing', credential_expiring: 'Credential expiring', cooling: 'Cooling down',
};
const PROBLEM_STATE_WORDS_ZH: Readonly<Record<string, string>> = {
  held: '已拦截', failing: '持续失败', proxy_failing: '代理异常', credential_expiring: '凭据即将过期', cooling: '冷却中',
};
/** At most this many accounts an open alert's sentence names; the rest are on the Accounts tab. */
const PROBLEMS_NAMED = 10;
/**
 * The accounts an `account_health` alert names (its detail's `problems`, the console's alerts.ts `accountAlert`), those
 * in one state with one vendor code and one fix together: "a, b: Held (vendor code token_revoked). Replace the account, …".
 * `skip` leaves out accounts already said (the refused ones). Empty when there are none.
 */
export function problemAccountsText(list: unknown, skip: ReadonlySet<string> = new Set(), lang: Locale = 'en'): string {
  if (!Array.isArray(list)) return '';
  const rows = (list as Record<string, unknown>[]).filter(a => a && typeof a.account_id === 'string' && typeof a.state === 'string' && !skip.has(a.account_id as string));
  const groups = new Map<string, { label: string; ids: string[] }>();
  const zh = lang === 'zh';
  for (const a of rows.slice(0, PROBLEMS_NAMED)) {
    const state = a.state as string, code = typeof a.vendor_code === 'string' ? a.vendor_code : '', fix = typeof a.fix === 'string' ? a.fix : '';
    if (zh) {
      const name = state === 'credential_expiring' && a.reason === 'credential_expired' ? '凭据已过期' : PROBLEM_STATE_WORDS_ZH[state] ?? state.replaceAll('_', ' ');
      const label = `${name}${code ? `（供应商错误码 ${code}）` : ''}。${fix ? ` ${fix}` : ''}`;
      const group = groups.get(label) ?? { label, ids: [] };
      group.ids.push(a.account_id as string);
      groups.set(label, group);
    } else {
      // An expired credential reads as such, as the account's own row says (serverStateText), not "Credential expiring".
      const name = state === 'credential_expiring' && a.reason === 'credential_expired' ? 'Credential expired' : PROBLEM_STATE_WORDS[state] ?? state.replaceAll('_', ' ');
      const label = `${name}${code ? ` (vendor code ${code})` : ''}.${fix ? ` ${fix}` : ''}`;
      const group = groups.get(label) ?? { label, ids: [] };
      group.ids.push(a.account_id as string);
      groups.set(label, group);
    }
  }
  const more = rows.length > PROBLEMS_NAMED
    ? (zh ? ` 另有 ${n(rows.length - PROBLEMS_NAMED)} 个账户可在“账户”标签页查看。` : ` And ${n(rows.length - PROBLEMS_NAMED)} more on the Accounts tab.`)
    : '';
  return `${[...groups.values()].map(g => `${g.ids.join(zh ? '、' : ', ')}${zh ? '：' : ': '}${g.label}`).join(' ')}${more}`;
}
/** Whether an `account_health` alert names a held account (its detail's `states`): the panel shows it as a problem, not a warning. */
export const alertHoldsAccount = (detail: Record<string, unknown>): boolean => {
  const states = detail.states;
  return states !== null && typeof states === 'object' && Number((states as Record<string, unknown>).held ?? 0) > 0;
};

export type ServerStateText = { label: string; reason: string };
/**
 * The panel's words for the console's state of an account: the label of its badge and the reason in one sentence.
 * `clock` writes a moment ("5:40 PM"), `failing` the account's failure share in its last hour when known.
 */
export function serverStateText(h: Pick<AccountHealth, 'state' | 'reason' | 'until_ms' | 'model' | 'report'> & { account_id?: string }, { clock, failing, modelName = id => id, windows, statusRuleIds, lang = 'en' }: {
  clock: (ms: number) => string; failing?: { failures: number; counted: number; top: AttemptClass[] } | null; modelName?: (id: string) => string; windows?: readonly WindowRule[] | null; statusRuleIds?: StatusRuleIds | null; lang?: Locale;
}): ServerStateText {
  const until = h.until_ms != null ? clock(h.until_ms) : null;
  const zh = lang === 'zh';
  const on = h.model ? (zh ? `在模型 ${modelName(h.model)} 上` : ` on ${modelName(h.model)}`) : '';
  const entry = stateEntry(h);
  const code = vendorCodeText(entry?.vendor_code ?? null, lang);
  if (zh) {
    switch (h.state) {
      case 'serving': return { label: '服务中', reason: '正在接收请求。' };
      case 'paused': return { label: '已暂停', reason: '您已暂停此账户；在您恢复前通道不会向其分配请求。' };
      case 'not_served': return { label: '未提供服务', reason: NOT_SERVED_ZH[h.reason] ?? 'VM 暂未将此账户纳入服务列表。' };
      case 'waiting_credential':
        return h.reason === 'credential_waiting' ? { label: '等待新凭据', reason: 'VM 持有的凭据版本旧于此账户当前要求的版本。gray-assistant 会在获取新凭据后重新封存。' }
          : h.reason === 'proxy_waiting' ? { label: '等待代理凭据', reason: 'VM 持有的代理凭据版本旧于当前代理要求的版本。gray-assistant 会在获取后重新封存。' }
          : h.reason === 'login_waiting' ? { label: '等待登录', reason: `${loginText(h.report?.login ?? null, clock, undefined, 'zh')} 您的软件完成登录后 VM 即可为其提供服务。` }
          : { label: '尚无凭据', reason: 'VM 尚未持有此账户的凭据。gray-assistant 运行后以及每次 VM 重启后都会重新封存凭据。' };
      case 'held': {
        if (entry?.rule_id === MODEL_GONE_RULE && h.model) return { label: '已拦截', reason: `供应商返回模型 ${h.model} 不存在${code ? `：${code}` : ''}。请将路由的上游模型更改为供应商支持的名称，或在供应商恢复支持后重新测试。` };
        const out = signInRefused(h);
        const why = out ? '供应商不再接受此账户的登录' : entryOf(HELD_WORDS_ZH, h.reason, undefined) ?? `因 ${classWords(h.reason, 'zh')} 而被拦截`;
        const fix = BANNED_CLASSES.has(h.reason)
          ? (h.reason === 'auth' ? ` ${credentialFix(credentialKind(h.report), h.account_id, 'inline', 'zh')} 测试通过后将解除拦截。` : ' 请更换账户，或在供应商恢复其可用性后重新测试。')
          : ' 可手动清除，或通过一次测试来解除拦截。';
        return { label: out ? '已被拒 · 请重新登录' : BANNED_CLASSES.has(h.reason) ? '已被拒 · 请更换' : '已拦截', reason: `${on ? `${on}` : ''}${why}${code ? `（${code}）` : ''}。${fix}` };
      }
      case 'at_limit': {
        const custom = customWindowLimitEntry(h, windows, statusRuleIds);
        if (custom) {
          return {
            label: until ? `已达上限 · ${until} 释放` : '已达上限',
            reason: customWindowReason(custom, { windows, on, until, lang: 'zh' }),
          };
        }
        const window = h.report ? vendorWindows(h.report).find(w => w.status === 'rejected' || (w.used_percent ?? 0) >= 100) : undefined;
        const name = window ? `${windowLabel(window, 'zh')}` : '';
        return {
          label: until ? `已达上限 · ${until} 释放` : '已达上限',
          reason: `${h.reason === 'window_rejected' ? `供应商在${name}窗口上拒绝了请求` : `其${name}限额已用尽`}${on ? `（${on}）` : ''}${until ? `；将于 ${until} 恢复接收请求` : ''}。`,
        };
      }
      case 'cooling': {
        const label = until ? `冷却至 ${until}` : '冷却中';
        if (entry?.rule_id === PROXY_RESET_RULE) return { label, reason: `${on}${PROXY_RESET_WORDS_ZH}；通道将于${until ? ` ${until}` : '稍后'}重试。` };
        const custom = matchingCustomWindowEntry(h, windows, statusRuleIds);
        if (custom) return { label, reason: customWindowReason(custom, { windows, on, until, lang: 'zh' }) };
        const why = `${on}${coolingWhy(h.reason, 'zh')}`;
        if (BANNED_CLASSES.has(h.reason)) return { label, reason: `${why}。通道会暂停使用至${until ? ` ${until}` : '稍后'}，但随后仍会携带同一凭据重试。${refusalFix(h.reason, credentialKind(h.report), h.account_id, 'inline', 'zh')}` };
        return { label, reason: `${why}；通道会暂停使用至${until ? ` ${until}` : '稍后'}后再重试。` };
      }
      case 'proxy_failing': return { label: '代理异常', reason: '经由该代理的调用持续失败。请检查代理状态，或将账户切换至其他代理。' };
      case 'credential_expiring': {
        const fix = credentialFix(credentialKind(h.report), h.account_id, 'inline', 'zh');
        return h.reason === 'credential_expired'
          ? { label: '凭据已过期', reason: `已封存的凭据已过期。${fix}` }
          : { label: until ? `凭据将于 ${until} 过期` : '凭据即将过期', reason: `已封存的凭据将于${until ? ` ${until}` : ' 24 小时内'}过期。${fix}` };
      }
      case 'failing': {
        const share = failing && failing.counted ? Math.round((failing.failures / failing.counted) * 100) : null;
        const top = failing?.top.length ? `，主要原因为${failing.top.slice(0, 2).map(c => classWords(c, 'zh')).join('和')}` : '';
        return { label: share !== null ? `失败率 ${share}%` : '持续失败', reason: share !== null ? `最近一小时内 ${n(failing!.counted)} 次调用中有 ${n(failing!.failures)} 次失败${top}。` : '最近一小时内至少一半的调用失败。' };
      }
    }
  }
  switch (h.state) {
    case 'serving': return { label: 'Serving', reason: 'Taking requests.' };
    case 'paused': return { label: 'Paused', reason: 'You paused it; the lane gives it no request until you resume it.' };
    case 'not_served': return { label: 'Not served', reason: NOT_SERVED[h.reason] ?? 'The VM leaves it out of what it serves.' };
    case 'waiting_credential':
      return h.reason === 'credential_waiting' ? { label: 'Waiting for a new credential', reason: 'The VM holds an older credential than the one this account asks for. gray-assistant seals the new one when it has it.' }
        : h.reason === 'proxy_waiting' ? { label: 'Waiting for its proxy’s credential', reason: 'The VM holds an older credential for its proxy than the proxy asks for. gray-assistant seals the new one when it has it.' }
        : h.reason === 'login_waiting' ? { label: 'Waiting for its sign-in', reason: `${loginText(h.report?.login ?? null, clock)} The VM serves it once your software has signed it in.` }
        : { label: 'No credential yet', reason: 'The VM holds no credential for it. gray-assistant seals it once it runs, and again after each VM restart.' };
    case 'held': {
      // The vendor's own id of the model, as the vendor answered about it.
      if (entry?.rule_id === MODEL_GONE_RULE && h.model) return { label: 'Blocked', reason: `The vendor answered that the model ${h.model} does not exist${code ? `: ${code}` : ''}. Change the route’s upstream model to one the vendor serves, or test it once the vendor serves it again.` };
      const out = signInRefused(h);
      const why = out ? 'The vendor no longer accepts this account’s sign-in' : entryOf(HELD_WORDS, h.reason, undefined) ?? `It is blocked after ${classPhrase(h.reason)}`;
      const fix = BANNED_CLASSES.has(h.reason) ? (h.reason === 'auth' ? ` ${credentialFix(credentialKind(h.report), h.account_id)} A passing test releases it.` : ' Replace the account, or test it once the vendor lets it work again.') : ' Clear it, or a passing test releases it.';
      return { label: out ? 'Refused · sign in again' : BANNED_CLASSES.has(h.reason) ? 'Refused · replace' : 'Blocked', reason: `${why}${on}${code ? `: ${code}` : ''}.${fix}` };
    }
    case 'at_limit': {
      const custom = customWindowLimitEntry(h, windows, statusRuleIds);
      if (custom) {
        return {
          label: until ? `At limit · frees ${until}` : 'At limit',
          reason: customWindowReason(custom, { windows, on, until }),
        };
      }
      const window = h.report ? vendorWindows(h.report).find(w => w.status === 'rejected' || (w.used_percent ?? 0) >= 100) : undefined;
      const name = window ? `${lowerFirst(windowLabel(window))} ` : '';
      return {
        label: until ? `At limit · frees ${until}` : 'At limit',
        reason: `${h.reason === 'window_rejected' ? `The vendor refused it on its ${name}window` : `Its ${name}limit is used up`}${on}${until ? `; it takes requests again at ${until}` : ''}.`,
      };
    }
    case 'cooling': {
      const label = until ? `Cooling until ${until}` : 'Cooling down';
      if (entry?.rule_id === PROXY_RESET_RULE) return { label, reason: `${PROXY_RESET_WORDS}${on}; the lane tries it again${until ? ` at ${until}` : ' shortly'}.` };
      const custom = matchingCustomWindowEntry(h, windows, statusRuleIds);
      if (custom) return { label, reason: customWindowReason(custom, { windows, on, until }) };
      const why = `${coolingWhy(h.reason)}${on}`;
      // A refusal over the credential does not end with the cooling: the lane's next call carries the same credential.
      if (BANNED_CLASSES.has(h.reason)) return { label, reason: `${why}. The lane rests it${until ? ` until ${until}` : ''} and then tries it again with the same credential. ${refusalFix(h.reason, credentialKind(h.report), h.account_id)}` };
      return { label, reason: `${why}; the lane rests it${until ? ` until ${until}` : ''} and then tries it again.` };
    }
    case 'proxy_failing': return { label: 'Proxy failing', reason: 'Calls are failing at its proxy. Check the proxy, or move the account to another.' };
    case 'credential_expiring': {
      // Where the credential is renewed says what to do: an account the relay's software signs in inside the VM signs in
      // again there, whereas one the source holds is replaced in the source (previously both told operators to renew in the source).
      const fix = credentialFix(credentialKind(h.report), h.account_id);
      return h.reason === 'credential_expired'
        ? { label: 'Credential expired', reason: `Its sealed credential has expired. ${fix}` }
        : { label: until ? `Credential expires ${until}` : 'Credential expiring', reason: `Its sealed credential expires${until ? ` at ${until}` : ' within a day'}. ${fix}` };
    }
    case 'failing': {
      const share = failing && failing.counted ? Math.round((failing.failures / failing.counted) * 100) : null;
      const top = failing?.top.length ? `, mostly ${failing.top.slice(0, 2).map(c => lowerFirst(classWords(c))).join(' and ')}` : '';
      return { label: share !== null ? `Failing ${share}%` : 'Failing', reason: share !== null ? `${plural(failing!.failures, 'call')} of ${n(failing!.counted)} in the last hour failed${top}.` : 'At least half of its calls in the last hour failed.' };
    }
  }
}
/**
 * The console's state of an account in a few words for its table row (at most about 60 characters): what happened and,
 * for what the relay fixes, the fix. The sentence (`serverStateText`) is the row's tooltip and the account sheet's.
 */
export function shortReason(h: Pick<AccountHealth, 'state' | 'reason' | 'model' | 'report' | 'last_success_minute_ms'> & { until_ms?: number | null }, { clock, failing, modelName = id => id, windows, statusRuleIds, lang = 'en' }: {
  clock: (ms: number) => string; failing?: { failures: number; counted: number; top: AttemptClass[] } | null; modelName?: (id: string) => string; windows?: readonly WindowRule[] | null; statusRuleIds?: StatusRuleIds | null; lang?: Locale;
}): string {
  const zh = lang === 'zh';
  const on = h.model ? (zh ? `（${modelName(h.model)}）` : ` on ${modelName(h.model)}`) : '';
  if (zh) {
    switch (h.state) {
      case 'serving': return h.last_success_minute_ms !== null ? `上次成功调用 ${clock(h.last_success_minute_ms)}` : '正在接收请求';
      case 'paused': return '恢复前不接收请求';
      case 'not_served': return NOT_SERVED_SHORT_ZH[h.reason] ?? 'VM 未启用';
      case 'waiting_credential': return h.reason === 'credential_waiting' ? 'VM 持有旧版凭据' : h.reason === 'proxy_waiting' ? 'VM 持有旧版代理凭据'
        : h.reason === 'login_waiting' ? loginShort(h.report?.login ?? null, clock, 'zh') : 'VM 尚无凭据';
      case 'held': return signInRefused(h) ? `登录已失效 · ${CREDENTIAL_SHORT_FIX_ZH.sign_in}` : stateEntry(h)?.rule_id === MODEL_GONE_RULE && h.model ? `模型不存在${on} · 请修改或测试` : h.reason === 'forbidden' ? `403${on} · 请更换或测试` : h.reason === 'restricted' ? '已被供应商限制 · 请更换或测试'
        : h.reason === 'billing' ? '因计费问题被拒 · 请更换或测试' : h.reason === 'auth' ? `凭据被拒 (401) · ${CREDENTIAL_SHORT_FIX_ZH[credentialKind(h.report)]}`
        : `${classWords(h.reason, 'zh')}${on} · 请清除或测试`;
      case 'at_limit': {
        const custom = customWindowLimitEntry(h, windows, statusRuleIds);
        if (custom) return `${coolingEntryShort(custom, windows, statusRuleIds, 'zh')}${on}`;
        const window = h.report ? vendorWindows(h.report).find(w => w.status === 'rejected' || (w.used_percent ?? 0) >= 100) : undefined;
        return `${window ? `${windowLabel(window, 'zh')}限额` : '限额'}已用尽${on}`;
      }
      case 'cooling': {
        if (stateEntry(h)?.rule_id === PROXY_RESET_RULE) return `${PROXY_RESET_WORDS_ZH}${on}`;
        const custom = matchingCustomWindowEntry(h, windows, statusRuleIds);
        if (custom) return `${coolingEntryShort(custom, windows, statusRuleIds, 'zh')}${on}`;
        return `${coolingShort(h.reason, 'zh')}${on}${BANNED_CLASSES.has(h.reason) ? ` · ${h.reason === 'auth' ? CREDENTIAL_SHORT_FIX_ZH[credentialKind(h.report)] : '请更换'}` : ''}`;
      }
      case 'proxy_failing': return '经由该代理的调用持续失败';
      case 'credential_expiring': return `${h.reason === 'credential_expired' ? '已过期' : '即将过期'} · ${CREDENTIAL_SHORT_FIX_ZH[credentialKind(h.report)]}`;
      case 'failing': return failing && failing.counted
        ? `1 小时内 ${n(failing.counted)} 次调用中有 ${n(failing.failures)} 次失败${failing.top[0] ? `，多为${classWords(failing.top[0], 'zh')}` : ''}`
        : '过去 1 小时一半调用失败';
    }
  }
  switch (h.state) {
    case 'serving': return h.last_success_minute_ms !== null ? `Last completed call ${clock(h.last_success_minute_ms)}` : 'Taking requests';
    case 'paused': return 'No requests until you resume it';
    case 'not_served': return NOT_SERVED_SHORT[h.reason] ?? 'Left out by the VM';
    case 'waiting_credential': return h.reason === 'credential_waiting' ? 'The VM holds an older credential' : h.reason === 'proxy_waiting' ? 'The VM holds an older proxy credential'
      : h.reason === 'login_waiting' ? loginShort(h.report?.login ?? null, clock) : 'The VM has no credential yet';
    case 'held': return signInRefused(h) ? `Sign-in no longer accepted · ${CREDENTIAL_SHORT_FIX.sign_in}` : stateEntry(h)?.rule_id === MODEL_GONE_RULE && h.model ? `Model not found${on} · change or test` : h.reason === 'forbidden' ? `403${on} · replace or test` : h.reason === 'restricted' ? 'Restricted by the vendor · replace or test'
      : h.reason === 'billing' ? 'Refused over billing · replace or test' : h.reason === 'auth' ? `Credential rejected (401) · ${CREDENTIAL_SHORT_FIX[credentialKind(h.report)]}`
      : `${classWords(h.reason).replaceAll('_', ' ')}${on} · clear or test`;
    case 'at_limit': {
      const custom = customWindowLimitEntry(h, windows, statusRuleIds);
      if (custom) return `${coolingEntryShort(custom, windows, statusRuleIds)}${on}`;
      const window = h.report ? vendorWindows(h.report).find(w => w.status === 'rejected' || (w.used_percent ?? 0) >= 100) : undefined;
      return `${window ? windowLabel(window) : 'Its'} limit used up${on}`.replace(/^Its limit/, 'Limit');
    }
    case 'cooling': {
      if (stateEntry(h)?.rule_id === PROXY_RESET_RULE) return `${PROXY_RESET_WORDS}${on}`;
      const custom = matchingCustomWindowEntry(h, windows, statusRuleIds);
      if (custom) return `${coolingEntryShort(custom, windows, statusRuleIds)}${on}`;
      return `${coolingShort(h.reason)}${on}${BANNED_CLASSES.has(h.reason) ? ` · ${h.reason === 'auth' ? CREDENTIAL_SHORT_FIX[credentialKind(h.report)] : 'replace'}` : ''}`;
    }
    case 'proxy_failing': return 'Calls failing at its proxy';
    case 'credential_expiring': return `${h.reason === 'credential_expired' ? 'Expired' : 'Ends soon'} · ${CREDENTIAL_SHORT_FIX[credentialKind(h.report)]}`;
    case 'failing': return failing && failing.counted
      ? `${n(failing.failures)} of ${n(failing.counted)} calls failed in 1 h${failing.top[0] ? `, mostly ${lowerFirst(classWords(failing.top[0]))}` : ''}`
      : 'Half its calls failed in the last hour';
  }
}
/** Why a token exchange inside the VM gave no token, completing "The last sign-in failed: …". */
export const LOGIN_CODE_WORDS: Readonly<Record<LoginCode, string>> = {
  vendor_rejected: 'the vendor refused it', invalid_answer: 'the vendor’s answer held no usable token', proxy_failed: 'its proxy failed',
  connect_failed: 'Gray couldn’t reach the vendor', timeout: 'the vendor didn’t answer in time', egress_error: 'Gray runtime failed',
  stack_hello_refused: 'Gray runtime refused the client TLS handshake', login_held: 'the VM is paused during a rollout',
  login_rate_limited: 'the relay hit Gray runtime’s token-call rate limit', login_host_refused: 'Gray runtime refused the token host',
  login_path_refused: 'Gray runtime refused the token path', login_header_refused: 'Gray runtime refused a request header',
  login_busy: 'another token call for this account was already running', login_body_refused: 'Gray runtime refused the token request body',
  login_grant_refused: 'Gray runtime refused the OAuth grant type', login_refresh_stale: 'the relay presented a stale refresh token',
  login_no_session: 'no active sign-in session was open for this account', login_persist_pending: 'Gray runtime timed out waiting for the VM vault to save the new token',
};
const LOGIN_CODE_WORDS_ZH: Readonly<Record<LoginCode, string>> = {
  vendor_rejected: '供应商拒绝了登录', invalid_answer: '供应商响应中未包含可用令牌', proxy_failed: '代理失败',
  connect_failed: 'Gray 无法连接至供应商', timeout: '供应商未按时响应', egress_error: 'Gray 运行时故障',
  stack_hello_refused: 'Gray 运行时拒绝了客户端 TLS 握手', login_held: 'VM 在滚动更新期间处于等待状态',
  login_rate_limited: '部署触发了 Gray 运行时的令牌调用速率限制', login_host_refused: 'Gray 运行时拒绝了令牌主机',
  login_path_refused: 'Gray 运行时拒绝了令牌路径', login_header_refused: 'Gray 运行时拒绝了请求头',
  login_busy: '该账户的另一项令牌调用正在进行中', login_body_refused: 'Gray 运行时拒绝了令牌请求体',
  login_grant_refused: 'Gray 运行时拒绝了 OAuth 授权类型', login_refresh_stale: '部署提交了过期的刷新令牌',
  login_no_session: '该账户没有开启中的登录会话', login_persist_pending: 'Gray 运行时等待 VM 密钥库保存新令牌超时',
};
export const LOGIN_CODE_SHORT: Readonly<Record<LoginCode, string>> = {
  vendor_rejected: 'refused by the vendor', invalid_answer: 'no usable token', proxy_failed: 'proxy failed', connect_failed: 'couldn’t reach the vendor',
  timeout: 'no answer in time', egress_error: 'Gray runtime failed',
  stack_hello_refused: 'TLS handshake refused', login_held: 'paused during rollout',
  login_rate_limited: 'token rate limit', login_host_refused: 'token host refused',
  login_path_refused: 'token path refused', login_header_refused: 'request header refused',
  login_busy: 'token call busy', login_body_refused: 'request body refused',
  login_grant_refused: 'grant type refused', login_refresh_stale: 'stale refresh token',
  login_no_session: 'no sign-in session', login_persist_pending: 'vault save timed out',
};
const LOGIN_CODE_SHORT_ZH: Readonly<Record<LoginCode, string>> = {
  vendor_rejected: '供应商拒绝', invalid_answer: '无可用令牌', proxy_failed: '代理失败', connect_failed: '无法连接供应商',
  timeout: '响应超时', egress_error: '运行时故障',
  stack_hello_refused: 'TLS 握手被拒', login_held: '滚动更新等待中',
  login_rate_limited: '令牌限流', login_host_refused: '令牌主机被拒',
  login_path_refused: '令牌路径被拒', login_header_refused: '请求头被拒',
  login_busy: '令牌调用繁忙', login_body_refused: '请求体被拒',
  login_grant_refused: '授权类型被拒', login_refresh_stale: '刷新令牌过期',
  login_no_session: '无登录会话', login_persist_pending: '保存超时',
};
/**
 * A gray-assistant command as the relay runs it: on phase 2 nothing runs on the host, so each is a one-off container in
 * the kit directory (the kit's AGENTS.md, "Phase 2").
 */
export const kitRun = (command: string): string => `docker compose run --rm --no-deps agent ${command}`;
/**
 * A command that signs with the guardian key (`releases approve|reject|delay`, `pause`, `unpause`): `--config` names
 * the config where the kit's compose mounts the kit directory, because the config's `chain.guardian_key` is relative to
 * the config file and the default one (/etc/gray-assistant/) has no key beside it (@gray/control `kitGuardianRun`, the
 * same words).
 */
export const kitGuardianRun = (command: string): string => `${kitRun(command)} --config /run/secrets/gray-assistant.jsonc`;
/**
 * gray-assistant's step with a VM (its agent status's `phase`, a closed list: @gray/control STACK_AGENT_REPLICA_PHASES)
 * in the panel's words; the phase's own name is never shown.
 */
const SEALING_WORDS: Readonly<Record<string, string>> = {
  unknown: 'Not started yet', attesting: 'Checking the VM', release_pending: 'Waiting for your decision on a Gray release', policy: 'Preparing the VM',
  credentials: 'Sealing the credentials', serving: 'Sealed and serving', failed: 'Failed', withdrawn: 'Withdrawn from the VM',
};
const SEALING_WORDS_ZH: Readonly<Record<string, string>> = {
  unknown: '尚未开始', attesting: '正在验证 VM', release_pending: '等待您对 Gray 版本做出决定', policy: '正在准备 VM',
  credentials: '正在封存凭据', serving: '已封存并服务中', failed: '失败', withdrawn: '已从 VM 撤回',
};
export const sealingWords = (phase: string, lang: Locale = 'en'): string =>
  lang === 'zh' ? (SEALING_WORDS_ZH[phase] ?? '处理中') : (SEALING_WORDS[phase] ?? 'Working');
/** `accounts push`: reads the source, tells Gray what it lists (and what it left out) and seals it to the VM. */
export const PUSH_COMMAND = kitRun('accounts push');
/** The command that signs an account in inside the VM (docs/design/relay-sign-in-in-vm.md §1), run in the kit directory. */
export function signInCommand(accountId: string): string {
  return kitRun(`login ${accountId.trim() || '<account ID>'}`);
}
/** The command that gives accounts one of the account file's proxies (docs/design/relay-operator-page.md section 6), run in the kit directory. */
export function proxyCommand(accountIds: readonly string[]): string {
  return kitRun(`accounts proxy ${accountIds.map(id => id.trim()).filter(Boolean).join(' ') || '<account ID>'} --proxy <proxy ID>`);
}
/** What tech starts on the relay's machine when gray-assistant's page does not open (the kit's compose service, section 7). */
export const PAGE_START_COMMAND = 'docker compose up -d page';
/** The last token exchange inside the VM in a sentence: its hour and how it went ("" when there was none). */
export function lastExchangeText(login: LoginReport, clock: (ms: number) => string, lang: Locale = 'en'): string {
  if (!login.last) return '';
  if (lang === 'zh') {
    const at = `上次令牌交换发生在始于 ${clock(login.last.hour_ms)} 的时段`;
    if (login.last.outcome === 'ok') return ` ${at}，并成功获取了令牌。`;
    const codeText = login.last.code ? (LOGIN_CODE_WORDS_ZH[login.last.code] ?? login.last.code.replaceAll('_', ' ')) : '';
    return ` ${at}，但失败了${codeText ? `：${codeText}` : ''}${login.failures > 1 ? `（连续失败 ${n(login.failures)} 次）` : ''}。`;
  }
  const at = `The last token exchange was in the hour starting ${clock(login.last.hour_ms)}`;
  if (login.last.outcome === 'ok') return ` ${at} and gave a token.`;
  const codeText = login.last.code ? (LOGIN_CODE_WORDS[login.last.code] ?? login.last.code.replaceAll('_', ' ')) : '';
  return ` ${at} and failed${codeText ? `: ${codeText}` : ''}${login.failures > 1 ? ` (${n(login.failures)} in a row)` : ''}.`;
}
/** What the vendor made of the account's renewals, beyond the last exchange's code: its word for a refusal, and lost answers. */
function renewalText(login: LoginReport, lang: Locale = 'en'): string {
  const word = login.vendor_error && login.vendor_error !== 'other' ? login.vendor_error : null;
  const lost = login.lost_answers ?? 0;
  if (lang === 'zh') {
    return `${word ? `供应商拒绝续期时给出的原因：${word}。` : ''}${lost > 0 ? `Gray 运行时本次启动以来，有 ${n(lost)} 次续期没有收到供应商的有效回应。供应商可能已签发新的刷新令牌，但没有送达。` : ''}`;
  }
  return `${word ? ` The vendor refused the renewal with: ${word}.` : ''}${lost > 0 ? ` ${lost === 1 ? '1 renewal' : `${n(lost)} renewals`} got no usable answer since Gray runtime started. The vendor may have issued a newer refresh token that never arrived.` : ''}`;
}
/**
 * A subscription account's sign-in as a sentence: "Your software signs it in inside the VM. Signed in. The last token
 * exchange was in the hour starting 5 PM and gave a token." The hours are the report's (the VM reports them to the hour).
 * With `accountId`, a needed sign-in names the command that does it.
 */
export function loginText(login: LoginReport | null, clock: (ms: number) => string, accountId?: string, lang: Locale = 'en'): string {
  if (lang === 'zh') {
    const who = '您的软件会在 VM 内部完成登录。';
    if (!login) return who;
    const last = `${lastExchangeText(login, clock, 'zh')}${renewalText(login, 'zh')}`;
    const noRefresh = login.has_refresh_token === false ? ' 当前未持有刷新令牌。' : '';
    switch (login.state) {
      case 'signed_in': return `${who}已登录。${noRefresh}${last}`;
      case 'requested': return `${who}正在登录：已运行 login 命令，VM 正在等待供应商授权。${last}`;
      case 'needed': return `${who}需要登录${login.last ? '' : '（尚未完成过登录）'}${accountId ? `：请在工具包目录中运行 ${signInCommand(accountId)}` : ''}。${noRefresh}${last}`;
    }
  }
  const who = 'Your software signs it in inside the VM.';
  if (!login) return who;
  const last = `${lastExchangeText(login, clock)}${renewalText(login)}`;
  const noRefresh = login.has_refresh_token === false ? ' No refresh token is held.' : '';
  switch (login.state) {
    case 'signed_in': return `${who} Signed in.${noRefresh}${last}`;
    case 'requested': return `${who} Signing in: someone ran login and the VM waits for the vendor’s approval.${last}`;
    case 'needed': return `${who} It needs a sign-in${login.last ? '' : ' and has had none yet'}${accountId ? `: run ${signInCommand(accountId)} in the kit directory` : ''}.${noRefresh}${last}`;
  }
}
/** The same in a few words, for a row. */
export function loginShort(login: LoginReport | null, clock: (ms: number) => string, lang: Locale = 'en'): string {
  if (lang === 'zh') {
    if (!login) return '在 VM 内登录';
    const failed = login.last?.outcome === 'failed' && login.last.code ? `：${LOGIN_CODE_SHORT_ZH[login.last.code] ?? login.last.code.replaceAll('_', ' ')}` : '';
    switch (login.state) {
      case 'signed_in': return login.last_ok_hour_ms !== null ? `已在 VM 内登录 · ${clock(login.last_ok_hour_ms)}` : '已在 VM 内登录';
      case 'requested': return '正在登录';
      case 'needed': return login.last?.outcome === 'failed' ? `需要登录 · 上次交换失败${failed}` : '需要登录';
    }
  }
  if (!login) return 'Signs in inside the VM';
  const failed = login.last?.outcome === 'failed' && login.last.code ? `: ${LOGIN_CODE_SHORT[login.last.code] ?? login.last.code.replaceAll('_', ' ')}` : '';
  switch (login.state) {
    case 'signed_in': return login.last_ok_hour_ms !== null ? `Signed in inside the VM · ${clock(login.last_ok_hour_ms)}` : 'Signed in inside the VM';
    case 'requested': return 'Signing in now';
    case 'needed': return login.last?.outcome === 'failed' ? `Needs sign-in · last exchange failed${failed}` : 'Needs sign-in';
  }
}
const NOT_SERVED_SHORT: Readonly<Record<string, string>> = {
  vendor_mismatch: 'Sealed credential is another vendor’s', invalid_credential: 'Sealed credential can’t be used', proxy_unknown: 'Its proxy isn’t one of this deployment’s',
  proxy_mismatch: 'Sealed for another proxy', duplicate_credential: 'Same credential as another account', not_reported: 'Not in the VM’s last report', config_refused: 'Gray holds the configuration back',
};
const NOT_SERVED_SHORT_ZH: Readonly<Record<string, string>> = {
  vendor_mismatch: '已封存的凭据属于其他供应商', invalid_credential: '已封存的凭据无法使用', proxy_unknown: '其代理不属于此部署',
  proxy_mismatch: '为另一个代理封存', duplicate_credential: '与另一账户的凭据重复', not_reported: '不在 VM 的上次报告中', config_refused: 'Gray 暂扣了此配置',
};
/** The fix of a refused credential in a row's few words, by where it is renewed (`credentialKind`). */
const CREDENTIAL_SHORT_FIX: Readonly<Record<CredentialKind, string>> = { sign_in: 'sign it in again', source: 'replace it', unknown: 'replace or sign in again' };
const CREDENTIAL_SHORT_FIX_ZH: Readonly<Record<CredentialKind, string>> = { sign_in: '请重新登录', source: '请更换凭据', unknown: '请更换或重新登录' };
const COOLING_SHORT: Readonly<Record<string, string>> = {
  rate_limit: 'Rate-limited (429)', overloaded: 'Vendor overloaded (529)', challenge: 'Challenge page from the vendor', auth: 'Credential rejected (401)', unavailable: 'Vendor unavailable (503)',
  vendor_5xx: 'Vendor error (5xx)', window_exhausted: 'Limit used up',
};
const COOLING_SHORT_ZH: Readonly<Record<string, string>> = {
  rate_limit: '触发限流 (429)', overloaded: '供应商过载 (529)', challenge: '供应商返回验证页', auth: '凭据被拒 (401)', unavailable: '供应商不可用 (503)',
  vendor_5xx: '供应商错误 (5xx)', window_exhausted: '额度已用尽',
};

const NOT_SERVED: Readonly<Record<string, string>> = {
  vendor_mismatch: 'The credential gray-assistant sealed for it is another vendor’s. Check the account’s vendor or its source.',
  invalid_credential: 'Its sealed credential is of another type than the account declares, or the VM couldn’t open it. Seal it again.',
  proxy_unknown: 'Its proxy isn’t one of this deployment’s proxies. Choose another in the account’s settings.',
  proxy_mismatch: 'Its sealed credential names another proxy than the one it uses now. gray-assistant seals it again for the new proxy.',
  duplicate_credential: 'Another account sent the same credential. Give each account its own.',
  not_reported: 'The VM’s last report doesn’t list it yet. It does once the VM has taken the configuration that adds it.',
  config_refused: 'Gray holds this configuration back, so the VM serves none of it.',
};
const NOT_SERVED_ZH: Readonly<Record<string, string>> = {
  vendor_mismatch: 'gray-assistant 为其封存的凭据属于其他供应商。请检查账户的供应商设置或账户来源。',
  invalid_credential: '已封存的凭据类型与账户声明不一致，或 VM 无法解封。请重新封存凭据。',
  proxy_unknown: '其指定的代理不属于此部署的代理列表。请在账户设置中选择其他代理。',
  proxy_mismatch: '已封存的凭据中指定的代理与当前使用的不一致。gray-assistant 将为新代理重新封存。',
  duplicate_credential: '另一个账户提交了相同的凭据。请为每个账户使用独立凭据。',
  not_reported: 'VM 上次上报中尚未包含此账户。待 VM 加载新配置后即会显示。',
  config_refused: 'Gray 暂扣了此配置，因此 VM 不会为任何部分提供服务。',
};
const HELD_WORDS: Readonly<Record<string, string>> = {
  forbidden: 'The vendor refuses it with a 403', restricted: 'The vendor restricted the account', billing: 'The vendor refuses it over billing', auth: 'The vendor answered 401 to a call made with this account’s credential',
};
const HELD_WORDS_ZH: Readonly<Record<string, string>> = {
  forbidden: '供应商返回 403 拒绝访问', restricted: '供应商限制了该账户', billing: '供应商因计费问题拒绝访问', auth: '使用此账户凭据发起调用时，供应商返回了 401',
};
const COOLING_WORDS: Readonly<Record<string, string>> = {
  rate_limit: 'The vendor rate-limited it (429)', overloaded: 'The vendor was overloaded (529)', challenge: 'The vendor answered with a challenge page, an IP or proxy check',
  auth: 'The vendor answered 401 to a call made with this account’s credential', unavailable: 'The vendor was unavailable (503)', vendor_5xx: 'The vendor failed (5xx)', window_exhausted: 'Its limit is used up',
};
const COOLING_WORDS_ZH: Readonly<Record<string, string>> = {
  rate_limit: '供应商触发限流 (429)', overloaded: '供应商过载 (529)', challenge: '供应商返回了验证页（IP 或代理检查）',
  auth: '使用此账户凭据发起调用时，供应商返回了 401', unavailable: '供应商暂不可用 (503)', vendor_5xx: '供应商返回 5xx 错误', window_exhausted: '限额已用尽',
};

/** An account's failures in its last hour of attempts, for the `failing` sentence. */
export function failingOf(rows: readonly AttemptsRow[], accountId: string, now: number) {
  const byClass = new Map<AttemptClass, number>();
  for (const row of rows) if (row.account_id === accountId && (row.bucket_ms === undefined || row.bucket_ms >= now - HOUR - (now % HOUR))) byClass.set(row.class, (byClass.get(row.class) ?? 0) + row.attempts);
  let failures = 0;
  for (const [c, count] of byClass) if (FAILURE_CLASSES.has(c)) failures += count;
  const counted = failures + (byClass.get('ok') ?? 0);
  const top = [...byClass].filter(([c]) => FAILURE_CLASSES.has(c)).sort((a, b) => b[1] - a[1]).map(([c]) => c);
  return { failures, counted, top };
}

/** Attempts summed per class over rows (one account's or all), ok first then failures by size. */
export function attemptsByClass(rows: readonly AttemptsRow[], accountId?: string) {
  const out = new Map<AttemptClass, { attempts: number; retried: number; retried_other: number }>();
  for (const row of rows) {
    if (accountId !== undefined && row.account_id !== accountId) continue;
    const sum = out.get(row.class) ?? { attempts: 0, retried: 0, retried_other: 0 };
    sum.attempts += row.attempts; sum.retried += row.retried; sum.retried_other += row.retried_other;
    out.set(row.class, sum);
  }
  return [...out].map(([c, v]) => ({ class: c, ...v })).sort((a, b) => Number(b.class === 'ok') - Number(a.class === 'ok') || b.attempts - a.attempts);
}

// ---------------------------------------------------------------------------
// Cooling rules in words

const VENDOR_NAMES: Readonly<Record<StackVendor, string>> = VENDOR_LABEL;
/** The names of Gray's default rules and sub2api's presets in words; a relay's own rule reads as the name it gave it. */
const RULE_TITLES: Readonly<Record<string, string>> = {
  window_exhausted: 'Limit used up', model_window_exhausted: 'A model’s limit used up', billing: 'Billing problem', restricted: 'Account restricted', oauth_auth: 'Sign-in credential rejected (401)',
  key_auth: 'API key rejected (401)', challenge: 'Challenge page', forbidden: 'Forbidden', rate_limit: 'Rate limited', overloaded: 'Overloaded',
  [MODEL_GONE_RULE]: 'Model not found at the vendor', [PROXY_RESET_RULE]: PROXY_RESET_WORDS,
  '529_60m': 'Overloaded: an hour per model', '429_10m': 'Rate limited: 10 minutes per model', '503_30m': 'Unavailable: 30 minutes per model',
};
const RULE_TITLES_ZH: Readonly<Record<string, string>> = {
  window_exhausted: '限额已用尽', model_window_exhausted: '模型限额已用尽', billing: '计费问题', restricted: '账户受限', oauth_auth: '登录凭据被拒 (401)',
  key_auth: 'API 密钥被拒 (401)', challenge: '验证页拦截', forbidden: '禁止访问', rate_limit: '触发限流', overloaded: '服务过载',
  [MODEL_GONE_RULE]: '供应商侧未找到该模型', [PROXY_RESET_RULE]: PROXY_RESET_WORDS_ZH,
  '529_60m': '服务过载：按模型冷却 1 小时', '429_10m': '触发限流：按模型冷却 10 分钟', '503_30m': '服务不可用：按模型冷却 30 分钟',
};
export const ruleTitle = (id: string, lang: Locale = 'en') => (lang === 'zh' ? RULE_TITLES_ZH[id] : RULE_TITLES[id]) ?? id;
/** What a rule matches, in words: "429 · window used up or usage limit reached · subscription logins". */
export function ruleMatchText(rule: CoolingRule, lang: Locale = 'en') {
  const zh = lang === 'zh';
  const parts = [rule.status.join(', ')];
  if (rule.codes.length) parts.push(rule.codes.map(code => vendorCodeText(code, lang) ?? code).join(zh ? ' 或 ' : ' or '));
  if (rule.vendors.length) parts.push(rule.vendors.map(v => VENDOR_NAMES[v]).join(zh ? '、' : ', '));
  if (rule.credential !== 'any') parts.push(zh ? (rule.credential === 'api_key' ? 'API 密钥' : '账号登录 (OAuth)') : (rule.credential === 'api_key' ? 'API keys' : 'account sign-ins'));
  return parts.join(' · ');
}
/** What a rule does, in words: "Blocks the account until cleared", "Cools the model 10 min", "Cools the account until the vendor's reset (5 min if none, at most 1 h)". */
export function ruleActionText(rule: CoolingRule, lang: Locale = 'en') {
  if (lang === 'zh') {
    const what = rule.scope === 'model' ? '账户上的该模型' : '整个账户';
    if (rule.action === 'hold') return `拦截${what}直至手动解除`;
    if (rule.until === 'stated') return `冷却${what}直到供应商声明的重置时间（未声明时冷却 ${durationText(rule.seconds ?? 5, 'zh')}，最长 ${durationText(rule.max_seconds ?? rule.seconds ?? 5, 'zh')}）`;
    return `冷却${what} ${durationText(rule.seconds ?? 5, 'zh')}`;
  }
  const what = rule.scope === 'model' ? 'the model on the account' : 'the account';
  if (rule.action === 'hold') return `Blocks ${what} until it is cleared`;
  if (rule.until === 'stated') return `Cools ${what} until the vendor’s stated reset (${durationText(rule.seconds ?? 5)} if none, at most ${durationText(rule.max_seconds ?? rule.seconds ?? 5)})`;
  return `Cools ${what} for ${durationText(rule.seconds ?? 5)}`;
}
export function ruleClearsText(rule: CoolingRule, lang: Locale = 'en') {
  if (lang === 'zh') {
    const ways = [rule.clears.includes('test') && '测试通过', rule.clears.includes('credential') && '更换新凭据'].filter(Boolean) as string[];
    return ways.length ? `也会在${ways.join('或')}时解除。` : '';
  }
  const ways = [rule.clears.includes('test') && 'a passing test', rule.clears.includes('credential') && 'a new credential'].filter(Boolean) as string[];
  return ways.length ? `Also ends on ${ways.join(' or ')}.` : '';
}
/** The attempt classes a rule would match (an estimate: rules match statuses and codes, attempts keep their class). */
export function ruleClasses(rule: CoolingRule): AttemptClass[] {
  const codes = new Set(rule.codes);
  const out = new Set<AttemptClass>();
  if (rule.status.includes(429) && (codes.has('window_exhausted') || codes.has('usage_limit_reached') || codes.has('model_window_exhausted'))) out.add('window_exhausted');
  if (['billing_error', 'insufficient_quota', 'billing_not_active', 'insufficient_balance', 'credit_balance_too_low'].some(c => codes.has(c))) out.add('billing');
  if (['token_revoked', 'token_invalidated', 'deactivated_workspace', 'usage_not_included', 'account_state', 'organization_disabled', 'identity_verification_required'].some(c => codes.has(c))) out.add('restricted');
  if (codes.has('html_challenge')) out.add('challenge');
  if (codes.has('account_block')) out.add('account_block');
  if (codes.has('overloaded_error')) out.add('overloaded');
  // Status-derived classes apply when no code filter is set, or when the rule's codes carry no dedicated egress class
  // (e.g. detail_unauthorized, authentication_error, invalid_api_key). Keeping them out when a rule already matches a
  // dedicated code class (like GRAY_COOLING_V2's `restricted` rule, which also names `detail_unauthorized`) prevents
  // it from shadowing subsequent catch-all status rules such as `oauth_auth` and `key_auth` in `wouldCool`.
  if (!out.size) {
    for (const status of rule.status) {
      if (status === 401) out.add('auth');
      else if (status === 403) out.add('forbidden');
      else if (status === 429) out.add('rate_limit');
      else if (status === 529) out.add('overloaded');
      else if (status === 503) out.add('unavailable');
      else if (status >= 500) out.add('vendor_5xx');
      else if (status >= 400) out.add('client_error');
    }
  }
  return [...out];
}
/** The VM's fixed proxy rest (`PROXY_RESET_RULE`) as a rule, for `wouldCool`: no rule of the table can say it. */
const PROXY_RESET_FIXED: CoolingRule = {
  id: PROXY_RESET_RULE, vendors: [], credential: 'any', status: [], codes: [], action: 'cool', until: 'fixed', seconds: 120, max_seconds: null, scope: 'account', clears: [],
};
/**
 * What the rules would have cooled over the attempts read (observe mode's "what would have happened"): for each rule,
 * the accounts whose answers fell in a class the rule matches, first rule first, as the egress applies them.
 *
 * The VM's fixed rules come before the table (egress `runRulesLocked`, `proxyReset`). The attempts show only one of them
 * apart: the proxy rest, a call through the account's proxy that ended `vendor_reset`, which no table rule matches, listed
 * first. The other two (a model the vendor says does not exist, a revoked sign-in token) share their class with other
 * answers (`client_error`, `restricted`) and attempts keep no vendor code, so their calls count under the table rule of
 * that class. An estimate either way; the panel names the fixed rules above the table. Off runs no rule, fixed ones
 * included, so the caller does not ask.
 */
export function wouldCool(rules: readonly CoolingRule[], rows: readonly AttemptsRow[], accounts: readonly Pick<StackAccount, 'account_id' | 'vendor' | 'credential_type'>[]) {
  const byId = new Map(accounts.map(a => [a.account_id, a]));
  const taken = new Set<string>();
  const out: { rule: CoolingRule; accounts: string[]; attempts: number }[] = [];
  const resets = new Map<string, number>();
  for (const row of rows) {
    if (row.class === 'vendor_reset' && row.proxy_id !== '' && byId.has(row.account_id)) resets.set(row.account_id, (resets.get(row.account_id) ?? 0) + row.attempts);
  }
  if (resets.size) out.push({ rule: PROXY_RESET_FIXED, accounts: [...resets.keys()].sort(), attempts: [...resets.values()].reduce((a, b) => a + b, 0) });
  for (const rule of rules) {
    const classes = new Set(ruleClasses(rule));
    const hit = new Map<string, number>();
    for (const row of rows) {
      const account = byId.get(row.account_id);
      if (!account || !classes.has(row.class) || taken.has(`${row.account_id}\n${row.class}`)) continue;
      if (rule.vendors.length && !rule.vendors.includes(account.vendor)) continue;
      if (rule.credential !== 'any' && account.credential_type && account.credential_type !== rule.credential) continue;
      hit.set(row.account_id, (hit.get(row.account_id) ?? 0) + row.attempts);
    }
    for (const id of hit.keys()) for (const c of classes) taken.add(`${id}\n${c}`);
    if (hit.size) out.push({ rule, accounts: [...hit.keys()].sort(), attempts: [...hit.values()].reduce((a, b) => a + b, 0) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Account tests

const TEST_CODE_WORDS: Readonly<Record<string, string>> = {
  vendor_error: 'The vendor answered with an error', connect_failed: 'Couldn’t connect to the vendor', proxy_failed: 'The proxy failed', tls_failed: 'The TLS handshake failed',
  upstream_failed: 'The vendor closed the connection', stream_incomplete: 'The answer stopped before its end', timeout: 'No answer within 60 s', route_refused: 'Gray has no route for this model',
  header_refused: 'A registered header was refused', not_sealed: 'The VM holds no credential for it', credential_expired: 'Its sealed credential has expired',
  account_unknown: 'The VM doesn’t know the account yet', model_unknown: 'The model isn’t one the account serves',
};
const TEST_CODE_WORDS_ZH: Readonly<Record<string, string>> = {
  vendor_error: '供应商返回了错误', connect_failed: '无法连接至供应商', proxy_failed: '代理失败', tls_failed: 'TLS 握手失败',
  upstream_failed: '供应商关闭了连接', stream_incomplete: '响应在结束前中断', timeout: '60 秒内未响应', route_refused: 'Gray 暂无此模型的路由',
  header_refused: '已注册的请求头被拒绝', not_sealed: 'VM 尚未持有此账户的凭据', credential_expired: '已封存的凭据已过期',
  account_unknown: 'VM 尚未识别此账户', model_unknown: '此账户不提供该模型',
};
/** The account's enforced rests that have not ended, the account-wide ones first, then by model: what the sheet lists. */
export function activeRests(report: Pick<ReportAccount, 'cooling'> | null | undefined, now: number): CoolingEntry[] {
  const key = (e: CoolingEntry) => `${e.model === null ? '0' : `1${e.model}`}\n${e.kind === 'hold' ? 0 : 1}`;
  return (report?.cooling ?? []).filter(e => !e.observed && (e.until_minute_ms === null || e.until_minute_ms > now))
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/**
 * The account's models as the Test picker offers them: those that rest on their own first (an enforced hold or cool of
 * that model), the held ones before the cooling ones (a hold does not end by itself), each with its rest, then the
 * others, each group in the account's order. The first
 * is the default, the console's own when a test names no model (health.ts `testModelOf`): a passing test ends the tested
 * model's rests and the account-wide ones, never another model's, so the model that rests is the one worth testing.
 */
export function testModels(models: readonly string[], report: Pick<ReportAccount, 'cooling'> | null | undefined, now: number): { model: string; rest: CoolingEntry | null }[] {
  const rests = new Map<string, CoolingEntry>();
  for (const e of activeRests(report, now)) if (e.model !== null && (!rests.has(e.model) || e.kind === 'hold')) rests.set(e.model, e);
  const resting = [...models.filter(m => rests.get(m)?.kind === 'hold'), ...models.filter(m => rests.get(m)?.kind === 'cool')].map(model => ({ model, rest: rests.get(model)! }));
  return [...resting, ...models.filter(m => !rests.has(m)).map(model => ({ model, rest: null }))];
}

/** A test's result in one line: "Passed · first token 640 ms · 1.9 s" or "Failed: Rate limited (429)". */
export function testResultText(t: StackTest, lang: Locale = 'en'): { label: string; tone: 'success' | 'danger' | 'neutral' | 'info'; detail: string } {
  const zh = lang === 'zh';
  if (t.state === 'pending') return { label: zh ? '测试中…' : 'Testing…', tone: 'info', detail: zh ? '正在等待 VM 执行测试（每数秒轮询一次）。' : 'Waiting for the VM to run it (it polls every few seconds).' };
  if (t.state === 'expired') return { label: zh ? '无响应' : 'No answer', tone: 'neutral', detail: zh ? 'VM 在 2 分钟内未执行该测试。请确认 VM 是否在运行？' : 'The VM didn’t run the test within 2 minutes. Is it running?' };
  const times = zh
    ? [t.first_token_ms !== null && `首字 ${msText(t.first_token_ms, 'zh')}`, t.total_ms !== null && `总耗时 ${msText(t.total_ms, 'zh')}`].filter(Boolean).join(' · ')
    : [t.first_token_ms !== null && `first token ${msText(t.first_token_ms)}`, t.total_ms !== null && `${msText(t.total_ms)} in all`].filter(Boolean).join(' · ');
  if (t.outcome === 'ok') return {
    label: zh ? '通过' : 'Passed',
    tone: 'success',
    detail: zh
      ? `${times || '供应商已响应。'}${t.cleared ? ` · 已解除 ${n(t.cleared)} 项冷却` : ''}`
      : `${times || 'The vendor answered.'}${t.cleared ? ` · released ${plural(t.cleared, 'cooling')}` : ''}`,
  };
  const why = t.class ? classWords(t.class, lang) : t.code ? entryOf(zh ? TEST_CODE_WORDS_ZH : TEST_CODE_WORDS, t.code, undefined) ?? t.code.replaceAll('_', ' ') : (zh ? '测试失败' : 'It failed');
  const code = vendorCodeText(t.vendor_code, lang);
  return { label: zh ? '失败' : 'Failed', tone: 'danger', detail: `${why}${t.status ? ` · HTTP ${t.status}` : ''}${code ? ` · ${code}` : ''}` };
}
// ---------------------------------------------------------------------------
// Account upkeep: egress's own calls per account (relay-stack.ts OWN_CALL_TABLE), in words

const OWN_CALL_NOUN: Readonly<Record<OwnCallOp, { what: string; none: string }>> = {
  limits: { what: 'rate limits', none: 'no rate limits to read' },
  models: { what: 'models', none: 'no model list' },
};
const OWN_CALL_NOUN_ZH: Readonly<Record<OwnCallOp, { what: string; none: string }>> = {
  limits: { what: '速率限制', none: '无速率限制可读取' },
  models: { what: '模型列表', none: '无模型列表' },
};
const andList = (items: readonly string[], lang: Locale = 'en') =>
  items.length <= 1 ? items.join('') : lang === 'zh' ? items.join('、') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
/** A vendor and credential type as the upkeep sentences name them: the type only for a vendor with two ("Anthropic logins"). */
function upkeepName(vendor: StackVendor, type: StackCredential, lang: Locale = 'en') {
  if (lang === 'zh') return Object.keys(OWN_CALL_TABLE[vendor]).length > 1 ? `${VENDOR_LABEL[vendor]} ${type === 'api_key' ? 'API 密钥' : '账号登录'}` : VENDOR_LABEL[vendor];
  return Object.keys(OWN_CALL_TABLE[vendor]).length > 1 ? `${VENDOR_LABEL[vendor]} ${type === 'api_key' ? 'API keys' : 'logins'}` : VENDOR_LABEL[vendor];
}
function upkeepRows(op: OwnCallOp, lang: Locale = 'en') {
  return STACK_VENDORS.flatMap(vendor => (Object.entries(OWN_CALL_TABLE[vendor]) as [StackCredential, Partial<Record<OwnCallOp, { default: number; min: number; max: number }>>][])
    .map(([type, ops]) => ({ name: upkeepName(vendor, type, lang), cadence: ops[op] ?? null })));
}
/** Gray's default cadence of one operation across the vendor table: "every 5 min for Anthropic logins and ChatGPT Codex, …". */
export function ownCallDefaultsText(op: OwnCallOp, lang: Locale = 'en'): string {
  const rows = upkeepRows(op, lang), without = rows.filter(r => !r.cadence).map(r => r.name);
  const groups = new Map<number, string[]>();
  for (const r of rows) if (r.cadence) groups.set(r.cadence.default, [...groups.get(r.cadence.default) ?? [], r.name]);
  if (lang === 'zh') {
    if (groups.size === 1 && without.length < rows.length - without.length) {
      const [seconds] = groups.keys();
      return `除 ${andList(without, 'zh')}（${OWN_CALL_NOUN_ZH[op].none}）外，其余供应商均每 ${durationText(seconds, 'zh')}执行一次`;
    }
    return `${[...groups].map(([seconds, names]) => `${andList(names, 'zh')}每 ${durationText(seconds, 'zh')}一次`).join('，')}；其他供应商${OWN_CALL_NOUN_ZH[op].none}`;
  }
  if (groups.size === 1 && without.length < rows.length - without.length) {
    const [seconds] = groups.keys();
    return `every ${durationText(seconds)} for every vendor but ${andList(without)}, which ${without.length === 1 ? 'has' : 'have'} ${OWN_CALL_NOUN[op].none}`;
  }
  return `${[...groups].map(([seconds, names]) => `every ${durationText(seconds)} for ${andList(names)}`).join(', ')}; other vendors have ${OWN_CALL_NOUN[op].none}`;
}
/** The relay's cadence of one operation, in words: Gray's default with what it is, off, or every n with the vendors whose bounds hold it. */
export function ownCallText(op: OwnCallOp, value: number | null, lang: Locale = 'en'): string {
  if (lang === 'zh') {
    if (value === null) return `Gray 默认值：${ownCallDefaultsText(op, 'zh')}`;
    if (value === 0) return `关闭：Gray 运行时不会为任何账户读取${OWN_CALL_NOUN_ZH[op].what}`;
    const held = new Map<number, string[]>();
    for (const r of upkeepRows(op, 'zh')) {
      if (!r.cadence) continue;
      const seconds = Math.max(r.cadence.min, Math.min(value, r.cadence.max));
      if (seconds !== value) held.set(seconds, [...held.get(seconds) ?? [], r.name]);
    }
    const bounds = [...held].map(([seconds, names]) => `${andList(names, 'zh')}每 ${durationText(seconds, 'zh')}（${seconds < value ? '其最长上限' : '其最短下限'}）`);
    return `每 ${durationText(value, 'zh')}${bounds.length ? `；${bounds.join('；')}` : ''}`;
  }
  if (value === null) return `Gray’s default: ${ownCallDefaultsText(op)}`;
  if (value === 0) return `Off: Gray runtime reads no ${OWN_CALL_NOUN[op].what} for any account`;
  const held = new Map<number, string[]>();
  for (const r of upkeepRows(op)) {
    if (!r.cadence) continue;
    const seconds = Math.max(r.cadence.min, Math.min(value, r.cadence.max));
    if (seconds !== value) held.set(seconds, [...held.get(seconds) ?? [], r.name]);
  }
  const bounds = [...held].map(([seconds, names]) => `${andList(names)} every ${durationText(seconds)}, ${seconds < value ? 'their longest' : 'their shortest'}`);
  return `Every ${durationText(value)}${bounds.length ? `; ${bounds.join('; ')}` : ''}`;
}
/** What egress keeps up for one account, in words: "Rate limits every 5 min (Gray’s default) · models every 1 h (Gray’s default)". */
export function upkeepText(vendor: StackVendor, declared: StackCredential | null | undefined, own: OwnCalls, lang: Locale = 'en'): string {
  if (lang === 'zh') {
    if (upkeepCredential(vendor, declared) === null) return '取决于凭据类型：请在账户设置中声明';
    const parts = OWN_CALL_OPS.flatMap(op => {
      const run = ownCallRun(vendor, declared, op, own.every_seconds[op]);
      if (!run || run.kind === 'none') return [];
      if (run.kind === 'off') return [`${OWN_CALL_NOUN_ZH[op].what}已关闭`];
      return [`每 ${durationText(run.seconds, 'zh')}读取${OWN_CALL_NOUN_ZH[op].what}${run.from === 'default' ? '（Gray 默认）' : run.from === 'held' ? '（受限于供应商范围）' : ''}`];
    });
    return parts.length ? parts.join(' · ') : '无：Gray 的供应商配置表未定义此供应商的维护任务';
  }
  if (upkeepCredential(vendor, declared) === null) return 'Depends on the credential type: declare it in the account’s settings';
  const parts = OWN_CALL_OPS.flatMap(op => {
    const run = ownCallRun(vendor, declared, op, own.every_seconds[op]);
    if (!run || run.kind === 'none') return [];
    if (run.kind === 'off') return [`${OWN_CALL_NOUN[op].what} off`];
    return [`${OWN_CALL_NOUN[op].what} every ${durationText(run.seconds)}${run.from === 'default' ? ' (Gray’s default)' : run.from === 'held' ? ' (the vendor’s bound)' : ''}`];
  });
  return parts.length ? parts.join(' · ').replace(/^./, c => c.toUpperCase()) : 'Nothing: Gray’s vendor table has no upkeep for this vendor';
}

// ---------------------------------------------------------------------------
// Credentials: the "needs re-login" list (S45) with each kind's next step

export type NextStep = {
  title: string; detail: string; command: string | null; tone: 'danger' | 'warning';
  /** Where gray-assistant's own page does it, when the agent reports one: the step's primary action, the command its fallback. */
  open: { href: string; label: string } | null;
};
/** What the panel knows of the relay's machine to fill a step in: its relay and gray-assistant's own page. */
export type StepContext = { relayId: string; page: string | null };
/**
 * The context from gray-assistant's latest status: its own page's origin (relay-page.ts, from `ui_mode` and `ui_port`, and
 * the relay's tunnel origin the console names when it runs there) while the agent is connected. Commands name no `--config`: gray-assistant finds its config at its default location.
 */
export function stepContext(relay: Pick<StackRelay, 'relay_id' | 'token_url' | 'phase'>, agent: StackAgentStatus | null | undefined, now: number): StepContext {
  const status = agent?.status ?? null;
  const connected = agentState(agent, now, relay.phase).connected;
  return {
    relayId: relay.relay_id, page: connected ? relayPageOrigin(relay, status, agent?.tunnel_origin ?? null) : null,
  };
}
/** The exact next step of a re-login item, with the command to run on the relay's machine (the relay's own values filled in). */
export function nextStep(issue: CredentialIssue, { clock, accountsText, ctx, kindOf, lang = 'en' }: {
  clock: (ms: number) => string; accountsText: (ids: readonly string[]) => string; ctx?: StepContext;
  /** Where an account's credential is renewed (`credentialKind` of its report); absent: not known. */
  kindOf?: (accountId: string) => CredentialKind;
  lang?: Locale;
}): NextStep {
  const who = issue.account_ids.length ? accountsText(issue.account_ids) : null;
  const zh = lang === 'zh';
  // The page's own addresses (frontend/src/relay-ui/App.tsx): the accounts, the doctor's checks.
  const open = (path: (page: string) => string, label: string) => ctx?.page ? { href: path(ctx.page), label } : null;
  const accounts = (page: string) => `${page}/ui/accounts`;
  const checks = (page: string) => `${page}/ui/health`;
  if (zh) {
    switch (issue.kind) {
      case 'credential_expiring': {
        const title = `${who ?? '凭据'}：凭据${issue.detail === 'expired' ? '已过期' : `将于 ${issue.since_ms ? clock(issue.since_ms) : '不久后'} 过期`}`;
        const tone = issue.detail === 'expired' ? 'danger' as const : 'warning' as const;
        const one = issue.account_ids.length === 1 ? issue.account_ids[0] : '';
        const kind = one && kindOf ? kindOf(one) : 'unknown';
        if (kind === 'sign_in') return { title, tone, open: null, command: signInCommand(one), detail: credentialFix(kind, one, 'below', 'zh') };
        return { title, tone, open: open(accounts, '在本地机器续期'), command: PUSH_COMMAND, detail: credentialFix(kind, one, 'inline', 'zh') };
      }
      case 'not_sealed': return {
        title: `${who ?? '账户'}：自 VM 启动以来尚未收到凭据`, tone: 'danger', open: open(checks, '在本地机器检查'),
        detail: `VM ${issue.since_ms ? `于 ${clock(issue.since_ms)} 启动` : '已启动'}，但尚未收到该账户的凭据。请在工具包目录中运行 accounts push：它会将账户来源中列出的所有账户封存到 VM。`,
        command: PUSH_COMMAND,
      };
      case 'credential_waiting': return {
        title: `${who ?? '账户'}：正在等待更新的凭据`, tone: 'warning', open: null,
        detail: '控制面板要求比 VM 当前持有版本更新的凭据。请将新凭据放入账户来源并运行 accounts push；如需继续使用 VM 现有凭据，请在账户设置中关闭“要求使用更新的凭据”。',
        command: PUSH_COMMAND,
      };
      case 'not_in_source': return {
        title: `${who ?? '账户'}：已不在您的账户来源列表中`, tone: 'warning', open: null,
        detail: 'gray-assistant 的账户来源中不再包含这些账户，因此 VM 不会获取其新凭据。Gray 仍保留了账户记录：如需继续使用请将其加回来源并运行 accounts push，否则请在此处删除。',
        command: null,
      };
      case 'lease_expiring': return {
        title: issue.detail === 'expired'
          ? `VM 的凭据租约${issue.since_ms ? `已于 ${clock(issue.since_ms)} 到期` : '已到期'}且尚未续期`
          : `VM 的凭据租约${issue.since_ms ? `将于 ${clock(issue.since_ms)} 到期` : '即将到期'}且尚未续期`,
        tone: issue.detail === 'expired' ? 'danger' : 'warning',
        open: open(checks, '在本地机器检查'),
        detail: issue.detail === 'expired'
          ? 'VM 停止为所有账户提供服务，直到 gray-assistant 完成续租。请在您本地机器的 gray-assistant 工具包目录中运行下方命令。'
          : 'gray-assistant 通常会提前完成续租。租约到期后，VM 将停止为所有账户提供服务。请在您本地机器的 gray-assistant 工具包目录中运行下方命令。',
        command: kitRun('doctor'),
      };
      case 'agent_silent': return {
        title: issue.since_ms ? 'gray-assistant 已停止上报' : 'gray-assistant 尚未上报', tone: 'warning', open: null,
        detail: issue.since_ms ? `上次状态上报于 ${clock(issue.since_ms)}。下次运行 accounts push 时 Gray 将重新读取您的账户；可运行 doctor 排查原因。` : 'gray-assistant 上报后，Gray 即可查看您的账户。请在工具包目录中运行 accounts push。',
        command: issue.since_ms ? kitRun('doctor') : PUSH_COMMAND,
      };
    }
  }
  switch (issue.kind) {
    case 'credential_expiring': {
      const title = `${who ?? 'A credential'}: credential ${issue.detail === 'expired' ? 'expired' : `expires ${issue.since_ms ? clock(issue.since_ms) : 'soon'}`}`;
      const tone = issue.detail === 'expired' ? 'danger' as const : 'warning' as const;
      // By where the credential is renewed: an account the relay's software signs in inside the VM signs in again there
      // (its command); one the source holds is replaced there, and accounts push seals the new one.
      const one = issue.account_ids.length === 1 ? issue.account_ids[0] : '';
      const kind = one && kindOf ? kindOf(one) : 'unknown';
      if (kind === 'sign_in') return { title, tone, open: null, command: signInCommand(one), detail: credentialFix(kind, one, 'below') };
      return { title, tone, open: open(accounts, 'Renew it on your machine'), command: PUSH_COMMAND, detail: credentialFix(kind, one) };
    }
    case 'not_sealed': return {
      title: `${who ?? 'An account'}: no credential since the VM started`, tone: 'danger', open: open(checks, 'Check it on your machine'),
      detail: `The VM ${issue.since_ms ? `started ${clock(issue.since_ms)}` : 'started'} and hasn’t received ${issue.account_ids.length === 1 ? 'its' : 'their'} credential. Run accounts push in the kit directory: it seals every account your source lists to the VM.`,
      command: PUSH_COMMAND,
    };
    case 'credential_waiting': return {
      title: `${who ?? 'An account'}: waiting for a newer credential`, tone: 'warning', open: null,
      detail: 'The panel asks for a newer credential than the VM holds. Put the new one in your account source and run accounts push; to use the one the VM holds, turn off “Require a newer credential” in the account’s settings.',
      command: PUSH_COMMAND,
    };
    // Gray adopts what the source lists and never removes an account by itself (console store.ts `syncFromSource`).
    case 'not_in_source': return {
      title: `${who ?? 'An account'}: no longer in your account source`, tone: 'warning', open: null,
      detail: `gray-assistant’s source doesn’t list ${issue.account_ids.length === 1 ? 'it' : 'them'} any more, so the VM gets no new credential for ${issue.account_ids.length === 1 ? 'it' : 'them'}. Gray keeps the account: add it back to the source and run accounts push, or delete it here if it’s gone for good.`,
      command: null,
    };
    // Listed only once gray-assistant's renewal is overdue (console state.ts `renewalOverdue`): a healthy lease never shows.
    // The same words as the relay's `lease_expiring` alert (console alerts.ts LEASE_OVERDUE_FIX, LEASE_EXPIRED_FIX).
    case 'lease_expiring': return {
      title: issue.detail === 'expired'
        ? `The VM’s credential lease ${issue.since_ms ? `ended ${clock(issue.since_ms)}` : 'has ended'} and hasn’t been renewed`
        : `The VM’s credential lease ${issue.since_ms ? `ends ${clock(issue.since_ms)}` : 'ends soon'} and hasn’t been renewed`,
      tone: issue.detail === 'expired' ? 'danger' : 'warning',
      open: open(checks, 'Check it on your machine'),
      // The command is in the item's code block (`command`): the sentence points at it instead of repeating it in prose.
      detail: (issue.detail === 'expired' ? LEASE_EXPIRED_FIX : LEASE_OVERDUE_FIX).replace(`run ${kitRun('doctor')}.`, 'run the command below.'),
      command: kitRun('doctor'),
    };
    case 'agent_silent': return {
      title: issue.since_ms ? 'gray-assistant stopped reporting' : 'gray-assistant hasn’t reported yet', tone: 'warning', open: null,
      detail: issue.since_ms ? `Its last status came ${clock(issue.since_ms)}. Gray sees your accounts again at the next accounts push; doctor says what stops it.` : 'Gray sees your accounts once gray-assistant reports them. Run accounts push in the kit directory.',
      command: issue.since_ms ? kitRun('doctor') : PUSH_COMMAND,
    };
  }
}

/**
 * The relay tunnel as the panel shows it (docs/relay-tunnel.md), from the agent's `tunnel` word and the origin the
 * console names: null for an agent without a tunnel, and on phase 2, where nothing keeps one open; unknown while the
 * agent is silent (its word is old).
 */
export function tunnelWords(agent: StackAgentStatus | null | undefined, now: number, phase?: 1 | 2, lang: Locale = 'en'): { label: string; tone: 'success' | 'danger' | 'neutral'; detail: string; origin: string | null } | null {
  const word = agent?.status?.tunnel;
  if (!agent || word === undefined || phase === 2) return null;
  const origin = agent.tunnel_origin ?? null;
  const zh = lang === 'zh';
  if (!agentState(agent, now, undefined, lang).connected) return { label: zh ? '未知' : 'Unknown', tone: 'neutral', origin, detail: zh ? 'gray-assistant 已停止上报，无法得知隧道状态。' : 'gray-assistant stopped reporting, so its tunnel’s state is not known.' };
  if (word === 'connected') return { label: zh ? '已连接' : 'Connected', tone: 'success', origin, detail: zh ? '您的部署域名正通过 Gray 中继响应请求，您的本地机器无需公网地址。' : 'Your deployment’s name answers through Gray’s relay; your machine needs no public address.' };
  return { label: zh ? '已断开' : 'Down', tone: 'danger', origin, detail: zh ? '您的部署域名暂无响应，此时启动的 VM 将无法访问令牌服务。请在本地运行 gray-assistant tunnel status 排查原因。' : 'Your deployment’s name does not answer, so a VM that starts now cannot reach your token service. gray-assistant tunnel status on your machine says why.' };
}

/**
 * Whether the agent counts as connected: it posted a status within the S45 silence bound (two 15-minute heartbeats).
 * On phase 2 nothing runs on the host: gray-assistant reports once per command (`deliver`, `accounts push`, a status with
 * no replica), so it is never connected and never silent. A host agent that still runs reports its replicas, as before.
 */
export const AGENT_SILENT_AFTER_MS = 30 * MIN;
export function agentState(agent: StackAgentStatus | null | undefined, now: number, phase?: 1 | 2, lang: Locale = 'en'): { label: string; tone: 'success' | 'warning' | 'neutral'; connected: boolean } {
  const zh = lang === 'zh';
  if (phase === 2 && !agent?.status?.replicas?.length) return { label: agent?.status && agent.received_ms !== null ? (zh ? '按命令运行' : 'Runs per command') : (zh ? '尚未上报' : 'Not reported yet'), tone: 'neutral', connected: false };
  if (!agent?.status || agent.received_ms === null) return { label: zh ? '未连接' : 'Not connected', tone: 'neutral', connected: false };
  if (now - agent.received_ms > AGENT_SILENT_AFTER_MS) return { label: zh ? '失联' : 'Silent', tone: 'warning', connected: false };
  return { label: zh ? '已连接' : 'Connected', tone: 'success', connected: true };
}

// ---------------------------------------------------------------------------
// Adoption: accounts gray-assistant found that the panel doesn't list

/** Gray's own proxies, the ones it made for an account source's proxy (console source-proxies.ts SOURCE_PROXY_PREFIX). */
export const isSourceProxy = (proxyId: string): boolean => proxyId.startsWith('source-');
/** Whether gray-assistant's source sets the account's proxy (its status names a `proxy` for it): the panel shows it read-only. */
export function proxyFromSource(agent: StackAgentStatus | null | undefined, accountId: string): boolean {
  const entry = agent?.status?.sources?.find(s => s.account_id === accountId);
  return entry !== undefined && entry.proxy !== undefined;
}

/** The accounts of the agent's source the panel lacks, in id order; null when the agent sent no source list. */
export function adoptable(agent: StackAgentStatus | null | undefined, accounts: readonly Pick<StackAccount, 'account_id'>[]): AgentSource[] | null {
  const sources = agent?.status?.sources;
  if (!sources) return null;
  const known = new Set(accounts.map(a => a.account_id));
  return sources.filter(s => !known.has(s.account_id)).sort((a, b) => a.account_id.localeCompare(b.account_id));
}
/** Whether the account is one gray-assistant's source lists: its credential and proxy come from there, so the panel pauses it but never deletes it. */
export function inSource(agent: StackAgentStatus | null | undefined, accountId: string): boolean {
  return agent?.status?.sources?.some(s => s.account_id === accountId) ?? false;
}

/** Why gray-assistant left an account out of its last push (the kit's closed park reasons), completing "<account>: …". */
export const PARK_WORDS: Readonly<Record<string, string>> = {
  invalid_credential_format: 'its credential isn’t in the form the vendor issues',
  unsupported_credential_type: 'Gray serves this vendor with no credential of this kind',
  invalid_egress_format: 'its proxy isn’t one Gray can use',
  credential_unreadable: 'gray-assistant couldn’t read its credential',
  missing_credential: 'the source holds no credential for it',
};
const PARK_WORDS_ZH: Readonly<Record<string, string>> = {
  invalid_credential_format: '凭据格式不符合供应商规范',
  unsupported_credential_type: 'Gray 不支持该供应商的此类凭据',
  invalid_egress_format: '其代理格式不被 Gray 支持',
  credential_unreadable: 'gray-assistant 无法读取其凭据',
  missing_credential: '账户来源中未提供该账户的凭据',
};
export const parkWords = (reason: string, lang: Locale = 'en'): string =>
  (lang === 'zh' ? PARK_WORDS_ZH[reason] : PARK_WORDS[reason]) ?? reason.replaceAll('_', ' ');

/**
 * An account the panel doesn't serve from the source yet, with its one fix: `parked`, left out of the last push for
 * `reason` (fix the source, then accounts push); `no_model`, adopted once its vendor has a model (add one to
 * relay-stack.json's models, then apply); `next_report`, adopted with gray-assistant's next report.
 */
export type WaitingAccount = { account_id: string; vendor: StackVendor | null; adopted: boolean } & ({ why: 'parked'; reason: string } | { why: 'no_model' | 'next_report' });
/**
 * The accounts waiting, parked first, each in id order: every account the last status left out, then the source's
 * accounts the panel lacks. A vendor has a model when an enabled stack endpoint maps one, as the console's adoption reads
 * it (store.ts `sourceSyncIn`). Null when the agent sent no source list.
 */
export function waitingAccounts(agent: StackAgentStatus | null | undefined, accounts: readonly Pick<StackAccount, 'account_id' | 'vendor'>[], routes: readonly Pick<StackRoute, 'vendor' | 'endpoint_enabled'>[]): WaitingAccount[] | null {
  const status = agent?.status;
  if (!status?.sources) return null;
  const known = new Map(accounts.map(a => [a.account_id, a.vendor]));
  const sources = new Map(status.sources.map(s => [s.account_id, s.vendor]));
  const byId = (a: { account_id: string }, b: { account_id: string }) => a.account_id.localeCompare(b.account_id);
  const parked = new Map((status.parked ?? []).map(p => [p.account_id, p.reason]));
  const left: WaitingAccount[] = [...parked].map(([account_id, reason]) => ({ account_id, vendor: sources.get(account_id) ?? known.get(account_id) ?? null, adopted: known.has(account_id), why: 'parked' as const, reason })).sort(byId);
  const modelled = new Set(routes.filter(r => r.endpoint_enabled).map(r => r.vendor));
  const waiting: WaitingAccount[] = (adoptable(agent, accounts) ?? []).filter(s => !parked.has(s.account_id))
    .map(s => ({ account_id: s.account_id, vendor: s.vendor, adopted: false, why: modelled.has(s.vendor) ? 'next_report' as const : 'no_model' as const }));
  return [...left, ...waiting];
}

// ---------------------------------------------------------------------------
// A new relay's onboarding checklist

export type ChecklistState = 'done' | 'current' | 'upcoming' | 'failed' | 'unknown';
/** Who moves a step on: the relay's coding agent (with the setup instructions the person copies once) or Gray. */
export type StepOwner = 'agent' | 'gray';
/** `command`: what the step's detail says to run, shown as code under it (copyable), never inside the sentence. */
export type ChecklistItem = { key: string; title: string; detail: string; state: ChecklistState; owner: StepOwner; command?: string };
/** `command` with `commandLead`, the words that introduce it: both only on the step to do now, where the command shows. */
type Step = { key: string; title: string; owner: StepOwner; done: boolean | null; failed?: string | null; doneText: string; todoText: string; command?: string; commandLead?: string };
/** The VM as the checklist reads it (the deployment): its state, why it failed, and the start-up step under way. */
/**
 * What to do about the VM's lease past its renewal: Overview's and Credentials' item and the Messages tab say the same as
 * the alert's e-mail (console alerts.ts LEASE_OVERDUE_FIX, LEASE_EXPIRED_FIX; relay-stack-health.test.mjs holds them).
 */
export const LEASE_OVERDUE_FIX = `gray-assistant normally renews it well before then. Past it the VM serves no account. On your machine, in gray-assistant’s kit directory, run ${kitRun('doctor')}.`;
export const LEASE_EXPIRED_FIX = `The VM serves no account until gray-assistant renews it. On your machine, in gray-assistant’s kit directory, run ${kitRun('doctor')}.`;
export const LEASE_OVERDUE_FIX_ZH = `gray-assistant 通常会在到期前提前续期；过期后 VM 将不再为任何账户提供服务。请在您机器上 gray-assistant 的 kit 目录中执行：${kitRun('doctor')}。`;
export const LEASE_EXPIRED_FIX_ZH = `在 gray-assistant 续期之前，VM 不会为任何账户提供服务。请在您机器上 gray-assistant 的 kit 目录中执行：${kitRun('doctor')}。`;

/** gray-assistant's version as it reported it; null for none, or 0.0.0 (what a kit built without a version stamp says). */
export const reportedVersion = (version: string | null | undefined): string | null => (version && version !== '0.0.0' ? version : null);
/** "gray-assistant 0.9.3", or "gray-assistant version not reported" rather than a misleading 0.0.0. */
export const grayRelayVersion = (version: string | null | undefined, lang: Locale = 'en'): string => {
  const v = reportedVersion(version);
  return v ? `gray-assistant ${v}` : (lang === 'zh' ? 'gray-assistant 版本未上报' : 'gray-assistant version not reported');
};

/** The contact step's title, as the setup API's (provider-setup/relay-stack.ts CONTACT_TITLE). */
export const CONTACT_TITLE = 'Tell Gray where to reach you';
const CONTACT_TODO = 'Your agent asks you for an e-mail address, for Gray to reach you about new releases, your traffic window, and problems with your VM or accounts.';
/** The toast once a confirmation code went to a saved address: where to enter it, from Overview or on the Messages tab itself. */
export const codeSentText = (address: string, onNotificationsTab: boolean, lang: Locale = 'en'): string =>
  lang === 'zh'
    ? `验证码已发送至 ${address}。请${onNotificationsTab ? '在下方输入验证码' : '前往“设置 › 通知设置”输入验证码'}以确认该邮箱地址。`
    : `Code sent to ${address}. ${onNotificationsTab ? 'Enter it below' : 'Enter it under Settings › Notifications'} to confirm the address.`;
/** Why the relay can't be reached: no address at all, one waiting for its code, or one saved without a code. */
export type ContactGap = 'none' | 'pending' | 'saved';
/**
 * Overview's and the Messages tab's warning while no message reaches the relay outside the console: no confirmed
 * address and no webhook. What it is for, and the one thing to do. An address saved without a code counts as no way:
 * Gray sends nothing to it. `emailAvailable` is the alert settings' `email_available` when read (false: Gray sends no
 * e-mail, so a webhook is the way). Null once a confirmed address or a webhook reaches it, or the console does not say.
 */
export function contactNotice(contact: StackRelay['contact'], canManage: boolean, emailAvailable?: boolean, lang: Locale = 'en'): { kind: ContactGap; address: string | null; title: string; body: string; action: string } | null {
  if (!contact || contact.reachable) return null;
  const zh = lang === 'zh';
  if (contact.pending) {
    if (zh) return { kind: 'pending', address: contact.pending, title: '确认您的邮箱地址', body: `我们已向 ${contact.pending} 发送验证码。${canManage ? '请在“设置 › 通知设置”中输入验证码以确认该地址。' : '需要由管理此工作区服务的成员在“设置 › 通知设置”中输入验证码。'}在此之前，Gray 的通知仅显示于控制台消息中，不会向外发送。`, action: canManage ? '输入验证码' : '打开通知设置' };
    return { kind: 'pending', address: contact.pending, title: 'Confirm your address', body: `We sent a code to ${contact.pending}. ${canManage ? 'Enter it under Settings › Notifications to confirm the address.' : 'A member who manages this workspace’s services enters it under Settings › Notifications.'} Until then Gray’s notices stay in the console only, and nothing is sent to you.`, action: canManage ? 'Enter the code' : 'Open notification settings' };
  }
  if (contact.saved) {
    if (zh) {
      const why = `${contact.saved} 已保存但尚未验证，因此告警仍只停留在控制台消息中。`;
      const what = emailAvailable === false
        ? (canManage ? 'Gray 暂无法发送电子邮件；请添加 Webhook 以便立即接收告警。' : 'Gray 暂无法发送电子邮件。需要由管理此工作区服务的成员在“设置 › 通知设置”中添加 Webhook。')
        : (canManage ? '请发送确认验证码，或添加 Webhook。' : '需要由管理此工作区服务的成员在“设置 › 通知设置”中发送验证码或添加 Webhook。');
      return { kind: 'saved', address: contact.saved, title: '确认您的告警邮箱地址', body: `${why}${what}`, action: canManage && emailAvailable !== false ? '发送确认验证码' : '打开通知设置' };
    }
    const why = `${contact.saved} is saved but not verified, so alerts stay in the console.`;
    const what = emailAvailable === false
      ? (canManage ? 'Gray can’t send e-mail yet; add a webhook to get alerts now.' : 'Gray can’t send e-mail yet. A member who manages this workspace’s services can add a webhook under Settings › Notifications.')
      : (canManage ? 'Send a confirmation code, or add a webhook.' : 'A member who manages this workspace’s services can send a confirmation code or add a webhook under Settings › Notifications.');
    return { kind: 'saved', address: contact.saved, title: 'Confirm your alert address', body: `${why} ${what}`, action: canManage && emailAvailable !== false ? 'Send confirmation code' : 'Open notification settings' };
  }
  if (zh) {
    const why = 'Gray 需要一个用于此部署的电子邮箱地址：当涉及版本发布、流量窗口、VM 或账户异常时，团队会发信联系您。';
    return { kind: 'none', address: null, title: '留下您的联系地址', body: `${why}${canManage ? '请在“设置 › 通知设置”中添加。' : '需要由管理此工作区服务的成员在“设置 › 通知设置”中添加。'}`, action: canManage ? '添加地址' : '打开通知设置' };
  }
  const why = 'Gray needs an e-mail address for this deployment: its people write to it when a release, your traffic window, your VM or an account needs you.';
  return { kind: 'none', address: null, title: 'Leave an address for Gray', body: `${why} ${canManage ? 'Add one under Settings › Notifications.' : 'A member who manages this workspace’s services can add one under Settings › Notifications.'}`, action: canManage ? 'Add an address' : 'Open notification settings' };
}
/** Overview's notice while Gray has messages this member has not read (the Messages tab lists them); null when there are none. */
export function messagesNotice(unread: number | undefined, lang: Locale = 'en'): { title: string; body: string; action: string } | null {
  if (!unread) return null;
  if (lang === 'zh') {
    return {
      title: `Gray 向您发送了 ${n(unread)} 条新消息`,
      body: '待批准的发布、可执行部署的提示，或 VM 与账户异常通知都会保留在此。您的 Agent 也会在配置状态中读取这些消息。',
      action: '查看消息',
    };
  }
  return { title: unread === 1 ? 'Gray has 1 new message for you' : `Gray has ${n(unread)} new messages for you`, body: 'A release to approve, a Deploy you can make, or a problem with your VM or accounts: Gray keeps its notices here. Your agent reads them too, in its setup status.', action: 'Open Alerts' };
}

/** The deploy step once Gray approved the relay's VM: Deploy can start (RelaySetup.tsx AgentProgress gives it its action). */
export const DEPLOY_APPROVED = 'Gray approved your VM. Your agent deploys it, or you press Deploy on the VM tab.';
export const DEPLOY_APPROVED_ZH = 'Gray 已批准您的 VM。您的 Agent 将自动部署，您也可以在“VM”标签页点击“部署”。';
/** The deploy step while Gray has yet to propose a release the relay can start on (`release_retired_unproposed`). */
export const DEPLOY_WAITS_FOR_GRAY = 'The release this deployment paired on can’t start new VMs any more, and Gray has to propose a newer one before you can Deploy. Gray’s operators have been told; there is nothing to do on your side.';
export const DEPLOY_WAITS_FOR_GRAY_ZH = '此部署配对时使用的版本已无法启动新 VM，需要 Gray 先提出新版本后才能部署。已通知 Gray 运维团队，您目前无需执行任何操作。';
/** How the deploy step's words end once a release in effect on the contract makes Deploy possible (RelaySetup.tsx AgentProgress). */
export const DEPLOY_NOW = 'Deploy now, on the VM tab.';
export const DEPLOY_NOW_ZH = '请立即在“VM”标签页点击“部署”。';
/**
 * The wait for Gray's operators to decide the VM, on the Deploy step and the VM tab: who decides, about how long, and
 * that the relay is told (the console's `vm_decided` message), so nobody has to keep the page open.
 */
export const VM_DECISION_WAIT = 'Gray’s operators are deciding your VM, usually within a day; there is nothing to do until then. Gray leaves you a message when they decide (open Alerts in the header).';
export const VM_DECISION_WAIT_ZH = 'Gray 运维团队正在审批您的 VM，通常在一天内完成；在此之前无需执行任何操作。审批决定后，Gray 会在页面顶部的“消息”中给您留言通知。';
/**
 * Whether the Deploy step is the one to do now and nothing holds it: Gray approved the VM, or the release a first
 * Deploy waited for is in effect. "Your part" then says so instead of "Done" (the page's header and the step do).
 */
export const deployStepReady = (steps: readonly Pick<ChecklistItem, 'key' | 'state' | 'detail'>[]): boolean =>
  steps.some(step => step.key === 'deploy' && step.state === 'current' && (
    step.detail === DEPLOY_APPROVED || step.detail === DEPLOY_APPROVED_ZH
    || step.detail.endsWith(DEPLOY_NOW) || step.detail.endsWith(DEPLOY_NOW_ZH)
  ));
/** "Your part" while the Deploy step is ready. */
export const DEPLOY_READY_PART = 'One step is ready: Deploy your VM. Your agent does it at its next apply, or press Deploy on the VM tab.';
/** The same while the relay left no address: an agent's apply deploys only once it has one (the console's contact step). */
export const DEPLOY_READY_NO_ADDRESS_PART = 'One step is ready: Deploy your VM. Press Deploy on the VM tab; or first leave an address for Gray in the list below, and your agent deploys it at its next apply.';
/** "Your part" while Gray's operators decide the VM: the wait is hours, the agent's session need not last it. */
export const VM_WAIT_PART = 'Nothing to do now: Gray’s operators are deciding your VM, usually within a day, and Gray leaves you a message when they decide. Your agent’s session can end meanwhile; after the message, copy the instructions again and paste them into your agent, which goes on from there.';
/** The same while the relay still owes its address: what is the person's to do comes first, the wait after it. */
export const vmWaitOwedPart = (owed: string): string => `One thing is yours now: ${owed} in the list below; your agent’s Deploy waits for it. Meanwhile Gray’s operators are deciding your VM, usually within a day, and Gray leaves you a message when they decide.`;
/** "Your part" while the address is the one step that waits for the person and the setup is elsewhere: never "Done". */
export const addressPart = (owed: string): string => `One thing is yours: ${owed} in the list below. Your agent goes on with the other steps meanwhile.`;
/**
 * "Your part" for what waits for the person, null when nothing does ("Done", or a failed step's line): Deploy ready,
 * Gray's operators deciding the VM, each with the address when it is still owed; or the address alone. From the same steps
 * as the list below it, so the two never disagree on a page left open.
 */
export function deployPartLine(steps: readonly Pick<ChecklistItem, 'key' | 'state' | 'detail'>[], lang: Locale = 'en'): string | null {
  const contact = steps.find(step => step.key === 'contact' && step.state === 'current');
  const zh = lang === 'zh';
  // What the address step asks of the person now: an address, or the code Gray sent to the one they gave.
  const owed = contact
    ? (contact.detail.startsWith('Enter the code') || contact.detail.startsWith('请输入我们')
      ? (zh ? '输入 Gray 发送到您邮箱的验证码' : 'enter the code Gray sent to your address')
      : (zh ? '向 Gray 提供联系地址' : 'leave an address for Gray'))
    : null;
  if (deployStepReady(steps)) {
    return owed
      ? (zh ? '已有一步准备就绪：部署您的 VM。请直接点击“VM”标签页上的部署；或先在下方列表中提供联系地址，由您的 Agent 在下次 apply 时自动部署。' : DEPLOY_READY_NO_ADDRESS_PART)
      : (zh ? '已有一步准备就绪：部署您的 VM。您的 Agent 将在下次 apply 时自动部署，您也可以在“VM”标签页手动点击部署。' : DEPLOY_READY_PART);
  }
  const waiting = steps.some(step => step.key === 'deploy' && step.state === 'current' && (step.detail.endsWith(VM_DECISION_WAIT) || step.detail.endsWith(VM_DECISION_WAIT_ZH)));
  if (waiting) {
    if (zh) {
      return owed
        ? `当前有一步需要您操作：请在下方列表中${owed}；您的 Agent 需等待此步骤完成后才会执行部署。与此同时，Gray 运维团队正在审批您的 VM（通常在一天内完成），决定后 Gray 会向您发送消息通知。`
        : '目前无需操作：Gray 运维团队正在审批您的 VM（通常在一天内完成），决定后 Gray 会向您发送消息通知。在此期间您可以结束 Agent 会话；收到通知后，再次复制指令粘贴到 Agent 中即可继续。';
    }
    return owed ? vmWaitOwedPart(owed) : VM_WAIT_PART;
  }
  // Elsewhere in the setup with the address still owed: that step is the person's, so the card does not say "Done".
  return owed ? (zh ? `有一步需要您完成：请在下方列表中${owed}。在此期间您的 Agent 会继续执行其他步骤。` : addressPart(owed)) : null;
}
/** How the pair step's words begin when the pairing is made again for a release that can no longer be deployed (RelaySetup.tsx stepAction). */
export const PAIR_FOR_RELEASE = 'The Gray release this deployment paired on can no longer be deployed';
export const PAIR_FOR_RELEASE_ZH = '此部署配对时使用的 Gray 版本已无法继续部署';
/** The deploy step while a release Gray proposed waits for the guardian (`release_retired_proposed`): what to do, in order. */
export const DEPLOY_APPROVE_FIRST = 'Approve Gray’s new release, then Deploy. The release you paired on can’t start new VMs any more; the VM tab has the command.';
export const DEPLOY_APPROVE_FIRST_ZH = '请先批准 Gray 的新版本，然后再执行部署。您配对时使用的版本已无法启动新 VM；可在“VM”标签页获取对应命令。';
export type ChecklistVm = {
  state: 'none' | 'deploying' | 'running' | 'failed' | 'restarting' | 'deleting' | 'deleted'; failure: string | null; step: string | null;
  /** Phase 2: the running VM came up in the empty slot (its boot logged prelaunch_empty_slot) and waits for `deliver`. */
  awaitingDelivery?: boolean;
  /** Phase 2: the VM restarts for the relay's `deliver` (a restart the relay signed, S53): the delivery is done. */
  delivered?: boolean;
  /** Deploy is refused until gray-assistant pairs again (`blocked.deploy.code` release_retired_pair_again): the pairing's release can no longer boot. */
  pairAgain?: boolean;
  /** Whether a VM exists (relay-stack-vm.ts vmExists): a Deploy that failed before the cloud made one left none. Absent: by the state. */
  exists?: boolean;
  /**
   * The pairing's release can no longer start VMs, and a first Deploy waits on a newer one: `approve`, Gray proposed it
   * and the guardian approves it (release_retired_proposed); `unproposed`, Gray has yet to propose it; `ready`, it is in
   * effect on the relay's contract and Deploy boots it (`deploy_ready`), `approved` when the guardian approved it.
   */
  release?: 'approve' | 'unproposed' | 'ready' | null;
  approved?: boolean;
  /** Gray's decision on the relay's VM (the deployment's quota): not asked, asked (and when), approved, refused. */
  quota?: { state: 'none' | 'requested' | 'approved' | 'refused'; requested_ms: number | null };
};
/**
 * The steps from a registered relay to served traffic, each green from a real signal. A step's detail is one short line:
 * what turned it green, what to do, or why it failed (the fix is where its action leads). One step is current: the
 * first not done, unless one failed, which is then the one to fix. `vm` is the VM tab's read of the deployment; without
 * it (a console before the provisioner, or the read failed) the VM's steps go by the relay record and the VM's reports.
 */
/** The private pool's step in place of prices (the setup API's `private_pool` step, provider-setup/relay-stack.ts). */
export const SETUP_STEP_TITLES_ZH: Readonly<Record<string, string>> = {
  build: '构建镜像',
  register: '命名部署',
  contact: '提供联系地址',
  pair: '配对 gray-assistant',
  agent: '连接 gray-assistant',
  image: '固定镜像',
  deploy: '部署 VM',
  boot: '启动 VM',
  deliver: '下发镜像',
  models: '添加模型',
  accounts: '添加账户',
  credentials: '密钥下发至 VM',
  private_pool: '服务专属算力池',
  prices: '设置模型定价',
  served: '完成首笔请求服务',
};

export function poolStep(pool: StackPrivatePool, clock: (ms: number) => string, lang: Locale = 'en') {
  const ready = pool.pairs.filter(p => p.state === 'priced').length;
  if (lang === 'zh') {
    const deadline = pool.sla_deadline_ms === null ? '' : ` 每个模型均须在 ${clock(pool.sla_deadline_ms)} 前就绪。`;
    const starts = pool.go_live_at_ms === null ? '' : ` 算力池将于 ${clock(pool.go_live_at_ms)} 启动。`;
    return {
      key: 'private_pool', title: SETUP_STEP_TITLES_ZH.private_pool!, owner: 'gray' as const, done: pool.state === 'live',
      failed: pool.state === 'ended' ? '此部署在该算力池中的名额已结束。原因请见“专属供应”。' : null,
      doneText: '正在服务算力池',
      todoText: pool.state === 'ready' ? `所有模型均已就绪。${starts} 您和您的 Agent 无需再执行其他操作。`
        : `Gray 正在检查您部署上的每个算力池模型并按算力池费率定价：已就绪 ${ready} / ${pool.models.length} 个。${deadline}`,
    };
  }
  const deadline = pool.sla_deadline_ms === null ? '' : ` Every model must be ready by ${clock(pool.sla_deadline_ms)}.`;
  const starts = pool.go_live_at_ms === null ? '' : ` The pool starts ${clock(pool.go_live_at_ms)}.`;
  return {
    key: 'private_pool', title: 'Serve your private pool', owner: 'gray' as const, done: pool.state === 'live',
    failed: pool.state === 'ended' ? 'This deployment’s place in the pool ended. Private supply says why.' : null,
    doneText: 'Serving the pool',
    todoText: pool.state === 'ready' ? `Every model is ready.${starts} Nothing is left for you or your agent.`
      : `Gray checks each of the pool’s models on your deployment and prices it at the pool’s rate: ${ready} of ${pool.models.length} ready.${deadline}`,
  };
}

export function onboarding({ relay, accounts, health, agent, served, priced, now, clock, later = {}, boot = null, vm = null, ready = false, lang = 'en' }: {
  relay: Pick<StackRelay, 'image' | 'registry' | 'token_url' | 'app_id' | 'lane_origin' | 'kms_ca_pubkey' | 'endpoints' | 'last_pull_token_issue' | 'pairing' | 'phase' | 'phase_wanted' | 'contact' | 'private_pool'> & { created_ms?: number; relay_id?: string };
  accounts: readonly StackAccount[] | null;
  health: StackHealth | null | undefined;
  agent: StackAgentStatus | null | undefined;
  /** Whether an account of the relay completed a customer's request (usage), null when unknown; a failed one does not count. */
  served: boolean | null;
  /** Whether any of its models has an approved price (the gateway's view), null when unknown. */
  priced: boolean | null;
  now: number;
  clock?: (ms: number) => string;
  /** The image the VM reports at boot, once that signal exists. */
  later?: { bootImage?: string | null };
  /** What holds the VM's boot or stopped it, in the token service's words (relay-stack-vm.ts bootReason, S58). */
  boot?: { title: string; fix: string } | null;
  vm?: ChecklistVm | null;
  /** The operator said the image is built (My image is ready, kept in this browser); Gray sees it only once it is pinned. */
  ready?: boolean;
  lang?: Locale;
}): ChecklistItem[] {
  const fmtClock = clock ?? (ms => formatDateTime(ms, { now: ms, locale: timeLocale(lang) }));
  // The image the VM booted: the one it reports at boot once that signal exists, else the digest the compose pins.
  const image = later.bootImage ?? relay.image;
  const digest = image?.match(/@sha256:([0-9a-f]{64})$/)?.[1]?.slice(0, 12) ?? null;
  const repository = image?.split('@')[0]?.split('/').pop() ?? null;
  const agentNow = agentState(agent, now, relay.phase, lang);
  const listed = (accounts ?? []).filter(a => a.status === 'active' && a.models.length > 0);
  const models = [...new Set(relay.endpoints.filter(e => e.enabled).map(e => vendorLabel(e.vendor, lang)))];
  // The listed accounts holding a sealed key (a paused one is not listed, so "3 of 2 sealed" never shows).
  const listedIds = new Set(listed.map(a => a.account_id));
  const holding = (health?.accounts ?? []).filter(a => a.report?.sealed && (listedIds.size === 0 || listedIds.has(a.account_id))).length;
  const refused = health?.vm?.config.absent === 'stack_config_refused';
  // A Deploy that failed before the cloud made a VM left none: its failure is the deploy step's, not the boot's.
  const hasVm = vm ? vm.exists ?? (vm.state !== 'none' && vm.state !== 'deleted') : relay.app_id !== null && relay.lane_origin !== null && relay.kms_ca_pubkey !== null;
  const deployFailed = !!vm && !hasVm && vm.state === 'failed';
  const booted = vm ? vm.state === 'running' : relay.last_pull_token_issue !== null || !!health?.vm;
  const zh = lang === 'zh';
  const silent = relay.phase !== 2 && agent?.status && !agentNow.connected && agent.received_ms
    ? (zh ? `gray-assistant 已停止上报（${agoText(agent.received_ms, now, lang)}）；请在本机运行 gray-assistant doctor 进行检查。`
      : `gray-assistant stopped reporting ${agoText(agent.received_ms, now)}; check it with gray-assistant doctor on your machine.`)
    : null;
  // Pairing (S57) replaces connecting by hand: done once Gray holds the relay's key; a console without it, as before.
  const key = relay.pairing?.key ?? null;
  const version = agent?.status ? ` · ${grayRelayVersion(agent.status.agent_version, lang)}` : '';
  const pairedAt = key?.paired_ms ? fmtClock(key.paired_ms) : null;
  // Paired on phase 1 while Gray runs the relay on phase 2 (rehearsal of 2026-11-13): the pairing is made again, and
  // until then no boot of its VM connects; the provider setup API's pair step says the same (PAIR_AGAIN_TEXT).
  const pairAgain = key !== null && relay.phase !== 2 && relay.phase_wanted === 2;
  // Paired on a release that can no longer be deployed, with no contract on chain to approve a newer one on: the same step.
  const releaseAgain = key !== null && !pairAgain && vm?.pairAgain === true;
  const grayRelay: Step = relay.pairing ? {
    key: 'pair', title: zh ? SETUP_STEP_TITLES_ZH.pair! : 'Pair gray-assistant', owner: 'agent', done: key !== null && !pairAgain && !releaseAgain,
    failed: releaseAgain
      ? (zh ? `${PAIR_FOR_RELEASE_ZH}，且在首次部署前无法批准更新版本：请重新配对 gray-assistant 以采用 Gray 当前版本。不会丢失任何内容：当前部署尚未创建 VM。`
        : `${PAIR_FOR_RELEASE}, and no newer one can be approved before a first Deploy: pair gray-assistant again to take Gray’s current release. Nothing is lost: the deployment has no VM yet.`)
      : pairAgain
        ? (zh ? '此部署仍使用旧版配对格式：在您的 Agent 重新配对 gray-assistant 之前，VM 无法连接。若已有 VM 请先将其删除。'
          : 'This deployment uses an older pairing format: its VM cannot connect until your agent pairs gray-assistant again. Delete the VM first if it has one.')
        : key ? silent : null,
    // A key the stack endpoints name came from the registration, unless a pairing gave it (its time says so): the
    // agent's first model copies the paired key to its endpoint, and the step must not change its words then.
    doneText: key?.source === 'endpoints' && !key.paired_ms ? (zh ? '使用注册时的密钥' : 'With your registration’s key')
      : agentNow.connected || relay.phase === 2 ? `${pairedAt ?? (zh ? '已配对' : 'Paired')}${version}` : `${zh ? '已配对' : 'Paired'}${pairedAt ? ` ${pairedAt}` : ''} · ${zh ? '请启动 gray-assistant 以建立连接' : 'start gray-assistant to connect it'}`,
    todoText: zh ? '您的 Agent 会在服务器上安装 gray-assistant 并将其关联至 Gray。' : 'Your agent installs gray-assistant on your server and links it to Gray.',
  } : {
    key: 'agent', title: zh ? SETUP_STEP_TITLES_ZH.agent! : 'Connect gray-assistant', owner: 'agent', done: agentNow.connected, failed: silent,
    doneText: `${zh ? '已连接' : 'Connected'}${version}`, todoText: zh ? '您的 Agent 会使用此部署的 stack 配置段在您的机器上运行 gray-assistant。' : 'Your agent runs gray-assistant on your machine with this deployment’s stack section.',
  };
  const starting = vm && (vm.state === 'deploying' || vm.state === 'restarting') ? vm.step : null;
  const steps: Step[] = zh ? [
    { key: 'build', title: SETUP_STEP_TITLES_ZH.build!, owner: 'agent', done: relay.image !== null || ready,
      doneText: relay.image !== null ? '已构建并固定镜像' : '您已标记为就绪。镜像固定后 Gray 即可识别。',
      todoText: '您的 Agent 会按 Gray 标准适配您的软件、构建镜像并上传至您的镜像仓库。' },
    { key: 'register', title: SETUP_STEP_TITLES_ZH.register!, owner: 'agent', done: true, doneText: [relay.relay_id, relay.created_ms ? fmtClock(relay.created_ms) : '已注册'].filter(Boolean).join(' · '), todoText: '您的 Agent 会以您选择的名称向 Gray 注册此部署。' },
    { key: 'contact', title: SETUP_STEP_TITLES_ZH.contact!, owner: 'agent', done: relay.contact ? relay.contact.reachable || !!relay.contact.saved : null,
      doneText: relay.contact?.reachable ? 'Gray 通知可送达给您' : `${relay.contact?.saved ?? '您的联系地址'} 已保存但尚未验证；完成验证前，通知将显示在页面顶部的“消息”中。`,
      todoText: relay.contact?.pending ? `请输入我们发送至 ${relay.contact.pending} 的验证码：可在“设置 › 通知设置”中填写，或提供给您的 Agent。` : '您的 Agent 会向您询问电子邮箱地址，以便 Gray 就新版本、流量窗口及 VM 或账户异常与您联系。' },
    grayRelay,
    { key: 'image', title: SETUP_STEP_TITLES_ZH.image!, owner: 'agent', done: relay.image !== null && relay.registry !== null && relay.token_url !== null,
      doneText: digest ? `${repository} · sha256:${digest}` : `${repository ?? '您的镜像'} · ${relay.registry ?? '您的镜像仓库'}`, todoText: '您的 Agent 会向 Gray 提交要运行的精确镜像及其所属镜像仓库。' },
    { key: 'models', title: SETUP_STEP_TITLES_ZH.models!, owner: 'agent', done: models.length > 0, doneText: models.join(', '), todoText: '您的 Agent 会列出此部署在 Gray 上提供服务的模型。' },
    ...(relay.private_pool ? [] : [{ key: 'prices', title: SETUP_STEP_TITLES_ZH.prices!, owner: 'agent' as const, done: priced, doneText: '已生效', todoText: '您的 Agent 会为每个模型设定价格；设置后立即生效，客户即可开始调用。' }]),
    { key: 'deploy', title: SETUP_STEP_TITLES_ZH.deploy!, owner: vm?.release === 'unproposed' || (!vm?.release && !hasVm && vm?.quota?.state === 'requested') ? 'gray' : 'agent', done: hasVm, doneText: 'Gray 已为您创建 VM',
      failed: vm?.release === 'approve' ? DEPLOY_APPROVE_FIRST_ZH
        : deployFailed && vm?.release !== 'unproposed' && vm?.release !== 'ready' && !releaseAgain ? `${vm?.failure ?? '部署未能完成。'} 请前往“VM”标签页查看处理步骤。` : null,
      todoText: vm?.release === 'unproposed' ? DEPLOY_WAITS_FOR_GRAY_ZH : vm?.release === 'ready' ? `${vm.approved ? '您的 Guardian 已批准 Gray 的新版本。' : 'Gray 的新版本已在您的合约上生效。'} ${DEPLOY_NOW_ZH}`
        : vm?.quota?.state === 'requested' ? `${vm.quota.requested_ms ? `申请于 ${agoText(vm.quota.requested_ms, now, lang)}。` : '已提交申请。'} ${VM_DECISION_WAIT_ZH}`
        : vm?.quota?.state === 'approved' ? DEPLOY_APPROVED_ZH
        : vm?.quota?.state === 'refused' ? 'Gray 未批准此部署的 VM。原因请见“VM”标签页；再次申请前请先向 Gray 咨询。'
        : '您的 Agent 会向 Gray 申请 VM，您也可以在“VM”标签页发起申请。Gray 批准后，Agent 将自动执行部署。' },
    { key: 'boot', title: SETUP_STEP_TITLES_ZH.boot!, owner: 'gray', done: booted && !refused && !boot,
      failed: refused ? 'VM 拒绝了当前配置。' : boot ? boot.title : vm?.state === 'failed' && hasVm ? vm.failure ?? 'VM 未能成功启动。' : null,
      doneText: relay.last_pull_token_issue ? `已启动 ${fmtClock(relay.last_pull_token_issue.issued_ms)}` : '已启动',
      todoText: starting ?? (relay.phase === 1 ? 'Gray 会启动 VM，并由 gray-assistant 授予其拉取您镜像的权限。' : 'Gray 会启动 VM；VM 启动后将等待您下发镜像。') },
    { key: 'deliver', title: SETUP_STEP_TITLES_ZH.deliver!, owner: 'agent', done: vm ? (vm.state === 'running' && !vm.awaitingDelivery) || (vm.state === 'restarting' && !!vm.delivered) : booted,
      doneText: vm?.state === 'restarting' ? '已下发，VM 正在使用您的镜像重启。' : '您的镜像正在 VM 中运行', command: vm?.awaitingDelivery ? kitRun('deliver') : undefined, commandLead: '您的 Agent 需在 kit 目录中运行以下命令：',
      todoText: vm?.awaitingDelivery ? 'VM 正在等待镜像下发。' : '您的 Agent 会将镜像发送至等待中的 VM 并触发重启；下发过程中还会向 Gray 上报您的账户列表。' },
    { key: 'accounts', title: SETUP_STEP_TITLES_ZH.accounts!, owner: 'agent', done: listed.length > 0, doneText: `${n(listed.length)} 个账户`, todoText: 'Gray 会列出 gray-assistant 在镜像下发或后续上报时从您的软件中发现的账户。' },
    { key: 'credentials', title: SETUP_STEP_TITLES_ZH.credentials!, owner: 'agent', done: holding > 0, doneText: `已加密下发 ${n(holding)} / ${n(listed.length || holding)} 个`,
      command: kitRun('accounts push'), commandLead: '您的 Agent 需运行的命令：',
      todoText: 'gray-assistant 会从您的软件读取每个账户的密钥并加密发送至 VM，只有该 VM 可以解密读取。' },
    ...(relay.private_pool ? [poolStep(relay.private_pool, fmtClock, lang)] : []),
    { key: 'served', title: SETUP_STEP_TITLES_ZH.served!, owner: 'gray', done: served, doneText: '已有账户完成首笔客户请求', todoText: '当有账户成功完成一笔客户请求后，此步骤将变为绿色（失败请求不计入）。' },
  ] : [
    // The relay's coding agent does every step but Gray's from the instructions the person copies once
    // (/v1/setup/relay-stack.md, deploy/relay/kit/AGENTS.md); each step is the panel's by hand too. Gray sees the image
    // once it is pinned; until then the operator's own word that it is ready moves the steps on.
    { key: 'build', title: 'Build your image', owner: 'agent', done: relay.image !== null || ready,
      doneText: relay.image !== null ? 'Built and pinned' : 'You marked it ready. Gray sees it once the image is pinned.',
      todoText: 'Your agent adapts your software to Gray’s standard, builds an image and uploads it to your registry.' },
    { key: 'register', title: 'Name your deployment', owner: 'agent', done: true, doneText: [relay.relay_id, relay.created_ms ? fmtClock(relay.created_ms) : 'Registered'].filter(Boolean).join(' · '), todoText: 'Your agent registers the deployment with Gray under the name you choose.' },
    // Where Gray's notices go (owner decision of 2026-11-14): done by a confirmed address or a webhook, as the setup
    // API's contact step (provider-setup/relay-stack.ts); unknown on a console that does not say. It comes right
    // after the relay's name, where the agent's apply asks for it (it queues no first Deploy without one), and it is
    // open beside the step the setup is at, never instead of it: by hand the steps open one at a time, and this one
    // must hold none of the others back (the pairing's card stays usable).
    { key: 'contact', title: CONTACT_TITLE, owner: 'agent', done: relay.contact ? relay.contact.reachable || !!relay.contact.saved : null,
      // Saved without a code: an address Gray's people use, not one notices are sent to until it is verified.
      doneText: relay.contact?.reachable ? 'Gray’s notices reach you' : `${relay.contact?.saved ?? 'Your address'} is saved but not verified, so your notices stay under Alerts in the header until it is.`,
      todoText: relay.contact?.pending ? `Enter the code we sent to ${relay.contact.pending} under Settings › Notifications, or give it to your agent.` : CONTACT_TODO },
    grayRelay,
    { key: 'image', title: 'Pin your image', owner: 'agent', done: relay.image !== null && relay.registry !== null && relay.token_url !== null,
      doneText: digest ? `${repository} · sha256:${digest}` : `${repository ?? 'Your image'} · ${relay.registry ?? 'your registry'}`, todoText: 'Your agent tells Gray the exact image to run and the registry it comes from.' },
    // Gray makes a vendor's stack endpoint with the relay's first model of it (Models), so an enabled one means a model.
    // Models and prices precede Deploy so the deployment has a publishable route before its VM starts.
    { key: 'models', title: 'Add your models', owner: 'agent', done: models.length > 0, doneText: models.join(', '), todoText: 'Your agent lists the models your deployment serves on Gray.' },
    // A relay sets its own prices (a free market): each takes effect when the agent applies it, with no approval.
    // A private pool's relay states no price: the pool's request for quotes sets it, and its setup ends at ready.
    ...(relay.private_pool ? [] : [{ key: 'prices', title: 'Price your models', owner: 'agent' as const, done: priced, doneText: 'In force', todoText: 'Your agent sets a price for each model. It takes effect at once, and customers can use the model.' }]),
    // Deploy is the agent's apply once Gray approved the VM, or the VM tab's button (docs/relay-stack-provisioner.md P5);
    // gray-assistant takes the VM's values from Gray by itself (P12), so nothing is published for the relay to copy.
    // A first Deploy that waits on a newer release (the pairing's can no longer start VMs) says whose turn it is: the
    // guardian's approval, Gray's proposal, or Deploy itself once the release is in effect on the contract.
    { key: 'deploy', title: 'Deploy your VM', owner: vm?.release === 'unproposed' || (!vm?.release && !hasVm && vm?.quota?.state === 'requested') ? 'gray' : 'agent', done: hasVm, doneText: 'Gray made your VM',
      failed: vm?.release === 'approve' ? DEPLOY_APPROVE_FIRST
        : deployFailed && vm?.release !== 'unproposed' && vm?.release !== 'ready' && !releaseAgain ? `${vm?.failure ?? 'Deploy did not go through.'} The VM tab says what to do.` : null,
      // Gray's turn is no failure of the relay's: the step waits, tagged Gray.
      todoText: vm?.release === 'unproposed' ? DEPLOY_WAITS_FOR_GRAY : vm?.release === 'ready' ? `${vm.approved ? 'Your guardian approved Gray’s new release.' : 'Gray’s new release is in effect on your contract.'} ${DEPLOY_NOW}`
        // Whose turn it is by Gray's decision on the VM: nobody asked yet, Gray is deciding (since when), or Deploy can start.
        : vm?.quota?.state === 'requested' ? `${vm.quota.requested_ms ? `Asked ${agoText(vm.quota.requested_ms, now)}.` : 'Asked.'} ${VM_DECISION_WAIT}`
        : vm?.quota?.state === 'approved' ? DEPLOY_APPROVED
        : vm?.quota?.state === 'refused' ? 'Gray did not approve a VM for this deployment. The VM tab says why; ask Gray before asking again.'
        : 'Your agent asks Gray for a VM, or you ask on the VM tab. Once Gray approves, the agent deploys it.' },
    { key: 'boot', title: relay.phase === 1 ? 'The VM starts your image' : 'Gray starts your VM', owner: 'gray', done: booted && !refused && !boot,
      failed: refused ? 'The VM refused its configuration.' : boot ? boot.title : vm?.state === 'failed' && hasVm ? vm.failure ?? 'The VM didn’t start.' : null,
      doneText: relay.last_pull_token_issue ? `Started ${fmtClock(relay.last_pull_token_issue.issued_ms)}` : 'Started',
      todoText: starting ?? (relay.phase === 1 ? 'Gray starts the VM. gray-assistant gives it access to download your image.' : 'Gray starts the VM. It waits, empty, until your image is delivered.') },
    // Phase 2: the first boot waits in the empty slot until the agent runs `deliver`, which restarts it with the image
    // (the setup API's `deliver` step, provider-setup/relay-stack.ts).
    // Its title names the image alone: the accounts it seals are listed by the next steps (Gray adopts what it reports).
    { key: 'deliver', title: 'Deliver your image', owner: 'agent', done: vm ? (vm.state === 'running' && !vm.awaitingDelivery) || (vm.state === 'restarting' && !!vm.delivered) : booted,
      doneText: vm?.state === 'restarting' ? 'Delivered. The VM is restarting with your image.' : 'Your image runs in the VM', command: vm?.awaitingDelivery ? kitRun('deliver') : undefined, commandLead: 'Your agent runs this in the kit directory:',
      todoText: vm?.awaitingDelivery ? 'The VM waits for its delivery.' : 'Your agent sends your image to the waiting VM, which restarts with it. The delivery also reports your accounts to Gray.' },
    // The agent points gray-assistant's account source at the relay's own software (GUIDE §4) and adopts what it finds; the
    // keys go from there to gray-assistant and are sealed to the VM, never typed.
    { key: 'accounts', title: 'Add your accounts', owner: 'agent', done: listed.length > 0, doneText: plural(listed.length, 'account'), todoText: 'Gray lists the accounts gray-assistant reports from your software, at the delivery or at a later report.' },
    { key: 'credentials', title: 'Keys reach the VM', owner: 'agent', done: holding > 0, doneText: `${n(holding)} of ${n(listed.length || holding)} sealed`,
      command: kitRun('accounts push'), commandLead: 'The command your agent runs:',
      todoText: 'gray-assistant reads each account’s key from your software and sends it to the VM encrypted. Only the VM can read it.' },
    ...(relay.private_pool ? [poolStep(relay.private_pool, fmtClock, lang)] : []),
    { key: 'served', title: 'First request served', owner: 'gray', done: served, doneText: 'An account completed a customer’s request', todoText: 'This turns green when an account completes a customer’s request. A failed request doesn’t count.' },
  ];
  const anyFailed = steps.some(step => step.failed);
  let current = anyFailed;
  return steps.map(({ done, failed, doneText, todoText, command, commandLead, ...step }) => {
    if (failed) return { ...step, state: 'failed' as const, detail: failed };
    if (done === null) return { ...step, state: 'unknown' as const, detail: todoText };
    // The address can be left at any moment: to do now beside the step the setup is at, taking nobody's turn.
    if (!done && step.key === 'contact') return { ...step, state: 'current' as const, detail: todoText };
    if (done) return { ...step, state: 'done' as const, detail: doneText };
    if (!current) { current = true; return { ...step, state: 'current' as const, detail: command && commandLead ? `${todoText} ${commandLead}` : todoText, ...(command ? { command } : {}) }; }
    return { ...step, state: 'upcoming' as const, detail: todoText };
  });
}

/**
 * The setup's steps before the relay exists, each with what it will need: the same steps and words as `onboarding`,
 * all to do, for a page that names the relay first.
 */
export function setupPreview(lang: Locale = 'en'): ChecklistItem[] {
  const pairing = { state: 'unpaired', code: null, key: null, refusal: null, blocked: null } as const;
  return onboarding({ relay: { image: null, registry: null, token_url: null, app_id: null, lane_origin: null, kms_ca_pubkey: null, endpoints: [], last_pull_token_issue: null, pairing },
    accounts: [], health: null, agent: null, served: false, priced: false, now: 0, lang })
    .map(step => ({
      ...step,
      state: 'upcoming' as const,
      detail: step.key === 'register'
        ? (lang === 'zh' ? '您的 Agent 会以您选择的名称向 Gray 注册此部署。' : 'Your agent registers the deployment with Gray under the name you choose.')
        : step.detail,
    }));
}

// ---------------------------------------------------------------------------
// A client identity an account still stores (retired 2026-11-18: never sent to the VM, console store.ts documentOf)

/** An identity with no header, beta or id: stored, it is none. */
export const isNoIdentity = (i: IdentityValue | null | undefined) => !!i && !Object.keys(i.headers).length && !i.betas.length && !i.generated.length;
/** What an account's details say it stores, read-only; the panel no longer sets either. */
/**
 * The client identity an account still stores (retired 2026-11-18, never applied), in a few words: its profile by the
 * name the relay gave it (as written), and its own; null when it stores none.
 */
export function storedIdentity(account: { identity?: IdentityValue | null; identity_profile?: string | null }, lang: Locale = 'en'): string | null {
  const own = !!account.identity && !isNoIdentity(account.identity);
  if (lang === 'zh') {
    if (account.identity_profile) return `${account.identity_profile} 配置档案${own ? '及自定义配置' : ''}`;
    return own ? '自定义配置' : null;
  }
  if (account.identity_profile) return `${account.identity_profile} profile${own ? ' and its own' : ''}`;
  return own ? 'Its own' : null;
}

/**
 * An account that signs in: every ChatGPT Codex account, and an Anthropic one without an API key. The vendor states
 * its usage windows on each answer, a call or a test (egress README "Windows (S36)": Anthropic's `unified` headers,
 * Codex's `x-codex-*`), so the panel has none to show before the first.
 */
export const signsIn = (account: { vendor: StackVendor; credential_type?: CredentialType | null }) =>
  account.vendor === 'chatgpt_codex' || (account.vendor === 'anthropic' && account.credential_type !== 'api_key');
