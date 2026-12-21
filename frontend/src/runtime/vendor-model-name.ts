// The vendor's own name for a Gray model ID, as Gray suggests it, and the way back, and which catalog models a stack
// vendor can serve at all. One rule for the panel's model form (relay-stack.ts, RelayStackSetup.tsx) and the console's
// `GET /v1/setup/relay-models.json` (workers/console/src/provider-setup/relay-models.ts), which imports this file.
// Pure, so `node --test` loads it.

/**
 * The vendor's name suggested for a Gray model ID: the ID without its publisher, and Anthropic's with dashes for dots,
 * as its API spells versions (`anthropic/claude-opus-5.5` → `claude-opus-5-5`). Only a suggestion: the relay keeps the
 * name its accounts call.
 */
export function vendorModelName(vendor: string, id: string): string {
  const name = id.slice(id.indexOf('/') + 1);
  return vendor === 'anthropic' ? name.replaceAll('.', '-') : name;
}

/**
 * The way back: the vendor's name each of `ids` is suggested as for `vendor`, with every Gray model ID that gives it
 * (more than one when two IDs differ only where the rule makes them the same). Names and IDs in the order `ids` has.
 */
export function upstreamIndex(vendor: string, ids: readonly string[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const id of ids) {
    const name = vendorModelName(vendor, id);
    const known = index.get(name);
    if (known === undefined) index.set(name, [id]);
    else if (!known.includes(id)) known.push(id);
  }
  return index;
}

/**
 * Gray model IDs whose vendor has retired the model, with the UTC day it did, from the vendor's own table (Anthropic:
 * https://platform.claude.com/docs/en/about-claude/model-deprecations, read 2026-11-24; legacy Claude 4.x/5/5.1
 * generations retired on 2026-12-16). From that day the vendor answers every request for the model "not found", so the
 * panel's model form, `relay-models.json`, stack account model inheritance (`vendorModels`), and `lane_relay` public
 * listings stop offering the ID. Kept by hand until Gray reads each vendor's own model list.
 */
export const VENDOR_RETIRED: Readonly<Record<string, string>> = {
  'anthropic/claude-opus-4.1': '2026-08-05',
  'anthropic/claude-sonnet-4.5': '2026-11-30',
  'anthropic/claude-haiku-4.5': '2026-12-16',
  'anthropic/claude-opus-4.6': '2026-12-16',
  'anthropic/claude-opus-4.7': '2026-12-16',
  'anthropic/claude-opus-4.8': '2026-12-16',
  'anthropic/claude-opus-5': '2026-12-16',
  'anthropic/claude-sonnet-4.6': '2026-12-16',
  'anthropic/claude-sonnet-5': '2026-12-16',
  'anthropic/claude-fable-5': '2026-12-16',
  'anthropic/claude-fable-5.1': '2026-12-16',
};

/** Whether the vendor has retired the model a Gray model ID names, at `nowMs` (`VENDOR_RETIRED`). */
export function vendorRetired(id: string, nowMs: number = Date.now()): boolean {
  const day = VENDOR_RETIRED[id];
  return day !== undefined && nowMs >= Date.parse(`${day}T00:00:00Z`);
}

function stripVendorSnapshotDate(name: string): string {
  const m = /^(.*?)-(?:(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])|(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))$/.exec(name);
  if (!m || !m[1]) return name;
  const month = Number(m[3] ?? m[6]);
  const day = Number(m[4] ?? m[7]);
  return day <= MONTH_DAYS[month - 1]! ? m[1] : name;
}

/**
 * Whether `upstreamModel` on `vendor` maps to a model in `VENDOR_RETIRED` at `nowMs` (matching both canonical vendor
 * spellings like `claude-sonnet-4-6` and dated snapshots like `claude-sonnet-4-6-20260217`).
 */
export function vendorUpstreamRetired(vendor: string, upstreamModel: string, nowMs: number = Date.now()): boolean {
  const normalized = stripVendorSnapshotDate(upstreamModel.trim().toLowerCase());
  if (!normalized) return false;
  const prefix = `${vendor}/`;
  for (const [id, day] of Object.entries(VENDOR_RETIRED)) {
    if (!id.startsWith(prefix)) continue;
    if (nowMs < Date.parse(`${day}T00:00:00Z`)) continue;
    if (vendorModelName(vendor, id) === normalized) return true;
  }
  return false;
}

