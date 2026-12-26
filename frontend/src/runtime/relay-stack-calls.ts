// A relay's calls of the last hour and day, completed and failed by why (the health read's `calls`,
// workers/console/src/lane-stack/failures.ts): its container's own failures before any vendor call included, which no
// account's state shows. The words a relay reads for each reason, and the summary the Overview's panel shows.
// `node --test` loads this file directly.
import type { Locale } from './locale.ts';

export const CALL_REASONS = ['container', 'vendor', 'connection_reset', 'proxy', 'not_dialed', 'other'] as const;
export type CallReason = typeof CALL_REASONS[number];
/**
 * `declined`: the requests the relay's software declined before any vendor call, neither completed nor failed (absent
 * from a console before it). `reasons` has no `connection_reset` or `proxy` from a console before each (those calls are
 * then under `vendor`), and a console after this panel may send a reason it has no words for: each is read by its own key, so a
 * missing one counts 0 and an unknown one is left out of the breakdown.
 */
export type CallCounts = { ok: number; failed: number; declined?: number; reasons: Partial<Record<CallReason, number>> };
/** `accounts`: those with a failure in the last day, `''` the calls the container failed before any account. */
export type StackCalls = { hour: CallCounts; day: CallCounts; accounts: { account_id: string; hour: CallCounts; day: CallCounts }[] };
export type CallSpan = 'hour' | 'day';

/** Each reason as a breakdown row's label and the sentence under it, written for the relay. */
export const CALL_REASON_WORDS: Readonly<Record<CallReason, { label: string; detail: string }>> = {
  container: { label: 'Your software', detail: 'Your software answered an error or closed the call before the vendor answered. It also does so when it has no account to send a call to: look at the vendor’s failures and at Needs attention first.' },
  vendor: { label: 'The vendor', detail: 'The vendor or the network failed the call: an error, a limit, a rejected credential or no connection.' },
  connection_reset: { label: 'Connection reset', detail: 'The connection to the vendor was reset.' },
  proxy: { label: 'Account’s proxy', detail: 'The account’s proxy failed before the call reached the vendor.' },
  not_dialed: { label: 'Refused before the vendor', detail: 'Gray runtime refused the call before it reached the vendor: the account was cooling, or its credential isn’t one Gray knows.' },
  other: { label: 'Ended by Gray', detail: 'Gray ended the call, or the answer was over Gray runtime’s limit.' },
};

const CALL_REASON_WORDS_ZH: Readonly<Record<CallReason, { label: string; detail: string }>> = {
  container: { label: '您的软件', detail: '您的软件在供应商响应前返回了错误或关闭了调用；当软件没有可用账户可发送调用时也会如此。请先查看供应商失败情况和“需要处理”。' },
  vendor: { label: '供应商', detail: '供应商或网络导致调用失败：例如返回错误、触发限额、凭据被拒或无法连接。' },
  connection_reset: { label: '连接重置', detail: '到供应商的连接被重置。' },
  proxy: { label: '账户代理', detail: '账户的代理出现故障，调用未能到达供应商。' },
  not_dialed: { label: '发送至供应商前被拒', detail: 'Gray 运行时在调用到达供应商前拒绝了该调用：账户正在冷却中，或 Gray 尚未识别其凭据。' },
  other: { label: '由 Gray 终止', detail: 'Gray 终止了该调用，或响应超过了 Gray 运行时限制。' },
};

export const callReasonWords = (reason: CallReason, lang: Locale = 'en') => (lang === 'zh' ? CALL_REASON_WORDS_ZH : CALL_REASON_WORDS)[reason];

/**
 * A request the relay's software declined before any vendor call (503 `relay_declined`, the relay integration standard's
 * rule 1): no failure of any reason. The panels show how many beside the calls, its definition behind the term.
 */
