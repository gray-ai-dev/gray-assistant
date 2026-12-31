import type { Locale } from './locale.ts';

export type Modality = 'text' | 'embeddings' | 'image' | 'audio' | 'video';
export type BillingUnit = 'images' | 'videos' | 'seconds' | 'characters' | 'requests';
export type ServiceTierName = 'fast' | 'priority';
export type BillingServiceTier = ServiceTierName | 'turbo';
export type HostedToolName = 'web_search' | 'google_search' | 'code_execution' | 'file_search';
export const HOSTED_TOOL_ORDER: readonly HostedToolName[] = ['web_search', 'google_search', 'code_execution', 'file_search'];
export const HOSTED_TOOL_LABELS: Record<HostedToolName, string> = {
  web_search: 'Web search',
  google_search: 'Google Search',
  code_execution: 'Code execution',
  file_search: 'File search',
};
const HOSTED_TOOL_LABELS_ZH: Record<HostedToolName, string> = {
  web_search: '网页搜索',
  google_search: 'Google 搜索',
  code_execution: '代码执行',
  file_search: '文件搜索',
};
export const hostedToolLabel = (tool: HostedToolName, lang: Locale = 'en') =>
  lang === 'zh' ? HOSTED_TOOL_LABELS_ZH[tool] : HOSTED_TOOL_LABELS[tool];
export const SERVICE_TIER_LABELS: Record<ServiceTierName, string> = {
  fast: 'Fast',
  priority: 'Priority',
};
const BILLING_SERVICE_TIER_LABELS: Record<BillingServiceTier, string> = {
  ...SERVICE_TIER_LABELS,
  turbo: 'Turbo',
};
const BILLING_SERVICE_TIER_LABELS_ZH: Record<BillingServiceTier, string> = {
  fast: '快速',
  priority: '优先',
  turbo: 'Turbo',
};
export const serviceTierLabel = (tier: BillingServiceTier, lang: Locale = 'en') =>
  lang === 'zh' ? BILLING_SERVICE_TIER_LABELS_ZH[tier] : BILLING_SERVICE_TIER_LABELS[tier];
export type OfferLongContext = {
  threshold_input_tokens: number;
  input_microusd_per_million: number;
  output_microusd_per_million: number;
  cache_read_microusd_per_million?: number | null;
  cache_write_microusd_per_million?: number | null;
  cache_write_1h_microusd_per_million?: number | null;
};
export type OfferServiceTier = {
  input_microusd_per_million: number;
  output_microusd_per_million: number;
  cache_read_microusd_per_million?: number | null;
  cache_write_microusd_per_million?: number | null;
  cache_write_1h_microusd_per_million?: number | null;
  long_context?: OfferLongContext | null;
};
export type OfferServiceTiers = {
  fast?: OfferServiceTier | null;
  priority?: OfferServiceTier | null;
};
export type OfferToolPrices = Partial<Record<HostedToolName, number | null>>;
export type VideoPricingVersion = '2.5';
export const VIDEO_PRICING_VERSIONS: readonly VideoPricingVersion[] = ['2.5'];
export type InputMediaPriceKind = 'input_images' | 'input_video_seconds' | 'input_audio_seconds';
export const INPUT_MEDIA_PRICE_ORDER: readonly InputMediaPriceKind[] = ['input_images', 'input_video_seconds', 'input_audio_seconds'];
export const INPUT_MEDIA_PRICE_LABELS: Record<InputMediaPriceKind, string> = {
  input_images: 'Reference images',
  input_video_seconds: 'Reference video',
  input_audio_seconds: 'Reference audio',
};
const INPUT_MEDIA_PRICE_LABELS_ZH: Record<InputMediaPriceKind, string> = {
  input_images: '参考图片',
  input_video_seconds: '参考视频',
  input_audio_seconds: '参考音频',
};
export const inputMediaPriceLabel = (kind: InputMediaPriceKind, lang: Locale = 'en') =>
  lang === 'zh' ? INPUT_MEDIA_PRICE_LABELS_ZH[kind] : INPUT_MEDIA_PRICE_LABELS[kind];
export type OfferInputUnitPrices = Partial<Record<InputMediaPriceKind, number | null>>;
export type InputUnitPricesDraft = Record<InputMediaPriceKind, string>;
/** Micro-USD per second of reference video, by the resolution of the video made. */
export type OfferInputVideoSecondPrices = Partial<Record<string, number | null>>;
/** The most images of a request that can be free: a request carries at most nine. */
export const MAX_INPUT_IMAGES_FREE = 9;
/**
 * Image, audio and unit prices in micro-USD per million tokens or units. An unset image or audio rate is the text
 * input or output rate. A route with a unit price bills units alone: the tokens its API reports are recorded but not
 * charged. A unit-billed route without a unit price is billed by the tokens its API reports, at its token rates (the
 * gateway rejects a response from such a route that reports units).
 */
