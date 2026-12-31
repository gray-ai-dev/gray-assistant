import { useId, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import * as m from 'motion/react-m';
import { MagnifyingGlass, PanelLeftClose, PanelLeftOpen } from '../components/icons';
import { IconButton } from './Button';
import { cx } from './cx';
import { useActiveOptionInView } from './focus';
import { SearchInput } from './Field';
import {
  filterJumpItems,
  nextJumpIndex,
  resolveJumpIndex,
  type ShellJumpItem,
  type ThemePreference,
} from './shell-logic';
import { SlideGroup, useSlide } from './motion';
import { ThemeSwitch } from './ThemeSwitch';
import { Tooltip } from './Tooltip';
import './shell.css';

export type { ShellJumpItem };

export type SidebarNavItem = {
  id: string;
  label: string;
  href: string;
  icon?: ReactNode;
  badge?: ReactNode;
  current?: boolean;
};

export type SidebarNavGroup = {
  id: string;
  heading?: string;
  items: readonly SidebarNavItem[];
};

/** A part of the console with navigation of its own: Console, Provide, Operations. Choosing one replaces the
 *  sidebar's whole list with its pages. */
export type SidebarSpace = {
  id: string;
  label: string;
  href: string;
  icon?: ReactNode;
  current?: boolean;
};

export type SidebarLabels = {
  spaces?: string;
  searchPlaceholder?: string;
  searchLabel?: string;
  railSearchLabel?: string;
  expand?: string;
  collapse?: string;
  empty?: string;
  routeSingular?: string;
  routePlural?: string;
  hint?: string;
  matching?: string;
  theme?: string;
  themeOptions?: Partial<Record<ThemePreference, string>>;
};

export type SidebarProps = {
  brand: ReactNode;
  /** Optional status/surface badge beside the brand (e.g. Operator). */
  badge?: ReactNode;
  /** Optional workspace switcher rendered under the brand header. */
  workspace?: ReactNode;
  groups: readonly SidebarNavGroup[];
  /** The spaces this account may enter, under the workspace switcher; none shown while there is only one. */
  spaces?: readonly SidebarSpace[];
  /** Routes searchable from the sidebar Cmd+K search input. */
  jumpItems?: readonly ShellJumpItem[];
  onJump?: (href: string) => void;
  /** Opens the modal route-jump dialog from the collapsed 64px rail search button. */
  onOpenCommand?: () => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  /** Account menu trigger or Account settings link in the sidebar footer. */
  account?: ReactNode;
  theme: ThemePreference;
  onThemeChange: (next: ThemePreference) => void;
  collapsed?: boolean;
  inDrawer?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  navLabel?: string;
  labels?: SidebarLabels;
  className?: string;
};

/** The height of the fade at the foot of the links (shell.css `.ui-sidebar__scroll`), px: a link under it is not yet in view. */
const SCROLL_FADE = 40;

function SidebarLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: SidebarNavItem;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const slide = useSlide();
  const link = (
    <a
      href={item.href}
      aria-current={item.current ? 'page' : undefined}
      className="ui-sidebar__link"
      onClick={onNavigate}
    >
      {/* The current page's fill, which slides to the next page's link (one Motion layout id per sidebar). */}
      {item.current && <m.span layoutId="current" className="ui-sidebar__current" data-fill="" transition={slide} aria-hidden="true" />}
      {item.icon && <span className="ui-sidebar__icon" aria-hidden="true">{item.icon}</span>}
      <span className="ui-sidebar__label">{item.label}</span>
      {item.badge != null && <span className="ui-sidebar__badge">{item.badge}</span>}
    </a>
  );
  if (!collapsed) return link;
  return <Tooltip content={item.label} side="right">{link}</Tooltip>;
}

/** One space's link in the switch: its label beside its icon, or its icon alone with the label as a tooltip on the rail. */
function SpaceLink({ space, collapsed, onNavigate }: { space: SidebarSpace; collapsed: boolean; onNavigate?: () => void }) {
  const link = <a href={space.href} className="ui-sidebar__space" aria-current={space.current ? 'true' : undefined} aria-label={collapsed ? space.label : undefined} onClick={onNavigate}>
    {space.icon && <span className="ui-sidebar__space-icon" aria-hidden="true">{space.icon}</span>}
    {!collapsed && <span className="ui-sidebar__space-label">{space.label}</span>}
  </a>;
  return collapsed ? <Tooltip content={space.label} side="right">{link}</Tooltip> : link;
}

