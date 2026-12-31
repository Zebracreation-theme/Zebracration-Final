import { useState } from 'react';
import { Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import type { AppView } from '../types/store';

interface HeaderProps {
  currentView: AppView;
  cartCount: number;
  onNavigate: (view: AppView) => void;
  onOpenSearch: () => void;
  onOpenCart: () => void;
}

const NAV_ITEMS: { label: string; view: AppView; matchHandle?: string }[] = [
  { label: 'Home', view: { name: 'home' } },
  {
    label: 'Teacher Dresses',
    view: { name: 'collection', handle: 'skater-dresses-zebra-creation' },
    matchHandle: 'skater-dresses-zebra-creation',
  },
  {
    label: 'Subjects',
    view: { name: 'collection', handle: 'math-teacher-clothing' },
    matchHandle: 'math-teacher-clothing',
  },
  {
    label: 'Occasion Edit',
    view: { name: 'collection', handle: 'event-dress' },
    matchHandle: 'event-dress',
  },
  {
    label: 'All Styles',
    view: { name: 'collection', handle: 'all' },
    matchHandle: 'all',
  },
  { label: 'Contact', view: { name: 'contact' } },
];

export function Header({
  currentView,
  cartCount,
  onNavigate,
  onOpenSearch,
  onOpenCart,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isActive = (item: (typeof NAV_ITEMS)[number]) => {
    if (item.view.name === 'home' && currentView.name === 'home') return true;
    if (item.view.name === 'contact' && currentView.name === 'contact') return true;
    if (
      item.matchHandle &&
      currentView.name === 'collection' &&
      currentView.handle === item.matchHandle
    ) {
      return true;
    }
    return false;
  };

  return (
    <>
      <div className="zc-announcement">Find the print that feels like you.</div>

      <header className="zc-header">
        <div className="zc-container zc-header__inner">
          <button
            type="button"
            className="zc-icon-btn zc-mobile-menu-btn"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu size={21} strokeWidth={1.75} />
          </button>

          <button
            type="button"
            className="zc-logo"
            onClick={() => onNavigate({ name: 'home' })}
            aria-label="Zebra Creation Home"
          >
            <span className="zc-logo__mark" aria-hidden="true">
              Z
            </span>
            <span className="zc-logo__text">Zebra Creation</span>
          </button>

          <nav className="zc-nav" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.label}
                type="button"
                className={`zc-nav__link ${isActive(item) ? 'zc-nav__link--active' : ''}`}
                onClick={() => onNavigate(item.view)}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="zc-header__actions">
            <button
              type="button"
              className="zc-icon-btn"
              aria-label="Search catalog"
              onClick={onOpenSearch}
            >
              <Search size={19} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="zc-icon-btn"
              aria-label="Account and order tracking"
              onClick={() => onNavigate({ name: 'account' })}
            >
              <User size={19} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="zc-icon-btn"
              aria-label={`Shopping bag with ${cartCount} items`}
              onClick={onOpenCart}
            >
              <ShoppingBag size={19} strokeWidth={1.75} />
              {cartCount > 0 && <span className="zc-cart-badge">{cartCount}</span>}
            </button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <div
          className="zc-backdrop"
          style={{ justifyContent: 'flex-start' }}
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="zc-drawer zc-drawer--left"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Mobile navigation"
          >
            <div className="zc-drawer__head">
              <span className="zc-logo__text">Zebra Creation</span>
              <button
                type="button"
                className="zc-icon-btn"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="zc-drawer__body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    onNavigate(item.view);
                    setMobileMenuOpen(false);
                  }}
                  style={{
                    background: isActive(item) ? 'var(--zc-lilac)' : 'transparent',
                    border: 0,
                    borderRadius: 12,
                    padding: '14px 16px',
                    textAlign: 'left',
                    fontSize: '0.96rem',
                    fontWeight: 600,
                    color: isActive(item) ? 'var(--zc-primary)' : 'var(--zc-ink)',
                    cursor: 'pointer',
                  }}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  onNavigate({ name: 'account' });
                  setMobileMenuOpen(false);
                }}
                style={{
                  background: currentView.name === 'account' ? 'var(--zc-lilac)' : 'transparent',
                  border: 0,
                  borderRadius: 12,
                  padding: '14px 16px',
                  textAlign: 'left',
                  fontSize: '0.96rem',
                  fontWeight: 600,
                  color: currentView.name === 'account' ? 'var(--zc-primary)' : 'var(--zc-ink)',
                  cursor: 'pointer',
                }}
              >
                Account &amp; Track Order
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