export type MediaRates = { image_input_microusd_per_million?: number | null; audio_input_microusd_per_million?: number | null; image_output_microusd_per_million?: number | null; audio_output_microusd_per_million?: number | null; unit_microusd_per_million?: number | null };
export type RateKey = Exclude<keyof MediaRates, 'unit_microusd_per_million'>;
/** Offer terms: the modality rates plus unit prices by selector ("*" is the default) and optional Video Protocol v2.5 terms. */
export type OfferMedia = Partial<Record<RateKey, number>> & {
  unit_prices?: Record<string, number>;
  input_unit_prices?: OfferInputUnitPrices | null;
  pricing_version?: VideoPricingVersion | null;
  input_video_second_prices?: OfferInputVideoSecondPrices | null;
  input_images_free?: number | null;
};
export type MediaUsage = { image_input_tokens?: number; audio_input_tokens?: number; image_output_tokens?: number; audio_output_tokens?: number; units?: number; unit?: string | null };

const protocols: Record<string, { label: string; modality: Modality; unit?: BillingUnit }> = {
  open_ai_chat: { label: 'Chat Completions', modality: 'text' },
  open_ai_responses: { label: 'Responses', modality: 'text' },
  anthropic_messages: { label: 'Messages', modality: 'text' },
  gemini: { label: 'Gemini', modality: 'text' },
  system_one: { label: 'System One', modality: 'text' },
  open_ai_embeddings: { label: 'Embeddings', modality: 'embeddings' },
  rerank: { label: 'Rerank', modality: 'embeddings', unit: 'requests' },
  open_ai_image_generations: { label: 'Image generations', modality: 'image', unit: 'images' },
  open_ai_image_edits: { label: 'Image edits', modality: 'image', unit: 'images' },
  open_ai_speech: { label: 'Speech', modality: 'audio', unit: 'characters' },
  open_ai_transcriptions: { label: 'Transcriptions', modality: 'audio', unit: 'seconds' },
  open_ai_translations: { label: 'Translations', modality: 'audio', unit: 'seconds' },
  open_ai_videos: { label: 'Videos', modality: 'video', unit: 'seconds' },
};
export const protocolLabel = (protocol: string) => protocols[protocol]?.label || protocol;
/**
 * A usage record's model and API as the request log shows them. A prepaid VM's charge (console vm-billing.ts: model
 * `vm:<instance type>`, protocol `vm_hosting`) reads as the VM's type, as the VM page's Size shows it, and "VM hosting".
 * A private pool term's commitment charge (protocol `pool_commitment`, model the pool) reads as the pool and "Pool
 * commitment". Neither has a model page to link to (`vm`).
 */
export function usageNames(model: string | null | undefined, protocol: string | null | undefined): { model: string | null; api: string | null; vm: boolean } {
  if (protocol === 'vm_hosting') return { model: model?.startsWith('vm:') ? model.slice(3) : model ?? null, api: 'VM hosting', vm: true };
  if (protocol === 'pool_commitment') return { model: model ?? null, api: 'Pool commitment', vm: true };
  return { model: model ?? null, api: protocol ? protocolLabel(protocol) : null, vm: false };
}
export const protocolModality = (protocol: string): Modality | null => protocols[protocol]?.modality ?? null;
export const protocolUnit = (protocol: string): BillingUnit | null => protocols[protocol]?.unit ?? null;
/** APIs that settle only in units: speech, translations and videos report no tokens a route could bill. */
const unitOnly = ['open_ai_speech', 'open_ai_translations', 'open_ai_videos'];
/** Whether an offer must set a default ("*") unit price: an API that settles only in units. */
export const requiresUnitPrice = (protocol: string) => unitOnly.includes(protocol);
/** Catalog types a protocol's modality answers. Vision is no modality: the catalog decides it (catalog.ts `matchesType`). */
const modalityTypes: readonly string[] = ['Text', 'Image', 'Audio', 'Video', 'Embeddings'];
/** Whether any of a model's protocols has the type's modality; 'All' and types that are no modality match everything. */
export const matchesModality = (modelProtocols: string[], type: string) => !modalityTypes.includes(type) || modelProtocols.some(protocol => protocolModality(protocol) === type.toLowerCase());

export const rateFields: { key: RateKey; label: string; modality: 'image' | 'audio'; text: 'input' | 'output' }[] = [
  { key: 'image_input_microusd_per_million', label: 'Image input', modality: 'image', text: 'input' },
  { key: 'audio_input_microusd_per_million', label: 'Audio input', modality: 'audio', text: 'input' },
  { key: 'image_output_microusd_per_million', label: 'Image output', modality: 'image', text: 'output' },
  { key: 'audio_output_microusd_per_million', label: 'Audio output', modality: 'audio', text: 'output' },
];
/** Modality token rates a protocol can bill: all four for text APIs, its own modality for image and audio APIs, none otherwise. */
export function rateFieldsFor(protocol: string) {
  const modality = protocolModality(protocol);
  return modality === 'text' ? rateFields : rateFields.filter(field => field.modality === modality);
}