/**
 * The console sidebar: 280px (256px up to 1360px), a 64px icon rail on a tablet or by choice, and the full width of the
 * phone's navigation sheet. Under the workspace switcher, the spaces (Console, Provide, Operations) when there is more
 * than one; each replaces the list with its own pages. Then Cmd+K route filtering, semantic `<a href>` links, and a
 * pinned footer with the account and ThemeSwitch.
 */
export function Sidebar({
  brand,
  badge,
  workspace,
  groups,
  spaces = [],
  jumpItems = [],
  onJump,
  onOpenCommand,
  searchInputRef,
  account,
  theme,
  onThemeChange,
  collapsed = false,
  inDrawer = false,
  onToggleCollapse,
  onNavigate,
  navLabel = 'Main navigation',
  labels,
  className,
}: SidebarProps) {
  const isRail = collapsed && !inDrawer;
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const localSearchRef = useRef<HTMLInputElement | null>(null);
  const inputRef = searchInputRef ?? localSearchRef;
  const jumpContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();
  const layoutId = useId();

  const matches = useMemo(() => filterJumpItems(jumpItems, query), [jumpItems, query]);
  const activeIndex = useMemo(() => resolveJumpIndex(matches, activeId), [matches, activeId]);
  const showingJump = !isRail && jumpItems.length > 0 && (searchOpen || query.trim().length > 0);
  const activeHref = groups.flatMap(group => group.items).find(item => item.current)?.href;

  // The current page's link in view when the list is taller than the sidebar, including after
  // async workspace/spaces controls mount, the rail collapses and shrinks the scroll container, or an item appears once
  // its own read answers (Private pools, after the config's private_pools_ui) and pushes the current link down.
  const hasWorkspace = Boolean(workspace);
  const spaceCount = spaces.length;
  const itemCount = groups.reduce((sum, group) => sum + group.items.length, 0);
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || showingJump) return;
    const ensureActiveVisible = () => {
      const active = scroller.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;
      const sRect = scroller.getBoundingClientRect();
      const aRect = active.getBoundingClientRect();
      if (aRect.bottom > sRect.bottom - SCROLL_FADE) scroller.scrollTop += aRect.bottom - sRect.bottom + SCROLL_FADE;
      else if (aRect.top < sRect.top) scroller.scrollTop -= sRect.top - aRect.top + 8;
    };
    ensureActiveVisible();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(ensureActiveVisible);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [activeHref, inDrawer, isRail, hasWorkspace, spaceCount, itemCount, showingJump]);

  const commitJump = (href: string) => {
    setQuery('');
    setActiveId(null);
    setSearchOpen(false);
    inputRef.current?.blur();
    onJump?.(href);
    onNavigate?.();
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setQuery('');
      setActiveId(null);
      setSearchOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!showingJump) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setActiveId(current => {
        const index = resolveJumpIndex(matches, current);
        const next = nextJumpIndex(index, event.key, matches.length);
        return next >= 0 ? matches[next]!.id : null;
      });
      return;
    }
    if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      const chosen = matches[activeIndex];
      if (chosen) commitJump(chosen.href);
    }
  };

  const handleSearchContainerBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (jumpContainerRef.current?.contains(event.relatedTarget as Node | null)) return;
    if (query.trim().length === 0) {
      setActiveId(null);
      setSearchOpen(false);
    }
  };

  const activeOptionId = showingJump && activeIndex >= 0 && matches[activeIndex]
    ? `${listboxId}-opt-${matches[activeIndex]!.id}`
    : undefined;
  useActiveOptionInView(activeOptionId, activeIndex);

  return (
    <div
      className={cx(
        'ui-sidebar',
        isRail && 'ui-sidebar--collapsed',
        inDrawer && 'ui-sidebar--drawer',
        className,
      )}
      data-collapsed={isRail ? 'true' : undefined}
    >
      {!inDrawer && (
        <div className="ui-sidebar__header">
          <div className="ui-sidebar__brand-wrap">
            {brand}
            {badge}
          </div>
          {onToggleCollapse && (
            <IconButton
              size="sm"
              label={isRail ? (labels?.expand ?? 'Expand sidebar') : (labels?.collapse ?? 'Collapse sidebar')}
              aria-expanded={!isRail}
              icon={isRail ? <PanelLeftOpen size={17} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}
              onClick={onToggleCollapse}
            />
          )}
        </div>
      )}

      <div
        className="ui-sidebar__controls"
        data-base-ui-swipe-ignore={inDrawer ? '' : undefined}
        ref={jumpContainerRef}
        onBlur={handleSearchContainerBlur}
      >
        {workspace}
        {spaces.length > 1 && (
          <nav aria-label={labels?.spaces ?? 'Spaces'} className="ui-sidebar__spaces">
            {spaces.map(space => <SpaceLink key={space.id} space={space} collapsed={isRail} onNavigate={onNavigate} />)}
          </nav>
        )}
        {jumpItems.length > 0 && (
          isRail ? (
            <IconButton
              size="sm"
              variant="secondary"
              className="ui-sidebar__rail-search"
              label={labels?.railSearchLabel ?? 'Jump to page (⌘K)'}
              icon={<MagnifyingGlass size={16} aria-hidden="true" />}
              onClick={onOpenCommand}
            />
          ) : (
            <SearchInput
              ref={inputRef}
              size="sm"
              className="ui-sidebar__search"
              placeholder={labels?.searchPlaceholder ?? 'Jump to…'}
              // The keycap only where a keyboard is the way in: the phone and tablet drawer showed a desktop shortcut on a
              // touch screen. The shortcut itself still opens the list wherever a keyboard is attached.
              shortcut={inDrawer ? undefined : ['⌘', 'K']}
              aria-label={labels?.searchLabel ?? 'Jump to page'}
              role="combobox"
              aria-expanded={showingJump}
              aria-controls={showingJump ? listboxId : undefined}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              value={query}
              onValueChange={next => {
                setQuery(next);
                setActiveId(null);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              onClear={() => {
                setQuery('');
                setActiveId(null);
                setSearchOpen(true);
              }}
              onKeyDown={handleSearchKeyDown}
            />
          )
        )}

        {showingJump && (
          <div className="ui-jump" onMouseDown={event => event.preventDefault()}>
            <div className="ui-jump__header">
              <span>{matches.length} {matches.length === 1 ? (labels?.routeSingular ?? 'route') : (labels?.routePlural ?? 'routes')}</span>
              <span>{labels?.hint ?? '↵ open · Esc close'}</span>
            </div>
            <div id={listboxId} role="listbox" aria-label={labels?.matching ?? 'Matching pages'} className="ui-jump__list">
              {matches.length === 0 ? (
                <div className="ui-jump__empty">{labels?.empty ?? 'No matching pages.'}</div>
              ) : (
                matches.map((item, index) => {
                  const selected = index === activeIndex;
                  return (
                    <a
                      key={item.id}
                      id={`${listboxId}-opt-${item.id}`}
                      href={item.href}
                      // An option is reached with the arrow keys from the search field, not with Tab.
                      tabIndex={-1}
                      role="option"
                      aria-selected={selected}
                      className={cx('ui-jump__item', selected && 'ui-jump__item--active')}
                      onMouseEnter={() => setActiveId(item.id)}
                      onClick={event => {
                        if (onJump) {
                          event.preventDefault();
                          commitJump(item.href);
                        } else {
                          setQuery('');
                          setActiveId(null);
                          setSearchOpen(false);
                          onNavigate?.();
                        }
                      }}
                    >
                      <span className="ui-jump__item-label">{item.label}</span>
                      <span className="ui-jump__item-group">{item.group}</span>
                    </a>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {!showingJump && (
        <div ref={scrollRef} className="ui-sidebar__scroll">
          <SlideGroup id={layoutId}><nav aria-label={navLabel} className="ui-sidebar__nav">
            {groups.map(group => (
              <div key={group.id} className="ui-sidebar__group">
                {group.heading && <p className="ui-sidebar__heading">{group.heading}</p>}
                {group.items.map(item => (
                  <SidebarLink key={item.id} item={item} collapsed={isRail} onNavigate={onNavigate} />
                ))}
              </div>
            ))}
          </nav></SlideGroup>
        </div>
      )}

      <div className="ui-sidebar__footer" data-base-ui-swipe-ignore={inDrawer ? '' : undefined}>
        {account}
        <ThemeSwitch value={theme} onValueChange={onThemeChange} compact={isRail} label={labels?.theme} optionLabels={labels?.themeOptions} />
      </div>
    </div>
  );
}