export const DECLINED_WORDS = {
  term: 'declined by your software',
  definition: 'Requests your software answered 503 relay_declined before any vendor call. Gray counts them against nothing and sends each to another relay.',
} as const;
const DECLINED_WORDS_ZH = {
  term: '被您的软件拒接',
  definition: '您的软件在发起任何供应商调用前即返回 503 relay_declined 的请求。Gray 不将其计入任何失败统计，并会自动将此类请求转发给其他 Relay 节点。',
} as const;
export const declinedWords = (lang: Locale = 'en') => (lang === 'zh' ? DECLINED_WORDS_ZH : DECLINED_WORDS);
export const declinedOf = (c: Pick<CallCounts, 'declined'>) => c.declined ?? 0;

/** The account of the calls the container failed before any account was chosen. */
export const NO_ACCOUNT_LABEL = 'Before any account';
export const accountLabel = (id: string, lang: Locale = 'en') => id || (lang === 'zh' ? '尚未分配账户' : NO_ACCOUNT_LABEL);

/** A reason's count in a span, 0 when the console sent none for it. */
export const reasonCount = (c: CallCounts, r: CallReason) => c.reasons[r] ?? 0;

/** The accounts whose proxy failed calls in a span, named under that reason's row: the most calls first; '' when there is none. */
export function proxyAccountsText(accounts: StackCalls['accounts'] | undefined, span: CallSpan, lang: Locale = 'en'): string {
  const failed = (accounts ?? []).map(a => ({ id: a.account_id, calls: a[span].reasons?.proxy ?? 0 })).filter(a => a.calls > 0)
    .sort((a, b) => b.calls - a.calls || (a.id < b.id ? -1 : 1));
  if (failed.length === 0) return '';
  const named = failed.slice(0, PROXY_ACCOUNTS_NAMED).map(a => lang === 'zh' ? `${a.id}（${n(a.calls)} 次）` : `${a.id} (${n(a.calls)})`).join(lang === 'zh' ? '、' : ', ');
  const rest = failed.length - PROXY_ACCOUNTS_NAMED;
  if (lang === 'zh') return `涉及账户：${named}${rest > 0 ? `，另有 ${rest} 个` : ''}。请检查代理，或为账户更换代理。`;
  return `${failed.length === 1 ? 'Account' : 'Accounts'}: ${named}${rest > 0 ? ` and ${rest} more` : ''}. Check the proxy, or move the account to another.`;
}
const PROXY_ACCOUNTS_NAMED = 5;

export const SPAN_WORDS: Readonly<Record<CallSpan, string>> = { hour: 'in the last hour', day: 'in the last 24 hours' };
const SPAN_WORDS_ZH: Readonly<Record<CallSpan, string>> = { hour: '最近 1 小时', day: '最近 24 小时' };
export const spanWords = (span: CallSpan, lang: Locale = 'en') => (lang === 'zh' ? SPAN_WORDS_ZH : SPAN_WORDS)[span];

/** How the span went: no call, every call completed, some failed, at least half failed, or every one failed. */
export type CallsLevel = 'none' | 'ok' | 'some' | 'most' | 'all';
export function callsLevel(c: CallCounts): CallsLevel {
  const total = c.ok + c.failed;
  if (total === 0) return 'none';
  if (c.failed === 0) return 'ok';
  if (c.ok === 0) return 'all';
  return c.failed * 2 >= total ? 'most' : 'some';
}

const n = (value: number) => value.toLocaleString('en-US');

/** The span in one sentence: "No call in the last hour.", "All 120 calls completed …", "40 of 120 calls failed …". */
export function callsSummary(c: CallCounts, span: CallSpan, lang: Locale = 'en'): string {
  const total = c.ok + c.failed, when = SPAN_WORDS[span];
  if (lang === 'zh') {
    const whenZh = SPAN_WORDS_ZH[span];
    switch (callsLevel(c)) {
      case 'none': return `${whenZh}无调用记录。`;
      case 'ok': return total === 1 ? `${whenZh}仅有的 1 次调用已成功完成。` : `${whenZh}全部 ${n(total)} 次调用均已完成。`;
      case 'all': return total === 1 ? `${whenZh}仅有的 1 次调用失败。` : `${whenZh}全部 ${n(total)} 次调用均失败。`;
      default: return `${whenZh}共 ${n(total)} 次调用，其中 ${n(c.failed)} 次失败。`;
    }
  }
  switch (callsLevel(c)) {
    case 'none': return `No call ${when}.`;
    case 'ok': return total === 1 ? `The one call ${when} completed.` : `All ${n(total)} calls ${when} completed.`;
    case 'all': return total === 1 ? `The one call ${when} failed.` : `All ${n(total)} calls ${when} failed.`;
    default: return `${n(c.failed)} of ${n(total)} calls ${when} failed.`;
  }
}