/** Singular and plural names. A rerank unit ("requests" in usage) is one search unit: up to 100 documents or chunks. */
const units: Record<BillingUnit, [one: string, many: string]> = { images: ['image', 'images'], videos: ['video', 'videos'], seconds: ['second', 'seconds'], characters: ['character', 'characters'], requests: ['search unit', 'search units'] };
const unitsZh: Record<BillingUnit, string> = { images: '张图片', videos: '个视频', seconds: '秒', characters: '个字符', requests: '次检索单位' };
export const isBillingUnit = (value: unknown): value is BillingUnit => typeof value === 'string' && Object.hasOwn(units, value);
export const unitName = (unit: BillingUnit, count = 1, lang: Locale = 'en') => lang === 'zh' ? unitsZh[unit] : units[unit][count === 1 ? 0 : 1];
/** Characters are priced per million, like tokens; every other unit is priced per unit. */
const perMillion = (unit: BillingUnit) => unit === 'characters';
const unitDigits = (unit: BillingUnit) => perMillion(unit) ? 6 : 12;
/** What one price buys: "1M characters", "search unit (up to 100 documents or chunks)", else the unit itself. */
export const unitBasis = (unit: BillingUnit, lang: Locale = 'en') =>
  lang === 'zh'
    ? perMillion(unit) ? '100 万字符' : unit === 'requests' ? '次检索单位（最多 100 篇文档或分块）' : unitsZh[unit]
    : perMillion(unit) ? '1M characters' : unit === 'requests' ? 'search unit (up to 100 documents or chunks)' : units[unit][0];

/** Highest token price, including image and audio token rates: $1,000,000 per million tokens (the gateway's MAX_PRICE_MICROUSD_PER_MILLION). */
export const MAX_MICROUSD_PER_MILLION = 1_000_000_000_000;
/** Highest per-call hosted tool price: $100 per call (the gateway's MAX_TOOL_PRICE_MICROUSD). */
export const MAX_TOOL_PRICE_MICROUSD = 100_000_000;
/** Highest composite input-media surcharge: $100 per image or input second (@gray/snapshot MAX_INPUT_MEDIA_PRICE_MICROUSD). */
export const MAX_INPUT_MEDIA_PRICE_MICROUSD = 100_000_000;
/** Highest unit price: $100 per image, second or request, or $100,000,000 per 1M characters (the gateway's MAX_UNIT_PRICE_MICROUSD_PER_MILLION). */
export const MAX_UNIT_MICROUSD_PER_MILLION = 100_000_000_000_000;
/** Exact integer for a nonnegative decimal string scaled by 10^digits (string and BigInt math, so no float drift). */
function parseScaled(value: string, digits: number, max: number, cap: string) {
  const text = value.trim();
  if (!new RegExp(`^\\d+(?:\\.\\d{1,${digits}})?$`).test(text)) throw new Error(`Enter USD prices with up to ${digits === 6 ? 'six' : digits} decimal places.`);
  const [whole, fraction = ''] = text.split('.');
  const amount = BigInt(whole) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, '0'));
  if (amount > BigInt(max)) throw new Error(`A price cannot exceed ${cap}.`);
  return Number(amount);
}
/** Exact decimal string for an integer scaled by 10^digits, without trailing zeros. */
function scaledText(value: number, digits: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Price must be a nonnegative integer.');
  const text = String(value).padStart(digits + 1, '0'), fraction = text.slice(-digits).replace(/0+$/, '');
  return fraction ? `${text.slice(0, -digits)}.${fraction}` : text.slice(0, -digits);
}
function usd(decimal: string) {
  const [whole, fraction = ''] = decimal.split('.');
  return `$${new Intl.NumberFormat('en-US').format(BigInt(whole))}.${fraction.padEnd(2, '0')}`;
}

/** USD per million tokens → micro-USD per million tokens. */
export const parseTokenPrice = (value: string) => parseScaled(value, 6, MAX_MICROUSD_PER_MILLION, '$1,000,000 per million tokens');
export const tokenPriceText = (micro: number) => scaledText(micro, 6);
/** USD per hosted tool call → micro-USD per call. */
export const parseToolPrice = (value: string) => parseScaled(value, 6, MAX_TOOL_PRICE_MICROUSD, '$100 per call');
export const toolPriceText = (micro: number) => scaledText(micro, 6);
export const formatToolPrice = (micro: number, lang: Locale = 'en') =>
  lang === 'zh' ? `${usd(toolPriceText(micro))} / 次调用` : `${usd(toolPriceText(micro))} per call`;
/** USD per reference image or input second → micro-USD per unit (Video Protocol v2.5 `input_unit_prices`). */
export const parseInputMediaPrice = (value: string, kind: InputMediaPriceKind) =>
  parseScaled(value, 6, MAX_INPUT_MEDIA_PRICE_MICROUSD, kind === 'input_images' ? '$100 per image' : '$100 per input second');
export const inputMediaPriceText = (micro: number) => scaledText(micro, 6);
export const formatInputMediaPrice = (kind: InputMediaPriceKind, micro: number, lang: Locale = 'en') =>
  lang === 'zh'
    ? `${usd(inputMediaPriceText(micro))} / ${kind === 'input_images' ? '张' : '输入秒'}`
    : `${usd(inputMediaPriceText(micro))} per ${kind === 'input_images' ? 'image' : 'input second'}`;
/** Validation error for a typed reference-media surcharge, or null when blank or valid. */
export function inputMediaPriceError(value: string, kind: InputMediaPriceKind): string | null {
  if (!value.trim()) return null;
  try { parseInputMediaPrice(value, kind); return null; } catch (e) { return (e as Error).message; }
}
/** USD per unit (per 1M characters) → micro-USD per million units. */
export const parseUnitPrice = (value: string, unit: BillingUnit) => parseScaled(value, unitDigits(unit), MAX_UNIT_MICROUSD_PER_MILLION, perMillion(unit) ? '$100,000,000 per 1M characters' : `$100 per ${units[unit][0]}`);
/** Micro-USD per million units → the exact USD per unit (per 1M characters) a provider edits. */
export const unitPriceText = (micro: number, unit: BillingUnit) => scaledText(micro, unitDigits(unit));
/** "$0.04 per image", "$0.10 per second", "$15.00 per 1M characters", "$0.002 per search unit (up to 100 documents or chunks)". */
export const formatUnitPrice = (micro: number, unit: BillingUnit, lang: Locale = 'en') =>
  lang === 'zh' ? `${unitUsd(micro, unit)} / ${unitBasis(unit, 'zh')}` : `${unitUsd(micro, unit)} per ${unitBasis(unit)}`;
