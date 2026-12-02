import { isValidElement, type ReactNode } from 'react';

/**
 * The words of a label that may be a node: its text, a term's words without its definition (an `InfoTip`'s `term`),
 * the words of what an element holds. A `Stat` names its placeholder with them; a `TimeChart` names its plot and its
 * hidden table, where a definition's button would be heard twice or reached in a hidden table.
 */
export function wordsOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(wordsOf).join('');
  if (isValidElement<{ term?: ReactNode; children?: ReactNode }>(node)) return wordsOf(node.props.term ?? node.props.children);
  return '';
}