/**
 * The reason that has more than half of the failures, null when none does (one of each is no "mostly": staging
 * rehearsal of 2026-11-14, where a vendor's 401 and the call the software then failed for want of an account read
 * "Mostly: your software").
 */
export function mainReason(c: CallCounts): CallReason | null {
  const top = topReason(c);
  return top !== null && reasonCount(c, top) * 2 > c.failed ? top : null;
}
/** What a failing span says after its count: the main reason's sentence, or that no one reason has most of them. */
export function failingWhy(c: CallCounts, lang: Locale = 'en'): string {
  const main = mainReason(c);
  if (lang === 'zh') {
    if (main === null) return '没有单一原因占多数：各项原因及次数见下方明细。';
    return `${reasonCount(c, main) === c.failed ? '' : '主要原因：'}${CALL_REASON_WORDS_ZH[main].detail}${main === 'container' ? ' 软件日志保留在机密 VM 内：下方的“失败请求”会显示它在每次请求上的具体行为。' : ''}`;
  }
  if (main === null) return 'No single cause has most of them: each is below, with its count.';
  return `${reasonCount(c, main) === c.failed ? '' : 'Mostly: '}${CALL_REASON_WORDS[main].detail}${main === 'container' ? ' Its logs stay inside the confidential VM: Failed requests below shows what it did on each one.' : ''}`;
}
/** The reason with the most failures, null without one. */
export function topReason(c: CallCounts): CallReason | null {
  let top: CallReason | null = null;
  for (const r of CALL_REASONS) if (reasonCount(c, r) > 0 && (top === null || reasonCount(c, r) > reasonCount(c, top))) top = r;
  return top;
}

/**
 * An account that holds the connection reset warning, as the console's health read names it (`connection_resets`;
 * workers/console/src/lane-stack/failures.ts `connectionResets`): the panel shows it as the console worked it out and
 * never applies the thresholds itself. Absent from a console before it.
 */
export type ConnectionReset = { account_id: string; proxy_ids: string[]; resets: number; calls: number; since_ms: number };

const listText = (items: readonly string[], lang: Locale = 'en') => items.length <= 1 ? items.join('') : lang === 'zh' ? items.join('、') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/**
 * One account's connection resets in a sentence: which account, through which proxies (none named for a direct
 * account), how many of its calls, and `period`, the hour they are of (`lastHourSince`). The console's alert message
 * writes the same with its own period (failure-reasons.ts `connectionResetText`; relay-stack-calls.test.mjs holds them
 * equal).
 */
export function connectionResetText(r: Pick<ConnectionReset, 'account_id' | 'proxy_ids' | 'resets' | 'calls'>, period: string, lang: Locale = 'en'): string {
  const proxies = r.proxy_ids ?? [];
  if (lang === 'zh') {
    const through = proxies.length === 0 ? '' : `（经由代理 ${listText(proxies, 'zh')}）`;
    return `账户 ${r.account_id}${through}发生连接重置：${period} ${n(r.calls)} 次调用中有 ${n(r.resets)} 次重置`;
  }
  const through = proxies.length === 0 ? '' : ` through ${proxies.length === 1 ? 'proxy' : 'proxies'} ${listText(proxies)}`;
  return `Connection resets on account ${r.account_id}${through}: ${n(r.resets)} of ${n(r.calls)} calls ${period}`;
}
/** The proxies a fold names at most; the rest are counted, as the accounts are. */
const FOLD_PROXIES_SHOWN = 3;
/**
 * Several accounts' connection resets in one sentence (Needs attention folds them): how many accounts, through which
 * proxies (`direct` for those with none; three named, the rest counted), their resets of their calls, and `period`,
 * the hour they are of (`lastHourSince` with the earliest start). The same neutral words as `connectionResetText`.
 */
