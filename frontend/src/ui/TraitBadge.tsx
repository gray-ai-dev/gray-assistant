import type { ReactNode } from 'react';
import { FunnelX, Lock } from '../components/icons';
import { Tooltip } from './Tooltip';
import { cx } from './cx';

export type ModelTrait = 'confidential' | 'uncensored';
const ICONS = { confidential: Lock, uncensored: FunnelX };

/**
 * What Gray offers that other catalogs do not, beside a model's name: a solid pill with its own icon, so it stands
 * clear of the tinted ones around it (New, Incident, Verified). Only for these two traits.
 */
export function TraitBadge({ trait, title, children }: {
  trait: ModelTrait;
  /** A tooltip with what the trait means. */
  title?: string;
  /** The trait's name in the page's language. */
  children: ReactNode;
}) {
  const Icon = ICONS[trait];
  return <Tooltip content={title}>
    <span className={cx('ui-badge', 'ui-badge--trait', `ui-badge--${trait}`)}><Icon weight="bold" aria-hidden="true" />{children}</span>
  </Tooltip>;
}
