import { useEffect, useId, useMemo, useRef, useState, Children, isValidElement, type CSSProperties, type ReactElement, type ReactNode, type SyntheticEvent } from 'react';
import Markdown, { type Components, type ExtraProps } from 'react-markdown';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { ArrowLeft, DownloadSimple } from '../components/icons';
import type { ArticleImage, ArticleLang, ArticleProps } from './Article';
import { LinkButton } from './Button';
import { cx } from './cx';
import { focusHeading } from './focus';
import { OnThisPage, useSectionMark } from './OnThisPage';
import { FixedLayer } from './popup';
import { remarkDropComments } from './article-comments';
import { remarkArticleTabs } from './article-tabs';
import { CodeBlock, type CodeLanguage } from './Code';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from './Data';
import { Skeleton } from './Feedback';
import { TabPanel, Tabs } from './Segmented';
import { StackedColumnsProvider } from './StackedColumns';
import { InlineCode } from './Text';
import './article.css';
import './stacked-table.css';

type Node = NonNullable<ExtraProps['node']>;
type Child = Node['children'][number];

/** The words the article itself adds, in its language. */
const WORDS: Record<ArticleLang, { anchor: string; table: string; contents: string; top: string; copyCode: string }> = {
  en: { anchor: 'Link to this section', table: 'Table', contents: 'On this page', top: 'Back to top', copyCode: 'Copy code' },
  zh: { anchor: '本节链接', table: '表格', contents: '本页内容', top: '回到顶部', copyCode: '复制代码' },
};

type Outline = { id: string; label: string }[];

const LANGUAGES: readonly CodeLanguage[] = ['bash', 'javascript', 'python', 'json', 'toml'];
const LANGUAGE_ALIASES: Record<string, CodeLanguage> = {
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  js: 'javascript',
  jsx: 'javascript',
  ts: 'javascript',
  tsx: 'javascript',
  typescript: 'javascript',
  py: 'python',
  jsonc: 'json',
};

function resolveCodeLanguage(named: string | undefined): CodeLanguage {
  if (!named) return 'text';
  const lower = named.toLowerCase();
  if ((LANGUAGES as readonly string[]).includes(lower)) return lower as CodeLanguage;
  return LANGUAGE_ALIASES[lower] ?? 'text';
}

/** The text inside a node of the rendered tree (a code block's source, a header cell's words). */
function textOf(node: Child | Node): string {
  if (node.type === 'text') return node.value;
  return 'children' in node ? node.children.map(textOf).join('') : '';
}

function elements(node: Node | undefined, tagName: string): Node[] {
  const found: Node[] = [];
  const walk = (child: Child | Node) => {
    if (child.type !== 'element') return;
    if (child.tagName === tagName) found.push(child);
    child.children.forEach(walk);
  };
  if (node) walk(node);
  return found;
}

/** A table of more than two columns becomes a card per row on a phone (StackedTable's look). */
const STACK_FROM_COLUMNS = 3;
function rehypeCellLabels() {
  return (tree: { children: Child[] }) => {
    const walk = (child: Child) => {
      if (child.type !== 'element') return;
      if (child.tagName !== 'table') { child.children.forEach(walk); return; }
      const headers = elements(elements(child, 'thead')[0], 'th').map(cell => textOf(cell).trim());
      if (headers.length < STACK_FROM_COLUMNS) return;
      for (const row of elements(elements(child, 'tbody')[0], 'tr')) {
        row.children.filter((cell): cell is Node => cell.type === 'element' && cell.tagName === 'td').forEach((cell, index) => {
          if (headers[index]) cell.properties.dataLabel = headers[index];
        });
      }
    };
    tree.children.forEach(walk);
  };
}

/** Renders `<!-- tabs -->` Markdown sections using the design system's native `Tabs` and `TabPanel`. */
function ArticleTabs({ label, children }: { label: string; children: ReactNode }) {
  const tabsId = useId();
  const panels = Children.toArray(children).filter(
    (child): child is ReactElement<{ 'data-article-tab'?: string; children?: ReactNode }> =>
      isValidElement(child) && typeof (child.props as Record<string, unknown>)['data-article-tab'] === 'string',
  );
  const [active, setActive] = useState('0');
  const current = panels[Number(active)] ? active : '0';
  const items = panels.map((panel, index) => ({
    value: String(index),
    label: panel.props['data-article-tab'] ?? `Tab ${index + 1}`,
  }));
  const selected = panels[Number(current)];
  if (!panels.length) return <div>{children}</div>;
  return (
    <div className="ui-article__tabs">
      <Tabs id={tabsId} aria-label={label} items={items} value={current} onValueChange={setActive} />
      {selected && <TabPanel tabs={tabsId} value={current} gap={3} className="ui-article__tab-panel">{selected.props.children}</TabPanel>}
    </div>
  );
}