export function connectionResetsFoldText(list: readonly Pick<ConnectionReset, 'proxy_ids' | 'resets' | 'calls'>[], period: string, lang: Locale = 'en'): string {
  const proxies = [...new Set(list.flatMap(r => r.proxy_ids ?? []))].sort();
  const direct = list.some(r => (r.proxy_ids ?? []).length === 0);
  const resets = list.reduce((sum, r) => sum + r.resets, 0), calls = list.reduce((sum, r) => sum + r.calls, 0);
  if (lang === 'zh') {
    const named = proxies.length > FOLD_PROXIES_SHOWN ? [...proxies.slice(0, FOLD_PROXIES_SHOWN), `另外 ${n(proxies.length - FOLD_PROXIES_SHOWN)} 个`] : proxies;
    const through = proxies.length === 0 ? '（均为直连）' : `（经由代理 ${listText(direct ? [...named, '直连'] : named, 'zh')}）`;
    return `${n(list.length)} 个账户发生连接重置${through}：${period} ${n(calls)} 次调用中有 ${n(resets)} 次重置`;
  }
  const named = proxies.length > FOLD_PROXIES_SHOWN ? [...proxies.slice(0, FOLD_PROXIES_SHOWN), `${n(proxies.length - FOLD_PROXIES_SHOWN)} more`] : proxies;
  const through = proxies.length === 0 ? ', all direct' : ` through ${proxies.length === 1 ? 'proxy' : 'proxies'} ${listText(direct ? [...named, 'direct'] : named)}`;
  return `Connection resets on ${n(list.length)} accounts${through}: ${n(resets)} of ${n(calls)} calls ${period}`;
}
/** The panel's period: the current counts, of the last hour, and when the warning started (`since`, in the reader's words). */
export const lastHourSince = (since: string, lang: Locale = 'en') => (lang === 'zh' ? `最近 1 小时（自 ${since} 起）` : `in the last hour, since ${since}`);
export const lastHourBefore = (at: string, lang: Locale = 'en') => (lang === 'zh' ? `截至 ${at} 前 1 小时内` : `in the hour before ${at}`);

/** The Accounts row's badge: the same counts, short. */
export const connectionResetBadge = (r: Pick<ConnectionReset, 'resets' | 'calls'>, lang: Locale = 'en') =>
  lang === 'zh' ? `连接重置：${n(r.resets)} / ${n(r.calls)} 次调用` : `Connection resets: ${n(r.resets)} of ${n(r.calls)} calls`;

/** The health read's accounts with the warning by id; none from a console before it. */
export function connectionResetsById(list: readonly ConnectionReset[] | null | undefined): ReadonlyMap<string, ConnectionReset> {
  return new Map((Array.isArray(list) ? list : []).map(r => [r.account_id, r]));
}

export type AccountFailureRate = {
  accountId: string;
  failed: number;
  ok: number;
  total: number;
  /** Actual failure rate in [0, 1]: failed / (failed + ok), never share-of-failures. */
  rate: number;
};

/**
 * Accounts with at least one failure in `span`, sorted by failure rate descending (tie-broken by failed count, then id).
 */
export function accountFailureRates(
  accounts: StackCalls['accounts'] | undefined,
  span: CallSpan,
): AccountFailureRate[] {
  return (accounts ?? [])
    .filter(a => a[span].failed > 0)
    .map(a => {
      const { ok, failed } = a[span];
      const total = ok + failed;
      return { accountId: a.account_id, failed, ok, total, rate: total > 0 ? failed / total : 1 };
    })
    .sort((a, b) => b.rate - a.rate || b.failed - a.failed || a.accountId.localeCompare(b.accountId));
}
