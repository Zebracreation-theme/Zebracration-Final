import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import { ProductCard } from './ProductCard';
import type { AppView, CategoryRecord, Product } from '../types/store';

interface CollectionViewProps {
  handle: string;
  categories: CategoryRecord[];
  products: Product[];
  hasOrderSalesData: boolean;
  favorites: string[];
  onToggleFavorite: (productId: string) => void;
  onNavigate: (view: AppView) => void;
  onQuickAdd: (product: Product) => void;
  initialQuery?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

type SortOption = 'featured' | 'newest' | 'price-asc' | 'price-desc' | 'best-selling';

function normTag(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function matchesCategory(product: Product, cat: CategoryRecord, allCats: CategoryRecord[]): boolean {
  const slug = cat.slug.toLowerCase();
  if (slug === 'all') return true;
  if (product.categoryId === cat.id) return true;
  if (product.collections?.some((c) => c.toLowerCase() === slug)) return true;

  if (cat.kind === 'department') {
    if (product.department?.toLowerCase() === slug) return true;
    const childIds = new Set(allCats.filter((c) => c.parentId === cat.id).map((c) => c.id));
    if (childIds.has(product.categoryId)) return true;
  }

  if (cat.kind === 'product_type') {
    const t = normTag(product.productType ?? '');
    if (t && (t === slug || t === normTag(cat.name))) return true;
    if (cat.filterTags?.some((ft) => normTag(ft) === t)) return true;
  }

  if (cat.kind === 'style') {
    const tags = new Set([...(product.aestheticTags ?? []).map(normTag), ...(product.nicheTags ?? []).map(normTag)]);
    if (tags.has(slug)) return true;
    if (cat.filterTags?.some((ft) => tags.has(normTag(ft)))) return true;
  }

  if (cat.kind === 'season') {
    const sTags = new Set((product.seasonTags ?? []).map(normTag));
    if (sTags.has(slug) || (slug === 'fall' && sTags.has('autumn'))) return true;
    if (cat.filterTags?.some((ft) => sTags.has(normTag(ft)))) return true;
  }

  if (cat.kind === 'campaign') {
    const cTags = new Set((product.campaignTags ?? []).map(normTag));
    if (cTags.has(slug)) return true;
    if (cat.filterTags?.some((ft) => cTags.has(normTag(ft)))) return true;
  }

  if (cat.kind === 'audience') {
    const aTags = new Set((product.targetAudience ?? []).map(normTag));
    if (aTags.has(slug)) return true;
    if (cat.filterTags?.some((ft) => aTags.has(normTag(ft)))) return true;
  }

  if (cat.kind === 'occasion') {
    const oTags = new Set((product.occasionTags ?? []).map(normTag));
    if (oTags.has(slug)) return true;
    if (cat.filterTags?.some((ft) => oTags.has(normTag(ft)))) return true;
  }

  return false;
}

interface FilterState {
  productTypes: string[];
  sleeveLengths: string[];
  silhouettes: string[];
  dressLengths: string[];
  skirtStyles: string[];
  fitStyles: string[];
  aesthetics: string[];
  occasions: string[];
  seasons: string[];
  colors: string[];
  sizes: string[];
  inStockOnly: boolean;
}

const EMPTY_FILTERS: FilterState = {
  productTypes: [],
  sleeveLengths: [],
  silhouettes: [],
  dressLengths: [],
  skirtStyles: [],
  fitStyles: [],
  aesthetics: [],
  occasions: [],
  seasons: [],
  colors: [],
  sizes: [],
  inStockOnly: false,
};

function collectOptions(items: Product[], getter: (p: Product) => (string | undefined)[] | string | undefined): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const val = getter(item);
    const list = Array.isArray(val) ? val : val ? [val] : [];
    for (const raw of list) {
      const trimmed = raw?.trim();
      if (!trimmed) continue;
      counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k]) => k);
}

