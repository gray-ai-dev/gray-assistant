// The Gray logo: the 2 · 2 · 2 mark and the gray wordmark as outlines.
// The paths keep the vector exports' coordinates. Beside the name, both boxes share Lockup.svg's 106.58-unit
// vertical frame: the wordmark's box hugs its ink (177.402..460.598, 40..146.58) so the "g" and "y" descenders stay
// inside it, and the mark's box is the same 106.58 units tall. Set at one CSS height, the two get the same flex
// position and the same device-pixel rounding (2026-12-15). The earlier square mark box with a +1.42% translate on
// the wordmark was right in theory, but Chromium rounded the two boxes onto different rows and drew the name 0.19
// device px high at 1x and 0.50 at 2x.
//
// The mark's top sits 1.80 units below the frame's top, on the flat tops of "r" and "y" (y 41.8 in the wordmark),
// not at Lockup.svg's 1.8706. The export's 0.07-unit difference is 0.02 CSS px at 24px, too small to see as geometry,
// but it put the two edges on opposite sides of a rasterizer sampling boundary at 24px and 2x, and the name rendered
// 0.25 device px higher than the mark. With both edges at the same coordinate in two identical boxes, they rasterize
// identically at every size and DPR (e2e/brand-lockup.spec.ts reads the pixels).
//
// Shown on its own (the collapsed sidebar rail), the mark keeps its 100-unit square box: there is no name to align
// with, and the square box puts the mark's edges on whole pixels, centred in the rail, as before.

const MARK = "M40 40H46.25V140H40V40ZM58.75 40H65V140H58.75V40ZM77.5 40H83.75V140H73.3333V73.3333H77.5V40ZM96.25 40H102.5V140H92.0833V73.3333H96.25V40ZM115 40H121.25V106.667H129.583V73.3333H133.75V40H140V140H106.667V106.667H110.833V73.3333H115V40Z";

const WORDMARK = "M216.252 146.2C195.102 146.2 183.574 137.285 179.548 122.452H199.71C201.66 128.602 205.902 131.65 216.252 131.65C228.102 131.65 234.702 126.55 234.702 115.3V105.1C230.952 112.9 221.802 118 211.452 118C191.502 118 177.402 102.4 177.402 79.15C177.402 56.2 191.352 40 211.152 40C222.702 40 231.402 45.55 235.302 54.25V41.8H254.052V114.85C254.052 135.4 239.052 146.2 216.252 146.2ZM215.952 103C227.352 103 234.702 94 234.852 79C235.002 64.15 227.502 55 215.952 55C204.252 55 197.352 64.3 197.352 79C197.352 93.7 204.552 103 215.952 103ZM264.57 121.9V41.8H282.02V53.2043C285.048 45.838 292.32 41.8 302.22 41.8H309.57V58.3H302.07C289.77 58.3 283.77 63.4 283.77 75.7V121.9H264.57ZM339.027 123.7C322.227 123.7 311.127 115.75 311.127 101.8C311.127 88 319.677 80.65 337.227 77.2L363.777 71.95C363.777 60.7 358.527 54.85 348.327 54.85C339.027 54.85 333.777 59.2 331.977 67.3L312.477 66.4C315.627 49.6 328.527 40 348.327 40C371.127 40 382.977 52 382.977 73.3C382.977 73.3 382.977 92.26 382.977 102.4C382.977 112.54 385.545 122.5 385.545 122.5H367.47C367.47 122.5 366.52 117.925 365.977 112.35C363.427 116.767 352.077 123.7 339.027 123.7ZM342.927 109.75C355.677 109.75 363.777 101.65 363.777 89.5V85L343.077 89.2C334.527 90.85 331.077 94.45 331.077 100C331.077 106.3 335.277 109.75 342.927 109.75ZM394.448 146.58V131.73H404.648C409.898 131.73 411.164 126.25 412.664 122.5L381.398 41.8H401.348L421.448 100.75L440.648 41.8H460.598L429.47 130.523C425.87 140.423 419.798 146.58 408.098 146.58H394.448Z";

/** The mark. `standalone` when no wordmark is shown beside it: the square box instead of the shared lockup frame. */
export function BrandMark({ standalone = false }: { standalone?: boolean }) {
  return <svg className={standalone ? "brand-mark brand-mark--standalone" : "brand-mark"} viewBox={standalone ? "40 40 100 100" : "40 38.2 100 106.58"} fill="currentColor" aria-hidden="true" focusable="false">
    <path fillRule="evenodd" d={MARK} />
  </svg>;
}

/** The name as drawn. Brand links carry their own accessible name; on its own the wordmark reads as "Gray". */
export function BrandWordmark() {
  return <svg className="brand-wordmark" viewBox="177.402 40 283.196 106.58" fill="currentColor" role="img" aria-label="Gray" focusable="false">
    <path d={WORDMARK} />
  </svg>;
}