/** A figure at its natural width, never wider than the column, scrolling sideways inside its frame when needed. */
function Figure({ image, alt }: { image: ArticleImage; alt: string }) {
  const [natural, setNatural] = useState<number>();
  const style = natural ? { '--ui-article-figure-width': `${natural}px` } as CSSProperties : undefined;
  const onLoad = (event: SyntheticEvent<HTMLImageElement>) => { if (event.currentTarget.naturalWidth) setNatural(event.currentTarget.naturalWidth); };
  return <figure className="ui-article__figure">
    <div className={image.dark ? 'ui-article__figure-frame ui-article__figure-frame--themed' : 'ui-article__figure-frame'}>
      <img className={image.dark ? 'ui-article__figure-light' : undefined} src={image.src} alt={alt} decoding="async" onLoad={onLoad} style={style} />
      {image.dark && <img className="ui-article__figure-dark" src={image.dark} alt={alt} decoding="async" onLoad={onLoad} style={style} />}
    </div>
    {alt && <figcaption aria-hidden="true">{alt}</figcaption>}
  </figure>;
}

/** The article's page: bar above the title (`back`, `tools`), then text, `foot`, and sticky `OnThisPage` outline. */
export function ArticleView({ back, tools, markdown, after, foot, loadingLabel = 'Loading the article', onSection, ...content }: ArticleProps) {
  const [outline, setOutline] = useState<Outline>([]);
  const [current, setCurrent] = useSectionMark(outline.map(item => item.id));
  const words = WORDS[content.lang];
  const listed = markdown != null && outline.length > 1;
  const choose = (id: string, event: { preventDefault(): void }) => {
    if (!onSection) return;
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
    focusHeading(id);
    setCurrent(id);
    onSection(id);
  };
  return <div className={cx('ui-article-frame', listed && 'ui-article-frame--listed')}>
    <div className="ui-article-frame__main">
      {(back || tools) && <div className="ui-article__bar">
        {back && <a className="ui-article__back" href={back.href}><ArrowLeft size={15} aria-hidden="true" />{back.label}</a>}
        {tools && <div className="ui-article__tools">{tools}</div>}
      </div>}
      {markdown == null ? <div className="ui-article ui-article--loading"><Skeleton lines={8} label={loadingLabel} /></div>
        : <ArticleContent markdown={markdown} after={after} onOutline={setOutline} {...content} />}
      {foot && <div className="ui-article__foot">{foot}</div>}
    </div>
    {listed && <aside className="ui-article-frame__rail" lang={content.lang}><FixedLayer>
      <OnThisPage label={words.contents} title={words.contents} topLabel={words.top} value={current} onSelect={choose}
        items={outline.map(item => ({ value: item.id, label: item.label, href: content.headingHref?.(item.id) ?? `#${item.id}` }))} />
    </FixedLayer></aside>}
  </div>;
}

