// What this page tells Gray when it breaks or is slow (workers/console/src/telemetry/web-health-contract.ts). Closed words
// and figures alone: no error's message or stack, no address, nothing of the account. It sends only while the console says
// it takes reports, never with Global Privacy Control on, at most MAX_REPORTS a page load, and is silent when it fails.
import type { WebHealthBrowser, WebHealthKind, WebHealthReport, WebHealthRoute, WebHealthSystem, WebHealthVital } from '../../../workers/console/src/telemetry/web-health-contract.ts';

const PATH = '/api/v1/telemetry/web-health';
export const MAX_REPORTS = 5;
const VITAL_MAX = 60_000;

/** Every route word but the ones a rule below gives; a missing or an unknown one fails the type check. */
const SECTIONS: Record<Exclude<WebHealthRoute, 'home' | 'legal' | 'learn' | 'other'>, true> = {
  login: true, auth: true, docs: true, blog: true, studio: true, ops: true, cashout: true,
  'app/models': true, 'app/compare': true, 'app/playground': true, 'app/activity': true, 'app/credits': true, 'app/pools': true, 'app/connect': true,
  'app/tokens': true, 'app/team': true, 'app/settings': true, 'app/incidents': true,
  'provider/setup': true, 'provider/overview': true, 'provider/stack': true, 'provider/endpoints': true, 'provider/offers': true,
  'provider/traffic': true, 'provider/pools': true, 'provider/evaluations': true,
};

/** The section `pathname` is in. Its other parts (a model, a request, an invitation) are never read into the answer. */
export function routeOf(pathname: string): WebHealthRoute {
  const parts = pathname.split('/').filter(Boolean);
  // The language in front of a page of the site, as in /zh/docs.
  if (parts[0] === 'zh') parts.shift();
  const [first = '', second = ''] = parts;
  if (first === '' || first === 'home') return 'home';
  if (first === 'terms' || first === 'privacy' || first === 'dpa') return 'legal';
  if (first === 'learn' || first === 'vs') return 'learn';
  for (const section of [first, `${first}/${second}`]) if (Object.hasOwn(SECTIONS, section)) return section as WebHealthRoute;
  return 'other';
}