export function CollectionView({
  handle,
  categories,
  products,
  hasOrderSalesData,
  favorites,
  onToggleFavorite,
  onNavigate,
  onQuickAdd,
  initialQuery = '',
  loading = false,
  error = null,
  onRetry,
}: CollectionViewProps) {
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const activeCategory = useMemo(
    () => categories.find((c) => c.slug.toLowerCase() === handle.toLowerCase()),
    [categories, handle],
  );

  const isAll = handle.toLowerCase() === 'all';
  const parentCategory = useMemo(() => {
    if (!activeCategory?.parentId) return undefined;
    return categories.find((c) => c.id === activeCategory.parentId);
  }, [activeCategory, categories]);

  const baseProducts = useMemo(() => {
    const list = isAll
      ? products
      : activeCategory
        ? products.filter((p) => matchesCategory(p, activeCategory, categories))
        : [];
    if (!initialQuery.trim()) return list;
    const q = initialQuery.trim().toLowerCase();
    return list.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        (p.aestheticTags ?? []).some((t) => t.toLowerCase().includes(q)),
    );
  }, [isAll, activeCategory, categories, products, initialQuery]);

  // Visual subcategory links (only show published subcategories with real products)
  const childCategories = useMemo(() => {
    if (!activeCategory) return [];
    return categories
      .filter((c) => c.parentId === activeCategory.id && c.status === 'published' && (c.productCount ?? 0) > 0)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [activeCategory, categories]);

  // Dynamic contextual filter options (automatically hides empty groups!)
  const availableGroups = useMemo(() => {
    const groups: Array<{
      key: keyof Omit<FilterState, 'inStockOnly'>;
      label: string;
      options: string[];
    }> = [
      { key: 'productTypes', label: 'Silhouette / Type', options: collectOptions(baseProducts, (p) => p.productType) },
      { key: 'sleeveLengths', label: 'Sleeve Length', options: collectOptions(baseProducts, (p) => p.sleeveLength) },
      { key: 'silhouettes', label: 'Silhouette', options: collectOptions(baseProducts, (p) => p.silhouette) },
      { key: 'dressLengths', label: 'Length', options: collectOptions(baseProducts, (p) => p.dressLength) },
      { key: 'skirtStyles', label: 'Skirt Style', options: collectOptions(baseProducts, (p) => p.skirtStyle) },
      { key: 'fitStyles', label: 'Fit', options: collectOptions(baseProducts, (p) => p.fitStyle) },
      { key: 'aesthetics', label: 'Style Aesthetic', options: collectOptions(baseProducts, (p) => p.aestheticTags) },
      { key: 'occasions', label: 'Occasion', options: collectOptions(baseProducts, (p) => p.occasionTags) },
      { key: 'seasons', label: 'Season', options: collectOptions(baseProducts, (p) => p.seasonTags) },
      { key: 'colors', label: 'Color', options: collectOptions(baseProducts, (p) => p.colors) },
      { key: 'sizes', label: 'Size', options: collectOptions(baseProducts, (p) => p.sizes) },
    ];
    // Hide groups with fewer than 2 options so filters feel crisp and genuinely useful
    return groups.filter((g) => g.options.length >= 2 || (filters[g.key]?.length ?? 0) > 0);
  }, [baseProducts, filters]);

  const toggleFilterValue = (key: keyof Omit<FilterState, 'inStockOnly'>, value: string) => {
    setFilters((prev) => {
      const current = prev[key];
      const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
      return { ...prev, [key]: next };
    });
  };

  const activeChips = useMemo(() => {
    const chips: Array<{ key: keyof Omit<FilterState, 'inStockOnly'> | 'inStockOnly'; label: string; value: string }> = [];
    for (const g of availableGroups) {
      for (const v of filters[g.key]) {
        chips.push({ key: g.key, label: `${g.label}: ${v}`, value: v });
      }
    }
    if (filters.inStockOnly) chips.push({ key: 'inStockOnly', label: 'In Stock Only', value: 'true' });
    return chips;
  }, [availableGroups, filters]);

  const filteredProducts = useMemo(() => {
    const list = baseProducts.filter((p) => {
      if (filters.inStockOnly && p.totalStock <= 0) return false;
      if (filters.productTypes.length > 0 && !filters.productTypes.includes(p.productType ?? '')) return false;
      if (filters.sleeveLengths.length > 0 && !filters.sleeveLengths.includes(p.sleeveLength ?? '')) return false;
      if (filters.silhouettes.length > 0 && !filters.silhouettes.includes(p.silhouette ?? '')) return false;
      if (filters.dressLengths.length > 0 && !filters.dressLengths.includes(p.dressLength ?? '')) return false;
      if (filters.skirtStyles.length > 0 && !filters.skirtStyles.includes(p.skirtStyle ?? '')) return false;
      if (filters.fitStyles.length > 0 && !filters.fitStyles.includes(p.fitStyle ?? '')) return false;
      if (filters.aesthetics.length > 0 && !(p.aestheticTags ?? []).some((t) => filters.aesthetics.includes(t))) return false;
      if (filters.occasions.length > 0 && !(p.occasionTags ?? []).some((t) => filters.occasions.includes(t))) return false;
      if (filters.seasons.length > 0 && !(p.seasonTags ?? []).some((t) => filters.seasons.includes(t))) return false;
      if (filters.colors.length > 0 && !p.colors.some((c) => filters.colors.includes(c))) return false;
      if (filters.sizes.length > 0 && !p.sizes.some((s) => filters.sizes.includes(s))) return false;
      return true;
    });

    const featuredSet = new Set(activeCategory?.featuredProductIds ?? []);
    return [...list].sort((a, b) => {
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'newest') {
        return new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime();
      }
      if (sortBy === 'best-selling' && hasOrderSalesData) {
        return (b.salesCount ?? 0) - (a.salesCount ?? 0);
      }
      const aFeat = featuredSet.has(a.id) ? 1 : 0;
      const bFeat = featuredSet.has(b.id) ? 1 : 0;
      if (aFeat !== bFeat) return bFeat - aFeat;
      return (a.launchPriority ?? 'P3').localeCompare(b.launchPriority ?? 'P3');
    });
  }, [baseProducts, filters, sortBy, activeCategory, hasOrderSalesData]);

  const relatedCollections = useMemo(() => {
    if (!activeCategory?.relatedCollections?.length) return [];
    return activeCategory.relatedCollections
      .map((slug) => categories.find((c) => c.slug === slug && c.status === 'published' && (c.productCount ?? 0) > 0))
      .filter((c): c is CategoryRecord => Boolean(c));
  }, [activeCategory, categories]);

  const relatedDepartments = useMemo(() => {
    const slugs = activeCategory?.relatedDepartments?.length
      ? activeCategory.relatedDepartments
      : ['dresses', 'tops', 'leggings', 'bottoms'].filter((s) => s !== handle);
    return slugs
      .map((slug) => categories.find((c) => c.slug === slug && c.status === 'published'))
      .filter((c): c is CategoryRecord => Boolean(c));
  }, [activeCategory, categories, handle]);

  const title = isAll
    ? 'All Women’s Fashion & Teacher Styles'
    : activeCategory?.h1Heading || activeCategory?.name || 'Collection Not Found';
  const eyebrow = isAll ? 'Complete Catalog' : activeCategory?.eyebrow || 'Curated Edit';
  const intro = isAll
    ? 'Browse all verified print-on-demand dresses, tops, leggings, skater skirts, seasonal edits, and Back to School educator silhouettes. Every piece keeps one canonical product record.'
    : activeCategory?.description || 'We could not find an active collection at this address.';

  return (
    <main className="zc-collection-page">
      <div className="zc-container">
        {/* 1. Breadcrumb Navigation */}
        <nav className="zc-breadcrumb" aria-label="Breadcrumb">
          <button type="button" onClick={() => onNavigate({ name: 'home' })}>Home</button>
          <ChevronRight size={14} aria-hidden="true" />
          {parentCategory && (
            <>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'collection', handle: parentCategory.slug })}
              >
                {parentCategory.name}
              </button>
              <ChevronRight size={14} aria-hidden="true" />
            </>
          )}
          {!parentCategory &&
            activeCategory &&
            (activeCategory.kind === 'style' || activeCategory.kind === 'season' || activeCategory.kind === 'campaign') && (
              <>
                <button type="button" onClick={() => onNavigate({ name: 'styles' })}>
                  Shop by Style
                </button>
                <ChevronRight size={14} aria-hidden="true" />
              </>
            )}
          <span aria-current="page">{isAll ? 'All Styles' : activeCategory?.name ?? handle}</span>
        </nav>

        {/* 2 & 3 & 4. Clear H1, Short Intro & Hero Visual */}
        <section className={`zc-col-hero ${activeCategory?.imageUrl ? 'zc-col-hero--split' : ''}`}>
          <div className="zc-col-hero__copy">
            <p className="zc-eyebrow">
              {eyebrow}
              {activeCategory?.kind === 'season' && ' · Seasonal Edit'}
              {activeCategory?.kind === 'campaign' && ' · Limited Campaign'}
            </p>
            <h1 className="zc-col-hero__title">{title}</h1>
            <p className="zc-col-hero__intro">{intro}</p>
          </div>
          {activeCategory?.imageUrl && (
            <div className="zc-col-hero__media">
              <img
                src={activeCategory.imageUrl}
                alt={activeCategory.imageAlt || activeCategory.name}
                loading="eager"
              />
            </div>
          )}
        </section>

        {/* 5. Visual Subcategory Links */}
        {childCategories.length > 0 && (
          <section className="zc-subcat-strip" aria-label="Subcategories">
            {childCategories.map((sub) => (
              <button
                key={sub.id}
                type="button"
                className="zc-subcat-card"
                onClick={() => onNavigate({ name: 'collection', handle: sub.slug })}
              >
                {sub.imageUrl && (
                  <img src={sub.imageUrl} alt={sub.imageAlt || sub.name} className="zc-subcat-card__img" loading="lazy" />
                )}
                <div className="zc-subcat-card__meta">
                  <span className="zc-subcat-card__name">{sub.name}</span>
                  <span className="zc-subcat-card__count">
                    {sub.productCount ?? 0} {sub.productCount === 1 ? 'style' : 'styles'}
                  </span>
                </div>
              </button>
            ))}
          </section>
        )}

        {/* 6. Contextual Filter Toolbar & Chips */}
        <section className="zc-col-controls">
          <div className="zc-col-controls__bar">
            <div className="zc-col-controls__left">
              {availableGroups.length > 0 && (
                <button
                  type="button"
                  className="zc-filter-toggle-btn"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  aria-expanded={mobileFiltersOpen}
                >
                  <SlidersHorizontal size={15} />
                  <span>Filters</span>
                  {activeChips.length > 0 && <span className="zc-filter-count">{activeChips.length}</span>}
                </button>
              )}
              <span className="zc-col-count zc-tabular">
                {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            <div className="zc-col-controls__right">
              <label htmlFor="zc-sort-select" className="zc-sort-label">
                Sort
              </label>
              <select
                id="zc-sort-select"
                className="zc-select zc-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
              >
                <option value="featured">Featured</option>
                <option value="newest">Newest</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                {hasOrderSalesData && <option value="best-selling">Best Selling</option>}
              </select>
            </div>
          </div>

          {activeChips.length > 0 && (
            <div className="zc-applied-chips" aria-label="Active filters">
              {activeChips.map((chip) => (
                <button
                  key={`${chip.key}-${chip.value}`}
                  type="button"
                  className="zc-chip zc-chip--active"
                  onClick={() => {
                    if (chip.key === 'inStockOnly') {
                      setFilters((prev) => ({ ...prev, inStockOnly: false }));
                    } else {
                      toggleFilterValue(chip.key, chip.value);
                    }
                  }}
                >
                  <span>{chip.label}</span>
                  <X size={13} aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                className="zc-chip-clear"
                onClick={() => setFilters(EMPTY_FILTERS)}
              >
                Clear All
              </button>
            </div>
          )}

          {availableGroups.length > 0 && (
            <div className={`zc-filter-panel ${mobileFiltersOpen ? 'zc-filter-panel--open' : ''}`}>
              {availableGroups.map((group) => (
                <div key={group.key} className="zc-filter-group">
                  <span className="zc-filter-group__label">{group.label}</span>
                  <div className="zc-filter-group__options">
                    {group.options.map((opt) => {
                      const active = filters[group.key].includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          className={`zc-filter-opt ${active ? 'zc-filter-opt--active' : ''}`}
                          onClick={() => toggleFilterValue(group.key, opt)}
                          aria-pressed={active}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div className="zc-filter-group">
                <span className="zc-filter-group__label">Availability</span>
                <label className="zc-checkbox-label">
                  <input
                    type="checkbox"
                    checked={filters.inStockOnly}
                    onChange={(e) => setFilters((prev) => ({ ...prev, inStockOnly: e.target.checked }))}
                  />
                  <span>In Stock Only</span>
                </label>
              </div>
            </div>
          )}
        </section>

        {/* 7. Product Grid */}
        <section className="zc-col-grid-wrap">
          {error ? (
            <div className="zc-empty-state" role="alert">
              <h3>Unable to load styles</h3>
              <p>{error}</p>
              {onRetry && (
                <button type="button" className="zc-btn zc-btn--sm" onClick={onRetry}>
                  Retry
                </button>
              )}
            </div>
          ) : loading ? (
            <div className="zc-empty-state" aria-busy="true">
              <h3>Loading styles…</h3>
              <p>Please wait a moment while we load this collection.</p>
            </div>
          ) : filteredProducts.length > 0 ? (
            <div className="zc-product-grid zc-product-grid--4">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isFavorite={favorites.includes(product.id)}
                  onToggleFavorite={onToggleFavorite}
                  onSelect={(h) => onNavigate({ name: 'product', handle: h })}
                  onQuickAdd={onQuickAdd}
                />
              ))}
            </div>
          ) : (
            <div className="zc-empty-state">
              <h3>No matching styles found</h3>
              <p>
                {activeChips.length > 0
                  ? 'Try removing a filter to see more styles in this collection.'
                  : 'New styles for this collection are coming soon.'}
              </p>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                {activeChips.length > 0 && (
                  <button
                    type="button"
                    className="zc-btn zc-btn--sm"
                    onClick={() => setFilters(EMPTY_FILTERS)}
                  >
                    Clear Filters
                  </button>
                )}
                <button
                  type="button"
                  className="zc-btn zc-btn--outline zc-btn--sm"
                  onClick={() => onNavigate({ name: 'collection', handle: 'all' })}
                >
                  Browse All Styles
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 8. Related Collections */}
        {relatedCollections.length > 0 && (
          <section className="zc-col-related">
            <h2 className="zc-section-title--sm">Related Collections</h2>
            <div className="zc-related-links">
              {relatedCollections.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  className="zc-related-link-card"
                  onClick={() => onNavigate({ name: 'collection', handle: rel.slug })}
                >
                  <span>{rel.name}</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 9. Long SEO Description BELOW Product Grid */}
        {activeCategory?.longSeoDescription && (
          <section className="zc-col-seo-copy">
            <h2>About {activeCategory.name}</h2>
            <p>{activeCategory.longSeoDescription}</p>
          </section>
        )}

        {/* 10. FAQs Accordion */}
        {activeCategory?.faqs && activeCategory.faqs.length > 0 && (
          <section className="zc-col-faqs">
            <h2>Frequently Asked Questions</h2>
            <div className="zc-faq-list">
              {activeCategory.faqs.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={faq.question} className="zc-faq-item">
                    <button
                      type="button"
                      className="zc-faq-trigger"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                    >
                      <span>{faq.question}</span>
                      <ChevronDown
                        size={18}
                        className={isOpen ? 'zc-rotate-180' : ''}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && <div className="zc-faq-answer">{faq.answer}</div>}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 11. Internal Links to Primary Departments & Hubs */}
        <section className="zc-col-internal-links">
          <h2 className="zc-eyebrow">Continue Exploring</h2>
          <div className="zc-internal-link-row">
            {relatedDepartments.map((dept) => (
              <button
                key={dept.id}
                type="button"
                className="zc-text-link-btn"
                onClick={() => onNavigate({ name: 'collection', handle: dept.slug })}
              >
                {dept.name}
              </button>
            ))}
            <button
              type="button"
              className="zc-text-link-btn"
              onClick={() => onNavigate({ name: 'styles' })}
            >
              Shop by Style
            </button>
            <button
              type="button"
              className="zc-text-link-btn"
              onClick={() => onNavigate({ name: 'back-to-school' })}
            >
              Back to School Edit
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
