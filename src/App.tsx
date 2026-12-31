import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Compass,
  FlaskConical,
  Globe,
  Layers,
  LayoutGrid,
  Palette,
  Ruler,
  Shirt,
  Sparkles,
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
import { SearchModal } from './components/SearchModal';
import { SizeGuideModal } from './components/SizeGuideModal';
import { CheckoutView } from './components/CheckoutView';
import { AdminDashboard } from './components/AdminDashboard';
import { CustomerAccountView } from './components/CustomerAccountView';
import { GeoBlockedBanner } from './components/GeoBlockedBanner';

const paypalCaptureRequests = new Map<
  string,
  ReturnType<typeof storefrontApi.capturePayPalOrder>
>();

function capturePayPalOrderOnce(orderId: string, paypalOrderId: string) {
  const key = `${orderId}:${paypalOrderId}`;
  const existing = paypalCaptureRequests.get(key);
  if (existing) return existing;
  const request = storefrontApi.capturePayPalOrder(orderId, paypalOrderId);
  paypalCaptureRequests.set(key, request);
  void request.catch(() => {
    if (paypalCaptureRequests.get(key) === request) paypalCaptureRequests.delete(key);
  });
  return request;
}
import type {
  AppView,
  CartItem,
  CategoryRecord,
  CollectionMeta,
  CustomerUser,
  Product,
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

function syncHeadSeo(title: string, description: string, canonicalPath: string) {
  document.title = title;
  let desc = document.querySelector('meta[name="description"]');
  if (!desc) {
    desc = document.createElement('meta');
    desc.setAttribute('name', 'description');
    document.head.appendChild(desc);
  }
  desc.setAttribute('content', description);

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', `${window.location.origin}${canonicalPath}`);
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
  const [contactSent, setContactSent] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [collectionSubjectFilter, setCollectionSubjectFilter] = useState<string>('all');
  const [stockNotice, setStockNotice] = useState<string | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [customerUser, setCustomerUser] = useState<CustomerUser | null>(null);
  const [trackPrefillOrderNumber, setTrackPrefillOrderNumber] = useState('');
  const [paypalCaptureState, setPaypalCaptureState] = useState<{
    status: 'idle' | 'capturing' | 'checking' | 'pending' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });
  const [paypalCaptureRetry, setPaypalCaptureRetry] = useState(0);
  const [paypalCaptureKey, setPaypalCaptureKey] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    try {
      const data = await storefrontApi.getCatalog();
      setProducts(data.products);
      setCategories(data.categories);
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
        setSupabaseConfigured(Boolean(status.supabaseAuthConfigured));
      })
      .catch(() => undefined);
  }, [loadCatalog]);

  useEffect(() => {
    if (view.name !== 'order-confirmation') {
      setPaypalCaptureState({ status: 'idle', message: '' });
      setPaypalCaptureKey(null);
      return;
    }

    const query = new URLSearchParams(window.location.search);
    const paypalOrderId = query.get('token');
    const pending: Record<string, unknown> | null = (() => {
      try {
        const saved = sessionStorage.getItem('zc-pending-checkout') ||
          (paypalOrderId ? sessionStorage.getItem('zc-pending-paypal-order') : null);
        if (!saved) return null;
        const parsed: unknown = JSON.parse(saved);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? parsed as Record<string, unknown>
          : null;
      } catch {
        return null;
      }
    })();

    if (
      !pending ||
      typeof pending.orderNumber !== 'string' ||
      pending.orderNumber !== view.orderNumber ||
      typeof pending.email !== 'string' ||
      !pending.email.includes('@')
    ) {
      setPaypalCaptureState({
        status: 'error',
        message: 'We cannot verify this payment from the current browser session. Do not pay again. Check your order email or contact support with your order number.',
      });
      setPaypalCaptureKey(null);
      return;
    }

    // Freeze the validated session payload before async callbacks. This avoids
    // TypeScript losing the JSON payload's narrowing inside nested closures.
    const checkout = pending as {
      orderId?: unknown;
      orderNumber: string;
      email: string;
      paymentMethod?: unknown;
      paypalOrderId?: unknown;
      sessionId?: unknown;
    };
    const orderNumber = checkout.orderNumber;
    const email = checkout.email.toLowerCase();
    let active = true;
    let timer: number | undefined;

    const finishPaid = () => {
      if (!active) return;
      setCart([]);
      try {
        sessionStorage.removeItem('zc-pending-checkout');
        sessionStorage.removeItem('zc-pending-paypal-order');
      } catch {
        // Payment is verified; retaining stale session data is harmless.
      }
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('token');
      cleanUrl.searchParams.delete('PayerID');
      cleanUrl.searchParams.delete('session_id');
      window.history.replaceState(window.history.state, '', `${cleanUrl.pathname}${cleanUrl.search}`);
      setPaypalCaptureKey(null);
      setPaypalCaptureState({
        status: 'success',
        message: `${String(checkout.paymentMethod || 'Online').toUpperCase()} payment verified. Your order is confirmed.`,
      });
    };

    const finishFailed = (message: string) => {
      if (!active) return;
      setPaypalCaptureKey(null);
      setPaypalCaptureState({ status: 'error', message });
    };

    if (paypalOrderId) {
      if (
        checkout.paymentMethod !== 'paypal' ||
        typeof checkout.orderId !== 'string' ||
        (typeof checkout.paypalOrderId === 'string' && checkout.paypalOrderId !== paypalOrderId)
      ) {
        finishFailed('The PayPal return does not match this checkout session. Do not pay again; contact support with your order number.');
        return;
      }
      const captureKey = `${checkout.orderId}:${paypalOrderId}`;
      setPaypalCaptureKey(captureKey);
      setPaypalCaptureState({ status: 'capturing', message: 'Confirming your PayPal payment securely…' });
      capturePayPalOrderOnce(checkout.orderId, paypalOrderId)
        .then((result) => {
          if (!result.ok) throw new Error('PayPal has not confirmed this payment yet.');
          finishPaid();
        })
        .catch((err) => {
          if (!active) return;
          const message = err instanceof Error ? err.message : 'We could not confirm the PayPal payment.';
          const manualReview = /hold expired|manual review|do not pay again/i.test(message);
          setPaypalCaptureState({
            status: 'error',
            message: manualReview
              ? `${message} Contact support; do not retry payment.`
              : `${message} Do not pay again. Retry confirmation or contact support.`,
          });
        });
    } else {
      // Stripe and Payoneer confirm asynchronously through signed server webhooks.
      // Poll the privacy-protected order lookup; only a database 'paid' state clears the cart.
      setPaypalCaptureKey(null);
      setPaypalCaptureState({ status: 'checking', message: 'Checking your payment confirmation securely…' });
      const checkStatus = async (attempt: number) => {
        try {
          const result = await storefrontApi.lookupOrder(orderNumber, email);
          if (!active) return;
          const paymentStatus = String(result.tracking.paymentStatus).toLowerCase();
          const orderStatus = String(result.tracking.orderStatus).toLowerCase();
          if (paymentStatus === 'paid') {
            finishPaid();
            return;
          }
          if (paymentStatus === 'failed' || paymentStatus === 'refunded' || orderStatus === 'cancelled' || orderStatus === 'refunded') {
            finishFailed('The payment was not completed. Your cart has been kept so you can review it before trying again. Contact support if your payment provider shows a charge.');
            return;
          }
          if (attempt >= 6) {
            setPaypalCaptureState({
              status: 'pending',
              message: 'Your payment is still awaiting provider confirmation. Do not pay again. Your cart has been kept; refresh this page later or check your order email.',
            });
            return;
          }
          setPaypalCaptureState({
            status: 'checking',
            message: 'Payment is pending provider verification. Checking again shortly…',
          });
          timer = window.setTimeout(() => void checkStatus(attempt + 1), 5000);
        } catch (err) {
          if (!active) return;
          if (attempt < 2) {
            timer = window.setTimeout(() => void checkStatus(attempt + 1), 5000);
          } else {
            finishFailed(err instanceof Error
              ? `${err.message} Your cart has been kept. Do not pay again until you verify the provider status.`
              : 'Unable to check payment status. Your cart has been kept; do not pay again until you verify the provider status.');
          }
        }
      };
      void checkStatus(0);
    }

    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [view, paypalCaptureRetry]);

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

  const activeCollectionProducts = useMemo(() => {
    if (view.name !== 'collection') return [];
    let list =
      view.handle === 'all'
        ? products
        : products.filter(
            (p) => p.category === view.handle || p.collections.includes(view.handle),
          );
    if (collectionSubjectFilter !== 'all') {
      list = list.filter((p) => p.subject === collectionSubjectFilter);
    }
    return list;
  }, [view, products, collectionSubjectFilter]);

  // Keep browser tab <title>, description & canonical URL synchronized for SPA navigation
  useEffect(() => {
    if (view.name === 'product' && activeProduct) {
      syncHeadSeo(
        activeProduct.seoTitle,
        activeProduct.metaDescription,
        `/products/${encodeURIComponent(activeProduct.handle)}`,
      );
    } else if (view.name === 'collection' && activeCollection) {
      syncHeadSeo(
        activeCollection.seoTitle || `${activeCollection.title} | Zebra Creation USA`,
        activeCollection.metaDescription || activeCollection.description,
        `/collections/${encodeURIComponent(activeCollection.handle)}`,
      );
    } else if (view.name === 'account') {
      syncHeadSeo(
        'Orders & Account | Zebra Creation USA',
        'View your order history and track real-time US fulfillment status.',
        '/account',
      );
    } else if (view.name === 'home') {
      syncHeadSeo(
        'Zebra Creation — Wear Your Subject. Own Your Style.',
        'Shop expressive teacher-inspired dresses, subject-led prints, and occasionwear crafted for educators across the United States.',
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
                        : `Add to Bag — ${formatUsd(activeProduct.price)}`}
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
            </div>
          </section>
        )}

        {view.name === 'checkout' && (
          <CheckoutView
            cart={cart}
            onBack={() => navigate({ name: 'collection', handle: 'all' })}
            onClearCart={() => setCart([])}
            onOrderCreated={(orderNumber, email) => {
              loadCatalog();
              navigate({ name: 'order-confirmation', orderNumber, email });
            }}
          />
        )}

        {view.name === 'order-confirmation' && (
          <section className="zc-section zc-scheme-lilac">
            <div className="zc-container" style={{ maxWidth: 620, textAlign: 'center' }}>
              <CheckCircle2 size={46} style={{ color: 'var(--zc-primary)', margin: '0 auto 14px' }} />
              <p className="zc-eyebrow">Order Confirmation</p>
              <h1 className="zc-heading" style={{ fontSize: '2.4rem', marginTop: 10 }}>
                Thank You for Your Order
              </h1>
              <p style={{ color: 'var(--zc-muted)', marginTop: 14 }}>
                Reference number: <strong>{view.orderNumber || 'Confirmed'}</strong>.
                {paypalCaptureState.status === 'idle'
                  ? ' Your order has been recorded and is awaiting payment verification/fulfillment.'
                  : ` ${paypalCaptureState.message}`}
              </p>
              {(paypalCaptureState.status === 'capturing' || paypalCaptureState.status === 'checking' || paypalCaptureState.status === 'pending') && (
                <div className="zc-alert zc-alert--info" role="status" style={{ marginTop: 18 }}>
                  {paypalCaptureState.message}
                </div>
              )}
              {paypalCaptureState.status === 'success' && (
                <div className="zc-alert zc-alert--ok" role="status" style={{ marginTop: 18 }}>
                  {paypalCaptureState.message}
                </div>
              )}
              {paypalCaptureState.status === 'error' && (
                <div className="zc-alert zc-alert--error" role="alert" style={{ marginTop: 18 }}>
                  {paypalCaptureState.message}
                  {paypalCaptureKey && !/hold expired|manual review|do not retry/i.test(paypalCaptureState.message) && (
                    <button
                      type="button"
                      className="zc-btn zc-btn--secondary zc-btn--sm"
                      style={{ marginTop: 12 }}
                      onClick={() => {
                        paypalCaptureRequests.delete(paypalCaptureKey);
                        setPaypalCaptureRetry((value) => value + 1);
                      }}
                    >
                      Retry payment confirmation
                    </button>
                  )}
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
          <CustomerAccountView
            supabaseConfigured={supabaseConfigured}
            customerUser={customerUser}
            onCustomerAuthChange={setCustomerUser}
            onNavigateContact={() => navigate({ name: 'contact' })}
            onNavigateShop={() => navigate({ name: 'collection', handle: 'all' })}
            prefillOrderNumber={trackPrefillOrderNumber}
          />
        )}

        {view.name === 'admin' && (
          <AdminDashboard
            onBackToStore={() => navigate({ name: 'home' })}
            onCatalogChanged={loadCatalog}
          />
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
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateCartQty}
        onRemove={removeFromCart}
        onCheckout={() => navigate({ name: 'checkout' })}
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