/** The USD amount alone, with at least two decimals: "$0.04". */
export const unitUsd = (micro: number, unit: BillingUnit) => usd(unitPriceText(micro, unit));

export const MAX_UNIT_PRICES = 32;
/** Canonical video resolution tiers and input modalities (@gray/media apis/video.ts). */
export const VIDEO_RESOLUTION_SEGMENTS: readonly string[] = ['480p', '540p', '720p', '768p', '1080p', '2k', '4k'];
export const VIDEO_MODALITY_SEGMENTS: readonly string[] = ['t2v', 'i2v', 'ref2v', 'v2v'];
const VIDEO_SIZE_SEGMENT = /^[1-9][0-9]{1,4}x[1-9][0-9]{1,4}$/;
const VIDEO_AUDIO_SEGMENTS = new Set(['audio', 'no_audio']);
export type VideoSelectorHintKind = 'modality_requires_v25' | 'canonical_order';

function videoSegmentSlot(segment: string): number {
  if (VIDEO_SIZE_SEGMENT.test(segment)) return 0;
  if (VIDEO_RESOLUTION_SEGMENTS.includes(segment)) return 1;
  if (VIDEO_MODALITY_SEGMENTS.includes(segment)) return 3;
  if (VIDEO_AUDIO_SEGMENTS.has(segment)) return 4;
  return 2;
}

/**
 * Non-blocking hint for a syntactically valid video selector: warns when segments are out of canonical
 * `size:resolution:tier:modality:audio` order or duplicate a slot (which requests never match), or when a modality
 * segment (`t2v`, `i2v`, `ref2v`, `v2v`) is used without `pricing_version: "2.5"`.
 */
export function videoSelectorHint(selector: string, pricingVersion: VideoPricingVersion | null): VideoSelectorHintKind | null {
  if (!selector || selector === '*' || selectorError(selector) !== null) return null;
  let prevSlot = -1;
  let hasModality = false;
  for (const segment of selector.split(':')) {
    const slot = videoSegmentSlot(segment);
    if (slot === 3) hasModality = true;
    if (slot <= prevSlot) return 'canonical_order';
    prevSlot = slot;
  }
  if (hasModality && pricingVersion !== '2.5') return 'modality_requires_v25';
  return null;
}

const selectorPattern = /^[a-z0-9x._-]+(?::[a-z0-9x._-]+)*$/;
/** Null when `key` is "*" or lowercase [a-z0-9x._-] segments joined by ":" with at most 64 characters. */
export function selectorError(key: string): string | null {
  if (key === '*') return null;
  if (!key) return 'Enter a selector, or * for the default price.';
  if (key.length > 64) return `Selector "${key.slice(0, 16)}…" is longer than 64 characters.`;
  return selectorPattern.test(key) ? null : `Selector "${key}" must be * or lowercase letters, digits, ".", "_" or "-" in segments joined by ":" (for example 1024x1024:hd).`;
}
/**
 * Selectors a request of the protocol is priced by, as examples: an image request's `{size}:{quality}`, then `{size}`;
 * a video request's canonical `size:resolution:tier:modality:audio` selectors (@gray/media apis/images.ts, apis/video.ts).
 * None for the other APIs, whose requests carry no selector.
 */
export function selectorExamples(protocol: string, pricingVersion: VideoPricingVersion | null = null): readonly string[] {
  const modality = protocolModality(protocol);
  if (modality === 'image') return ['1024x1024:hd', '1024x1024'];
  if (modality === 'video') return pricingVersion === '2.5' ? ['1080p', '1080p:audio', '720p:i2v'] : ['1280x720', '1080p', '1080p:audio'];
  return [];
}
/** Selectors in display order: the default first, then alphabetical. */
export const unitPriceEntries = (prices: Record<string, number> = {}) => Object.entries(prices).sort(([a], [b]) => a === '*' ? -1 : b === '*' ? 1 : a.localeCompare(b));
/**
 * A catalog route's customer unit prices by selector (fee included): its `unit_prices`, else the default price in
 * `media` as "*". Null when the route sets no unit price and so bills by the tokens its API reports.
 */
export function routeUnitPrices(route: { media?: MediaRates | null; unit_prices?: Record<string, number> | null }): Record<string, number> | null {
  if (route.unit_prices && Object.keys(route.unit_prices).length) return route.unit_prices;
  const fallback = route.media?.unit_microusd_per_million;
  return fallback == null ? null : { '*': fallback };
}
/**
 * What a model costs a unit across its routes, when every route bills one unit at a set price (a transcription model by
 * the second, an image model by the image): the lowest and highest price of any of their selectors, so a list can say
 * "$0.0001 / second" where a token rate would read $0. Null when a route bills tokens, has no unit price (it is then
 * billed by the tokens its API reports) or bills another unit.
 */
