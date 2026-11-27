import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ChevronRight, LogOut, PanelLeftClose, PanelLeftOpen,
  Store, X, type LucideIcon,
} from 'lucide-react';

type NavigationItem = { name: string; path: string; icon: LucideIcon; fKey?: number };
type NavigationSection = { id: string; label: string; icon: LucideIcon; items: NavigationItem[] };
interface ClinicSidebarProps {
  primary: NavigationItem[];
  sections: NavigationSection[];
  settings: NavigationItem[];
  activePath?: string;
  shopName: string;
  logoUrl?: string;
  onLogoError: () => void;
  mobileOpen: boolean;
  onClose: () => void;
  onSignOut: () => void;
}

const PREFERENCE_KEY = 'nexsyrus.sidebar.collapsed';

export function ClinicSidebar({ primary, sections, settings, activePath, shopName, logoUrl, onLogoError, mobileOpen, onClose, onSignOut }: ClinicSidebarProps) {
  const [preference, setPreference] = useState<boolean | null>(() => {
    try {
      const saved = localStorage.getItem(PREFERENCE_KEY);
      return saved === 'true' ? true : saved === 'false' ? false : null;
    } catch { return null; }
  });
  const [tablet, setTablet] = useState(() => window.matchMedia('(min-width: 481px) and (max-width: 1100px)').matches);
  const navRef = useRef<HTMLElement>(null);
  const compact = !mobileOpen && (preference ?? tablet);

  const changeCompact = (value: boolean) => {
    setPreference(value);
    try { localStorage.setItem(PREFERENCE_KEY, String(value)); } catch { /* Navigation also works without storage. */ }
  };

  useEffect(() => {
    const media = window.matchMedia('(min-width: 481px) and (max-width: 1100px)');
    const update = () => setTablet(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [activePath, compact]);

  const renderLink = (item: NavigationItem, inMenu = false) => {
    const Icon = item.icon;
    const link = (
      <Link key={item.path} to={item.path}
        aria-label={compact && !inMenu ? item.name : undefined}
        aria-current={activePath === item.path ? 'page' : undefined}
        aria-keyshortcuts={item.fKey ? `F${item.fKey}` : undefined}
        title={compact && !inMenu ? `${item.name}${item.fKey ? ` · F${item.fKey}` : ''}` : undefined}
        className="sidebar-link"
        onClick={mobileOpen ? onClose : undefined}>
        <span className="sidebar-link-icon"><Icon size={18} strokeWidth={1.8} aria-hidden /></span>
        <span className="sidebar-link-label">{item.name}</span>
        {item.fKey && <kbd className="sidebar-shortcut" aria-hidden>F{item.fKey}</kbd>}
      </Link>
    );
    return inMenu ? <DropdownMenu.Item key={item.path} asChild>{link}</DropdownMenu.Item> : link;
  };

  return (
    <aside id="clinic-navigation" className="workspace-sidebar" data-compact={compact}
      role={mobileOpen ? 'dialog' : undefined} aria-modal={mobileOpen || undefined} aria-label="Main navigation">
      <header className="sidebar-brand">
        <Link to="/dashboard" className="sidebar-brand-link" aria-label={`${shopName} · Dashboard`} title={shopName} onClick={onClose}>
          <span className="sidebar-brand-mark">
            {logoUrl ? <img src={logoUrl} alt="" onError={onLogoError} /> : <Store size={21} strokeWidth={1.8} aria-hidden />}
          </span>
          <span className="sidebar-shop-name">{shopName}</span>
        </Link>
        <button type="button" className="sidebar-toggle" onClick={() => changeCompact(!compact)}
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'} title={compact ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!compact}>
          {compact ? <PanelLeftOpen size={17} aria-hidden /> : <PanelLeftClose size={17} aria-hidden />}
        </button>
        <button type="button" className="liquid-menu-close" onClick={onClose} aria-label="Close navigation"><X size={18} aria-hidden /></button>
      </header>

      <nav ref={navRef} className="sidebar-navigation" aria-label="Workspace pages">
        {primary.length > 0 && <section className="sidebar-section" aria-label="Daily workspace">
          <div className="sidebar-links">{primary.map(item => renderLink(item))}</div>
        </section>}
        {sections.map(section => {
          const { items } = section;
          if (!items.length) return null;
          if (!compact) return (
            <section key={section.id} className="sidebar-section" aria-labelledby={`sidebar-heading-${section.id}`}>
              <h2 id={`sidebar-heading-${section.id}`} className="sidebar-section-heading">{section.label}</h2>
              <div className="sidebar-links">{items.map(item => renderLink(item))}</div>
            </section>
          );

          const Icon = section.icon;
          const hasActive = items.some(item => item.path === activePath);
          return (
            <DropdownMenu.Root key={section.id}>
              <DropdownMenu.Trigger asChild>
                <button type="button" className={`sidebar-group-trigger${hasActive ? ' is-active' : ''}`} aria-label={`${section.label} pages`} title={section.label}>
                  <Icon size={19} strokeWidth={1.8} aria-hidden />
                  <ChevronRight size={11} className="sidebar-group-hint" aria-hidden />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="sidebar-flyout" side="right" align="start" sideOffset={10} collisionPadding={12}>
                  <DropdownMenu.Label className="sidebar-flyout-title">{section.label}</DropdownMenu.Label>
                  {items.map(item => renderLink(item, true))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          );
        })}
        {!compact && settings.length > 0 && (
          <section className="sidebar-section" aria-labelledby="sidebar-heading-account">
            <h2 id="sidebar-heading-account" className="sidebar-section-heading">Account</h2>
            <div className="sidebar-links">{settings.map(item => renderLink(item))}</div>
          </section>
        )}
      </nav>

      <footer className="sidebar-footer">
        {compact && settings.length > 0 && <div className="sidebar-links">{settings.map(item => renderLink(item))}</div>}
        <div className="sidebar-footer-bottom">
          <span className="sidebar-workspace-label">Nexsyrus POS</span>
          <button type="button" className="sidebar-sign-out" aria-label="Sign out" title="Sign out" onClick={onSignOut}><LogOut size={16} aria-hidden /><span>Sign out</span></button>
        </div>
      </footer>
    </aside>
  );
}
