// Sets each page's theme before its first paint: a small script the page's <head> loads, which reads the stored choice
// (and the system's, where the app follows it) and writes `data-theme` on <html> before the stylesheet is applied, so a
// dark page never flashes light while the app starts. The app keeps the theme from then on (ThemeSwitch.tsx for the
// console, client-ui/App.tsx useAppearance, relay-ui/App.tsx useTheme), and this script reads what they store.
//
// None of the three servers allows an inline script (no 'unsafe-inline': workers/console/src/http.ts,
// gray-client/src/core/ui/server.ts, workers/packages/relay-kit/src/node/ui/server.ts), so it is a file of the build. Its
// name carries a hash of its content because the two local servers cache everything under /assets/ for a year.
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/** What one app stores: the localStorage keys it reads, first one set wins, and whether "no choice" follows the system. */
export type ThemeApp = { readonly keys: readonly string[]; readonly system: boolean };

export const THEME_APPS = {
  /** ThemeSwitch.tsx: `light | system | dark` under gray-theme; anything else is `system`. */
  console: { keys: ['gray-theme'], system: true },
  /** client-ui/App.tsx useAppearance: gray-client-theme, else the older gray-local-theme; anything else is `system`. */
  client: { keys: ['gray-client-theme', 'gray-local-theme'], system: true },
  /** relay-ui/App.tsx useTheme: dark only when gray-theme is `dark`. */
  relay: { keys: ['gray-theme'], system: false },
} as const satisfies Record<string, ThemeApp>;

/** The script for one app. It runs where storage may throw (Safari's blocked storage) and where matchMedia is missing. */
export function themeInitSource(app: ThemeApp): string {
  const system = app.system
    ? " || (stored !== 'light' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches)"
    : '';
  return `(function () {
  var keys = ${JSON.stringify(app.keys)}, stored = null;
  try { for (var i = 0; i < keys.length && stored === null; i++) stored = localStorage.getItem(keys[i]); } catch (e) { stored = null; }
  var dark = stored === 'dark'${system};
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
`;
}

/** The script's file name in the build: under the build's assets directory, with a hash of its content. */
export function themeInitFileName(app: ThemeApp, assetsDir: string): string {
  const hash = createHash('sha256').update(themeInitSource(app)).digest('base64url').slice(0, 8);
  return `${assetsDir.replace(/\/+$/, '')}/theme-init-${hash}.js`;
}

/** The Vite plugin: writes the script into the build, loads it from <head>, and serves it in `vite dev`. */
export function themeInit(app: ThemeApp): Plugin {
  const source = themeInitSource(app);
  let fileName = themeInitFileName(app, 'assets');
  let src = `/${fileName}`;
  return {
    name: 'gray-theme-init',
    configResolved(config) {
      fileName = themeInitFileName(app, config.build.assetsDir);
      src = `${config.base.endsWith('/') ? config.base : `${config.base}/`}${fileName}`;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?')[0] !== src) return next();
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        response.end(source);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName, source });
    },
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { src }, injectTo: 'head' }];
    },
  };
}
