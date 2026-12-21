import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';
import { Section } from './Layout';
import { Text } from './Text';
import './settings.css';

/** A bordered list of settings, one row per child, separated by dividers.
 *  Children are `SettingsRow`s, `Switch`es, or any block that reads as a row
 *  (a confirmation form, a status line). `danger` marks destructive settings. */
export function SettingsList({ tone = 'default', className, children, ...rest }: HTMLAttributes<HTMLDivElement> & { tone?: 'default' | 'danger' }) {
  return <div className={cx('ui-settings', tone === 'danger' && 'ui-settings--danger', className)} {...rest}>{children}</div>;
}

/** One setting: its name and a short explanation at the start, its control at
 *  the end of the row (under the text on phones). Selects and text inputs in
 *  the control share one width, so the rows of a list line up. */
export function SettingsRow({ title, description, level = 3, details, children }: {
  title: ReactNode;
  description?: ReactNode;
  /** Heading level of the title (default 3, under a section's h2). */
  level?: 3 | 4;
  /** Full-width content under the title and control, e.g. a preview of what the current value does. */
  details?: ReactNode;
  /** The control: a select, a button, a small inline form. */
  children?: ReactNode;
}) {
  const Heading = `h${level}` as const;
  return <div className="ui-settings-row">
    <div className="ui-settings-row__text">
      <Heading className="ui-settings-row__title">{title}</Heading>
      {description != null && <p className="ui-settings-row__description">{description}</p>}
    </div>
    {children != null && <div className="ui-settings-row__control">{children}</div>}
    {details != null && details !== false && <div className="ui-settings-row__details">{details}</div>}
  </div>;
}

/** A titled group of settings: a section heading (`id` on it, which also names the section), an optional `lead` under
 *  it, `status` at its end reporting the group's last save, and the rows in one `SettingsList`.
 *  Settings groups are interactive form cards (often stacked below the mobile fold or targeted by hash anchors), so
 *  they render immediately without scroll-reveal opacity hiding (`resolve={false}` by default). */
export function SettingsGroup({ id, title, lead, status, danger, resolve = false, children }: {
  id: string;
  title: string;
  lead?: string;
  status?: string;
  danger?: boolean;
  resolve?: boolean;
  children: ReactNode;
}) {
  return <Section className="ui-settings-group" aria-labelledby={id} headingId={id} title={title} description={lead} resolve={resolve}
    actions={status !== undefined && <Text as="span" size="meta" tone="muted" role="status">{status}</Text>}>
    <SettingsList tone={danger ? 'danger' : 'default'}>{children}</SettingsList>
  </Section>;
}
