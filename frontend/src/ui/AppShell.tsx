import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { cx } from './cx';
import { Dialog } from './Dialog';
import { Drawer } from './Drawer';
import { SearchInput } from './Field';
import { FixedLayer } from './popup';
import { useActiveOptionInView } from './focus';
import { filterJumpItems, nextJumpIndex, resolveJumpIndex, type ShellJumpItem, type TopBarCrumb } from './shell-logic';
import { TopBar } from './TopBar';
import './shell.css';

export type SidebarSlotContext = {
  collapsed: boolean;
  inDrawer: boolean;
  onToggleCollapse?: () => void;
  onNavigate: () => void;
  onOpenCommand: () => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
};

export type AppShellLabels = {
  sidebar?: string;
  drawerTitle?: string;
  menu?: string;
  breadcrumb?: string;
  commandTitle?: string;
  commandPlaceholder?: string;
  commandLabel?: string;
  commandList?: string;
  commandEmpty?: string;
};

export type AppShellProps = {
  /** Renders the sidebar for desktop, tablet rail, and mobile drawer. Omitted when `variant="auth"`. */
  sidebar?: (ctx: SidebarSlotContext) => ReactNode;
  /** Header shown inside the mobile drawer beside its Close button (e.g. BrandMark + BrandWordmark). */
  drawerHeader?: ReactNode;
  /** TopBar brand slot when `variant="auth"` renders without a sidebar. */
  authBrand?: ReactNode;
  crumbs: readonly TopBarCrumb[];
  /** Right utility slot in TopBar (desktop + mobile); function form receives viewport flags so narrow bars can omit controls already in the drawer. */
  topBarActions?: ReactNode | ((ctx: { isMobile: boolean; isCompact: boolean }) => ReactNode);
  /** Extra utility slot rendered inside TopBar only on mobile (< 1024px), e.g. compact workspace switcher. */
  mobileTopBarActions?: ReactNode;
  /** Banners rendered inside the frosted frame under TopBar (pending invites, account notices). */
  banner?: ReactNode;
  /** All jumpable routes for Cmd+K quick navigation. */
  jumpItems?: readonly ShellJumpItem[];
  onJump?: (href: string) => void;
  /** Tells when the reader leaves for another page, which closes the mobile drawer; returns the way to stop. Not when that
   *  page is shown: it can arrive seconds later, over a drawer the reader has opened again. */
  watchNavigation?: (started: () => void) => () => void;
  variant?: 'console' | 'auth';
  /** `paper`: the frame is a plain sheet, the docs' (no translucent gradient). */
  surface?: 'frame' | 'paper';
  labels?: AppShellLabels;
  className?: string;
  children: ReactNode;
};