export function unitPriceRange(routes: readonly { protocol: string; media?: MediaRates | null; unit_prices?: Record<string, number> | null }[]): { unit: BillingUnit; min: number; max: number } | null {
  const unit = routes.length ? protocolUnit(routes[0].protocol) : null;
  if (!unit) return null;
  const values: number[] = [];
  for (const route of routes) {
    const prices = protocolUnit(route.protocol) === unit ? routeUnitPrices(route) : null;
    if (!prices) return null;
    values.push(...Object.values(prices));
  }
  return values.length ? { unit, min: Math.min(...values), max: Math.max(...values) } : null;
}
/** The unit a list price is per, short: "second", "image", "1M characters", "search unit". */
export const unitPer = (unit: BillingUnit, lang: Locale = 'en') =>
  lang === 'zh'
    ? perMillion(unit) ? '100 万字符' : unitsZh[unit]
    : perMillion(unit) ? '1M characters' : units[unit][0];
/** What a catalog route charges for reference media beside its unit price (fee included); each absent when the route sets none. */
export type RouteInputPrices = { input_unit_prices?: OfferInputUnitPrices | null; input_video_second_prices?: OfferInputVideoSecondPrices | null; input_images_free?: number | null };
/** A catalog route's customer media prices as offer terms: its image and audio token rates, its unit prices by selector and what its reference media cost. */
export function routeMediaTerms(route: { media?: MediaRates | null; unit_prices?: Record<string, number> | null } & RouteInputPrices): OfferMedia {
  const media: OfferMedia = {};
  for (const { key } of rateFields) { const value = route.media?.[key]; if (value != null) media[key] = value; }
  const prices = routeUnitPrices(route);
  if (prices) media.unit_prices = prices;
  if (route.input_unit_prices) media.input_unit_prices = route.input_unit_prices;
  if (route.input_video_second_prices) media.input_video_second_prices = route.input_video_second_prices;
  if (route.input_images_free != null) media.input_images_free = route.input_images_free;
  return media;
}
/** The price for the first selector `prices` lists, most specific first, else the "*" price (the gateway's OfferMediaTerms::unit_price); null when neither is set. */
export function unitPriceFor(prices: Record<string, number> | null | undefined, selectors: readonly string[]): { selector: string; price: number } | null {
  if (!prices) return null;
  const selector = selectors.find(candidate => Object.hasOwn(prices, candidate)) ?? (Object.hasOwn(prices, '*') ? '*' : null);
  return selector === null ? null : { selector, price: prices[selector] };
}

export type UnitPriceRow = { selector: string; price: string };
export const emptyInputUnitPrices = (): InputUnitPricesDraft => ({ input_images: '', input_video_seconds: '', input_audio_seconds: '' });
export const hasInputUnitPriceValues = (inputUnits: InputUnitPricesDraft | undefined) =>
  !!inputUnits && INPUT_MEDIA_PRICE_ORDER.some(kind => inputUnits[kind].trim() !== '');
/** Whether a draft prices reference video by resolution or takes images free. */
export const hasVideoInputTerms = (draft: Pick<MediaDraft, 'videoSeconds' | 'imagesFree'>) =>
  draft.imagesFree.trim() !== '' || Object.values(draft.videoSeconds).some(price => price.trim() !== '');
export const hasVideoV25Draft = (draft: Pick<MediaDraft, 'pricingVersion' | 'inputUnits' | 'videoSeconds' | 'imagesFree'>) =>
  draft.pricingVersion === '2.5' || hasInputUnitPriceValues(draft.inputUnits) || hasVideoInputTerms(draft);
/** Validation error for the number of free images typed, or null when blank or valid. */
export const imagesFreeError = (value: string): string | null =>
  !value.trim() || /^[1-9]$/.test(value.trim()) ? null : `Enter a whole number from 1 to ${MAX_INPUT_IMAGES_FREE}.`;
export const hasInputUnitPriceError = (draft: Pick<MediaDraft, 'inputUnits'> & Partial<Pick<MediaDraft, 'videoSeconds' | 'imagesFree'>>, protocol = 'open_ai_videos') =>
  protocol === 'open_ai_videos' && (
    (!!draft.inputUnits && INPUT_MEDIA_PRICE_ORDER.some(kind => inputMediaPriceError(draft.inputUnits[kind], kind) !== null))
    || Object.values(draft.videoSeconds ?? {}).some(price => inputMediaPriceError(price, 'input_video_seconds') !== null)
    || imagesFreeError(draft.imagesFree ?? '') !== null
  );
