import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { BTS_CLOTHING_CATEGORIES, BTS_DESIGN_COLLECTIONS, BTS_TEACHER_ROLES } from '../data/catalog';
import type { AppView, CategoryRecord } from '../types/store';

interface HeaderProps {
  currentView: AppView;
  categories?: CategoryRecord[];
  currentSeason?: 'spring' | 'summer' | 'fall' | 'winter';
  cartCount: number;
  favoritesCount?: number;
  onNavigate: (view: AppView) => void;
  onOpenSearch: () => void;
  onOpenFavorites?: () => void;
  onOpenCart: () => void;
}

type NavKey = 'dresses' | 'tops' | 'leggings' | 'bottoms' | 'styles' | 'back-to-school';

const NAV_ITEMS: { key: NavKey; label: string; view: AppView }[] = [
  { key: 'dresses', label: 'Dresses', view: { name: 'collection', handle: 'dresses' } },
  { key: 'tops', label: 'Tops', view: { name: 'collection', handle: 'tops' } },
  { key: 'leggings', label: 'Leggings', view: { name: 'collection', handle: 'leggings' } },
  { key: 'bottoms', label: 'Bottoms', view: { name: 'collection', handle: 'bottoms' } },
  { key: 'styles', label: 'Shop by Style', view: { name: 'styles' } },
  { key: 'back-to-school', label: 'Back to School', view: { name: 'back-to-school' } },
];

const PROMO_BANNER_STORAGE_KEY = 'zc_teacher_promo_dismissed_v1';

