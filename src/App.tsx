import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Compass,
  FlaskConical,
  Globe,
  Layers,
  LayoutGrid,
  Palette,
  Shirt,
  Sparkles,
} from 'lucide-react';
import {
  COLLECTIONS,
  EDITORIAL_MEDIA,
  FAQ_ITEMS,
  PRODUCTS,
  SUBJECT_CATEGORIES,
  ZEBRA_EDIT_CATEGORIES,
} from './data/catalog';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { ProductCard } from './components/ProductCard';
import { CartDrawer } from './components/CartDrawer';
import { SearchModal } from './components/SearchModal';
import type { AppView, CartItem, Product } from './types/store';

function CategoryIcon({ name }: { name: string }) {
  switch (name) {
    case 'dress':
      return <Shirt size={20} strokeWidth={1.65} />;
    case 'skirt':
      return <Sparkles size={20} strokeWidth={1.65} />;
    case 'layers':
      return <Layers size={20} strokeWidth={1.65} />;
    case 'sparkle':
      return <Sparkles size={20} strokeWidth={1.65} />;
    case 'compass':
      return <Compass size={20} strokeWidth={1.65} />;
    case 'flask':
      return <FlaskConical size={20} strokeWidth={1.65} />;
    case 'book':
      return <BookOpen size={20} strokeWidth={1.65} />;
    case 'palette':
      return <Palette size={20} strokeWidth={1.65} />;
    case 'globe':
      return <Globe size={20} strokeWidth={1.65} />;
    default:
      return <LayoutGrid size={20} strokeWidth={1.65} />;
  }
}