export type MediaDraft = Record<RateKey, string> & {
  units: UnitPriceRow[];
  pricingVersion: VideoPricingVersion | null;
  inputUnits: InputUnitPricesDraft;
  /** Prices of reference video by resolution. */
  videoSeconds: Record<string, string>;
  imagesFree: string;
};
export const emptyMediaDraft = (): MediaDraft => ({
  image_input_microusd_per_million: '',
  audio_input_microusd_per_million: '',
  image_output_microusd_per_million: '',
  audio_output_microusd_per_million: '',
  units: [{ selector: '*', price: '' }],
  pricingVersion: null,
  inputUnits: emptyInputUnitPrices(),
  videoSeconds: {},
  imagesFree: '',
});
/** Editable values for an offer's media terms; unit prices need the protocol's unit for their scale. */
export function mediaDraft(media: OfferMedia | undefined, protocol: string): MediaDraft {
  const draft = emptyMediaDraft(), unit = protocolUnit(protocol);
  for (const { key } of rateFields) { const value = media?.[key]; if (value != null) draft[key] = tokenPriceText(value); }
  const rows = unit ? unitPriceEntries(media?.unit_prices).map(([selector, value]) => ({ selector, price: unitPriceText(value, unit) })) : [];
  if (rows.length) draft.units = rows;
  if (protocol === 'open_ai_videos') {
    if (media?.pricing_version === '2.5') draft.pricingVersion = '2.5';
    for (const kind of INPUT_MEDIA_PRICE_ORDER) {
      const value = media?.input_unit_prices?.[kind];
      if (value != null) draft.inputUnits[kind] = inputMediaPriceText(value);
    }
    for (const [resolution, value] of Object.entries(media?.input_video_second_prices ?? {})) if (value != null) draft.videoSeconds[resolution] = inputMediaPriceText(value);
    if (media?.input_images_free != null) draft.imagesFree = String(media.input_images_free);
  }
  return draft;
}
/**
 * Offer media terms for the fields `protocol` bills, or undefined when none is set (the backend treats absence as
 * text-only). An offer that `requiresUnitPrice` needs a default price. Throws an Error naming the first invalid field.
 */
export function parseOfferMedia(draft: MediaDraft, protocol: string): OfferMedia | undefined {
  const media: OfferMedia = {}, unit = protocolUnit(protocol);
  for (const { key, label } of rateFieldsFor(protocol)) {
    if (!draft[key].trim()) continue;
    try { media[key] = parseTokenPrice(draft[key]); } catch (e) { throw new Error(`${label} price: ${(e as Error).message}`); }
  }
  if (unit) {
    const rows = draft.units.map(row => ({ selector: row.selector.trim(), price: row.price.trim() })).filter(row => row.selector !== '*' || row.price);
    if (rows.length > MAX_UNIT_PRICES) throw new Error(`Set at most ${MAX_UNIT_PRICES} unit prices.`);
    const prices: Record<string, number> = {};
    for (const row of rows) {
      const error = selectorError(row.selector); if (error) throw new Error(error);
      if (Object.hasOwn(prices, row.selector)) throw new Error(`Selector "${row.selector}" is listed twice.`);
      if (!row.price) throw new Error(`Enter a price for selector "${row.selector}".`);
      try { prices[row.selector] = parseUnitPrice(row.price, unit); } catch (e) { throw new Error(`Unit price for "${row.selector}": ${(e as Error).message}`); }
    }
    if (!Object.hasOwn(prices, '*') && requiresUnitPrice(protocol)) throw new Error(`Set a default (*) price per ${unitBasis(unit)}; this API settles only in units.`);
    if (rows.length && !Object.hasOwn(prices, '*')) throw new Error('Set a default (*) unit price before adding selectors.');
    if (rows.length) media.unit_prices = prices;
  }
  if (protocol === 'open_ai_videos') {
    const inputUnits: OfferInputUnitPrices = {};
    for (const kind of INPUT_MEDIA_PRICE_ORDER) {
      const raw = draft.inputUnits?.[kind]?.trim() ?? '';
      if (!raw) continue;
      try { inputUnits[kind] = parseInputMediaPrice(raw, kind); } catch (e) { throw new Error(`${INPUT_MEDIA_PRICE_LABELS[kind]} price: ${(e as Error).message}`); }
    }
    if (Object.keys(inputUnits).length) media.input_unit_prices = inputUnits;
    if (draft.pricingVersion === '2.5') media.pricing_version = '2.5';
    const seconds: Record<string, number> = {};
    for (const resolution of VIDEO_RESOLUTION_SEGMENTS) {
      const raw = draft.videoSeconds?.[resolution]?.trim() ?? '';
      if (!raw) continue;
      try { seconds[resolution] = parseInputMediaPrice(raw, 'input_video_seconds'); } catch (e) { throw new Error(`Reference video (${resolution}) price: ${(e as Error).message}`); }
    }
    const free = draft.imagesFree?.trim() ?? '';
    if ((Object.keys(seconds).length || free) && draft.pricingVersion !== '2.5') throw new Error('Per-resolution reference video prices and free reference images require Video Protocol v2.5 matching rules.');
    if (Object.keys(seconds).length) {
      media.input_video_second_prices = seconds;
    }
    if (free) {
      const error = imagesFreeError(free); if (error) throw new Error(`Free reference images: ${error}`);
      if (inputUnits.input_images == null) throw new Error('Set a Reference images price for images beyond the free allowance.');
      media.input_images_free = Number(free);
    }
  }
  return Object.keys(media).length ? media : undefined;
}

/**
 * The media prices requests are charged at: with a default unit price, the unit prices (plus any Video Protocol v2.5
 * input-media surcharges and pricing version) alone, since a route that bills units does not charge the tokens its API
 * reports; else the image and audio token rates.
 */