function useMediaMatches(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/**
 * Calibrated frosted-frame console shell:
 * - Desktop (>= 1280px): 280px sticky left Sidebar + frosted frame (`overflow: clip`)
 * - Tablet (1024-1279px): collapsible 64px icon rail by default so wide tables stay unclipped
 * - Mobile (< 1024px): compact TopBar with menu trigger opening a `FixedLayer`-safe Base UI Drawer
 * - Auth (`variant="auth"`): centered minimal frame without sidebar chrome
 */
export function AppShell({
  sidebar,
  drawerHeader,
  authBrand,
  crumbs,
  topBarActions,
  mobileTopBarActions,
  banner,
  jumpItems = [],
  onJump,
  watchNavigation,
  variant = 'console',
  surface = 'frame',
  labels,
  className,
  children,
}: AppShellProps) {
  const isMobile = useMediaMatches('(max-width: 1023px)');
  const isCompact = useMediaMatches('(max-width: 600px)');
  const isTablet = useMediaMatches('(min-width: 1024px) and (max-width: 1279px)');
  const [collapsed, setCollapsed] = useState(() => isTablet);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandActiveId, setCommandActiveId] = useState<string | null>(null);
  const sidebarSearchRef = useRef<HTMLInputElement | null>(null);
  const commandInputRef = useRef<HTMLInputElement | null>(null);
  const commandListId = useId();

  useEffect(() => {
    setCollapsed(isTablet);
  }, [isTablet]);

  useEffect(() => {
    if (!isMobile) setMobileOpen(false);
  }, [isMobile]);

  useEffect(() => watchNavigation?.(() => setMobileOpen(false)), [watchNavigation]);

  const openCommand = useCallback(() => {
    setCommandQuery('');
    setCommandActiveId(null);
    setCommandOpen(true);
  }, []);

  // Attach synchronously on commit so Cmd/Ctrl+K is live as soon as the sidebar search or rail paints.
  useLayoutEffect(() => {
    if (jumpItems.length === 0) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      if (variant === 'console' && !isMobile && !collapsed && sidebarSearchRef.current) {
        sidebarSearchRef.current.focus();
        sidebarSearchRef.current.select();
        return;
      }
      setMobileOpen(false);
      openCommand();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [jumpItems.length, variant, isMobile, collapsed, openCommand]);

  const commandMatches = useMemo(() => filterJumpItems(jumpItems, commandQuery), [jumpItems, commandQuery]);
  const commandIndex = useMemo(() => resolveJumpIndex(commandMatches, commandActiveId), [commandMatches, commandActiveId]);

  const commitCommand = (href: string) => {
    setCommandOpen(false);
    setCommandQuery('');
    setCommandActiveId(null);
    onJump?.(href);
  };

  const handleCommandKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setCommandActiveId(current => {
        const index = resolveJumpIndex(commandMatches, current);
        const next = nextJumpIndex(index, event.key, commandMatches.length);
        return next >= 0 ? commandMatches[next]!.id : null;
      });
      return;
    }
    if (event.key === 'Enter' && commandIndex >= 0) {
      event.preventDefault();
      const chosen = commandMatches[commandIndex];
      if (chosen) commitCommand(chosen.href);
    }
  };

  const showSidebar = variant === 'console' && !!sidebar;
  const baseTopBarActions = typeof topBarActions === 'function' ? topBarActions({ isMobile, isCompact }) : topBarActions;
  const resolvedTopBarActions = isMobile && mobileTopBarActions ? (
    <>
      {mobileTopBarActions}
      {baseTopBarActions}
    </>
  ) : baseTopBarActions;

  const activeCommandId = commandIndex >= 0 && commandMatches[commandIndex]
    ? `${commandListId}-opt-${commandMatches[commandIndex]!.id}`
    : undefined;
  useActiveOptionInView(commandOpen ? activeCommandId : undefined, commandIndex);

  return (
    <div className={cx('ui-shell', variant === 'auth' && 'ui-shell--auth', surface === 'paper' && 'ui-shell--paper', className)}>
      {showSidebar && !isMobile && (
        <aside className="ui-shell__side" aria-label={labels?.sidebar ?? 'Console sidebar'}>
          <FixedLayer>
            {sidebar({
              collapsed,
              inDrawer: false,
              onToggleCollapse: () => setCollapsed(value => !value),
              onNavigate: () => {},
              onOpenCommand: openCommand,
              searchInputRef: sidebarSearchRef,
            })}
          </FixedLayer>
        </aside>
      )}

      <div className="ui-shell__frame">
        <TopBar
          crumbs={crumbs}
          brand={variant === 'auth' ? authBrand : undefined}
          onMenu={showSidebar && isMobile ? () => setMobileOpen(true) : undefined}
          menuOpen={mobileOpen}
          menuLabel={labels?.menu}
          breadcrumbLabel={labels?.breadcrumb}
          actions={resolvedTopBarActions}
        />
        {banner && <div className="ui-shell__banner">{banner}</div>}
        <main id="main" tabIndex={-1} className="ui-shell__main">
          {children}
        </main>
      </div>

      {showSidebar && isMobile && (
        <Drawer
          open={mobileOpen}
          onOpenChange={setMobileOpen}
          side="start"
          title={labels?.drawerTitle ?? 'Menu'}
          header={drawerHeader}
        >
          {sidebar({
            collapsed: false,
            inDrawer: true,
            onNavigate: () => setMobileOpen(false),
            onOpenCommand: () => {
              setMobileOpen(false);
              openCommand();
            },
            searchInputRef: sidebarSearchRef,
          })}
        </Drawer>
      )}

      {jumpItems.length > 0 && (
        <Dialog
          open={commandOpen}
          onOpenChange={setCommandOpen}
          title={labels?.commandTitle ?? 'Jump to page'}
          className="ui-jump-dialog"
          initialFocus={commandInputRef}
          dismissible
        >
          <div className="ui-jump">
            <SearchInput
              ref={commandInputRef}
              autoFocus
              placeholder={labels?.commandPlaceholder ?? 'Search pages…'}
              aria-label={labels?.commandLabel ?? 'Search pages'}
              role="combobox"
              aria-expanded={commandOpen}
              aria-controls={commandListId}
              aria-activedescendant={activeCommandId}
              aria-autocomplete="list"
              value={commandQuery}
              onValueChange={next => {
                setCommandQuery(next);
                setCommandActiveId(null);
              }}
              onClear={() => {
                setCommandQuery('');
                setCommandActiveId(null);
              }}
              onKeyDown={handleCommandKeyDown}
            />
            <div id={commandListId} role="listbox" aria-label={labels?.commandList ?? 'Available pages'} className="ui-jump__list">
              {commandMatches.length === 0 ? (
                <div className="ui-jump__empty">{labels?.commandEmpty ?? 'No matching pages.'}</div>
              ) : (
                commandMatches.map((item, index) => {
                  const selected = index === commandIndex;
                  return (
                    <a
                      key={item.id}
                      id={`${commandListId}-opt-${item.id}`}
                      href={item.href}
                      // An option is reached with the arrow keys from the search field, not with Tab.
                      tabIndex={-1}
                      role="option"
                      aria-selected={selected}
                      className={cx('ui-jump__item', selected && 'ui-jump__item--active')}
                      onMouseEnter={() => setCommandActiveId(item.id)}
                      onClick={event => {
                        if (onJump) {
                          event.preventDefault();
                          commitCommand(item.href);
                        } else {
                          setCommandOpen(false);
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
        </Dialog>
      )}
    </div>
  );
}
