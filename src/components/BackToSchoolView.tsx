import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, GraduationCap } from 'lucide-react';
import {
  BTS_CLOTHING_CATEGORIES,
  BTS_DESIGN_COLLECTIONS,
  BTS_TEACHER_ROLES,
  EDITORIAL_MEDIA,
} from '../data/catalog';
import { ProductCard } from './ProductCard';
import type { AppView, Product } from '../types/store';

interface BackToSchoolViewProps {
  products: Product[];
  favorites: string[];
  initialRole?: string;
  initialDesign?: string;
  initialGarment?: string;
  onToggleFavorite: (productId: string) => void;
  onNavigate: (view: AppView) => void;
  onQuickAdd: (product: Product) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const BTS_FAQS = [
  {
    question: 'Which styles are included in the Back to School teacher edit?',
    answer:
      'Our educator collection features comfortable T-Shirt Dresses, Skater Dresses, Crewneck Sweatshirts, Long-Sleeve Shirts, Skater Skirts, and everyday Leggings designed for movement in the classroom.',
  },
  {
    question: 'Can I shop by grade level or teaching subject?',
    answer:
      'Yes — use the Shop by Teacher Role selector on this page to browse pieces suited for Preschool, Kindergarten, Elementary, Middle School, High School, Art, English, History, STEM, Librarians, and K-12 staff.',
  },
  {
    question: 'What sizes are available?',
    answer:
      'Most styles are available in XS–2XL with relaxed, classroom-friendly fits. Check the size chart on any product page for exact garment measurements.',
  },
];

export function BackToSchoolView({
  products,
  favorites,
  initialRole = '',
  initialDesign = '',
  initialGarment = '',
  onToggleFavorite,
  onNavigate,
  onQuickAdd,
  loading = false,
  error = null,
  onRetry,
}: BackToSchoolViewProps) {
  const [selectedGarment, setSelectedGarment] = useState(initialGarment);
  const [selectedRole, setSelectedRole] = useState(initialRole);
  const [selectedDesign, setSelectedDesign] = useState(initialDesign);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Only include relevant teacher / educator / back-to-school items (exclude pure formal evening gowns unless tagged)
  const educatorProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          (p.campaignTags ?? []).includes('back-to-school') ||
          (p.targetAudience ?? []).some((a) =>
            ['teacher', 'educator', 'librarian', 'school', 'stem', 'english', 'history', 'art', 'math', 'science'].some((kw) =>
              a.toLowerCase().includes(kw),
            ),
          ) ||
          Boolean(p.btsSkuCode),
      ),
    [products],
  );

  const filteredProducts = useMemo(() => {
    return educatorProducts.filter((p) => {
      const hay = [
        p.title,
        p.description,
        p.subject,
        p.department,
        p.productType,
        p.designTheme,
        ...(p.targetAudience ?? []),
        ...(p.aestheticTags ?? []),
        ...(p.nicheTags ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (selectedGarment) {
        const dept = (p.department ?? '').toLowerCase();
        const type = (p.productType ?? '').toLowerCase();
        if (selectedGarment === 'teacher-dresses' && dept !== 'dresses') return false;
        if (selectedGarment === 'teacher-tops' && (dept !== 'tops' || type.includes('sweatshirt'))) return false;
        if (selectedGarment === 'teacher-sweatshirts' && !type.includes('sweatshirt') && !type.includes('crewneck')) return false;
        if (selectedGarment === 'teacher-skirts' && dept !== 'bottoms' && !type.includes('skirt')) return false;
        if (selectedGarment === 'teacher-leggings' && dept !== 'leggings') return false;
      }

      if (selectedRole) {
        const roleDef = BTS_TEACHER_ROLES.find((r) => r.key === selectedRole);
        if (roleDef && !roleDef.keywords.some((kw) => hay.includes(kw))) return false;
      }

      if (selectedDesign) {
        const designDef = BTS_DESIGN_COLLECTIONS.find((d) => d.key === selectedDesign);
        if (designDef && !designDef.keywords.some((kw) => hay.includes(kw))) return false;
      }

      return true;
    });
  }, [educatorProducts, selectedGarment, selectedRole, selectedDesign]);

  const garmentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of BTS_CLOTHING_CATEGORIES) {
      const count = educatorProducts.filter((p) => {
        const dept = (p.department ?? '').toLowerCase();
        const type = (p.productType ?? '').toLowerCase();
        if (item.key === 'teacher-dresses') return dept === 'dresses';
        if (item.key === 'teacher-tops') return dept === 'tops' && !type.includes('sweatshirt');
        if (item.key === 'teacher-sweatshirts') return type.includes('sweatshirt') || type.includes('crewneck');
        if (item.key === 'teacher-skirts') return dept === 'bottoms' || type.includes('skirt');
        if (item.key === 'teacher-leggings') return dept === 'leggings';
        return false;
      }).length;
      counts.set(item.key, count);
    }
    return counts;
  }, [educatorProducts]);

  const hasActiveFilter = Boolean(selectedGarment || selectedRole || selectedDesign);

  return (
    <main className="zc-bts-page">
      <div className="zc-container">
        <nav className="zc-breadcrumb" aria-label="Breadcrumb">
          <button type="button" onClick={() => onNavigate({ name: 'home' })}>Home</button>
          <ChevronRight size={14} aria-hidden="true" />
          <span aria-current="page">Back to School</span>
        </nav>

        {/* Hero */}
        <section className="zc-col-hero zc-col-hero--split">
          <div className="zc-col-hero__copy">
            <p className="zc-eyebrow">
              <GraduationCap size={14} aria-hidden="true" /> Educator Edit
            </p>
            <h1 className="zc-col-hero__title">Back to School Teacher Edit</h1>
            <p className="zc-col-hero__intro">
              Comfortable, breathable, classroom-ready styles curated for teachers, librarians, and
              school staff. Shop by silhouette, teaching role, or favorite classroom theme.
            </p>
          </div>
          <div className="zc-col-hero__media">
            <img
              src={EDITORIAL_MEDIA.schoolDay}
              alt="Back to school classroom-ready teacher outfits in dresses, skirts, and sweatshirts"
              loading="eager"
            />
          </div>
        </section>

        {/* Shop Teacher Clothing */}
        <section className="zc-bts-section">
          <div className="zc-bts-section__head">
            <h2>Shop Teacher Clothing</h2>
            {selectedGarment && (
              <button type="button" className="zc-chip-clear" onClick={() => setSelectedGarment('')}>
                Show All Garments
              </button>
            )}
          </div>
          <div className="zc-bts-tag-grid">
            {BTS_CLOTHING_CATEGORIES.map((item) => {
              const active = selectedGarment === item.key;
              const count = garmentCounts.get(item.key) ?? 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`zc-filter-opt ${active ? 'zc-filter-opt--active' : ''}`}
                  onClick={() => setSelectedGarment(active ? '' : item.key)}
                  aria-pressed={active}
                >
                  {item.label}
                  {educatorProducts.length > 0 && (
                    <span className="zc-tabular" style={{ opacity: 0.72, marginLeft: 6 }}>
                      ({count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Shop by Teacher Role */}
        <section className="zc-bts-section">
          <div className="zc-bts-section__head">
            <h2>Shop by Teacher Role</h2>
            {selectedRole && (
              <button type="button" className="zc-chip-clear" onClick={() => setSelectedRole('')}>
                Clear Role
              </button>
            )}
          </div>
          <div className="zc-bts-tag-grid">
            {BTS_TEACHER_ROLES.map((role) => {
              const active = selectedRole === role.key;
              return (
                <button
                  key={role.key}
                  type="button"
                  className={`zc-filter-opt ${active ? 'zc-filter-opt--active' : ''}`}
                  onClick={() => setSelectedRole(active ? '' : role.key)}
                  aria-pressed={active}
                >
                  {role.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Back-to-School Design Collections */}
        <section className="zc-bts-section">
          <div className="zc-bts-section__head">
            <h2>Back-to-School Design Collections</h2>
            {selectedDesign && (
              <button type="button" className="zc-chip-clear" onClick={() => setSelectedDesign('')}>
                Clear Design Theme
              </button>
            )}
          </div>
          <div className="zc-bts-tag-grid">
            {BTS_DESIGN_COLLECTIONS.map((design) => {
              const active = selectedDesign === design.key;
              return (
                <button
                  key={design.key}
                  type="button"
                  className={`zc-filter-opt ${active ? 'zc-filter-opt--active' : ''}`}
                  onClick={() => setSelectedDesign(active ? '' : design.key)}
                  aria-pressed={active}
                >
                  {design.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Filtered Educator Products */}
        <section className="zc-bts-section">
          <div className="zc-bts-section__head">
            <h2>
              Classroom Styles{' '}
              <span className="zc-muted-count zc-tabular">({filteredProducts.length})</span>
            </h2>
            {hasActiveFilter && (
              <button
                type="button"
                className="zc-chip-clear"
                onClick={() => {
                  setSelectedGarment('');
                  setSelectedRole('');
                  setSelectedDesign('');
                }}
              >
                Reset All Filters
              </button>
            )}
          </div>

          {error ? (
            <div className="zc-empty-state" role="alert">
              <h3>Unable to load educator styles</h3>
              <p>{error}</p>
              {onRetry && (
                <button type="button" className="zc-btn zc-btn--sm" onClick={onRetry}>
                  Retry
                </button>
              )}
            </div>
          ) : loading ? (
            <div className="zc-empty-state" aria-busy="true">
              <h3>Loading classroom styles…</h3>
              <p>Please wait a moment while we load available teacher favorites.</p>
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
              <h3>
                {hasActiveFilter
                  ? 'No exact classroom match for this combination'
                  : 'No published Back to School styles are currently live'}
              </h3>
              <p>
                {hasActiveFilter
                  ? 'Try clearing one of the role or design filters to browse verified educator styles.'
                  : 'Live educator products will appear here automatically once published in the database.'}
              </p>
              {hasActiveFilter && (
                <button
                  type="button"
                  className="zc-btn zc-btn--sm"
                  onClick={() => {
                    setSelectedGarment('');
                    setSelectedRole('');
                    setSelectedDesign('');
                  }}
                >
                  Show All Teacher Styles
                </button>
              )}
            </div>
          )}
        </section>

        {/* FAQs */}
        <section className="zc-col-faqs">
          <h2>Back to School FAQs</h2>
          <div className="zc-faq-list">
            {BTS_FAQS.map((faq, idx) => {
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
      </div>
    </main>
  );
}