export function chargedMedia(media: OfferMedia | undefined): OfferMedia | undefined {
  if (!media?.unit_prices || !Object.hasOwn(media.unit_prices, '*')) return media;
  return {
    unit_prices: media.unit_prices,
    ...(media.input_unit_prices && INPUT_MEDIA_PRICE_ORDER.some(k => media.input_unit_prices?.[k] != null) ? { input_unit_prices: media.input_unit_prices } : {}),
    ...(media.pricing_version === '2.5' ? { pricing_version: '2.5' as const } : {}),
    ...(media.input_video_second_prices ? { input_video_second_prices: media.input_video_second_prices } : {}),
    ...(media.input_images_free != null ? { input_images_free: media.input_images_free } : {}),
  };
}

const positive = (value: number | null | undefined): value is number => typeof value === 'number' && value > 0;
/**
 * Reference media pricing lines: images (with any per-request free allowance inline), reference video (by output
 * resolution with any unspecified-output fallback, or flat), and reference audio.
 * Examples: "Reference images $0.0075 per image (first 5 free per request)",
 * "Reference video (2K output) $0.024 per input second",
 * "Reference video (no output resolution) $0.00945 per input second".
 */
export function inputMediaPriceLines(media: OfferMedia | MediaRates | null | undefined, lang: Locale = 'en'): string[] {
  if (!media) return [];
  const terms = media as OfferMedia, zh = lang === 'zh';
  const byResolution = Object.values(terms.input_video_second_prices ?? {}).some(value => value != null);
  const line = (kind: InputMediaPriceKind, value: number | null | undefined, which?: string) => {
    if (value == null) return [];
    const label = inputMediaPriceLabel(kind, lang), price = formatInputMediaPrice(kind, value, lang);
    return [which === undefined ? `${label} ${price}` : zh ? `${label}（${which}）${price}` : `${label} (${which}) ${price}`];
  };
  const lines: string[] = [];
  const free = terms.input_images_free;
  const imagePrice = terms.input_unit_prices?.input_images;
  if (imagePrice != null) {
    const base = `${inputMediaPriceLabel('input_images', lang)} ${formatInputMediaPrice('input_images', imagePrice, lang)}`;
    if (positive(free)) {
      lines.push(zh
        ? `${base}（${free === 1 ? '每次请求首张免费' : `每次请求前 ${free} 张免费`}）`
        : `${base} (${free === 1 ? 'first image free per request' : `first ${free} free per request`})`);
    } else {
      lines.push(base);
    }
  } else if (positive(free)) {
    lines.push(zh
      ? (free === 1 ? '每次请求首张参考图片免费' : `每次请求前 ${free} 张参考图片免费`)
      : (free === 1 ? 'First reference image free per request' : `First ${free} reference images free per request`));
  }
  if (byResolution) {
    for (const resolution of VIDEO_RESOLUTION_SEGMENTS) {
      const tag = resolution.replace('k', 'K');
      lines.push(...line('input_video_seconds', terms.input_video_second_prices?.[resolution], zh ? `${tag} 输出` : `${tag} output`));
    }
    lines.push(...line('input_video_seconds', terms.input_unit_prices?.input_video_seconds, zh ? '未指定输出分辨率' : 'no output resolution'));
  } else {
    lines.push(...line('input_video_seconds', terms.input_unit_prices?.input_video_seconds));
  }
  lines.push(...line('input_audio_seconds', terms.input_unit_prices?.input_audio_seconds));
  return lines;
}
/** Lines of set media prices, e.g. "Image input $5.00 per million tokens", "1024x1024:hd $0.08 per image". */
export function mediaPriceLines(media: OfferMedia | MediaRates | null | undefined, unit: BillingUnit | null, format: (micro: number) => string): string[] {
  if (!media) return [];
  const lines = rateFields.flatMap(({ key, label }) => media[key] == null ? [] : [`${label} ${format(media[key]!)} per million tokens`]);
  if (unit) {
    if ('unit_prices' in media && media.unit_prices) for (const [selector, value] of unitPriceEntries(media.unit_prices)) lines.push(`${selector === '*' ? 'Default' : selector} ${formatUnitPrice(value, unit)}`);
    if ('unit_microusd_per_million' in media && media.unit_microusd_per_million != null) lines.push(formatUnitPrice(media.unit_microusd_per_million, unit));
  }
  if ('pricing_version' in media && media.pricing_version === '2.5') lines.push('Video v2.5 pricing');
  lines.push(...inputMediaPriceLines(media));
  return lines;
}
export const hasMediaUsage = (usage: MediaUsage | null | undefined) => !!usage && [usage.image_input_tokens, usage.audio_input_tokens, usage.image_output_tokens, usage.audio_output_tokens, usage.units].some(positive);

/** Image, audio and unit counts for display; empty for text-only usage. */
export function mediaUsageParts(usage: MediaUsage | null | undefined) {
  const count = (value: number | undefined, label: string) => positive(value) ? [`${value.toLocaleString()} ${label}`] : [];
  const unit = isBillingUnit(usage?.unit) ? usage.unit : null;
  return {
    input: [...count(usage?.image_input_tokens, 'image'), ...count(usage?.audio_input_tokens, 'audio')],
    output: [...count(usage?.image_output_tokens, 'image'), ...count(usage?.audio_output_tokens, 'audio')],
    units: positive(usage?.units) ? `${usage.units.toLocaleString()} ${unit ? unitName(unit, usage.units) : 'units'}` : '',
  };
}