/** Whether a stack mapping (`vendor`, `requestedModel`, `upstreamModel`) targets a vendor-retired model at `nowMs`. */
export function stackMappingRetired(vendor: string | null, requestedModel: string, upstreamModel: string, nowMs: number = Date.now()): boolean {
  return vendorRetired(requestedModel, nowMs) || (vendor !== null && vendorUpstreamRetired(vendor, upstreamModel, nowMs));
}

/**
 * Whether a stack vendor can serve a catalog model at all: a relay stack speaks Anthropic Messages, OpenAI Chat
 * Completions and OpenAI Responses only (@gray/lane `LANE_PROTOCOLS`), which answer with text, so a model whose output
 * has no text (embeddings, transcription, an image-only model) is no stack vendor's. A model whose output the catalog
 * does not state is kept.
 */
export function stackServes(model: { readonly output_modalities?: readonly string[] | null }): boolean {
  const output = model.output_modalities;
  return output === undefined || output === null || output.length === 0 || output.includes('text');
}

const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isCalendarMmdd(text: string): boolean {
  if (!/^\d{4}$/.test(text)) return false;
  const month = Number(text.slice(0, 2)), day = Number(text.slice(2, 4));
  return month >= 1 && month <= 12 && day >= 1 && day <= MONTH_DAYS[month - 1]!;
}

/** UTC month and day (`MMDD`) of a Unix epoch timestamp in seconds (Howard Hinnant civil-from-days). */
function utcMmdd(epochSeconds: number): string {
  const z = Math.floor(epochSeconds / 86_400) + 719_468;
  const era = Math.floor((z >= 0 ? z : z - 146_096) / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  return `${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`;
}

/**
 * Snapshot date `MMDD` from a catalog model's `canonical_slug` (`...-YYYYMMDD`), falling back to its UTC `created`
 * date when `canonical_slug` is absent (for example in the trimmed `GET /api/v1/reference-catalog` response).
 */
function snapshotMmdd(model: { readonly canonical_slug?: string | null; readonly created?: number | null }): string | null {
  if (typeof model.canonical_slug === 'string') {
    const match = /-(\d{4})(\d{4})$/.exec(model.canonical_slug);
    if (match) {
      const year = Number(match[1]);
      if (year >= 2000 && year < 2100 && isCalendarMmdd(match[2]!)) return match[2]!;
    }
  }
  if (typeof model.created === 'number' && Number.isFinite(model.created) && model.created > 0) {
    return utcMmdd(model.created);
  }
  return null;
}

/**
 * Disambiguates base models that have `-MMDD` dated sibling snapshots (such as `deepseek/deepseek-v4.1-flash`
 * alongside `-1017` and `-1214`): when a base model's `name` omits its snapshot date, appends its `MMDD` before any
 * trailing variant suffix (` (batch)`, ` (TEE)`, …), matching entries that already carry it (like `DeepSeek V4 Pro 0423`).
 */
export function withSnapshotDates<T extends { readonly id: string; readonly name?: string | null; readonly canonical_slug?: string | null; readonly created?: number | null }>(
  models: readonly T[],
): T[] {
  const datedBases = new Set<string>();
  for (const model of models) {
    const colon = model.id.indexOf(':');
    const base = colon < 0 ? model.id : model.id.slice(0, colon);
    const match = /^(.*)-(\d{4})$/.exec(base);
    if (match && isCalendarMmdd(match[2]!)) datedBases.add(match[1]!);
  }
  if (!datedBases.size) return [...models];
  return models.map(model => {
    if (typeof model.name !== 'string' || !model.name) return model;
    const colon = model.id.indexOf(':');
    const base = colon < 0 ? model.id : model.id.slice(0, colon);
    if (!datedBases.has(base)) return model;
    const core = model.name.replace(/\s*\([^)]*\)\s*$/, '');
    const existing = /(?:^|\s)(\d{4})$/.exec(core);
    if (existing && isCalendarMmdd(existing[1]!)) return model;
    const mmdd = snapshotMmdd(model);
    if (!mmdd) return model;
    const suffix = model.name.slice(core.length);
    return { ...model, name: `${core} ${mmdd}${suffix}` };
  });
}
