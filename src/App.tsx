import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Compass,
  FlaskConical,
  Globe,
  Heart,
  Layers,
  LayoutGrid,
  Palette,
  Ruler,
  Shirt,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  EDITORIAL_MEDIA,
  FAQ_ITEMS,
  SUBJECT_CATEGORIES,
  ZEBRA_EDIT_CATEGORIES,
} from './data/catalog';
import { adminApi, storefrontApi } from './lib/api';
import { formatUsd } from './lib/usStates';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { ProductCard } from './components/ProductCard';
import { CartDrawer } from './components/CartDrawer';
import { FavoritesDrawer } from './components/FavoritesDrawer';
import { SearchModal } from './components/SearchModal';
import { SizeGuideModal } from './components/SizeGuideModal';
import { ProductReviewsSection } from './components/ProductReviewsSection';
import { RecentlyViewedCarousel } from './components/RecentlyViewedCarousel';
import { GeoBlockedBanner } from './components/GeoBlockedBanner';

const CheckoutView = lazy(() =>
  import('./components/CheckoutView').then((m) => ({ default: m.CheckoutView })),
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const CustomerAccountView = lazy(() =>
  import('./components/CustomerAccountView').then((m) => ({ default: m.CustomerAccountView })),
);
import type {
  AppView,
  CartItem,
  CategoryRecord,
  CollectionMeta,
  CustomerUser,
  Product,
  ProductReviewSummary,
} from './types/store';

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

function parseRouteFromLocation(): AppView {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  if (path === '/admin' || path.startsWith('/admin/')) return { name: 'admin' };
  if (path === '/account' || path.startsWith('/account/')) return { name: 'account' };
  if (path === '/checkout') return { name: 'checkout' };
  if (path === '/order-confirmation') {
    return { name: 'order-confirmation', orderNumber: params.get('order') || '' };
  }
  if (path === '/contact') return { name: 'contact' };
  const policyMatch = path.match(/^\/policies\/(shipping-policy|refund-policy|privacy-policy)\/?$/);
  if (policyMatch) {
    return {
      name: 'policy',
      handle: policyMatch[1] as 'shipping-policy' | 'refund-policy' | 'privacy-policy',
    };
  }
  const prodMatch = path.match(/^\/products\/([^/]+)\/?$/);
  if (prodMatch) return { name: 'product', handle: decodeURIComponent(prodMatch[1]) };
  const colMatch = path.match(/^\/collections\/([^/]+)\/?$/);
  if (colMatch) return { name: 'collection', handle: decodeURIComponent(colMatch[1]) };
  return { name: 'home' };
}

function pathForView(view: AppView): string {
  switch (view.name) {
    case 'home':
      return '/';
    case 'collection':
      return `/collections/${encodeURIComponent(view.handle)}`;
    case 'product':
      return `/products/${encodeURIComponent(view.handle)}`;
    case 'checkout':
      return '/checkout';
    case 'order-confirmation':
      return `/order-confirmation?order=${encodeURIComponent(view.orderNumber)}`;
    case 'account':
      return '/account';
    case 'admin':
      return '/admin';
    case 'contact':
      return '/contact';
    case 'policy':
      return `/policies/${view.handle}`;
  }
}

function setMetaTag(attrName: 'name' | 'property', key: string, content: string) {
  let tag = document.querySelector(`meta[${attrName}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function syncHeadSeo(title: string, description: string, canonicalPath: string, noindex = false) {
  const canonicalUrl = `${window.location.origin}${canonicalPath}`;
  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', canonicalUrl);
  setMetaTag('property', 'og:type', canonicalPath.startsWith('/products/') ? 'product' : 'website');
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', canonicalUrl);
}

export function App() {
  const [view, setView] = useState<AppView>(() => parseRouteFromLocation());
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [geoBlocked, setGeoBlocked] = useState<{ blocked: boolean; country: string }>({
    blocked: false,
    country: 'US',
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('zc-cart-v2');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [reviewSummary, setReviewSummary] = useState<ProductReviewSummary | null>(null);
  const [contactSent, setContactSent] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [collectionSubjectFilter, setCollectionSubjectFilter] = useState<string>('all');
  const [collectionSizeFilter, setCollectionSizeFilter] = useState<string>('all');
  const [collectionInStockOnly, setCollectionInStockOnly] = useState(false);
  const [collectionSort, setCollectionSort] = useState<'featured' | 'price-asc' | 'price-desc' | 'title-asc'>('featured');
  const [stockNotice, setStockNotice] = useState<string | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [customerUser, setCustomerUser] = useState<CustomerUser | null>(null);
  const [trackPrefillOrderNumber, setTrackPrefillOrderNumber] = useState('');
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(100);
  const [confirmState, setConfirmState] = useState<{
    status: 'idle' | 'verifying' | 'paid' | 'error';
    message: string | null;
    transactionId: string | null;
  }>({ status: 'idle', message: null, transactionId: null });
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('zc-favorites-v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('zc-recently-viewed-v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string').slice(0, 10) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('zc-favorites-v1', JSON.stringify(favoriteIds));
    } catch {
      // Ignore storage errors
    }
  }, [favoriteIds]);

  useEffect(() => {
    try {
      localStorage.setItem('zc-recently-viewed-v1', JSON.stringify(recentlyViewedIds));
    } catch {
      // Ignore storage errors
    }
  }, [recentlyViewedIds]);

  const toggleFavorite = useCallback((productId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [productId, ...prev],
    );
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const data = await storefrontApi.getCatalog();
      setProducts(data.products);
      setCategories(data.categories);
      if (data.settings?.freeShippingThreshold > 0) {
        setFreeShippingThreshold(Number(data.settings.freeShippingThreshold));
      }
    } catch (err) {
      console.error('Failed to load catalog:', err);
    } finally {
      setCatalogLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    storefrontApi
      .getGeoStatus()
      .then((geo) => {
        if (!geo.allowed) {
          setGeoBlocked({ blocked: true, country: geo.country });
        }
      })
      .catch(() => undefined);
    adminApi
      .getAuthStatus()
      .then((status) => {
        setSupabaseConfigured(Boolean(status.supabaseConfigured));
      })
      .catch(() => undefined);
  }, [loadCatalog]);

  useEffect(() => {
    const onPop = () => setView(parseRouteFromLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('zc-cart-v2', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    if (view.name !== 'order-confirmation') {
      setConfirmState({ status: 'idle', message: null, transactionId: null });
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const orderParam = (params.get('order') || view.orderNumber || '').trim();
    const paypalToken = (params.get('token') || '').trim();
    const stripeSessionId = (params.get('session_id') || '').trim();

    if (paypalToken && orderParam) {
      let active = true;
      setConfirmState({ status: 'verifying', message: 'Confirming your PayPal payment...', transactionId: null });
      storefrontApi
        .capturePayPalOrder({ orderNumber: orderParam, paypalOrderId: paypalToken })
        .then((res) => {
          if (!active) return;
          setCart([]);
          loadCatalog();
          setConfirmState({
            status: 'paid',
            message: 'Your PayPal payment is confirmed and your items are reserved for fulfillment.',
            transactionId: res.transactionId ?? null,
          });
        })
        .catch((err) => {
          if (!active) return;
          setConfirmState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Unable to confirm PayPal payment.',
            transactionId: null,
          });
        });
      return () => {
        active = false;
      };
    }

    if (stripeSessionId && orderParam) {
      let active = true;
      setConfirmState({ status: 'verifying', message: 'Confirming your Stripe payment...', transactionId: null });
      storefrontApi
        .verifyStripeSession({ orderNumber: orderParam, sessionId: stripeSessionId })
        .then((res) => {
          if (!active) return;
          setCart([]);
          loadCatalog();
          setConfirmState({
            status: 'paid',
            message: 'Your card payment is verified and your order is confirmed.',
            transactionId: res.transactionId ?? null,
          });
        })
        .catch((err) => {
          if (!active) return;
          setConfirmState({
            status: 'error',
            message: err instanceof Error ? err.message : 'Unable to verify Stripe payment status.',
            transactionId: null,
          });
        });
      return () => {
        active = false;
      };
    }

    if (orderParam) {
      setCart([]);
    }
  }, [view, loadCatalog]);

  const navigate = useCallback((next: AppView) => {
    setView(next);
    const nextUrl = pathForView(next);
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState({}, '', nextUrl);
    }
    if (next.name === 'collection') {
      setCollectionSubjectFilter('all');
    }
    if (next.name === 'product') {
      setSelectedImageIdx(0);
      setStockNotice(null);
    }
    setSizeGuideOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const activeProduct = useMemo(() => {
    if (view.name !== 'product') return null;
    return products.find((p) => p.handle === view.handle) ?? null;
  }, [view, products]);

  // Default color & size to first available variant when opening a product page
  useEffect(() => {
    if (!activeProduct) return;
    const firstInStock =
      activeProduct.variants.find((v) => v.isActive && v.stock > 0) ?? activeProduct.variants[0];
    if (firstInStock) {
      setSelectedColor(firstInStock.color);
      setSelectedSize(firstInStock.size);
    } else {
      setSelectedColor(activeProduct.colors[0] ?? 'Default');
      setSelectedSize(activeProduct.sizes[0] ?? 'M');
    }
    setSelectedImageIdx(0);
    setStockNotice(null);
    setRecentlyViewedIds((prev) => {
      if (prev[0] === activeProduct.id) return prev;
      return [activeProduct.id, ...prev.filter((id) => id !== activeProduct.id)].slice(0, 10);
    });
  }, [activeProduct]);

  const selectedVariant = useMemo(() => {
    if (!activeProduct) return null;
    return (
      activeProduct.variants.find(
        (v) => v.color === selectedColor && v.size === selectedSize,
      ) ??
      activeProduct.variants.find((v) => v.size === selectedSize) ??
      activeProduct.variants[0] ??
      null
    );
  }, [activeProduct, selectedColor, selectedSize]);

  const addVariantToCart = (product: Product, variant: Product['variants'][number]) => {
    if (!variant || variant.stock <= 0) {
      setStockNotice('This variant is currently out of stock.');
      return;
    }
    setStockNotice(null);
    setCart((prev) => {
      const existing = prev.find((i) => i.variantId === variant.id);
      if (existing) {
        if (existing.quantity >= variant.stock) {
          setStockNotice(`Only ${variant.stock} items remaining in stock for this option.`);
          return prev;
        }
        return prev.map((i) =>
          i.variantId === variant.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          variantId: variant.id,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          quantity: 1,
        },
      ];
    });
    setCartOpen(true);
  };

  const quickAddToCart = (product: Product) => {
    const preferred =
      product.variants.find((v) => v.isActive && v.size === 'M' && v.stock > 0) ??
      product.variants.find((v) => v.isActive && v.stock > 0);
    if (preferred) {
      addVariantToCart(product, preferred);
    }
  };

  const updateCartQty = (variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.variantId !== variantId) return item;
          const product = products.find((p) => p.id === item.productId);
          const variant = product?.variants.find((v) => v.id === variantId);
          const maxStock = variant ? variant.stock : item.quantity;
          const nextQty = Math.min(maxStock, item.quantity + delta);
          return { ...item, quantity: nextQty };
        })
        .filter((item) => item.quantity > 0),
    );
  };

  const removeFromCart = (variantId: string) => {
    setCart((prev) => prev.filter((i) => i.variantId !== variantId));
  };

  const cartCount = useMemo(() => cart.reduce((acc, item) => acc + item.quantity, 0), [cart]);

  const bestsellers = useMemo(
    () => products.filter((p) => p.collections.includes('best-selling')).slice(0, 4),
    [products],
  );

  const occasionProducts = useMemo(
    () => products.filter((p) => p.collections.includes('event-dress')).slice(0, 6),
    [products],
  );

  const activeCollection: CollectionMeta | null = useMemo(() => {
    if (view.name !== 'collection') return null;
    if (view.handle === 'all') {
      return {
        handle: 'all',
        title: 'All Styles',
        eyebrow: 'Zebra Creation Collection',
        description:
          'Browse the complete Zebra Creation wardrobe — from expressive subject-led teacher dresses to our separate occasionwear edit.',
        seoTitle: 'All Styles | Teacher Dresses & Occasionwear | Zebra Creation USA',
        metaDescription:
          'Browse the complete Zebra Creation collection of teacher dresses, skirts, and occasionwear. USD checkout & US shipping.',
      };
    }
    const found = categories.find((c) => c.slug === view.handle);
    if (!found) return null;
    return {
      handle: found.slug,
      title: found.name,
      eyebrow: found.eyebrow,
      description: found.description,
      imageUrl: found.imageUrl,
      seoTitle: found.seoTitle,
      metaDescription: found.metaDescription,
    };
  }, [view, categories]);

  const activeCollectionBaseProducts = useMemo(() => {
    if (view.name !== 'collection') return [];
    return view.handle === 'all'
      ? products
      : products.filter(
          (p) => p.category === view.handle || p.collections.includes(view.handle),
        );
  }, [view, products]);

  const activeCollectionSizes = useMemo(() => {
    const order = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
    const sizes = new Set<string>();
    for (const p of activeCollectionBaseProducts) {
      for (const s of p.sizes) sizes.add(s);
    }
    return Array.from(sizes).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });
  }, [activeCollectionBaseProducts]);

  const activeCollectionProducts = useMemo(() => {
    if (view.name !== 'collection') return [];
    let list = [...activeCollectionBaseProducts];
    if (collectionSubjectFilter !== 'all') {
      list = list.filter((p) => p.subject === collectionSubjectFilter);
    }
    if (collectionSizeFilter !== 'all') {
      list = list.filter((p) =>
        p.variants.some((v) => v.isActive && v.size === collectionSizeFilter && (!collectionInStockOnly || v.stock > 0)),
      );
    }
    if (collectionInStockOnly) {
      list = list.filter((p) => p.totalStock > 0);
    }
    if (collectionSort === 'price-asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (collectionSort === 'price-desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (collectionSort === 'title-asc') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }, [
    view,
    activeCollectionBaseProducts,
    collectionSubjectFilter,
    collectionSizeFilter,
    collectionInStockOnly,
    collectionSort,
  ]);

  const relatedProducts = useMemo(() => {
    if (!activeProduct) return [];
    const others = products.filter((p) => p.id !== activeProduct.id);
    return others
      .map((p) => {
        let score = 0;
        if (p.subject === activeProduct.subject) score += 3;
        if (p.categoryId === activeProduct.categoryId) score += 2;
        if (p.collections.some((c) => c !== 'all' && activeProduct.collections.includes(c))) {
          score += 1;
        }
        return { p, score };
      })
      .sort((a, b) => b.score - a.score || b.p.totalStock - a.p.totalStock)
      .slice(0, 3)
      .map((entry) => entry.p);
  }, [activeProduct, products]);

  const recentlyViewedProducts = useMemo(() => {
    if (!activeProduct) return [];
    const byId = new Map(products.map((p) => [p.id, p]));
    return recentlyViewedIds
      .filter((id) => id !== activeProduct.id)
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [activeProduct, products, recentlyViewedIds]);

  // Keep browser tab <title>, description, social cards & canonical URL synchronized for SPA navigation
  useEffect(() => {
    if (view.name === 'product' && activeProduct) {
      syncHeadSeo(
        activeProduct.seoTitle,
        activeProduct.metaDescription,
        `/products/${encodeURIComponent(activeProduct.handle)}`,
      );
    } else if (view.name === 'collection' && activeCollection) {
      syncHeadSeo(
        activeCollection.seoTitle || `${activeCollection.title} | Zebra Creation`,
        activeCollection.metaDescription || activeCollection.description,
        `/collections/${encodeURIComponent(activeCollection.handle)}`,
      );
    } else if (view.name === 'account') {
      syncHeadSeo(
        'Orders & Account | Zebra Creation',
        'View your order history and track real-time US fulfillment status.',
        '/account',
        true,
      );
    } else if (view.name === 'checkout' || view.name === 'admin' || view.name === 'order-confirmation') {
      syncHeadSeo(
        'Zebra Creation — Secure Storefront',
        'Secure Zebra Creation US storefront and order management.',
        pathForView(view),
        true,
      );
    } else if (view.name === 'contact') {
      syncHeadSeo(
        'Contact Information | Zebra Creation',
        'Questions about custom print sizing, classroom orders, or US shipping? Contact Zebra Creation support.',
        '/contact',
      );
    } else if (view.name === 'home') {
      syncHeadSeo(
        'Teacher Dresses, Skirts & Leggings | Zebra Creation',
        'Shop retro-inspired teacher dresses, skater skirts, leggings & sweatshirts for Math, Science, English, Art & History teachers. Plus premium palazzo & evening dresses.',
        '/',
      );
    }
  }, [view, activeProduct, activeCollection]);

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactError(null);
    try {
      await storefrontApi.sendContact({
        name: contactName.trim(),
        email: contactEmail.trim(),
        subject: contactSubject.trim(),
        message: contactMessage.trim(),
      });
      setContactSent(true);
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Unable to send message.');
    }
  };

  // Show US-only restriction banner for non-US visitors on public shopping routes (never blocks /admin)
  if (geoBlocked.blocked && view.name !== 'admin') {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <GeoBlockedBanner country={geoBlocked.country} />
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header
        currentView={view}
        cartCount={cartCount}
        favoritesCount={favoriteIds.length}
        onNavigate={navigate}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenFavorites={() => setFavoritesOpen(true)}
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
                  alt="Zebra Creation retro teacher dresses, printed leggings and classroom apparel campaign"
                  className="zc-hero__img"
                />
                <div className="zc-hero__box">
                  <p className="zc-eyebrow">Zebra Creation</p>
                  <h1 className="zc-heading zc-hero__title">Retro Teacher Apparel, Wear What You Teach</h1>
                  <p className="zc-hero__text">
                    Shop vintage-inspired teacher dresses, skater skirts, 4-way stretch leggings
                    &amp; sweatshirts for Math, Science, English, Art &amp; History teachers — plus
                    premium palazzo &amp; evening dresses in sizes XS–2XL.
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
                    HISTORY &nbsp;·&nbsp; XS–2XL
                  </p>
                </div>
              </section>
            </div>

            {/* 2. brand_intro */}
            <section className="zc-section zc-scheme-paper">
              <div className="zc-container zc-brand-intro">
                <p className="zc-caption">Wear What You Teach</p>
                <h2 className="zc-heading zc-brand-intro__title">
                  Wear Your Subject. Own Your Classroom.
                </h2>
                <p className="zc-brand-intro__text">
                  Retro all-over print skater dresses for real teachers — Math, Science, English,
                  Art, History, Geography &amp; Drama prints. Dye-sublimated colors that won’t crack
                  or fade, with a comfortable A-line fit for a full teaching day in sizes XS–2XL.
                </p>
              </div>
            </section>

            {/* 3. category_style_grid — Full-Bleed Lookbook Portrait Cards */}
            <section className="zc-section zc-scheme-lilac">
              <div className="zc-container">
                <div className="zc-section-head zc-section-head--center">
                  <p className="zc-eyebrow">Browse Categories</p>
                  <h2 className="zc-heading zc-section-head__title">Shop by Style</h2>
                  <p className="zc-section-head__desc" style={{ marginInline: 'auto' }}>
                    Subject-themed teacher dresses, high-waisted skirts, printed classroom leggings,
                    and back-to-school crewnecks in sizes XS–2XL.
                  </p>
                </div>
                <div className="zc-edit-grid">
                  {ZEBRA_EDIT_CATEGORIES.map((cat, idx) => (
                    <button
                      key={cat.title}
                      type="button"
                      className="zc-edit-card"
                      style={{ ['--stagger' as string]: idx }}
                      onClick={() => navigate({ name: 'collection', handle: cat.handle })}
                    >
                      <img
                        src={cat.image}
                        alt={cat.imageAlt}
                        loading="lazy"
                        className="zc-edit-card__img"
                      />
                      <span className="zc-edit-card__scrim" aria-hidden="true" />
                      <div className="zc-edit-card__body">
                        <h3 className="zc-edit-card__title">{cat.title}</h3>
                        <p className="zc-edit-card__text">{cat.text}</p>
                        <span className="zc-edit-card__cta">
                          <span>{cat.linkLabel}</span>
                          <span className="zc-edit-card__arrow" aria-hidden="true">→</span>
                        </span>
                      </div>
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
                    <h2 className="zc-heading zc-section-head__title">Teachers’ Favorites</h2>
                    <p className="zc-section-head__desc">
                      Bestselling subject-themed teacher skater dresses, botanical classroom outfits,
                      and teacher gift favorites.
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
                      isFavorite={favoriteIds.includes(product.id)}
                      onToggleFavorite={toggleFavorite}
                      onSelect={(handle) => navigate({ name: 'product', handle })}
                      onQuickAdd={quickAddToCart}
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
                  <p className="zc-eyebrow">Real Classroom Comfort</p>
                  <h2 className="zc-heading zc-split__title">
                    Built for Real Hours in Real Classrooms
                  </h2>
                  <p className="zc-split__text">
                    If you’re a Chemistry teacher, you should be able to wear Chemistry. If you teach
                    literature or world history, your classroom wardrobe should celebrate it — soft,
                    breathable fabrics with pockets across XS–2XL.
                  </p>
                  <button
                    type="button"
                    className="zc-btn"
                    onClick={() =>
                      navigate({ name: 'collection', handle: 'skater-dresses-zebra-creation' })
                    }
                  >
                    Shop Teacher Skater Dresses
                  </button>
                </div>
              </div>
            </section>

            {/* 6. subject_categories — Couture Medallion Showcase Cards (completely distinct style) */}
            <section className="zc-section zc-scheme-lilac">
              <div className="zc-container">
                <div className="zc-section-head zc-section-head--center">
                  <p className="zc-eyebrow">Shop By Discipline</p>
                  <h2 className="zc-heading zc-section-head__title">Shop Teacher Clothing by Subject</h2>
                  <p className="zc-section-head__desc" style={{ marginInline: 'auto' }}>
                    Subject-specific prints for Math, Science, English, Art &amp; History educators
                    who want to wear what they teach.
                  </p>
                </div>
                <div className="zc-subject-grid">
                  {SUBJECT_CATEGORIES.map((sub, idx) => (
                    <button
                      key={sub.title}
                      type="button"
                      className="zc-subject-card"
                      style={{ ['--stagger' as string]: idx }}
                      onClick={() => navigate({ name: 'collection', handle: sub.handle })}
                    >
                      <span className="zc-subject-card__tag">{sub.badge}</span>
                      <div className="zc-subject-card__visual">
                        <span className="zc-subject-card__orbit" aria-hidden="true" />
                        <div className="zc-subject-card__frame">
                          <img src={sub.image} alt={sub.imageAlt} loading="lazy" />
                        </div>
                        <span className="zc-subject-card__badge-icon" aria-hidden="true">
                          <CategoryIcon name={sub.icon} />
                        </span>
                      </div>
                      <h3 className="zc-subject-card__title">{sub.title}</h3>
                      <p className="zc-subject-card__text">{sub.text}</p>
                      <span className="zc-subject-card__cta">
                        <span>{sub.linkLabel}</span>
                        <span className="zc-subject-card__arrow" aria-hidden="true">→</span>
                      </span>
                    </button>
                  ))}
                </div>
                <div style={{ textAlign: 'center', marginTop: 38 }}>
                  <button
                    type="button"
                    className="zc-btn"
                    onClick={() => navigate({ name: 'collection', handle: 'all' })}
                  >
                    Shop All Teacher Clothing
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
                    alt="Printed botanical, geometric, and painterly classroom fabrics styled with spectacles"
                    loading="lazy"
                  />
                </div>
                <div className="zc-split__content zc-split__content--card">
                  <p className="zc-eyebrow">Why Zebra Creation</p>
                  <h2 className="zc-heading zc-split__title">
                    Why Teachers Choose Zebra Creation
                  </h2>
                  <p className="zc-split__text">
                    Zebra Creation makes retro-inspired, vintage-style teacher clothing for women
                    educators across the USA. Subject-specific prints for{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'math-teacher-clothing' })
                      }
                    >
                      Math teachers
                    </button>
                    ,{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'science-teacher-clothing' })
                      }
                    >
                      Science teachers
                    </button>
                    ,{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'english-teacher-clothing' })
                      }
                    >
                      English teachers
                    </button>
                    ,{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'art-teacher-clothing' })
                      }
                    >
                      Art teachers
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() =>
                        navigate({ name: 'collection', handle: 'history-teacher-clothing' })
                      }
                    >
                      History teachers
                    </button>
                    . Plus a growing premium dress collection — palazzo sets, chiffon co-ords and
                    evening wear.
                  </p>
                  <button
                    type="button"
                    className="zc-btn"
                    onClick={() => navigate({ name: 'collection', handle: 'best-selling' })}
                  >
                    Shop All Teacher Clothing
                  </button>
                </div>
              </div>
            </section>

            {/* 8. premium_dress_collection */}
            <section className="zc-section zc-scheme-paper">
              <div className="zc-container">
                <div className="zc-section-head">
                  <div>
                    <p className="zc-eyebrow">Occasionwear</p>
                    <h2 className="zc-heading zc-section-head__title">Premium Dress Collection</h2>
                    <p className="zc-section-head__desc">
                      Explore celestial eveningwear, wide-leg palazzo co-ord sets, chiffon blouses,
                      and formal evening dresses from our premium collection.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="zc-btn zc-btn--outline zc-btn--sm"
                    onClick={() => navigate({ name: 'collection', handle: 'event-dress' })}
                  >
                    View Premium Collection
                  </button>
                </div>
                <div className="zc-product-grid zc-product-grid--3">
                  {occasionProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isFavorite={favoriteIds.includes(product.id)}
                      onToggleFavorite={toggleFavorite}
                      onSelect={(handle) => navigate({ name: 'product', handle })}
                      onQuickAdd={quickAddToCart}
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

        {view.name === 'collection' && (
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

              {activeCollection ? (
                <>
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

                  <div className="zc-collection-toolbar">
                    <div className="zc-collection-toolbar__filters">
                      {activeCollectionSizes.length > 0 && (
                        <label className="zc-toolbar-field">
                          <span>Size</span>
                          <select
                            className="zc-reviews__select"
                            value={collectionSizeFilter}
                            onChange={(e) => setCollectionSizeFilter(e.target.value)}
                          >
                            <option value="all">All Sizes</option>
                            {activeCollectionSizes.map((size) => (
                              <option key={size} value={size}>
                                {size}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="zc-toolbar-check">
                        <input
                          type="checkbox"
                          checked={collectionInStockOnly}
                          onChange={(e) => setCollectionInStockOnly(e.target.checked)}
                        />
                        <span>In stock only</span>
                      </label>
                      {(collectionSubjectFilter !== 'all' ||
                        collectionSizeFilter !== 'all' ||
                        collectionInStockOnly) && (
                        <button
                          type="button"
                          className="zc-reviews__clear-filter"
                          onClick={() => {
                            setCollectionSubjectFilter('all');
                            setCollectionSizeFilter('all');
                            setCollectionInStockOnly(false);
                          }}
                        >
                          Reset filters
                        </button>
                      )}
                    </div>

                    <div className="zc-collection-toolbar__right">
                      <span className="zc-tabular" style={{ fontSize: '0.84rem', color: 'var(--zc-muted)' }}>
                        {activeCollectionProducts.length}{' '}
                        {activeCollectionProducts.length === 1 ? 'style' : 'styles'}
                      </span>
                      <label className="zc-toolbar-field">
                        <span>Sort</span>
                        <select
                          className="zc-reviews__select"
                          value={collectionSort}
                          onChange={(e) =>
                            setCollectionSort(
                              e.target.value as 'featured' | 'price-asc' | 'price-desc' | 'title-asc',
                            )
                          }
                        >
                          <option value="featured">Featured</option>
                          <option value="price-asc">Price: Low to High</option>
                          <option value="price-desc">Price: High to Low</option>
                          <option value="title-asc">Name: A to Z</option>
                        </select>
                      </label>
                    </div>
                  </div>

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
                        No matching styles found
                      </h2>
                      <p style={{ color: 'var(--zc-muted)', marginBottom: 24 }}>
                        Try clearing a filter or browse all available teacher dresses and occasionwear.
                      </p>
                      <button
                        type="button"
                        className="zc-btn"
                        onClick={() => {
                          setCollectionSubjectFilter('all');
                          setCollectionSizeFilter('all');
                          setCollectionInStockOnly(false);
                          navigate({ name: 'collection', handle: 'all' });
                        }}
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
                          isFavorite={favoriteIds.includes(product.id)}
                          onToggleFavorite={toggleFavorite}
                          onSelect={(handle) => navigate({ name: 'product', handle })}
                          onQuickAdd={quickAddToCart}
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p style={{ color: 'var(--zc-muted)' }}>
                  {catalogLoaded ? 'Collection not found.' : 'Loading collection...'}
                </p>
              )}
            </div>
          </section>
        )}

        {view.name === 'product' && (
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

              {!activeProduct ? (
                <p style={{ color: 'var(--zc-muted)' }}>
                  {catalogLoaded ? 'Product not found or currently unpublished.' : 'Loading product...'}
                </p>
              ) : (
                <div className="zc-pdp">
                  <div>
                    <div className="zc-pdp__media">
                      <img
                        src={activeProduct.images[selectedImageIdx]?.url || activeProduct.image}
                        alt={activeProduct.images[selectedImageIdx]?.altText || activeProduct.imageAlt || activeProduct.title}
                      />
                    </div>
                    {activeProduct.images.length > 1 && (
                      <div className="zc-pdp-thumbs">
                        {activeProduct.images.map((img, i) => (
                          <button
                            key={img.id}
                            type="button"
                            className={`zc-pdp-thumb ${selectedImageIdx === i ? 'zc-pdp-thumb--active' : ''}`}
                            onClick={() => setSelectedImageIdx(i)}
                            aria-label={`View image ${i + 1}`}
                          >
                            <img src={img.url} alt={img.altText || activeProduct.title} loading="lazy" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ paddingTop: 10 }}>
                    <p className="zc-eyebrow">{activeProduct.subject}</p>
                    <h1 className="zc-heading zc-pdp__title">{activeProduct.title}</h1>
                    <button
                      type="button"
                      className="zc-pdp-rating-link"
                      onClick={() =>
                        document
                          .getElementById('product-reviews')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }
                    >
                      <Star
                        size={14}
                        strokeWidth={1.75}
                        className={
                          reviewSummary && reviewSummary.totalReviews > 0
                            ? 'zc-star--filled'
                            : 'zc-star--empty'
                        }
                        aria-hidden="true"
                      />
                      {reviewSummary && reviewSummary.totalReviews > 0 ? (
                        <span className="zc-tabular">
                          {reviewSummary.averageRating.toFixed(1)} · {reviewSummary.totalReviews}{' '}
                          {reviewSummary.totalReviews === 1 ? 'review' : 'reviews'}
                        </span>
                      ) : (
                        <span>Write the first review</span>
                      )}
                    </button>

                    <div className="zc-pdp__price">
                      <span>{formatUsd(selectedVariant ? (
                        activeProduct.discountSavings > 0 && activeProduct.regularPrice > 0
                          ? Math.max(
                              0,
                              Math.round(
                                (selectedVariant.regularPrice -
                                  (activeProduct.discountSavings / activeProduct.regularPrice) *
                                    selectedVariant.regularPrice) *
                                  100,
                              ) / 100,
                            )
                          : selectedVariant.salePrice ?? selectedVariant.regularPrice
                      ) : activeProduct.price)}</span>
                      {activeProduct.compareAtPrice && activeProduct.compareAtPrice > activeProduct.price && (
                        <>
                          <span
                            style={{
                              color: 'var(--zc-muted)',
                              textDecoration: 'line-through',
                              fontSize: '1rem',
                              fontWeight: 400,
                            }}
                          >
                            {formatUsd(selectedVariant?.regularPrice ?? activeProduct.regularPrice)}
                          </span>
                          <span className="zc-savings-tag">
                            Save {formatUsd(activeProduct.discountSavings)}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="zc-pdp__desc">{activeProduct.description}</p>

                    {/* Live Inventory Readout — strictly from database, zero fake scarcity */}
                    {selectedVariant && (
                      <div
                        className={`zc-stock-line ${
                          selectedVariant.stock <= 0
                            ? 'zc-stock-line--out'
                            : selectedVariant.stock <= selectedVariant.lowStockThreshold
                              ? 'zc-stock-line--low'
                              : ''
                        }`}
                      >
                        {selectedVariant.stock <= 0
                          ? 'Out of Stock — Select another option'
                          : `Only ${selectedVariant.stock} Items Remaining`}
                      </div>
                    )}

                    {/* Color Selector */}
                    {activeProduct.colors.length > 0 && (
                      <div style={{ marginBottom: 20 }}>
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
                          Color · {selectedColor}
                        </span>
                        <div className="zc-size-row">
                          {activeProduct.colors.map((color) => (
                            <button
                              key={color}
                              type="button"
                              className={`zc-size-pill ${selectedColor === color ? 'zc-size-pill--active' : ''}`}
                              onClick={() => setSelectedColor(color)}
                            >
                              {color}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Size Selector */}
                    <div style={{ marginBottom: 24 }}>
                      <div className="zc-size-head">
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
                        <button
                          type="button"
                          className="zc-size-guide-trigger"
                          onClick={() => setSizeGuideOpen(true)}
                        >
                          <Ruler size={14} strokeWidth={2} aria-hidden="true" />
                          Size Guide
                        </button>
                      </div>
                      <div className="zc-size-row">
                        {activeProduct.sizes.map((size) => {
                          const vForSize = activeProduct.variants.find(
                            (v) => v.color === selectedColor && v.size === size,
                          );
                          const soldOut = vForSize ? vForSize.stock <= 0 : false;
                          return (
                            <button
                              key={size}
                              type="button"
                              className={`zc-size-pill ${selectedSize === size ? 'zc-size-pill--active' : ''}`}
                              style={soldOut ? { opacity: 0.45, textDecoration: 'line-through' } : undefined}
                              onClick={() => setSelectedSize(size)}
                            >
                              {size}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {stockNotice && <div className="zc-alert zc-alert--error">{stockNotice}</div>}

                    <div className="zc-pdp-cta-row">
                      <button
                        type="button"
                        className="zc-btn zc-btn--full"
                        disabled={!selectedVariant || selectedVariant.stock <= 0}
                        onClick={() => {
                          if (selectedVariant) addVariantToCart(activeProduct, selectedVariant);
                        }}
                      >
                        {!selectedVariant || selectedVariant.stock <= 0
                          ? 'Out of Stock'
                          : `Add to Bag — ${formatUsd(
                              selectedVariant
                                ? activeProduct.discountSavings > 0 && activeProduct.regularPrice > 0
                                  ? Math.max(
                                      0,
                                      Math.round(
                                        (selectedVariant.regularPrice -
                                          (activeProduct.discountSavings / activeProduct.regularPrice) *
                                            selectedVariant.regularPrice) *
                                          100,
                                      ) / 100,
                                    )
                                  : selectedVariant.salePrice ?? selectedVariant.regularPrice
                                : activeProduct.price,
                            )}`}
                      </button>
                      <button
                        type="button"
                        className={`zc-pdp-fav-btn ${favoriteIds.includes(activeProduct.id) ? 'zc-pdp-fav-btn--active' : ''}`}
                        aria-label={
                          favoriteIds.includes(activeProduct.id)
                            ? `Remove ${activeProduct.title} from favorites`
                            : `Save ${activeProduct.title} to favorites`
                        }
                        aria-pressed={favoriteIds.includes(activeProduct.id)}
                        onClick={() => toggleFavorite(activeProduct.id)}
                      >
                        <Heart
                          size={19}
                          strokeWidth={1.8}
                          fill={favoriteIds.includes(activeProduct.id) ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      </button>
                    </div>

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
                      {selectedVariant && (
                        <div>
                          <strong>SKU:</strong>{' '}
                          <span style={{ color: 'var(--zc-muted)' }}>{selectedVariant.sku}</span>
                        </div>
                      )}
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
                          Ships exclusively across the United States in USD ($). Taxes and shipping calculated at checkout.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeProduct && (
                <ProductReviewsSection
                  productId={activeProduct.id}
                  productTitle={activeProduct.title}
                  onSummaryChange={setReviewSummary}
                />
              )}

              {activeProduct && relatedProducts.length > 0 && (
                <section className="zc-related" aria-labelledby="related-styles-heading">
                  <div className="zc-section-head">
                    <div>
                      <p className="zc-eyebrow">Complete the Rotation</p>
                      <h2
                        id="related-styles-heading"
                        className="zc-heading"
                        style={{ fontSize: 'clamp(1.75rem, 2.8vw, 2.3rem)', marginTop: 6 }}
                      >
                        You Might Also Love
                      </h2>
                    </div>
                    <button
                      type="button"
                      className="zc-btn zc-btn--outline zc-btn--sm"
                      onClick={() => navigate({ name: 'collection', handle: 'all' })}
                    >
                      View All Styles
                    </button>
                  </div>
                  <div className="zc-product-grid zc-product-grid--3">
                    {relatedProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        isFavorite={favoriteIds.includes(product.id)}
                        onToggleFavorite={toggleFavorite}
                        onSelect={(handle) => navigate({ name: 'product', handle })}
                        onQuickAdd={quickAddToCart}
                      />
                    ))}
                  </div>
                </section>
              )}

              {activeProduct && recentlyViewedProducts.length > 0 && (
                <RecentlyViewedCarousel
                  products={recentlyViewedProducts}
                  favoriteIds={favoriteIds}
                  onToggleFavorite={toggleFavorite}
                  onSelectProduct={(handle) => navigate({ name: 'product', handle })}
                  onQuickAdd={quickAddToCart}
                  onClearHistory={() => setRecentlyViewedIds([])}
                />
              )}
            </div>
          </section>
        )}

        {view.name === 'checkout' && (
          <Suspense
            fallback={
              <section className="zc-section zc-scheme-paper">
                <div className="zc-container" style={{ textAlign: 'center', color: 'var(--zc-muted)' }}>
                  Loading secure US checkout...
                </div>
              </section>
            }
          >
            <CheckoutView
              cart={cart}
              customerUser={customerUser}
              onBack={() => navigate({ name: 'collection', handle: 'all' })}
              onClearCart={() => setCart([])}
              onOrderCreated={(orderNumber, email) => {
                loadCatalog();
                navigate({ name: 'order-confirmation', orderNumber, email });
              }}
            />
          </Suspense>
        )}

        {view.name === 'order-confirmation' && (
          <section className="zc-section zc-scheme-lilac">
            <div className="zc-container" style={{ maxWidth: 620, textAlign: 'center' }}>
              <CheckCircle2 size={46} style={{ color: 'var(--zc-primary)', margin: '0 auto 14px' }} />
              <p className="zc-eyebrow">Order Confirmation</p>
              <h1 className="zc-heading" style={{ fontSize: '2.4rem', marginTop: 10 }}>
                {confirmState.status === 'paid'
                  ? 'Payment Confirmed — Thank You!'
                  : 'Thank You for Your Order'}
              </h1>
              <p style={{ color: 'var(--zc-muted)', marginTop: 14 }}>
                Reference number: <strong>{view.orderNumber || 'Confirmed'}</strong>.{' '}
                {confirmState.message ||
                  'Your order has been recorded in our system and is awaiting payment verification/fulfillment.'}
              </p>
              {confirmState.transactionId && (
                <p style={{ color: 'var(--zc-muted)', marginTop: 8, fontSize: '0.88rem' }}>
                  Transaction ID: <strong>{confirmState.transactionId}</strong>
                </p>
              )}
              {confirmState.status === 'error' && (
                <div className="zc-alert zc-alert--error" style={{ marginTop: 16, textAlign: 'left' }}>
                  {confirmState.message}
                </div>
              )}
              <div
                style={{
                  marginTop: 26,
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: 12,
                }}
              >
                <button
                  type="button"
                  className="zc-btn"
                  onClick={() => {
                    setTrackPrefillOrderNumber(view.orderNumber || '');
                    navigate({ name: 'account' });
                  }}
                >
                  Track Order Status
                </button>
                <button
                  type="button"
                  className="zc-btn zc-btn--secondary"
                  onClick={() => navigate({ name: 'home' })}
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          </section>
        )}

        {view.name === 'account' && (
          <Suspense
            fallback={
              <section className="zc-section zc-scheme-paper">
                <div className="zc-container" style={{ textAlign: 'center', color: 'var(--zc-muted)' }}>
                  Loading customer account...
                </div>
              </section>
            }
          >
            <CustomerAccountView
              supabaseConfigured={supabaseConfigured}
              customerUser={customerUser}
              onCustomerAuthChange={setCustomerUser}
              onNavigateContact={() => navigate({ name: 'contact' })}
              onNavigateShop={() => navigate({ name: 'collection', handle: 'all' })}
              prefillOrderNumber={trackPrefillOrderNumber}
            />
          </Suspense>
        )}

        {view.name === 'admin' && (
          <Suspense
            fallback={
              <section className="zc-section zc-scheme-paper">
                <div className="zc-container" style={{ textAlign: 'center', color: 'var(--zc-muted)' }}>
                  Loading store management...
                </div>
              </section>
            }
          >
            <AdminDashboard
              onBackToStore={() => navigate({ name: 'home' })}
              onCatalogChanged={loadCatalog}
            />
          </Suspense>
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

              {contactError && <div className="zc-alert zc-alert--error">{contactError}</div>}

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
                    <input
                      type="text"
                      required
                      placeholder="Your name"
                      className="zc-input"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                    />
                    <input
                      type="email"
                      required
                      placeholder="Email address"
                      className="zc-input"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Subject (optional)"
                    className="zc-input"
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                  />
                  <textarea
                    required
                    placeholder="How can we help?"
                    className="zc-textarea"
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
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
                      Zebra Creation ships teacher apparel and occasionwear exclusively across the
                      United States. Orders are prepared within 2–4 business days prior to carrier
                      handoff.
                    </p>
                    <p>
                      Shipping costs, applicable US sales tax, and estimated delivery windows are
                      calculated in USD at checkout.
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
                  <p>
                    Zebra Creation respects your privacy. Payment card details are processed
                    directly by PayPal, Stripe, or Payoneer and are never stored on our servers.
                  </p>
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
        products={products}
        freeShippingThreshold={freeShippingThreshold}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateCartQty}
        onRemove={removeFromCart}
        onCheckout={() => navigate({ name: 'checkout' })}
      />

      <FavoritesDrawer
        open={favoritesOpen}
        favoriteIds={favoriteIds}
        products={products}
        onClose={() => setFavoritesOpen(false)}
        onRemove={toggleFavorite}
        onSelectProduct={(handle) => navigate({ name: 'product', handle })}
        onExploreAll={() => navigate({ name: 'collection', handle: 'all' })}
      />

      <SearchModal
        open={searchOpen}
        products={products}
        onClose={() => setSearchOpen(false)}
        onSelectProduct={(handle) => navigate({ name: 'product', handle })}
      />

      {activeProduct && (
        <SizeGuideModal
          open={sizeGuideOpen}
          product={activeProduct}
          selectedSize={selectedSize}
          selectedColor={selectedColor}
          onClose={() => setSizeGuideOpen(false)}
          onSelectSize={(size) => setSelectedSize(size)}
        />
      )}
    </div>
  );
}
