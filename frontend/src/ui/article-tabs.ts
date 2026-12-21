// Remark plugin that turns `<!-- tabs label="..." --> ... <!-- /tabs -->` blocks (split at `###` headings)
// into `<div data-article-tabs="...">` containers holding `<div data-article-tab="...">` panels before comment
// stripping removes HTML comments. Pure mdast transform, so `node --test` loads it cleanly.

type MdNode = {
  type: string;
  depth?: number;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, string> };
};

function textOf(node: MdNode): string {
  if (typeof node.value === 'string') return node.value;
  return node.children ? node.children.map(textOf).join('') : '';
}

function parseTabsStart(node: MdNode): string | null {
  if (node.type !== 'html') return null;
  const raw = node.value?.trim() ?? '';
  const m = /^<!--\s*tabs(?:\s+label=(?:"([^"]*)"|'([^']*)'))?\s*-->$/i.exec(raw);
  if (!m) return null;
  return (m[1] ?? m[2] ?? 'Options').trim() || 'Options';
}

function isTabsEnd(node: MdNode): boolean {
  if (node.type !== 'html') return false;
  return /^<!--\s*\/tabs\s*-->$/i.test(node.value?.trim() ?? '');
}

function buildTabsNode(label: string, body: MdNode[]): MdNode {
  const panels: { title: string; children: MdNode[] }[] = [];
  for (const child of body) {
    if (child.type === 'heading' && child.depth === 3) {
      panels.push({ title: textOf(child).trim() || `Tab ${panels.length + 1}`, children: [] });
    } else if (panels.length > 0) {
      panels[panels.length - 1]!.children.push(child);
    }
  }
  if (!panels.length) {
    return {
      type: 'blockquote',
      children: body,
      data: { hName: 'div', hProperties: {} },
    };
  }
  return {
    type: 'blockquote',
    data: { hName: 'div', hProperties: { 'data-article-tabs': label } },
    children: panels.map(panel => ({
      type: 'blockquote',
      data: { hName: 'div', hProperties: { 'data-article-tab': panel.title } },
      children: panel.children,
    })),
  };
}

function transformChildren(children: MdNode[]): MdNode[] {
  const out: MdNode[] = [];
  for (let i = 0; i < children.length; i++) {
    const node = children[i]!;
    const label = parseTabsStart(node);
    if (label !== null) {
      let end = -1;
      for (let j = i + 1; j < children.length; j++) {
        if (isTabsEnd(children[j]!)) {
          end = j;
          break;
        }
      }
      if (end !== -1) {
        const inner = transformChildren(children.slice(i + 1, end));
        out.push(buildTabsNode(label, inner));
        i = end;
        continue;
      }
    }
    if (node.children) node.children = transformChildren(node.children);
    out.push(node);
  }
  return out;
}

/** Converts `<!-- tabs -->` sections into structured tab containers for `ArticleContent`. */
export function remarkArticleTabs() {
  return (tree: MdNode) => {
    if (tree.children) tree.children = transformChildren(tree.children);
  };
}