function ArticleContent({ markdown, after, lang, resolveLink, resolveImage, headingHref, section, onTitle, onOutline }: Omit<ArticleProps, 'back' | 'tools' | 'loadingLabel' | 'foot' | 'onSection'> & { markdown: string; onOutline: (outline: Outline) => void }) {
  const root = useRef<HTMLElement>(null);
  const words = WORDS[lang];
  const hasAfter = !!after;

  useEffect(() => {
    const headings = [...root.current?.querySelectorAll<HTMLElement>(':scope > h2[id]') ?? []];
    const next = headings.map(heading => ({
      id: heading.id,
      label: [...heading.childNodes].filter(node => !(node instanceof Element && node.classList.contains('ui-article__anchor'))).map(node => node.textContent).join('').trim(),
    })).filter(item => item.label);
    onOutline(next);
    return () => onOutline([]);
  }, [markdown, hasAfter, onOutline]);

  useEffect(() => {
    const title = root.current?.querySelector('h1')?.textContent?.trim();
    if (title) onTitle?.(title);
  }, [markdown, onTitle]);

  useEffect(() => {
    const article = root.current;
    if (!section || !article) return;
    let active = true;
    const images = [...article.querySelectorAll('img')].map(image => image.decode().catch(() => undefined));
    void Promise.all(images).then(() => {
      if (active) article.querySelector(`#${CSS.escape(section)}`)?.scrollIntoView({ block: 'start' });
    });
    return () => { active = false; };
  }, [section, markdown]);

  const components = useMemo<Components>(() => {
    const heading = (level: 1 | 2 | 3 | 4) => function Heading({ id, children }: { id?: string; children?: ReactNode }) {
      const Tag = `h${level}` as const;
      const href = level > 1 && id && headingHref ? headingHref(id) : undefined;
      return <Tag id={id} className={`ui-article__h${level}`}>
        {children}
        {href && <a className="ui-article__anchor" href={href} aria-label={words.anchor}><span aria-hidden="true">#</span></a>}
      </Tag>;
    };
    const image = (src: unknown, alt: unknown) => {
      const address = typeof src === 'string' ? resolveImage?.(src) : undefined;
      return address ? <Figure image={address} alt={typeof alt === 'string' ? alt : ''} /> : null;
    };
    return {
      h1: heading(1), h2: heading(2), h3: heading(3), h4: heading(4), h5: heading(4), h6: heading(4),
      div: ({ node: _node, children, ...rest }) => {
        const props = rest as Record<string, unknown>;
        if (typeof props['data-article-tabs'] === 'string') {
          return <ArticleTabs label={props['data-article-tabs']}>{children}</ArticleTabs>;
        }
        return <div {...rest}>{children}</div>;
      },
      p: ({ node, children }) => {
        const content = node?.children.filter(child => !(child.type === 'text' && !child.value.trim())) ?? [];
        const only = content.length === 1 && content[0].type === 'element' ? content[0] : null;
        if (only?.tagName === 'img') return image(only.properties.src, only.properties.alt);
        if (only?.tagName === 'a' && only.properties.title === 'download' && typeof only.properties.href === 'string') {
          const to = resolveLink ? resolveLink(only.properties.href) : /^https?:\/\//i.test(only.properties.href) ? only.properties.href : null;
          if (to != null) {
            return <p className="ui-article__cta"><LinkButton variant="primary" icon={<DownloadSimple size={15} aria-hidden="true" />} href={to}>{textOf(only)}</LinkButton></p>;
          }
        }
        return <p>{children}</p>;
      },
      img: ({ src, alt }) => image(src, alt),
      a: ({ href, children }) => {
        const to = href == null ? null : resolveLink ? resolveLink(href) : /^https?:\/\//i.test(href) ? href : null;
        if (to == null) return <>{children}</>;
        return /^https?:\/\//i.test(to) ? <a href={to} target="_blank" rel="noreferrer">{children}</a> : <a href={to}>{children}</a>;
      },
      code: ({ children }) => <InlineCode>{children}</InlineCode>,
      pre: ({ node }) => {
        const code = elements(node, 'code')[0];
        const classes = code?.properties.className;
        const named = (Array.isArray(classes) ? classes : []).map(String).find(name => name.startsWith('language-'))?.slice('language-'.length);
        return <CodeBlock className="ui-article__code" code={code ? textOf(code).replace(/\n$/, '') : ''} language={resolveCodeLanguage(named)} copy copyIcon="corner" copyLabel={words.copyCode} />;
      },
      table: ({ node, children }) => {
        const headers = elements(elements(node, 'thead')[0], 'th').map(cell => textOf(cell).trim());
        const columns = headers.length;
        const stacked = columns >= STACK_FROM_COLUMNS;
        const table = <Table className={cx('ui-article__table', columns > 1 && !headers[0] && 'ui-article__table--rows', stacked && 'ui-table--stack')}
          label={[words.table, headers.filter(Boolean).join(', ')].filter(Boolean).join(': ')}
          minWidth={stacked ? `var(--ui-article-table-min, ${columns * 10}rem)` : undefined}>{children}</Table>;
        return stacked ? <StackedColumnsProvider>{table}</StackedColumnsProvider> : table;
      },
      thead: ({ children }) => <TableHead>{children}</TableHead>,
      tbody: ({ children }) => <TableBody>{children}</TableBody>,
      tr: ({ children }) => <TableRow>{children}</TableRow>,
      th: ({ children, style }) => <TableHeaderCell style={style}>{children}</TableHeaderCell>,
      td: ({ node, children, style }) => {
        const label = node?.properties.dataLabel;
        return <TableCell top style={style} data-label={typeof label === 'string' ? label : undefined}>{children}</TableCell>;
      },
    };
  }, [headingHref, resolveImage, resolveLink, words]);

  return <article ref={root} lang={lang} className={`ui-article ui-article--${lang}`}>
    <Markdown remarkPlugins={[remarkGfm, remarkArticleTabs, remarkDropComments]} rehypePlugins={[rehypeSlug, rehypeCellLabels]} components={components}>{markdown}</Markdown>
    {after}
  </article>;
}