export type BillingUsage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_write_input_tokens?: number; cache_write_1h_input_tokens?: number; image_input_tokens?: number; audio_input_tokens?: number; image_output_tokens?: number; audio_output_tokens?: number; units?: number; tool_calls?: Partial<Record<HostedToolName, number>>; input_media?: Partial<Record<InputMediaPriceKind, number>> };
export type BillingRecord = { input_microusd_per_million: number; output_microusd_per_million: number; cache_read_microusd_per_million: number; cache_write_microusd_per_million: number; cache_write_1h_microusd_per_million: number; billable_usage: BillingUsage; customer_media?: MediaRates | null; unit?: string | null; service_tier?: BillingServiceTier | null; long_context?: boolean; customer_tool_prices?: Partial<Record<HostedToolName, number>> | null; customer_input_media_prices?: OfferInputUnitPrices | null };
export type BillingRow = { label: string; quantity: number; rate: number | null; units?: true; unit?: BillingUnit | null; tool?: true; media?: InputMediaPriceKind };
/**
 * Charge components that add up to the request charge. input_tokens includes the cache subsets, and the
 * uncached input and the output include their image and audio subsets, so each row shows only its own share.
 * Unset modality rates are the text rates. A request billed at a unit price charges its units alone: the tokens the
 * API reported are evidence, shown at rate 0. A unit row without a unit price has rate null; the gateway bills a route
 * without a unit price by tokens and rejects units from it, so new charges do not have one.
 */
export function billingRows(b: BillingRecord, lang: Locale = 'en'): BillingRow[] {
  const zh = lang === 'zh';
  const u = b.billable_usage, m = b.customer_media || {};
  const tokens = m.unit_microusd_per_million == null, rate = (value: number) => tokens ? value : 0;
  const read = u.cache_read_input_tokens ?? 0, write = u.cache_write_input_tokens ?? 0, write1h = u.cache_write_1h_input_tokens ?? 0;
  const imageIn = u.image_input_tokens ?? 0, audioIn = u.audio_input_tokens ?? 0, imageOut = u.image_output_tokens ?? 0, audioOut = u.audio_output_tokens ?? 0;
  const mediaIn = imageIn || audioIn, mediaOut = imageOut || audioOut;
  const rows: BillingRow[] = [{
    label: read || write
      ? mediaIn ? (zh ? '输入 · 未缓存文本' : 'Input · uncached text') : (zh ? '输入 · 未缓存' : 'Input · uncached')
      : mediaIn ? (zh ? '输入 · 文本' : 'Input · text') : (zh ? '输入' : 'Input'),
    quantity: u.input_tokens - read - write - imageIn - audioIn,
    rate: rate(b.input_microusd_per_million),
  }];
  if (imageIn) rows.push({ label: zh ? '输入 · 图片' : 'Input · image', quantity: imageIn, rate: rate(m.image_input_microusd_per_million ?? b.input_microusd_per_million) });
  if (audioIn) rows.push({ label: zh ? '输入 · 音频' : 'Input · audio', quantity: audioIn, rate: rate(m.audio_input_microusd_per_million ?? b.input_microusd_per_million) });
  if (read) rows.push({ label: zh ? '输入 · 缓存读取' : 'Input · cache read', quantity: read, rate: rate(b.cache_read_microusd_per_million) });
  if (write - write1h) rows.push({ label: zh ? '输入 · 缓存写入' : 'Input · cache write', quantity: write - write1h, rate: rate(b.cache_write_microusd_per_million) });
  if (write1h) rows.push({ label: zh ? '输入 · 1 小时缓存写入' : 'Input · 1-hour cache write', quantity: write1h, rate: rate(b.cache_write_1h_microusd_per_million) });
  rows.push({ label: mediaOut ? (zh ? '输出 · 文本' : 'Output · text') : (zh ? '输出' : 'Output'), quantity: u.output_tokens - imageOut - audioOut, rate: rate(b.output_microusd_per_million) });
  if (imageOut) rows.push({ label: zh ? '输出 · 图片' : 'Output · image', quantity: imageOut, rate: rate(m.image_output_microusd_per_million ?? b.output_microusd_per_million) });
  if (audioOut) rows.push({ label: zh ? '输出 · 音频' : 'Output · audio', quantity: audioOut, rate: rate(m.audio_output_microusd_per_million ?? b.output_microusd_per_million) });
  if (positive(u.units)) {
    const unit = isBillingUnit(b.unit) ? b.unit : null;
    rows.push({
      label: unit ? (zh ? `按量 · ${unitName(unit, 2, 'zh')}` : `Units · ${unitName(unit, 2)}`) : (zh ? '按量' : 'Units'),
      quantity: u.units,
      rate: m.unit_microusd_per_million ?? null,
      units: true,
      unit,
    });
  }
  for (const kind of INPUT_MEDIA_PRICE_ORDER) {
    const count = u.input_media?.[kind];
    if (positive(count)) rows.push({ label: inputMediaPriceLabel(kind, lang), quantity: count, rate: b.customer_input_media_prices?.[kind] ?? null, media: kind });
  }
  if (u.tool_calls) {
    for (const tool of HOSTED_TOOL_ORDER) {
      const count = u.tool_calls[tool];
      if (positive(count)) rows.push({ label: zh ? `工具 · ${hostedToolLabel(tool, 'zh')}` : `Tool · ${HOSTED_TOOL_LABELS[tool]}`, quantity: count, rate: b.customer_tool_prices?.[tool] ?? null, tool: true });
    }
  }
  return rows;
}