function readPromoDismissed(): boolean {
  try {
    return window.localStorage.getItem(PROMO_BANNER_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function Header({
  currentView,
  categories = [],
  currentSeason = 'fall',
  cartCount,
  favoritesCount = 0,
  onNavigate,
  onOpenSearch,
  onOpenFavorites,
  onOpenCart,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openMega, setOpenMega] = useState<NavKey | null>(null);
  const [openAccordion, setOpenAccordion] = useState<NavKey | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const [promoDismissed, setPromoDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return readPromoDismissed();
  });

  const handleDismissPromo = () => {
    setPromoDismissed(true);
    try {
      window.localStorage.setItem(PROMO_BANNER_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMega(null);
        setMobileMenuOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMega(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const deptChildren = useMemo(() => {
    const map: Record<string, CategoryRecord[]> = {};
    for (const key of ['dresses', 'tops', 'leggings', 'bottoms']) {
      const parent = categories.find((c) => c.slug === key);
      if (!parent) {
        map[key] = [];
        continue;
      }
      map[key] = categories
        .filter((c) => c.parentId === parent.id && c.status === 'published' && (c.productCount ?? 0) > 0)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return map;
  }, [categories]);

  const aestheticLinks = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'style' && c.status === 'published')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const seasonalLinks = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'season' && c.status === 'published')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const campaignLinks = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'campaign' && c.status === 'published')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const isActive = (item: (typeof NAV_ITEMS)[number]) => {
    if (item.key === 'styles' && currentView.name === 'styles') return true;
    if (item.key === 'back-to-school' && currentView.name === 'back-to-school') return true;
    if (currentView.name === 'collection') {
      if (currentView.handle === item.key) return true;
      const matched = categories.find((c) => c.slug === currentView.handle);
      if (matched?.parentId) {
        const parent = categories.find((c) => c.id === matched.parentId);
        if (parent?.slug === item.key) return true;
      }
    }
    return false;
  };

  const go = (view: AppView) => {
    setOpenMega(null);
    setMobileMenuOpen(false);
    onNavigate(view);
  };

  const renderMegaContent = (key: NavKey) => {
    if (key === 'dresses' || key === 'tops' || key === 'leggings' || key === 'bottoms') {
      const subs = deptChildren[key] ?? [];
      const fallbackTitle = key.charAt(0).toUpperCase() + key.slice(1);
      return (
        <div className="zc-mega__grid zc-mega__grid--dept">
          <div>
            <p className="zc-mega__heading">{fallbackTitle} Silhouettes</p>
            <div className="zc-mega__links">
              <button
                type="button"
                className="zc-mega__link zc-mega__link--bold"
                onClick={() => go({ name: 'collection', handle: key })}
              >
                Shop All {fallbackTitle}
              </button>
              {subs.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  className="zc-mega__link"
                  onClick={() => go({ name: 'collection', handle: sub.slug })}
                >
                  <span>{sub.name}</span>
                  <small className="zc-tabular">{sub.productCount ?? 0}</small>
                </button>
              ))}
              {key === 'dresses' && (
                <button
                  type="button"
                  className="zc-mega__link"
                  onClick={() => go({ name: 'collection', handle: 'event-dress' })}
                >
                  Occasion Edit
                </button>
              )}
            </div>
          </div>

          <div>
            <p className="zc-mega__heading">Popular Styles</p>
            <div className="zc-mega__links">
              {aestheticLinks.slice(0, 6).map((style) => (
                <button
                  key={style.id}
                  type="button"
                  className="zc-mega__link"
                  onClick={() => go({ name: 'collection', handle: style.slug })}
                >
                  {style.name}
                </button>
              ))}
            </div>
          </div>

          <div className="zc-mega__promo">
            <p className="zc-mega__heading">Educator Destination</p>
            <p className="zc-mega__copy">
              Shopping for the classroom? Explore verified educator silhouettes organized by role
              and teaching subject.
            </p>
            <button
              type="button"
              className="zc-btn zc-btn--sm"
              onClick={() => go({ name: 'back-to-school' })}
            >
              Visit Back to School
            </button>
          </div>
        </div>
      );
    }

    if (key === 'styles') {
      return (
        <div className="zc-mega__grid zc-mega__grid--styles">
          <div>
            <p className="zc-mega__heading">Fashion Aesthetics</p>
            <div className="zc-mega__links zc-mega__links--2col">
              {aestheticLinks.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  className="zc-mega__link"
                  onClick={() => go({ name: 'collection', handle: style.slug })}
                >
                  <span>{style.name}</span>
                  <small className="zc-tabular">{style.productCount ?? 0}</small>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="zc-mega__heading">Seasonal Edits</p>
            <div className="zc-mega__links">
              {seasonalLinks.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="zc-mega__link"
                  onClick={() => go({ name: 'collection', handle: s.slug })}
                >
                  <span>
                    {s.name}
                    {s.slug === currentSeason ? ' · Now' : ''}
                  </span>
                </button>
              ))}
            </div>
            {campaignLinks.filter((c) => c.isActiveNow !== false).length > 0 && (
              <>
                <p className="zc-mega__heading" style={{ marginTop: 14 }}>
                  Featured Events
                </p>
                <div className="zc-mega__links">
                  {campaignLinks
                    .filter((c) => c.isActiveNow !== false)
                    .map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="zc-mega__link"
                        onClick={() =>
                          c.slug === 'back-to-school'
                            ? go({ name: 'back-to-school' })
                            : go({ name: 'collection', handle: c.slug })
                        }
                      >
                        <span>{c.name}</span>
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="zc-mega__grid zc-mega__grid--bts">
        <div>
          <p className="zc-mega__heading">Shop Teacher Clothing</p>
          <div className="zc-mega__links">
            <button
              type="button"
              className="zc-mega__link zc-mega__link--bold"
              onClick={() => go({ name: 'back-to-school' })}
            >
              Back to School Hub
            </button>
            {BTS_CLOTHING_CATEGORIES.map((item) => (
              <button
                key={item.key}
                type="button"
                className="zc-mega__link"
                onClick={() => go({ name: 'back-to-school', garment: item.key })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="zc-mega__heading">Shop by Teacher Role</p>
          <div className="zc-mega__links zc-mega__links--2col">
            {BTS_TEACHER_ROLES.slice(0, 8).map((role) => (
              <button
                key={role.key}
                type="button"
                className="zc-mega__link"
                onClick={() => go({ name: 'back-to-school', role: role.key })}
              >
                {role.label.replace(' Teachers', '')}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="zc-mega__heading">Design Collections</p>
          <div className="zc-mega__links">
            {BTS_DESIGN_COLLECTIONS.slice(0, 6).map((design) => (
              <button
                key={design.key}
                type="button"
                className="zc-mega__link"
                onClick={() => go({ name: 'back-to-school', design: design.key })}
              >
                {design.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div ref={headerRef}>
      {!promoDismissed && (
        <div
          className="zc-announcement"
          role="region"
          aria-label="Seasonal US teacher edits"
        >
          <div className="zc-announcement__content">
            <span className="zc-announcement__title">USA Shipping · USD Pricing</span>
            <span className="zc-announcement__sep" aria-hidden="true">·</span>
            <span className="zc-announcement__detail">
              Verified print-on-demand styles in sizes XS–2XL
            </span>
            <span className="zc-announcement__sep zc-announcement__detail" aria-hidden="true">·</span>
            <button
              type="button"
              className="zc-announcement__link"
              onClick={() => go({ name: 'back-to-school' })}
            >
              Shop Back to School
            </button>
          </div>
          <button
            type="button"
            className="zc-announcement__close"
            aria-label="Dismiss promotional banner"
            onClick={handleDismissPromo}
          >
            <X size={15} strokeWidth={2} />
          </button>
        </div>
      )}

      <header
        className="zc-header"
        onMouseLeave={() => setOpenMega(null)}
      >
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
            onClick={() => go({ name: 'home' })}
            aria-label="Zebra Creation Home"
          >
            <span className="zc-logo__mark" aria-hidden="true">
              Z
            </span>
            <span className="zc-logo__text">Zebra Creation</span>
          </button>

          <nav className="zc-nav" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const megaOpen = openMega === item.key;
              return (
                <div
                  key={item.key}
                  className="zc-nav__item"
                  onMouseEnter={() => setOpenMega(item.key)}
                >
                  <button
                    type="button"
                    className={`zc-nav__link zc-nav__link--mega ${isActive(item) ? 'zc-nav__link--active' : ''}`}
                    aria-expanded={megaOpen}
                    aria-haspopup="menu"
                    onClick={() => go(item.view)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setOpenMega(item.key);
                      }
                    }}
                  >
                    <span>{item.label}</span>
                  </button>
                </div>
              );
            })}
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
            {onOpenFavorites && (
              <button
                type="button"
                className="zc-icon-btn"
                aria-label={`Saved wishlist (${favoritesCount})`}
                onClick={onOpenFavorites}
              >
                <Heart size={19} strokeWidth={1.75} />
                {favoritesCount > 0 && <span className="zc-cart-badge">{favoritesCount}</span>}
              </button>
            )}
            <button
              type="button"
              className="zc-icon-btn"
              aria-label="Account and order tracking"
              onClick={() => go({ name: 'account' })}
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

        {openMega && (
          <div className="zc-mega" role="menu" aria-label={`${openMega} menu`}>
            <div className="zc-container">{renderMegaContent(openMega)}</div>
          </div>
        )}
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
            <div className="zc-drawer__body zc-mobile-nav">
              {NAV_ITEMS.map((item) => {
                const expanded = openAccordion === item.key;
                const subs =
                  item.key === 'styles'
                    ? aestheticLinks.map((c) => ({ label: c.name, view: { name: 'collection', handle: c.slug } as AppView }))
                    : item.key === 'back-to-school'
                      ? BTS_CLOTHING_CATEGORIES.map((c) => ({
                          label: c.label,
                          view: { name: 'back-to-school', garment: c.key } as AppView,
                        }))
                      : (deptChildren[item.key] ?? []).map((c) => ({
                          label: c.name,
                          view: { name: 'collection', handle: c.slug } as AppView,
                        }));

                return (
                  <div key={item.key} className="zc-mobile-acc">
                    <div className="zc-mobile-acc__row">
                      <button
                        type="button"
                        className={`zc-mobile-acc__link ${isActive(item) ? 'zc-mobile-acc__link--active' : ''}`}
                        onClick={() => go(item.view)}
                      >
                        {item.label}
                      </button>
                      {subs.length > 0 && (
                        <button
                          type="button"
                          className="zc-mobile-acc__toggle"
                          aria-expanded={expanded}
                          aria-label={`Expand ${item.label}`}
                          onClick={() => setOpenAccordion(expanded ? null : item.key)}
                        >
                          <ChevronDown size={17} className={expanded ? 'zc-rotate-180' : ''} />
                        </button>
                      )}
                    </div>
                    {expanded && subs.length > 0 && (
                      <div className="zc-mobile-acc__panel">
                        {subs.map((s) => (
                          <button key={s.label} type="button" onClick={() => go(s.view)}>
                            {s.label}
                          </button>
                        ))}
                        {item.key === 'styles' &&
                          seasonalLinks.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => go({ name: 'collection', handle: s.slug })}
                            >
                              {s.name} (Season)
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="zc-mobile-nav__footer">
                <button type="button" onClick={() => go({ name: 'collection', handle: 'all' })}>
                  All Styles
                </button>
                <button type="button" onClick={() => go({ name: 'track' })}>
                  Track Order
                </button>
                <button type="button" onClick={() => go({ name: 'account' })}>
                  Customer Account
                </button>
                <button type="button" onClick={() => go({ name: 'contact' })}>
                  Contact
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