export function browserOf(agent: string): WebHealthBrowser {
  if (/\bEdg(e|A|iOS)?\//.test(agent)) return 'edge';
  if (/\b(Firefox|FxiOS)\//.test(agent)) return 'firefox';
  if (/\b(OPR|SamsungBrowser)\//.test(agent)) return 'other';
  if (/\b(Chrome|CriOS|Chromium)\//.test(agent)) return 'chrome';
  return /\bVersion\/[\d.]+.*\bSafari\//.test(agent) ? 'safari' : 'other';
}
export function systemOf(agent: string): WebHealthSystem {
  if (/\b(iPhone|iPad|iPod)\b/.test(agent)) return 'ios';
  if (/\bAndroid\b/.test(agent)) return 'android';
  if (/\bMac OS X\b/.test(agent)) return 'macos';
  if (/\bWindows NT\b/.test(agent)) return 'windows';
  return /\bLinux\b/.test(agent) ? 'linux' : 'other';
}
/** The hash Vite puts in the entry script's name, '' when there is none (the dev server). */
export const buildOf = (entry: string): string => /-([A-Za-z0-9_-]{8})\.js(?:[?#]|$)/.exec(entry)?.[1] ?? '';

/** Words of a browser's own noise: a benign resize notice, and a script of another origin, an extension's among them. */
const NOISE = /^(ResizeObserver loop|Script error\.?$)/;

export interface WebHealthPage {
  readonly target: Pick<EventTarget, 'addEventListener'>;
  readonly origin: string;
  readonly pathname: () => string;
  /** The query the page opened with, read for a failed sign-in's code alone. */
  readonly search: string;
  readonly agent: string;
  /** `navigator.globalPrivacyControl`. */
  readonly privacyControl: boolean;
  readonly entry: string;
  readonly hidden: () => boolean;
  /** Whether the console takes reports (`web_health_intake` of /config). Asked once. */
  readonly taken: () => Promise<boolean>;
  readonly send: (path: string, body: string) => void;
  readonly observe: (type: string, seen: (entry: PerformanceEntry) => void) => void;
  readonly ttfb: () => number | undefined;
}

type Report = (kind: Exclude<WebHealthKind, 'web_vitals'>) => void;
let current: Report = () => undefined;
/** Counts a failure of `kind` on the page now open. Does nothing until `installWebHealth` ran. */
export const reportWebHealth: Report = kind => current(kind);

export function installWebHealth(page: WebHealthPage): void {
  current = () => undefined;
  if (page.privacyControl) return;
  const base = { build: buildOf(page.entry), browser: browserOf(page.agent), system: systemOf(page.agent) };
  const landing = routeOf(page.pathname()), seen = new Set<string>();
  let sent = 0, on: boolean | null = null, waiting: WebHealthReport[] = [];
  const post = (report: WebHealthReport) => {
    if (sent >= MAX_REPORTS) return;
    sent += 1;
    try { page.send(PATH, JSON.stringify(report)); } catch { /* A report that cannot go is dropped. */ }
  };
  const take = (report: WebHealthReport) => {
    if (on === true) post(report);
    else if (on === null && waiting.length < MAX_REPORTS) waiting.push(report);
  };
  void page.taken().catch(() => false).then(answer => {
    on = answer;
    if (on) waiting.forEach(post);
    waiting = [];
  });

  current = kind => {
    const route = routeOf(page.pathname());
    // One failure that repeats on a page is one report.
    if (seen.has(`${kind} ${route}`)) return;
    seen.add(`${kind} ${route}`);
    take({ kind, route, ...base });
  };
  page.target.addEventListener('error', event => {
    const { message, filename } = event as ErrorEvent;
    if (typeof message !== 'string' || NOISE.test(message) || (filename && !filename.startsWith(`${page.origin}/`))) return;
    current('unhandled_error');
  });
  page.target.addEventListener('unhandledrejection', event => {
    // A request the page itself gave up is no failure.
    if ((event as PromiseRejectionEvent).reason?.name !== 'AbortError') current('unhandled_rejection');
  });
  page.target.addEventListener('vite:preloadError', () => current('chunk_load_error'));

  // The page load's figures, sent once when the page is first hidden. INP is the slowest interaction, which it equals
  // until a page has fifty of them.
  const vitals: { [V in WebHealthVital]?: number } = {};
  const set = (name: WebHealthVital, value: number) => { if (Number.isFinite(value) && value >= 0) vitals[name] = Math.min(VITAL_MAX, Math.round(value)); };
  let shift = 0, windowSum = 0, windowStart = 0, windowLast = 0;
  page.observe('largest-contentful-paint', entry => set('lcp_ms', entry.startTime));
  page.observe('event', entry => { if ((entry as PerformanceEntry & { interactionId?: number }).interactionId) set('inp_ms', Math.max(vitals.inp_ms ?? 0, entry.duration)); });
  page.observe('layout-shift', entry => {
    const { value = 0, hadRecentInput } = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
    if (hadRecentInput) return;
    // The largest burst: shifts under a second apart, within five seconds.
    if (entry.startTime - windowLast >= 1000 || entry.startTime - windowStart >= 5000) { windowSum = 0; windowStart = entry.startTime; }
    windowLast = entry.startTime; windowSum += value; shift = Math.max(shift, windowSum);
    set('cls_x1000', shift * 1000);
  });
  // Where a failed sign-in at Google or GitHub lands. A cancelled one, or one refused for its account, is no failure.
  if (/^(\/zh)?\/auth\/error\/?$/.test(page.pathname())) {
    const code = new URLSearchParams(page.search).get('code');
    if (code === null || code === 'oauth_failed' || code === 'provider_unavailable') current('oauth_error');
  }

  let told = false;
  page.target.addEventListener('visibilitychange', () => {
    if (told || !page.hidden()) return;
    told = true;
    const ttfb = page.ttfb();
    if (ttfb !== undefined) set('ttfb_ms', ttfb);
    if (Object.keys(vitals).length > 0) take({ kind: 'web_vitals', route: landing, ...base, ...vitals });
  });
}

/** `installWebHealth` on the page that is open. `entry`: the entry script's own URL. `taken`: see WebHealthPage. */
export function watchWebHealth(entry: string, taken: WebHealthPage['taken']): void {
  installWebHealth({
    // visibilitychange is the document's and bubbles to the window.
    target: window, origin: window.location.origin, pathname: () => window.location.pathname, search: window.location.search, agent: navigator.userAgent, entry, taken,
    privacyControl: (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true,
    hidden: () => document.visibilityState === 'hidden',
    send: (path, body) => { navigator.sendBeacon(path, body); },
    observe: (type, seen) => {
      try {
        if (!PerformanceObserver.supportedEntryTypes.includes(type)) return;
        new PerformanceObserver(list => list.getEntries().forEach(seen)).observe({ type, buffered: true });
      } catch { /* A browser without it has no such figure. */ }
    },
    ttfb: () => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.responseStart,
  });
}
