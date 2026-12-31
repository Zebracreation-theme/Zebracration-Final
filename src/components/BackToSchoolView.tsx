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
      'Yes — browse the Back to School navigation menu to find pieces suited for Preschool, Kindergarten, Elementary, Middle School, High School, Art, English, History, STEM, Librarians, and K-12 staff.',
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
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Only include relevant teacher / educator / back-to-school items
  const educatorProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          (p.campaignTags ?? []).includes('back-to-school') ||
          (p.targetAudience ?? []).some((a) =>
            [
              'teacher',
              'educator',
              'librarian',
              'school',
              'stem',
              'english',
              'history',
              'art',
              'math',
              'science',
            ].some((kw) => a.toLowerCase().includes(kw)),
          ) ||
          Boolean(p.btsSkuCode),
      ),
    [products],
  );

  // Respect direct navigation links from header/footer menus without cluttering the page with filter tags
  const visibleProducts = useMemo(() => {
    if (!initialGarment && !initialRole && !initialDesign) return educatorProducts;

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

      if (initialGarment) {
        const dept = (p.department ?? '').toLowerCase();
        const type = (p.productType ?? '').toLowerCase();
        if (initialGarment === 'teacher-dresses' && dept !== 'dresses') return false;
        if (initialGarment === 'teacher-tops' && (dept !== 'tops' || type.includes('sweatshirt')))
          return false;
        if (
          initialGarment === 'teacher-sweatshirts' &&
          !type.includes('sweatshirt') &&
          !type.includes('crewneck')
        )
          return false;
        if (initialGarment === 'teacher-skirts' && dept !== 'bottoms' && !type.includes('skirt'))
          return false;
        if (initialGarment === 'teacher-leggings' && dept !== 'leggings') return false;
      }

      if (initialRole) {
        const roleDef = BTS_TEACHER_ROLES.find((r) => r.key === initialRole);
        if (roleDef && !roleDef.keywords.some((kw) => hay.includes(kw))) return false;
      }

      if (initialDesign) {
        const designDef = BTS_DESIGN_COLLECTIONS.find((d) => d.key === initialDesign);
        if (designDef && !designDef.keywords.some((kw) => hay.includes(kw))) return false;
      }

      return true;
    });
  }, [educatorProducts, initialGarment, initialRole, initialDesign]);

  const activeHeading = useMemo(() => {
    if (initialGarment) {
      return (
        BTS_CLOTHING_CATEGORIES.find((c) => c.key === initialGarment)?.label || 'Classroom Styles'
      );
    }
    if (initialRole) {
      return BTS_TEACHER_ROLES.find((r) => r.key === initialRole)?.label || 'Classroom Styles';
    }
    if (initialDesign) {
      return (
        BTS_DESIGN_COLLECTIONS.find((d) => d.key === initialDesign)?.label || 'Classroom Styles'
      );
    }
    return 'Classroom Styles';
  }, [initialGarment, initialRole, initialDesign]);

  const isFilteredByRoute = Boolean(initialGarment || initialRole || initialDesign);

  return (
    <main className="zc-bts-page">
      <div className="zc-container">
        <nav className="zc-breadcrumb" aria-label="Breadcrumb">
          <button type="button" onClick={() => onNavigate({ name: 'home' })}>
            Home
          </button>
          <ChevronRight size={14} aria-hidden="true" />
          {isFilteredByRoute ? (
            <>
              <button type="button" onClick={() => onNavigate({ name: 'back-to-school' })}>
                Back to School
              </button>
              <ChevronRight size={14} aria-hidden="true" />
              <span aria-current="page">{activeHeading}</span>
            </>
          ) : (
            <span aria-current="page">Back to School</span>
          )}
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
              school staff in sizes XS–2XL.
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

        {/* Clean Educator Product Grid */}
        <section className="zc-bts-section">
          <div className="zc-bts-section__head">
            <h2>
              {activeHeading}{' '}
              <span className="zc-muted-count zc-tabular">({visibleProducts.length})</span>
            </h2>
            {isFilteredByRoute && (
              <button
                type="button"
                className="zc-chip-clear"
                onClick={() => onNavigate({ name: 'back-to-school' })}
              >
                View All Styles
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
          ) : visibleProducts.length > 0 ? (
            <div className="zc-product-grid zc-product-grid--4">
              {visibleProducts.map((product) => (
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
                {isFilteredByRoute
                  ? `No published styles currently in ${activeHeading}`
                  : 'No published Back to School styles are currently live'}
              </h3>
              <p>
                {isFilteredByRoute
                  ? 'Browse all available Back to School styles or check back soon for new releases.'
                  : 'Live educator products will appear here automatically once published in the database.'}
              </p>
              {isFilteredByRoute && (
                <button
                  type="button"
                  className="zc-btn zc-btn--sm"
                  onClick={() => onNavigate({ name: 'back-to-school' })}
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
