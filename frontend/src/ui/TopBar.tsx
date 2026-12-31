import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CaretLeft, CaretRight, Menu as MenuIcon } from '../components/icons';
import { useLocale } from '../runtime/locale-context';
import { IconButton } from './Button';
import { cx } from './cx';
import { FixedLayer } from './popup';
import { compactCrumbs, type TopBarCrumb } from './shell-logic';
import './shell.css';

export type { TopBarCrumb };

export type TopBarProps = {
  crumbs: readonly TopBarCrumb[];
  /** Leading brand slot for minimal auth shells without a sidebar. */
  brand?: ReactNode;
  /** Opens the mobile navigation sheet on viewports below 1024px. */
  onMenu?: () => void;
  menuOpen?: boolean;
  menuLabel?: string;
  breadcrumbLabel?: string;
  /** Right utility slot: sign-in CTA, status indicator, or mobile workspace switcher. */
  actions?: ReactNode;
  className?: string;
};

/**
 * Sticky console breadcrumb header inside the frosted frame. Uses semantic `<a href>`
 * links for ancestor crumbs, retains parent context on narrow screens via a compact
 * back-crumb, and publishes its live height to `--appbar-height` for sticky page rails.
 */
export function TopBar({
  crumbs,
  brand,
  onMenu,
  menuOpen = false,
  menuLabel = 'Toggle navigation',
  breadcrumbLabel = 'Breadcrumb',
  actions,
  className,
}: TopBarProps) {
  const { locale } = useLocale();
  const barRef = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const header = barRef.current;
    if (!header) return;
    const sync = () => {
      const rect = header.getBoundingClientRect();
      document.documentElement.style.setProperty('--appbar-height', `${rect.height}px`);
      setNarrow(rect.width > 0 && rect.width < 600);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--appbar-height');
    };
  }, []);

  const { back, items } = compactCrumbs(crumbs, narrow);

  return (
    <FixedLayer>
      <header ref={barRef} className={cx('ui-topbar', className)}>
        <div className="ui-topbar__start">
          {onMenu && (
            <IconButton
              size="sm"
              className="ui-topbar__menu"
              label={menuLabel}
              icon={<MenuIcon size={18} aria-hidden="true" />}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={onMenu}
            />
          )}
          {brand}
          {crumbs.length > 0 && (
            <nav aria-label={breadcrumbLabel} className="ui-topbar__nav">
              <ol className="ui-topbar__crumbs">
                {/* Narrow: the current page alone (as in the design file below 900px), after an arrow to its parent.
                    A labelled parent beside it left too little room and the two overlapped on phones. */}
                {back && (
                  <li className="ui-topbar__item ui-topbar__item--back">
                    {back.href ? (
                      <a href={back.href} className="ui-topbar__back" aria-label={locale === 'zh' ? `返回${back.label}` : `Back to ${back.label}`}>
                        <CaretLeft size={16} aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="ui-topbar__back" aria-hidden="true">
                        <CaretLeft size={16} />
                      </span>
                    )}
                  </li>
                )}
                {items.map((crumb, index) => {
                  const isCurrent = index === items.length - 1;
                  const cls = cx('ui-topbar__crumb', isCurrent && 'ui-topbar__crumb--current');
                  return (
                    <li key={crumb.id} className={cx('ui-topbar__item', isCurrent && 'ui-topbar__item--current')}>
                      {index > 0 && <CaretRight size={13} className="ui-topbar__sep" aria-hidden="true" />}
                      {!isCurrent && crumb.href ? (
                        <a href={crumb.href} className={cls}>
                          <span className="ui-topbar__crumb-text">{crumb.label}</span>
                        </a>
                      ) : (
                        <span className={cls} aria-current={isCurrent ? 'page' : undefined}>
                          <span className="ui-topbar__crumb-text">{crumb.label}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </nav>
          )}
        </div>
        {actions && <div className="ui-topbar__actions">{actions}</div>}
      </header>
    </FixedLayer>
  );
}