export function App() {
  const [view, setView] = useState<AppView>({ name: 'home' });
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('zc-cart-v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState('M');
  const [contactSent, setContactSent] = useState(false);
  const [collectionSubjectFilter, setCollectionSubjectFilter] = useState<string>('all');

  useEffect(() => {
    try {
      localStorage.setItem('zc-cart-v1', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  const navigate = (next: AppView) => {
    setView(next);
    if (next.name === 'collection') {
      setCollectionSubjectFilter('all');
    }
    if (next.name === 'product') {
      setSelectedSize('M');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addToCart = (product: Product, size = 'M') => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id && i.size === size);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id && i.size === size
            ? { ...i, quantity: i.quantity + 1 }
            : i,
        );
      }
      return [...prev, { productId: product.id, size, quantity: 1 }];
    });
    setCartOpen(true);
  };

  const updateCartQty = (productId: string, size: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId && item.size === size
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const removeFromCart = (productId: string, size: string) => {
    setCart((prev) => prev.filter((i) => !(i.productId === productId && i.size === size)));
  };

  const cartCount = useMemo(() => cart.reduce((acc, item) => acc + item.quantity, 0), [cart]);

  const bestsellers = useMemo(
    () => PRODUCTS.filter((p) => p.collections.includes('best-selling')).slice(0, 4),
    [],
  );

  const occasionProducts = useMemo(
    () => PRODUCTS.filter((p) => p.collections.includes('event-dress')).slice(0, 6),
    [],
  );

  const activeCollection =
    view.name === 'collection' ? COLLECTIONS[view.handle] || COLLECTIONS.all : null;

  const activeCollectionProducts = useMemo(() => {
    if (view.name !== 'collection') return [];
    let list =
      view.handle === 'all'
        ? PRODUCTS
        : PRODUCTS.filter((p) => p.collections.includes(view.handle));
    if (collectionSubjectFilter !== 'all') {
      list = list.filter((p) => p.subject === collectionSubjectFilter);
    }
    return list;
  }, [view, collectionSubjectFilter]);

  const activeProduct =
    view.name === 'product' ? PRODUCTS.find((p) => p.handle === view.handle) || PRODUCTS[0] : null;

  const handleContactSubmit = (e: FormEvent) => {
    e.preventDefault();
    setContactSent(true);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header
        currentView={view}
        cartCount={cartCount}
        onNavigate={navigate}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenCart={() => setCartOpen(true)}
      />

      <main id="MainContent" style={{ flex: 1 }}>
        {view.name === 'home' && (
          <>
            {/* 1. image_banner */}
            <div className="zc-hero-wrap">
              <section className="zc-hero" aria-label="Featured campaign">
                <img
                  src={EDITORIAL_MEDIA.heroBanner}
                  alt="Zebra Creation teacher dress editorial campaign"
                  className="zc-hero__img"
                />
                <div className="zc-hero__overlay" aria-hidden="true" />
                <div className="zc-hero__box">
                  <p className="zc-eyebrow">Zebra Creation &nbsp;/&nbsp; The Teacher Edit</p>
                  <h1 className="zc-heading zc-hero__title">Wear Your Subject. Own Your Style.</h1>
                  <p className="zc-hero__text">
                    Explore expressive teacher dresses, subject-inspired prints and everyday pieces
                    shaped around the things you love to teach. From Math and Science to English,
                    Art and History, find a style that feels like your own.
                  </p>
                  <div className="zc-hero__actions">
                    <button
                      type="button"
                      className="zc-btn"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'skater-dresses-zebra-creation' })
                      }
                    >
                      Shop Teacher Dresses
                    </button>
                    <button
                      type="button"
                      className="zc-btn zc-btn--text"
                      onClick={() => navigate({ name: 'collection', handle: 'all' })}
                    >
                      Explore All Styles
                    </button>
                  </div>
                  <p className="zc-hero__note">
                    MATH &nbsp;·&nbsp; SCIENCE &nbsp;·&nbsp; ENGLISH &nbsp;·&nbsp; ART &nbsp;·&nbsp;
                    HISTORY
                  </p>
                </div>
              </section>
            </div>

            {/* 2. brand_intro */}
            <section className="zc-section zc-scheme-paper">
              <div className="zc-container zc-brand-intro">
                <p className="zc-caption">The Zebra Creation Edit</p>
                <h2 className="zc-heading zc-brand-intro__title">
                  Style that speaks your subject.
                </h2>
                <p className="zc-brand-intro__text">
                  Discover teacher-inspired clothing, from subject-led prints to expressive dresses
                  and everyday styles. Explore collections shaped around the subjects and interests
                  that make your classroom yours.
                </p>
              </div>
            </section>

            {/* 3. category_style_grid */}
            <section className="zc-section zc-scheme-lilac">
              <div className="zc-container">
                <div className="zc-section-head">
                  <div>
                    <p className="zc-eyebrow">Browse Categories</p>
                    <h2 className="zc-heading zc-section-head__title">Explore the Zebra Edit</h2>
                  </div>
                </div>
                <div className="zc-multi-grid">
                  {ZEBRA_EDIT_CATEGORIES.map((cat) => (
                    <button
                      key={cat.title}
                      type="button"
                      className="zc-multi-card"
                      onClick={() => navigate({ name: 'collection', handle: cat.handle })}
                    >
                      <span className="zc-multi-card__icon" aria-hidden="true">
                        <CategoryIcon name={cat.icon} />
                      </span>
                      <h3 className="zc-multi-card__title">{cat.title}</h3>
                      <p className="zc-multi-card__text">{cat.text}</p>
                      <span className="zc-multi-card__link">{cat.linkLabel} →</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* 4. bestsellers */}
            <section className="zc-section zc-scheme-paper">
              <div className="zc-container">
                <div className="zc-section-head">
                  <div>
                    <p className="zc-eyebrow">Featured Collection</p>
                    <h2 className="zc-heading zc-section-head__title">Teacher Favorites</h2>
                    <p className="zc-section-head__desc">
                      Discover subject-inspired dresses and expressive pieces for your everyday
                      classroom wardrobe.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="zc-btn zc-btn--sm"
                    onClick={() => navigate({ name: 'collection', handle: 'best-selling' })}
                  >
                    View All
                  </button>
                </div>
                <div className="zc-product-grid zc-product-grid--4">
                  {bestsellers.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onSelect={(handle) => navigate({ name: 'product', handle })}
                      onQuickAdd={(p) => addToCart(p, 'M')}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* 5. editorial_teacher_dresses */}
            <section className="zc-section zc-scheme-cream">
              <div className="zc-container zc-split">
                <div className="zc-split__media">
                  <img
                    src={EDITORIAL_MEDIA.schoolDay}
                    alt="Educator walking in a sunlit studio wearing a flowing literary print midi dress"
                    loading="lazy"
                  />
                </div>
                <div className="zc-split__content">
                  <p className="zc-eyebrow">Everyday Expression</p>
                  <h2 className="zc-heading zc-split__title">
                    A Point of View for Every School Day
                  </h2>
                  <p className="zc-split__text">
                    Bring your interests into your everyday style. Explore expressive prints and
                    silhouettes inspired by Math, Science, English, Art, History and more. Browse by
                    subject to discover the collections that feel most like you.
                  </p>
                  <button
                    type="button"
                    className="zc-btn"
                    onClick={() =>
                      navigate({ name: 'collection', handle: 'skater-dresses-zebra-creation' })
                    }
                  >
                    Find Your Subject
                  </button>
                </div>
              </div>
            </section>

            {/* 6. subject_categories */}
            <section className="zc-section zc-scheme-lilac">
              <div className="zc-container">
                <div className="zc-section-head zc-section-head--center">
                  <p className="zc-eyebrow">Shop By Discipline</p>
                  <h2 className="zc-heading zc-section-head__title">Find Your Subject</h2>
                </div>
                <div className="zc-multi-grid">
                  {SUBJECT_CATEGORIES.map((sub) => (
                    <button
                      key={sub.title}
                      type="button"
                      className="zc-multi-card"
                      onClick={() => navigate({ name: 'collection', handle: sub.handle })}
                    >
                      <span className="zc-multi-card__icon" aria-hidden="true">
                        <CategoryIcon name={sub.icon} />
                      </span>
                      <h3 className="zc-multi-card__title">{sub.title}</h3>
                      <p className="zc-multi-card__text">{sub.text}</p>
                      <span className="zc-multi-card__link">{sub.linkLabel} →</span>
                    </button>
                  ))}
                </div>
                <div style={{ textAlign: 'center', marginTop: 34 }}>
                  <button
                    type="button"
                    className="zc-btn"
                    onClick={() => navigate({ name: 'collection', handle: 'all' })}
                  >
                    Explore All Teacher Apparel
                  </button>
                </div>
              </div>
            </section>

            {/* 7. why_us */}
            <section className="zc-section zc-scheme-blush">
              <div className="zc-container zc-split zc-split--reverse">
                <div className="zc-split__media">
                  <img
                    src={EDITORIAL_MEDIA.whyUs}
                    alt="Printed botanical, geometric, and painterly fabrics styled with spectacles"
                    loading="lazy"
                  />
                </div>
                <div className="zc-split__content zc-split__content--card">
                  <p className="zc-eyebrow">About The Brand</p>
                  <h2 className="zc-heading zc-split__title">
                    A Little More Personality in Every Look
                  </h2>
                  <p className="zc-split__text">
                    Zebra Creation brings together teacher-inspired clothing and expressive
                    subject-led designs. Explore the{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'math-teacher-clothing' })
                      }
                    >
                      Math
                    </button>
                    ,{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'science-teacher-clothing' })
                      }
                    >
                      Science
                    </button>
                    ,{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'english-teacher-clothing' })
                      }
                    >
                      English
                    </button>
                    ,{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'art-teacher-clothing' })
                      }
                    >
                      Art
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'history-teacher-clothing' })
                      }
                    >
                      History
                    </button>{' '}
                    collections, browse dresses and everyday styles, or discover the separate
                    occasionwear edit. Find pieces that reflect what you love to teach and how you
                    like to dress.
                  </p>
                  <button
                    type="button"
                    className="zc-btn"
                    onClick={() => navigate({ name: 'collection', handle: 'best-selling' })}
                  >
                    Discover Zebra Creation
                  </button>
                </div>
              </div>
            </section>

            {/* 8. premium_dress_collection */}
            <section className="zc-section zc-scheme-paper">
              <div className="zc-container">
                <div className="zc-section-head">
                  <div>
                    <p className="zc-eyebrow">Premium Collection</p>
                    <h2 className="zc-heading zc-section-head__title">The Occasion Edit</h2>
                    <p className="zc-section-head__desc">
                      Explore coordinated sets, palazzo styles and eveningwear from our premium
                      collection.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="zc-btn zc-btn--outline zc-btn--sm"
                    onClick={() => navigate({ name: 'collection', handle: 'event-dress' })}
                  >
                    View Occasion Edit
                  </button>
                </div>
                <div className="zc-product-grid zc-product-grid--3">
                  {occasionProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onSelect={(handle) => navigate({ name: 'product', handle })}
                      onQuickAdd={(p) => addToCart(p, 'M')}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* 9. faq */}
            <section className="zc-section zc-scheme-cream">
              <div className="zc-container">
                <div className="zc-section-head zc-section-head--center">
                  <p className="zc-eyebrow">Frequently Asked</p>
                  <h2 className="zc-heading zc-section-head__title">A Few Helpful Answers</h2>
                </div>
                <div className="zc-faq">
                  {FAQ_ITEMS.map((item) => {
                    const isOpen = openFaq === item.id;
                    return (
                      <div key={item.id} className="zc-faq-item">
                        <button
                          type="button"
                          className="zc-faq-trigger"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaq(isOpen ? null : item.id)}
                        >
                          <span>{item.question}</span>
                          <ChevronDown
                            size={19}
                            style={{
                              flexShrink: 0,
                              color: 'var(--zc-primary)',
                              transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                              transition: 'transform 0.2s ease',
                            }}
                          />
                        </button>
                        {isOpen && (
                          <div className="zc-faq-body">
                            {item.answer}
                            {item.id === 'q3' && (
                              <>
                                {' '}
                                <button
                                  type="button"
                                  className="zc-inline-link"
                                  onClick={() =>
                                    navigate({ name: 'policy', handle: 'shipping-policy' })
                                  }
                                >
                                  Read Shipping Policy
                                </button>
                              </>
                            )}
                            {item.id === 'q6' && (
                              <>
                                {' '}
                                <button
                                  type="button"
                                  className="zc-inline-link"
                                  onClick={() =>
                                    navigate({ name: 'policy', handle: 'refund-policy' })
                                  }
                                >
                                  Read Refund Policy
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}

        {view.name === 'collection' && activeCollection && (
          <section className="zc-section zc-scheme-paper">
            <div className="zc-container">
              <button
                type="button"
                className="zc-btn zc-btn--text"
                style={{ marginBottom: 24 }}
                onClick={() => navigate({ name: 'home' })}
              >
                <ArrowLeft size={16} /> Back to Home
              </button>

              <div style={{ marginBottom: 34, maxWidth: 680 }}>
                <p className="zc-eyebrow">{activeCollection.eyebrow}</p>
                <h1
                  className="zc-heading"
                  style={{ fontSize: 'clamp(2.2rem, 4vw, 3.4rem)', marginTop: 10 }}
                >
                  {activeCollection.title}
                </h1>
                <p style={{ color: 'var(--zc-muted)', marginTop: 14 }}>
                  {activeCollection.description}
                </p>
              </div>

              {view.handle === 'all' && (
                <div className="zc-filter-bar" role="tablist" aria-label="Filter by subject">
                  {['all', 'Science', 'Math', 'English', 'Art', 'History', 'Occasion Edit'].map(
                    (subject) => (
                      <button
                        key={subject}
                        type="button"
                        className={`zc-chip ${collectionSubjectFilter === subject ? 'zc-chip--active' : ''}`}
                        onClick={() => setCollectionSubjectFilter(subject)}
                      >
                        {subject === 'all' ? 'All Subjects' : subject}
                      </button>
                    ),
                  )}
                </div>
              )}

              {activeCollectionProducts.length === 0 ? (
                <div
                  style={{
                    padding: '64px 28px',
                    borderRadius: 24,
                    background: 'var(--zc-lilac)',
                    textAlign: 'center',
                  }}
                >
                  <h2 className="zc-heading" style={{ fontSize: '1.8rem', marginBottom: 12 }}>
                    More styles coming soon
                  </h2>
                  <p style={{ color: 'var(--zc-muted)', marginBottom: 24 }}>
                    This seasonal collection is currently being restocked. Browse all available
                    teacher dresses and occasionwear.
                  </p>
                  <button
                    type="button"
                    className="zc-btn"
                    onClick={() => navigate({ name: 'collection', handle: 'all' })}
                  >
                    Explore All Styles
                  </button>
                </div>
              ) : (
                <div className="zc-product-grid zc-product-grid--4">
                  {activeCollectionProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onSelect={(handle) => navigate({ name: 'product', handle })}
                      onQuickAdd={(p) => addToCart(p, 'M')}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {view.name === 'product' && activeProduct && (
          <section className="zc-section zc-scheme-paper">
            <div className="zc-container">
              <button
                type="button"
                className="zc-btn zc-btn--text"
                style={{ marginBottom: 24 }}
                onClick={() => navigate({ name: 'collection', handle: 'all' })}
              >
                <ArrowLeft size={16} /> Back to Collection
              </button>

              <div className="zc-pdp">
                <div className="zc-pdp__media">
                  <img src={activeProduct.image} alt={activeProduct.title} />
                </div>

                <div style={{ paddingTop: 10 }}>
                  <p className="zc-eyebrow">{activeProduct.subject}</p>
                  <h1 className="zc-heading zc-pdp__title">{activeProduct.title}</h1>
                  <div className="zc-pdp__price">
                    <span>${activeProduct.price.toFixed(2)}</span>
                    {activeProduct.compareAtPrice && (
                      <span
                        style={{
                          color: 'var(--zc-muted)',
                          textDecoration: 'line-through',
                          fontSize: '1rem',
                          fontWeight: 400,
                        }}
                      >
                        ${activeProduct.compareAtPrice.toFixed(2)}
                      </span>
                    )}
                  </div>

                  <p className="zc-pdp__desc">{activeProduct.description}</p>

                  <div style={{ marginBottom: 26 }}>
                    <span
                      style={{
                        display: 'block',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        letterSpacing: '0.1em',
                        textTransform: 'uppercase',
                        color: 'var(--zc-ink)',
                      }}
                    >
                      Select Size · {selectedSize}
                    </span>
                    <div className="zc-size-row">
                      {activeProduct.sizes.map((size) => (
                        <button
                          key={size}
                          type="button"
                          className={`zc-size-pill ${selectedSize === size ? 'zc-size-pill--active' : ''}`}
                          onClick={() => setSelectedSize(size)}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="zc-btn zc-btn--full"
                    onClick={() => addToCart(activeProduct, selectedSize)}
                  >
                    Add to Bag — ${activeProduct.price.toFixed(2)}
                  </button>

                  <div
                    style={{
                      marginTop: 32,
                      borderTop: '1px solid var(--zc-line)',
                      paddingTop: 22,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                      fontSize: '0.94rem',
                    }}
                  >
                    <div>
                      <strong>Fabric &amp; Feel:</strong>{' '}
                      <span style={{ color: 'var(--zc-muted)' }}>{activeProduct.fabric}</span>
                    </div>
                    <div>
                      <strong>Fit Notes:</strong>{' '}
                      <span style={{ color: 'var(--zc-muted)' }}>{activeProduct.fit}</span>
                    </div>
                    <div>
                      <strong>Shipping:</strong>{' '}
                      <span style={{ color: 'var(--zc-muted)' }}>
                        Ships across the United States. Costs calculated at checkout.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {view.name === 'contact' && (
          <section className="zc-section zc-scheme-paper">
            <div className="zc-container" style={{ maxWidth: 680 }}>
              <p className="zc-eyebrow">Customer Care</p>
              <h1
                className="zc-heading"
                style={{ fontSize: 'clamp(2.2rem, 4vw, 3.2rem)', marginTop: 10, marginBottom: 14 }}
              >
                Get in Touch
              </h1>
              <p style={{ color: 'var(--zc-muted)', marginBottom: 32 }}>
                Questions about sizing, subject-specific prints, or an Occasion Edit order? Send us
                a note and our studio team will reply shortly.
              </p>

              {contactSent ? (
                <div
                  style={{
                    padding: '32px 28px',
                    borderRadius: 20,
                    background: 'var(--zc-lilac)',
                    textAlign: 'center',
                  }}
                >
                  <h2 className="zc-heading" style={{ fontSize: '1.7rem', marginBottom: 10 }}>
                    Message received
                  </h2>
                  <p style={{ color: 'var(--zc-muted)', marginBottom: 20 }}>
                    Thank you for reaching out to Zebra Creation. We will get back to you within 1–2
                    business days.
                  </p>
                  <button
                    type="button"
                    className="zc-btn zc-btn--secondary"
                    onClick={() => setContactSent(false)}
                  >
                    Send Another Note
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleContactSubmit}
                  style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <input type="text" required placeholder="Your name" className="zc-input" />
                    <input type="email" required placeholder="Email address" className="zc-input" />
                  </div>
                  <input type="text" placeholder="Subject (optional)" className="zc-input" />
                  <textarea
                    required
                    placeholder="How can we help?"
                    className="zc-textarea"
                  />
                  <div>
                    <button type="submit" className="zc-btn">
                      Send Message
                    </button>
                  </div>
                </form>
              )}
            </div>
          </section>
        )}

        {view.name === 'policy' && (
          <section className="zc-section zc-scheme-paper">
            <div className="zc-container" style={{ maxWidth: 760 }}>
              <button
                type="button"
                className="zc-btn zc-btn--text"
                style={{ marginBottom: 24 }}
                onClick={() => navigate({ name: 'home' })}
              >
                <ArrowLeft size={16} /> Back to Home
              </button>
              <p className="zc-eyebrow">Store Policy</p>
              <h1
                className="zc-heading"
                style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3rem)', marginTop: 10, marginBottom: 22 }}
              >
                {view.handle === 'shipping-policy' && 'Shipping Policy'}
                {view.handle === 'refund-policy' && 'Refund Policy'}
                {view.handle === 'privacy-policy' && 'Privacy Policy'}
              </h1>
              <div style={{ color: 'var(--zc-muted)', fontSize: '1rem', lineHeight: 1.8 }}>
                {view.handle === 'shipping-policy' && (
                  <>
                    <p>
                      Zebra Creation ships teacher apparel and occasionwear across the United
                      States. Orders are prepared within 2–4 business days prior to carrier handoff.
                    </p>
                    <p>
                      Shipping costs and estimated delivery windows are calculated at checkout based
                      on destination and order weight.
                    </p>
                  </>
                )}
                {view.handle === 'refund-policy' && (
                  <>
                    <p>
                      We accept returns and size exchanges on unworn, unwashed items with original
                      tags attached within 30 days of delivery.
                    </p>
                    <p>
                      To start a return or cancellation request, contact our team with your order
                      number through the Contact page.
                    </p>
                  </>
                )}
                {view.handle === 'privacy-policy' && (
                  <>
                    <p>
                      Zebra Creation respects your privacy. Shopping bag selections in this preview
                      are stored locally in your browser via localStorage and are never sent to
                      external third parties.
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      <Footer onNavigate={navigate} />

      <CartDrawer
        open={cartOpen}
        items={cart}
        products={PRODUCTS}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateCartQty}
        onRemove={removeFromCart}
        onClear={() => setCart([])}
      />

      <SearchModal
        open={searchOpen}
        products={PRODUCTS}
        onClose={() => setSearchOpen(false)}
        onSelectProduct={(handle) => navigate({ name: 'product', handle })}
      />
    </div>
  );
}
