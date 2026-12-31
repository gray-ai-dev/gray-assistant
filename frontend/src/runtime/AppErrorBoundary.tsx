import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Inline, Notice, Page, retryFailedLoads } from '../ui';
import { chunkReloadPending } from './chunk-reload';
import { useLocale } from './locale-context';
import { reportWebHealth } from './web-health.ts';

/** The notices below, in the page's language (a class component reads no hook). */
function AppCrashed() {
  const zh = useLocale().locale === 'zh';
  return <Page size="narrow">
    <Notice tone="danger" role="alert" actions={<Button size="sm" onClick={() => window.location.reload()}>{zh ? '刷新页面' : 'Reload'}</Button>}>{zh ? '无法加载此页面。' : 'This page could not be loaded.'}</Notice>
  </Page>;
}

function PageCrashed({ chunk, retry }: { chunk: boolean; retry(): void }) {
  const zh = useLocale().locale === 'zh';
  return <Page size="narrow">
    <Notice
      tone="danger"
      role="alert"
      title={zh ? '无法加载此页面' : 'This page could not be loaded.'}
      actions={<Inline gap={2}>
        <Button size="sm" onClick={retry}>{zh ? '重试' : 'Try again'}</Button>
        <Button size="sm" variant="ghost" onClick={() => window.location.reload()}>{zh ? '刷新页面' : 'Reload'}</Button>
      </Inline>}
    >
      {chunk
        ? (zh ? '部分页面资源未能下载，请检查网络连接后重试。' : 'Part of the page did not download. Check your connection and try again.')
        : (zh ? '页面显示出错，请重试或打开其他页面。' : 'Something went wrong while showing it. Try again, or open another page.')}
    </Notice>
  </Page>;
}

/** Whether `error` is a page's code that did not arrive (a dropped connection, or a chunk a deploy removed), as
 *  Chrome, Firefox and Safari word a failed dynamic import, or as ui/lazy.ts words one Vite gave up on. */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|error loading dynamically imported|importing a module script failed|unable to preload css|page chunk did not load/i.test(message);
}

function report(where: string, error: unknown, info: ErrorInfo) {
  // The browser console keeps the error and the component stack for whoever reports the problem.
  console.error(`[gray] ${where}:`, error, info.componentStack ?? '');
  // Gray hears that a page broke, never what the error says.
  reportWebHealth(isChunkLoadError(error) ? 'chunk_load_error' : 'render_crash');
}

/**
 * The last resort around the whole app: an error thrown outside a page (the shell, the sidebar, a provider). Without it
 * React takes the whole app off the screen and leaves an empty page. A class, because React has no hook for catching
 * a child's error.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode; /** In place of the console's notice (the client console's own words). */ fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    report('app error', error, info);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // The page is reloading for a failed chunk: the new version takes this one's place, with nothing to act on.
    if (chunkReloadPending()) return null;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return <AppCrashed />;
  }
}

/**
 * Around the page inside the console's shell: a page that fails to load or render shows its error in the page's place,
 * the sidebar stays, and the next navigation (`resetKey` changes) or Try again renders the page afresh. Both load a
 * failed chunk (and the reference catalog) again: ui/lazy.ts keeps a failed load until retryFailedLoads.
 */
export class RouteErrorBoundary extends Component<{ children: ReactNode; resetKey: string | number; /** In place of the console's notice (the client console's own words); `retry` renders the page afresh. */ fallback?: (retry: () => void) => ReactNode }, { error: { value: unknown } | null; key: string | number }> {
  state: { error: { value: unknown } | null; key: string | number } = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(value: unknown) {
    return { error: { value } };
  }

  static getDerivedStateFromProps(props: { resetKey: string | number }, state: { key: string | number }) {
    if (props.resetKey === state.key) return null;
    retryFailedLoads();
    return { error: null, key: props.resetKey };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    report('page error', error, info);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (chunkReloadPending()) return null;
    const retry = () => { retryFailedLoads(); this.setState({ error: null }); };
    if (this.props.fallback) return this.props.fallback(retry);
    return <PageCrashed chunk={isChunkLoadError(error.value)} retry={retry} />;
  }
}
