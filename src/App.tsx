import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  FlaskConical,
  Globe,
  Heart,
  Layers,
  LayoutGrid,
  PackageCheck,
  Palette,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Shirt,
  Sparkles,
  Star,
  Truck,
} from 'lucide-react';
import {
  EDITORIAL_MEDIA,
  FAQ_ITEMS,
  LEGACY_CLIENT_REDIRECTS,
  SUBJECT_CATEGORIES,
  ZEBRA_EDIT_CATEGORIES,
} from './data/catalog';
import { adminApi, customerApi, getCustomerToken, setCustomerToken, storefrontApi } from './lib/api';
import { formatUsd } from './lib/usStates';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { ProductCard } from './components/ProductCard';
import { CartDrawer } from './components/CartDrawer';
import { FavoritesDrawer } from './components/FavoritesDrawer';
import { SearchModal } from './components/SearchModal';
import { SizeGuideModal, SizeGuidePanel } from './components/SizeGuideModal';
import { cleanFabricSummary, getProductFitProfile } from './data/sizeGuide';
import { RecentlyViewedCarousel } from './components/RecentlyViewedCarousel';
import { PaymentMethodsStrip } from './components/PaymentMethodsStrip';
import { CookieConsent } from './components/CookieConsent';

const ProductReviewsSection = lazy(() =>
  import('./components/ProductReviewsSection').then((m) => ({ default: m.ProductReviewsSection })),
);
const CollectionView = lazy(() =>
  import('./components/CollectionView').then((m) => ({ default: m.CollectionView })),
);
const StyleHubView = lazy(() =>
  import('./components/StyleHubView').then((m) => ({ default: m.StyleHubView })),
);
const BackToSchoolView = lazy(() =>
  import('./components/BackToSchoolView').then((m) => ({ default: m.BackToSchoolView })),
);
const CheckoutView = lazy(() =>
  import('./components/CheckoutView').then((m) => ({ default: m.CheckoutView })),
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const CustomerAccountView = lazy(() =>
  import('./components/CustomerAccountView').then((m) => ({ default: m.CustomerAccountView })),
);
const OrderTrackingView = lazy(() =>
  import('./components/OrderTrackingView').then((m) => ({ default: m.OrderTrackingView })),
);
import type {
  AppView,
  CartItem,
  CategoryRecord,
  CheckoutQuote,
  CollectionMeta,
  CustomerOrderItemSummary,
  CustomerUser,
  HomeContent,
  Product,
  ProductReviewSummary,
} from './types/store';

function CategoryIcon({ name }: { name: string }) {
  switch (name) {
    case 'dress':
    case 'shirt':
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

  if (path === '/') return { name: 'home' };
  if (path === '/admin' || path.startsWith('/admin/')) return { name: 'admin' };
  if (path === '/auth/callback' || path === '/auth/callback/') return { name: 'account' };
  if (path === '/login' || path === '/login/') return { name: 'account', initialTab: 'login' };
  if (path === '/signup' || path === '/signup/') return { name: 'account', initialTab: 'signup' };
  if (path === '/reset-password' || path === '/reset-password/') {
    return { name: 'account', initialTab: 'reset' };
  }
  if (path === '/account' || path.startsWith('/account/')) return { name: 'account' };
  if (path === '/checkout') return { name: 'checkout' };
  if (path === '/track' || path === '/track/') {
    const idParam = params.get('id')?.trim();
    return { name: 'track', trackingId: idParam || undefined };
  }
  if (path === '/order-confirmation') {
    return { name: 'order-confirmation', orderNumber: params.get('order') || '' };
  }
  if (path === '/size-guide' || path === '/size-guide/') return { name: 'size-guide' };
  if (path === '/contact') return { name: 'contact' };
  const policyMatch = path.match(/^\/policies\/(shipping-policy|refund-policy|privacy-policy|terms-and-conditions)\/?$/);
  if (policyMatch) {
    return {
      name: 'policy',
      handle: policyMatch[1] as 'shipping-policy' | 'refund-policy' | 'privacy-policy' | 'terms-and-conditions',
    };
  }
  const prodMatch = path.match(/^\/products\/([^/]+)\/?$/);
  if (prodMatch) return { name: 'product', handle: decodeURIComponent(prodMatch[1]) };
  const colMatch = path.match(/^\/collections\/([^/]+)\/?$/);
  if (colMatch) {
    const rawSlug = decodeURIComponent(colMatch[1]);
    const normalized = rawSlug.toLowerCase();
    const redirected = LEGACY_CLIENT_REDIRECTS[normalized] ?? rawSlug;
    if (redirected === 'styles') return { name: 'styles' };
    if (redirected === 'back-to-school') {
      return {
        name: 'back-to-school',
        role: params.get('role') || undefined,
        design: params.get('design') || undefined,
        garment: params.get('garment') || undefined,
      };
    }
    return { name: 'collection', handle: redirected };
  }
  return { name: 'not-found' };
}

function pathForView(view: AppView): string {
  switch (view.name) {
    case 'home':
      return '/';
    case 'styles':
      return '/collections/styles';
    case 'back-to-school': {
      const sp = new URLSearchParams();
      if (view.role) sp.set('role', view.role);
      if (view.design) sp.set('design', view.design);
      if (view.garment) sp.set('garment', view.garment);
      const q = sp.toString();
      return `/collections/back-to-school${q ? `?${q}` : ''}`;
    }
    case 'collection':
      return `/collections/${encodeURIComponent(LEGACY_CLIENT_REDIRECTS[view.handle.toLowerCase()] ?? view.handle)}`;
    case 'product':
      return `/products/${encodeURIComponent(view.handle)}`;
    case 'checkout':
      return '/checkout';
    case 'track':
      return view.trackingId ? `/track?id=${encodeURIComponent(view.trackingId)}` : '/track';
    case 'order-confirmation':
      return `/order-confirmation?order=${encodeURIComponent(view.orderNumber)}`;
    case 'account':
      if (view.initialTab === 'login') return '/login';
      if (view.initialTab === 'signup') return '/signup';
      if (view.initialTab === 'reset') return '/reset-password';
      return '/account';
    case 'admin':
      return '/admin';
    case 'contact':
      return '/contact';
    case 'size-guide':
      return '/size-guide';
    case 'policy':
      return `/policies/${view.handle}`;
    case 'not-found':
      return window.location.pathname;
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

function setHeadLink(rel: string, href: string, hreflang?: string) {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let link = document.querySelector(selector);
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', rel);
    if (hreflang) link.setAttribute('hreflang', hreflang);
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function syncHeadSeo(
  title: string,
  description: string,
  canonicalPath: string,
  noindex = false,
  imageUrl?: string,
) {
  const canonicalUrl = `${window.location.origin}${canonicalPath}`;
  const resolvedImage =
    imageUrl && imageUrl.trim()
      ? imageUrl.startsWith('http')
        ? imageUrl
        : `${window.location.origin}${imageUrl}`
      : `${window.location.origin}/media/hero_banner_1798357958610.webp`;
  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
  setMetaTag('name', 'geo.region', 'US');
  setMetaTag('name', 'geo.placename', 'United States');
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', canonicalUrl);
  setMetaTag('property', 'og:image', resolvedImage);
  setMetaTag('property', 'og:image:alt', 'Zebra Creation fashion and apparel');
  setMetaTag('property', 'og:locale', 'en_US');
  setMetaTag('property', 'og:type', canonicalPath.startsWith('/products/') ? 'product' : 'website');
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', resolvedImage);
  setMetaTag('name', 'twitter:image:alt', 'Zebra Creation fashion and apparel');

  setHeadLink('canonical', canonicalUrl);
  setHeadLink('alternate', canonicalUrl, 'en-US');
  setHeadLink('alternate', canonicalUrl, 'x-default');
}

export function App() {
  const [view, setView] = useState<AppView>(() => parseRouteFromLocation());
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [homeContent, setHomeContent] = useState<HomeContent | null>(null);
  const [hasOrderSalesData, setHasOrderSalesData] = useState(false);
  const [currentSeason, setCurrentSeason] = useState<'spring' | 'summer' | 'fall' | 'winter'>('fall');
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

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
  const [contactWebsite, setContactWebsite] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [stockNotice, setStockNotice] = useState<string | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [supabaseAuthConfigured, setSupabaseAuthConfigured] = useState(false);
  const [customerUser, setCustomerUser] = useState<CustomerUser | null>(null);
  const [authCallbackMessage, setAuthCallbackMessage] = useState<string | null>(null);
  const [trackPrefillOrderNumber, setTrackPrefillOrderNumber] = useState('');
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(100);
  const [paymentProviders, setPaymentProviders] = useState<CheckoutQuote['paymentProviders'] | null>(
    null,
  );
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
    setCatalogError(null);
    try {
      const data = await storefrontApi.getCatalog();
      setProducts(Array.isArray(data.products) ? data.products : []);
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      if (data.homeContent) setHomeContent(data.homeContent);
      setHasOrderSalesData(Boolean(data.hasOrderSalesData));
      if (data.currentSeason) setCurrentSeason(data.currentSeason);
      if (data.settings?.freeShippingThreshold > 0) {
        setFreeShippingThreshold(Number(data.settings.freeShippingThreshold));
      }
      if (data.paymentProviders) {
        setPaymentProviders(data.paymentProviders);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach the product database right now.';
      console.error('Failed to load catalog:', err);
      setCatalogError(message);
    } finally {
      setCatalogLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    adminApi
      .getAuthStatus()
      .then((status) => {
        const dbReady = Boolean(status.supabaseConfigured);
        setSupabaseConfigured(dbReady);
        setSupabaseAuthConfigured(Boolean(status.supabaseAuthConfigured ?? dbReady));
      })
      .catch(() => undefined);
  }, [loadCatalog]);

  // Handle Supabase Auth redirects (magic link PKCE code, token_hash, implicit hash, and error states)
  useEffect(() => {
    const rawSearch = window.location.search;
    const rawHash = window.location.hash;
    const searchParams = new URLSearchParams(rawSearch);
    const hashParams = rawHash && rawHash.length > 1 ? new URLSearchParams(rawHash.slice(1)) : null;

    const code = searchParams.get('code');
    const tokenHash = searchParams.get('token_hash');
    const otpType = searchParams.get('type') || undefined;
    const accessToken = hashParams?.get('access_token');

    const queryError = searchParams.get('error_description') || searchParams.get('error');
    const queryErrorCode = searchParams.get('error_code');
    const hashError = hashParams?.get('error_description') || hashParams?.get('error');
    const hashErrorCode = hashParams?.get('error_code');

    const hasAuthData = Boolean(code || tokenHash || accessToken || queryError || hashError);
    if (!hasAuthData) return;

    // Immediately sanitize URL to prevent token leakage and stop replay loops
    window.history.replaceState(null, '', '/account');
    setView({ name: 'account' });

    const combinedError = queryError || hashError || '';
    const isExpiredError =
      queryErrorCode === 'otp_expired' ||
      hashErrorCode === 'otp_expired' ||
      combinedError.toLowerCase().includes('expired') ||
      combinedError.toLowerCase().includes('invalid') ||
      combinedError.toLowerCase().includes('used');

    if (queryError || hashError) {
      setAuthCallbackMessage(
        isExpiredError
          ? 'This magic sign-in link has expired or has already been used. Please request a new one below.'
          : combinedError || 'Unable to sign in with this link. Please request a new one below.',
      );
      return;
    }

    let active = true;

    if (code || tokenHash) {
      customerApi
        .exchangeCallback({
          code: code || undefined,
          token_hash: tokenHash || undefined,
          type: otpType,
        })
        .then((res) => {
          if (!active) return;
          setCustomerToken(res.token);
          setCustomerUser(res.user);
          setAuthCallbackMessage('You are now signed in to your account.');
          setView({ name: 'account' });
        })
        .catch((err) => {
          if (!active) return;
          setCustomerToken(null);
          setCustomerUser(null);
          const errCode = (err as { code?: string })?.code;
          const errMsg = err instanceof Error ? err.message : '';
          const expired =
            errCode === 'link_expired' ||
            errMsg.toLowerCase().includes('expired') ||
            errMsg.toLowerCase().includes('used') ||
            errMsg.toLowerCase().includes('invalid');
          setAuthCallbackMessage(
            expired
              ? 'This magic sign-in link has expired or has already been used. Please request a new one below.'
              : errMsg || 'Unable to complete sign-in. Please request a new link below.',
          );
          setView({ name: 'account' });
        });
      return () => {
        active = false;
      };
    }

    if (accessToken) {
      setCustomerToken(accessToken);
      customerApi
        .me()
        .then((res) => {
          if (!active) return;
          setCustomerUser(res.user);
          setAuthCallbackMessage('You are now signed in to your account.');
          setView({ name: 'account' });
        })
        .catch(() => {
          if (!active) return;
          setCustomerToken(null);
          setCustomerUser(null);
          setAuthCallbackMessage(
            'This magic sign-in link has expired or has already been used. Please request a new one below.',
          );
          setView({ name: 'account' });
        });
      return () => {
        active = false;
      };
    }
  }, []);

  // Restore persisted customer session on startup (desktop and mobile browser refresh / tab switch)
  useEffect(() => {
    const existingToken = getCustomerToken();
    if (!existingToken) return;

    // Do not race if the URL is currently processing a callback
    const search = window.location.search;
    const hash = window.location.hash;
    if (search.includes('code=') || search.includes('token_hash=') || hash.includes('access_token=')) {
      return;
    }

    let active = true;
    customerApi
      .me()
      .then((res) => {
        if (active && res.user) {
          setCustomerUser(res.user);
        }
      })
      .catch(() => {
        if (active) {
          setCustomerToken(null);
          setCustomerUser(null);
        }
      });

    return () => {
      active = false;
    };
  }, []);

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
    let resolved: AppView = next;
    if (next.name === 'collection') {
      const mapped = LEGACY_CLIENT_REDIRECTS[next.handle.toLowerCase()];
      if (mapped === 'styles') {
        resolved = { name: 'styles' };
      } else if (mapped === 'back-to-school') {
        resolved = { name: 'back-to-school' };
      } else if (mapped) {
        resolved = { ...next, handle: mapped };
      }
    }
    setView(resolved);
    const nextUrl = pathForView(resolved);
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState({}, '', nextUrl);
    }
    if (resolved.name === 'product') {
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

  const handleRepeatOrder = useCallback(
    (orderItems: CustomerOrderItemSummary[]) => {
      let addedCount = 0;
      let skippedCount = 0;
      const validAdditions: Array<{
        productId: string;
        variantId: string;
        sku: string;
        size: string;
        color: string;
        quantity: number;
        maxStock: number;
      }> = [];

      for (const item of orderItems) {
        const product =
          (item.productId ? products.find((p) => p.id === item.productId) : undefined) ??
          products.find((p) =>
            p.variants.some((v) => v.id === item.variantId || v.sku === item.sku),
          );
        const variant =
          product?.variants.find(
            (v) => v.isActive && (v.id === item.variantId || v.sku === item.sku),
          ) ??
          product?.variants.find(
            (v) => v.isActive && v.size === item.size && v.color === item.color && v.stock > 0,
          );

        if (!product || !variant || variant.stock <= 0) {
          skippedCount += 1;
          continue;
        }
        validAdditions.push({
          productId: product.id,
          variantId: variant.id,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          quantity: Math.max(1, Math.min(item.quantity, variant.stock)),
          maxStock: variant.stock,
        });
        addedCount += 1;
      }

      if (addedCount > 0) {
        setCart((prev) => {
          const next = [...prev];
          for (const add of validAdditions) {
            const idx = next.findIndex((c) => c.variantId === add.variantId);
            if (idx >= 0) {
              next[idx] = {
                ...next[idx],
                quantity: Math.min(add.maxStock, next[idx].quantity + add.quantity),
              };
            } else {
              next.push({
                productId: add.productId,
                variantId: add.variantId,
                sku: add.sku,
                size: add.size,
                color: add.color,
                quantity: add.quantity,
              });
            }
          }
          return next;
        });
        setCartOpen(true);
      }

      return { addedCount, skippedCount };
    },
    [products],
  );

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

  const bestsellers = useMemo(() => {
    if (!hasOrderSalesData) return [];
    return [...products]
      .filter((p) => (p.salesCount ?? 0) > 0)
      .sort((a, b) => (b.salesCount ?? 0) - (a.salesCount ?? 0))
      .slice(0, 4);
  }, [products, hasOrderSalesData]);

  const newArrivals = useMemo(
    () =>
      [...products]
        .sort(
          (a, b) =>
            new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime(),
        )
        .slice(0, 4),
    [products],
  );

  const seasonalCollections = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'season' && c.status === 'published')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const activeCampaigns = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'campaign' && c.status === 'published' && c.isActiveNow !== false)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const occasionProducts = useMemo(
    () => products.filter((p) => p.collections.includes('event-dress')).slice(0, 6),
    [products],
  );

  const visibleSubjectCategories = useMemo(() => {
    if (!catalogLoaded || catalogError) return [];
    const bySlug = new Map(categories.map((c) => [c.slug, c]));
    return SUBJECT_CATEGORIES.filter((sub) => {
      const dbCat = bySlug.get(sub.handle);
      return Boolean(dbCat && (dbCat.productCount ?? 0) > 0);
    }).map((sub) => {
      const dbCat = bySlug.get(sub.handle);
      const matchingProd = products.find(
        (p) =>
          p.image &&
          (p.category === sub.handle ||
            p.collections.includes(sub.handle) ||
            (dbCat && p.categoryId === dbCat.id)),
      );
      return {
        ...sub,
        image: matchingProd?.image || dbCat?.imageUrl || sub.image,
      };
    });
  }, [catalogLoaded, catalogError, categories, products]);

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
        false,
        activeProduct.image,
      );
    } else if (view.name === 'styles') {
      syncHeadSeo(
        'Shop by Style — Curated Aesthetics & Seasonal Edits | Zebra Creation',
        'Explore cross-department fashion aesthetics including Dark Academia, Cottagecore, Coquette, Celestial, Gothic, Boho, Preppy, Vintage & Retro, and seasonal collections.',
        '/collections/styles',
      );
    } else if (view.name === 'back-to-school') {
      syncHeadSeo(
        'Back to School Teacher Clothing & Classroom Outfits | Zebra Creation',
        'Shop comfortable, classroom-appropriate clothing for American teachers, librarians, and K-12 staff. Browse by role, garment type, and design theme.',
        '/collections/back-to-school',
      );
    } else if (view.name === 'collection' && activeCollection) {
      const catRec = categories.find((c) => c.slug === activeCollection.handle);
      const isNoindex =
        view.handle !== 'all' && catRec ? catRec.effectiveIndexable === false : false;
      syncHeadSeo(
        activeCollection.seoTitle || `${activeCollection.title} | Zebra Creation`,
        activeCollection.metaDescription || activeCollection.description,
        `/collections/${encodeURIComponent(activeCollection.handle)}`,
        isNoindex,
        activeCollection.imageUrl ?? undefined,
      );
    } else if (view.name === 'account') {
      const accountMeta =
        view.initialTab === 'signup'
          ? { title: 'Create Account | Zebra Creation', path: '/signup' }
          : view.initialTab === 'reset'
            ? { title: 'Reset Password | Zebra Creation', path: '/reset-password' }
            : view.initialTab === 'login'
              ? { title: 'Sign In | Zebra Creation', path: '/login' }
              : { title: 'Orders & Account | Zebra Creation', path: '/account' };
      syncHeadSeo(
        accountMeta.title,
        'Sign in with your email, manage your Zebra Creation account, and track real-time US fulfillment status.',
        accountMeta.path,
        true,
      );
    } else if (view.name === 'track') {
      syncHeadSeo(
        'Track Your Order — Live US Fulfillment Status | Zebra Creation',
        'Enter your Zebra Creation order number or US carrier tracking ID for real-time fulfillment and delivery progress.',
        pathForView(view),
        true,
      );
    } else if (view.name === 'checkout' || view.name === 'admin' || view.name === 'order-confirmation') {
      syncHeadSeo(
        'Zebra Creation — Secure Storefront',
        'Secure Zebra Creation US storefront and order management.',
        pathForView(view),
        true,
      );
    } else if (view.name === 'size-guide') {
      syncHeadSeo(
        'Size & Fit Guide — US Standard Sizing (XS–2XL) | Zebra Creation',
        'Complete US women’s apparel sizing charts for dresses, tops, leggings, skater skirts, and occasionwear in inches and centimeters, with UK/EU equivalents.',
        '/size-guide',
      );
    } else if (view.name === 'contact') {
      syncHeadSeo(
        'Contact Information | Zebra Creation',
        'Questions about custom print sizing, classroom orders, or US shipping? Contact Zebra Creation support.',
        '/contact',
      );
    } else if (view.name === 'policy') {
      const policyTitleMap: Record<'shipping-policy' | 'refund-policy' | 'privacy-policy' | 'terms-and-conditions', string> = {
        'shipping-policy': 'US Shipping Policy & Delivery Timelines | Zebra Creation',
        'refund-policy': 'Returns, Exchanges & Refund Policy | Zebra Creation',
        'privacy-policy': 'Privacy Policy & Customer Data Protection | Zebra Creation',
        'terms-and-conditions': 'Terms & Conditions | Zebra Creation',
      };
      syncHeadSeo(
        policyTitleMap[view.handle],
        view.handle === 'terms-and-conditions'
          ? 'Review the terms for using the Zebra Creation storefront, placing orders, payment, fulfillment, and returns.'
          : 'Review Zebra Creation US store policies, shipping timelines, returns, and customer protections.',
        `/policies/${view.handle}`,
      );
    } else if (view.name === 'not-found') {
      syncHeadSeo(
        'Page Not Found | Zebra Creation',
        'The page you requested could not be found. Browse current Zebra Creation styles.',
        window.location.pathname,
        true,
      );
    } else if (view.name === 'home') {
      syncHeadSeo(
        'Women’s Fashion, Dresses, Skirts & Educator Styles | Zebra Creation',
        'Shop print-on-demand women’s dresses, tops, leggings, skater skirts, curated aesthetics & US Back to School teacher clothing. Sizes XS–2XL, USD pricing.',
        '/',
      );
    }
  }, [view, activeProduct, activeCollection, categories]);

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactError(null);
    try {
      await storefrontApi.sendContact({
        name: contactName.trim(),
        email: contactEmail.trim(),
        subject: contactSubject.trim(),
        message: contactMessage.trim(),
        website: contactWebsite,
      });
      setContactSent(true);
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
      setContactWebsite('');
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Unable to send message.');
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header
        currentView={view}
        categories={categories}
        currentSeason={currentSeason}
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
                  <p className="zc-eyebrow">{homeContent?.heroEyebrow || 'Zebra Creation'}</p>
                  <h1 className="zc-heading zc-hero__title">
                    {homeContent?.heroTitle || 'Expressive Fashion, Made to Order'}
                  </h1>
                  <p className="zc-hero__text">
                    {homeContent?.heroSubtitle ||
                      'Shop women’s dresses, tops, leggings, and skater skirts across curated aesthetics — plus our dedicated Back to School educator edit in sizes XS–2XL.'}
                  </p>
                  <div className="zc-hero__actions">
                    <button
                      type="button"
                      className="zc-btn"
                      onClick={() =>
                        navigate({
                          name: 'collection',
                          handle: (homeContent?.heroPrimaryRoute || 'dresses').replace(/^\/collections\//, ''),
                        })
                      }
                    >
                      {homeContent?.heroPrimaryCta || 'Shop Dresses'}
                    </button>
                    <button
                      type="button"
                      className="zc-btn zc-btn--text"
                      onClick={() => navigate({ name: 'styles' })}
                    >
                      {homeContent?.heroSecondaryCta || 'Shop by Style'}
                    </button>
                  </div>
                  <p className="zc-hero__note">
                    {homeContent?.heroNote || 'DRESSES · TOPS · LEGGINGS · BOTTOMS · BACK TO SCHOOL · XS–2XL'}
                  </p>
                </div>
              </section>
            </div>

            {/* 1b. USA Shipping & Fulfillment Guarantee Strip */}
            <section className="zc-trust-wrap" aria-label="United States shipping and fulfillment guarantees">
              <div className="zc-trust-strip">
                <button
                  type="button"
                  className="zc-trust-item"
                  onClick={() => navigate({ name: 'policy', handle: 'shipping-policy' })}
                >
                  <span className="zc-trust-item__icon" aria-hidden="true">
                    <Truck size={19} strokeWidth={1.75} />
                  </span>
                  <span className="zc-trust-item__copy">
                    <span className="zc-trust-item__title">
                      Free US Shipping $
                      {Number.isInteger(freeShippingThreshold)
                        ? freeShippingThreshold
                        : freeShippingThreshold.toFixed(2)}
                      +
                    </span>
                    <span className="zc-trust-item__sub">
                      Tracked delivery across all 50 US states
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className="zc-trust-item"
                  onClick={() => navigate({ name: 'policy', handle: 'shipping-policy' })}
                >
                  <span className="zc-trust-item__icon" aria-hidden="true">
                    <PackageCheck size={19} strokeWidth={1.75} />
                  </span>
                  <span className="zc-trust-item__copy">
                    <span className="zc-trust-item__title">2–4 Business Day Prep</span>
                    <span className="zc-trust-item__sub">
                      Made to order &amp; quality-checked before dispatch
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className="zc-trust-item"
                  onClick={() => navigate({ name: 'policy', handle: 'refund-policy' })}
                >
                  <span className="zc-trust-item__icon" aria-hidden="true">
                    <RotateCcw size={19} strokeWidth={1.75} />
                  </span>
                  <span className="zc-trust-item__copy">
                    <span className="zc-trust-item__title">30-Day US Returns</span>
                    <span className="zc-trust-item__sub">
                      Easy size exchanges on unworn garments
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className="zc-trust-item"
                  onClick={() => navigate({ name: 'policy', handle: 'privacy-policy' })}
                >
                  <span className="zc-trust-item__icon" aria-hidden="true">
                    <ShieldCheck size={19} strokeWidth={1.75} />
                  </span>
                  <span className="zc-trust-item__copy">
                    <span className="zc-trust-item__title">Protected USD Checkout</span>
                    <span className="zc-trust-item__sub">
                      Encrypted Stripe, PayPal &amp; Payoneer payments
                    </span>
                  </span>
                </button>
              </div>
            </section>

            {/* 2. brand_intro */}
            <section className="zc-section zc-scheme-paper">
              <div className="zc-container zc-brand-intro">
                <p className="zc-caption">{homeContent?.brandIntroEyebrow || 'USA Fashion & Print-on-Demand'}</p>
                <h2 className="zc-heading zc-brand-intro__title">
                  {homeContent?.brandIntroTitle || 'Distinctive Prints. Everyday Wearability.'}
                </h2>
                <p className="zc-brand-intro__text">
                  {homeContent?.brandIntroText ||
                    'Designed for American wardrobes across four core departments — Dresses, Tops, Leggings, and Bottoms — plus curated aesthetics and an independent Back to School destination for teachers and K-12 staff.'}
                </p>
              </div>
            </section>

            {/* Database Connection Error / Empty Catalog Honest Notice */}
            {catalogError && (
              <section className="zc-section zc-scheme-paper" style={{ paddingTop: 0 }}>
                <div className="zc-container">
                  <div className="zc-empty-state" role="alert">
                    <h3>Unable to load the live product catalog</h3>
                    <p>{catalogError}</p>
                    <button type="button" className="zc-btn zc-btn--sm" onClick={loadCatalog}>
                      Retry Loading Catalog
                    </button>
                  </div>
                </div>
              </section>
            )}

            {catalogLoaded && !catalogError && products.length === 0 && (
              <section className="zc-section zc-scheme-paper" style={{ paddingTop: 0 }}>
                <div className="zc-container">
                  <div className="zc-empty-state">
                    <h3>New styles arriving soon</h3>
                    <p>Please check back shortly to browse our latest collection.</p>
                  </div>
                </div>
              </section>
            )}

            {/* 3. Primary Departments & Style Discovery — Full-Bleed Lookbook Portrait Cards */}
            {(homeContent?.showAestheticsSection ?? true) && (
              <section className="zc-section zc-scheme-lilac">
                <div className="zc-container">
                  <div className="zc-section-head zc-section-head--center">
                    <p className="zc-eyebrow">Shop Departments</p>
                    <h2 className="zc-heading zc-section-head__title">Explore the Store</h2>
                    <p className="zc-section-head__desc" style={{ marginInline: 'auto' }}>
                      Explore our signature dresses, tops, leggings, bottoms, and curated style
                      collections.
                    </p>
                  </div>
                  <div className="zc-edit-grid">
                    {ZEBRA_EDIT_CATEGORIES.map((cat, idx) => (
                      <button
                        key={cat.title}
                        type="button"
                        className="zc-edit-card"
                        style={{ ['--stagger' as string]: idx }}
                        onClick={() =>
                          cat.handle === 'styles'
                            ? navigate({ name: 'styles' })
                            : navigate({ name: 'collection', handle: cat.handle })
                        }
                      >
                        <div className="zc-edit-card__media">
                          <img
                            src={cat.image}
                            alt={cat.imageAlt}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="zc-edit-card__img"
                          />
                          <span className="zc-edit-card__sheen" aria-hidden="true" />
                        </div>
                        <div className="zc-edit-card__body">
                          <span className="zc-edit-card__kicker">{cat.kicker}</span>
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
            )}

            {/* 4. Conditional Best Sellers (ONLY rendered when genuine order/sales data exists!) */}
            {hasOrderSalesData && bestsellers.length > 0 && (
              <section className="zc-section zc-scheme-paper">
                <div className="zc-container">
                  <div className="zc-section-head">
                    <div>
                      <p className="zc-eyebrow">Customer Verified</p>
                      <h2 className="zc-heading zc-section-head__title">Best Sellers</h2>
                      <p className="zc-section-head__desc">
                        Ranked strictly from verified paid and fulfilled orders.
                      </p>
                    </div>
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
            )}

            {/* 4b. New Arrivals (sorted by genuine publishedAt) */}
            {(homeContent?.showNewArrivals ?? true) && newArrivals.length > 0 && (
              <section className="zc-section zc-scheme-paper">
                <div className="zc-container">
                  <div className="zc-section-head">
                    <div>
                      <p className="zc-eyebrow">Latest Releases</p>
                      <h2 className="zc-heading zc-section-head__title">New Arrivals</h2>
                      <p className="zc-section-head__desc">
                        Recently published verified styles across Dresses, Tops, Leggings, and
                        Bottoms.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="zc-btn zc-btn--sm"
                      onClick={() => navigate({ name: 'collection', handle: 'all' })}
                    >
                      View All
                    </button>
                  </div>
                  <div className="zc-product-grid zc-product-grid--4">
                    {newArrivals.map((product) => (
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
            )}

            {/* 4c. Dynamic Secondary Seasonal Collections Strip */}
            {(homeContent?.showSeasonalSection ?? true) && seasonalCollections.length > 0 && (
              <section className="zc-section zc-scheme-lilac">
                <div className="zc-container">
                  <div className="zc-section-head">
                    <div>
                      <p className="zc-eyebrow">
                        <Calendar size={13} aria-hidden="true" /> Seasonal Edits
                      </p>
                      <h2 className="zc-heading zc-section-head__title">Shop by Season</h2>
                      <p className="zc-section-head__desc">
                        Fresh silhouettes and expressive prints curated for every season.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="zc-btn zc-btn--outline zc-btn--sm"
                      onClick={() => navigate({ name: 'styles' })}
                    >
                      All Styles &amp; Campaigns
                    </button>
                  </div>
                  <div className="zc-season-grid">
                    {seasonalCollections.map((season) => {
                      const isCurrent = season.slug === currentSeason;
                      return (
                        <button
                          key={season.id}
                          type="button"
                          className={`zc-season-card ${isCurrent ? 'zc-season-card--current' : ''}`}
                          onClick={() => navigate({ name: 'collection', handle: season.slug })}
                        >
                          {season.imageUrl &&
                            ((season.productCount ?? 0) > 0 || !season.imageUrl.includes('/media/product_')) && (
                              <img src={season.imageUrl} alt={season.imageAlt || season.name} loading="lazy" />
                            )}
                          <div className="zc-season-card__body">
                            <div className="zc-season-card__meta">
                              <span>{season.name}</span>
                              {isCurrent && <span className="zc-tag-subtle">Current</span>}
                            </div>
                            <small className="zc-tabular">
                              {season.productCount ?? 0} {season.productCount === 1 ? 'style' : 'styles'}
                            </small>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {activeCampaigns.length > 0 && (
                    <div className="zc-active-campaigns-bar">
                      <span>Active Campaigns:</span>
                      {activeCampaigns.map((camp) => (
                        <button
                          key={camp.id}
                          type="button"
                          className="zc-text-link-btn"
                          onClick={() =>
                            camp.slug === 'back-to-school'
                              ? navigate({ name: 'back-to-school' })
                              : navigate({ name: 'collection', handle: camp.slug })
                          }
                        >
                          {camp.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* 5. Dedicated Back to School Feature */}
            {(homeContent?.showBtsSection ?? true) && (
              <section className="zc-section zc-scheme-cream">
                <div className="zc-container zc-split">
                  <div className="zc-split__media">
                    <img
                      src={EDITORIAL_MEDIA.schoolDay}
                      alt="Educator walking in a sunlit studio wearing a flowing literary print dress"
                      loading="lazy"
                    />
                  </div>
                  <div className="zc-split__content">
                    <p className="zc-eyebrow">
                      {homeContent?.btsFeatureEyebrow || 'Dedicated US Educator Destination'}
                    </p>
                    <h2 className="zc-heading zc-split__title">
                      {homeContent?.btsFeatureTitle || 'Back to School — Built for Real Classrooms'}
                    </h2>
                    <p className="zc-split__text">
                      {homeContent?.btsFeatureText ||
                        'Shop comfortable, expressive clothing for American teachers, librarians, and K-12 staff — organized by teaching role, garment silhouette, and classroom design theme.'}
                    </p>
                    <button
                      type="button"
                      className="zc-btn"
                      onClick={() => navigate({ name: 'back-to-school' })}
                    >
                      {homeContent?.btsFeatureCta || 'Explore Back to School'}
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* 6. subject_categories — Couture Medallion Showcase Cards (completely distinct style) */}
            {visibleSubjectCategories.length > 0 && (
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
                    {visibleSubjectCategories.map((sub, idx) => (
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
            )}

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
                  <p className="zc-eyebrow">
                    {homeContent?.podInfoEyebrow || 'Made to Order'}
                  </p>
                  <h2 className="zc-heading zc-split__title">
                    {homeContent?.podInfoTitle || 'Thoughtfully Printed for Everyday Wear'}
                  </h2>
                  <p className="zc-split__text">
                    {homeContent?.podInfoText ||
                      'Every piece is printed to order for vibrant, lasting color with less overproduction waste. All-over print dresses, skirts, and leggings feature soft dye-sublimated artwork alongside comfortable crewnecks, long-sleeves, and tanks in sizes XS–2XL.'}
                  </p>
                  <button
                    type="button"
                    className="zc-btn"
                    onClick={() => navigate({ name: 'collection', handle: 'all' })}
                  >
                    Shop All Styles
                  </button>
                </div>
              </div>
            </section>

            {/* 8. premium_dress_collection */}
            {(homeContent?.showOccasionSection ?? true) && occasionProducts.length > 0 && (
              <section className="zc-section zc-scheme-paper">
                <div className="zc-container">
                  <div className="zc-section-head">
                    <div>
                      <p className="zc-eyebrow">Occasionwear</p>
                      <h2 className="zc-heading zc-section-head__title">Occasion Edit</h2>
                      <p className="zc-section-head__desc">
                        Separate curated eveningwear featuring wide-leg palazzo sets, pleated tunics,
                        and draped formal gowns.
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
                  <div className="zc-product-grid zc-product-grid--4">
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
            )}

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

        {view.name === 'styles' && (
          <Suspense fallback={null}>
            <StyleHubView
              categories={categories}
              products={products}
              currentSeason={currentSeason}
              onNavigate={navigate}
            />
          </Suspense>
        )}

        {view.name === 'back-to-school' && (
          <Suspense fallback={null}>
            <BackToSchoolView
              products={products}
              favorites={favoriteIds}
              initialRole={view.role}
              initialDesign={view.design}
              initialGarment={view.garment}
              onToggleFavorite={toggleFavorite}
              onNavigate={navigate}
              onQuickAdd={quickAddToCart}
              loading={!catalogLoaded}
              error={catalogError}
              onRetry={loadCatalog}
            />
          </Suspense>
        )}

        {view.name === 'collection' && (
          <Suspense fallback={null}>
            <CollectionView
              handle={view.handle}
              categories={categories}
              products={products}
              hasOrderSalesData={hasOrderSalesData}
              favorites={favoriteIds}
              onToggleFavorite={toggleFavorite}
              onNavigate={navigate}
              onQuickAdd={quickAddToCart}
              loading={!catalogLoaded}
              error={catalogError}
              onRetry={loadCatalog}
            />
          </Suspense>
        )}

        {view.name === 'product' && (
          <section className="zc-section zc-scheme-paper">
            <div className="zc-container">
              <nav className="zc-breadcrumb" aria-label="Breadcrumb" style={{ marginBottom: 20 }}>
                <button type="button" onClick={() => navigate({ name: 'home' })}>Home</button>
                <ChevronRight size={14} aria-hidden="true" />
                {activeProduct?.department && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ name: 'collection', handle: activeProduct.department! })
                      }
                    >
                      {activeProduct.department.charAt(0).toUpperCase() +
                        activeProduct.department.slice(1)}
                    </button>
                    <ChevronRight size={14} aria-hidden="true" />
                  </>
                )}
                <span aria-current="page">{activeProduct?.title ?? 'Product'}</span>
              </nav>

              {catalogError ? (
                <div className="zc-empty-state" role="alert">
                  <h3>Unable to load product</h3>
                  <p>{catalogError}</p>
                  <button type="button" className="zc-btn zc-btn--sm" onClick={loadCatalog}>
                    Retry Loading Product
                  </button>
                </div>
              ) : !activeProduct ? (
                <p style={{ color: 'var(--zc-muted)' }}>
                  {catalogLoaded ? 'Product not found or currently unpublished.' : 'Loading product...'}
                </p>
              ) : (
                <div className="zc-pdp">
                  <div>
                    <div className="zc-pdp__media">
                      {(activeProduct.images[selectedImageIdx]?.url || activeProduct.image) ? (
                        <img
                          src={activeProduct.images[selectedImageIdx]?.url || activeProduct.image}
                          alt={activeProduct.images[selectedImageIdx]?.altText || activeProduct.imageAlt || activeProduct.title}
                        />
                      ) : (
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            minHeight: 340,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'var(--zc-surface-card)',
                            color: 'var(--zc-muted)',
                            fontSize: '0.9rem',
                          }}
                        >
                          No product image uploaded yet
                        </div>
                      )}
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
                      <p className="zc-pdp-fit-hint">
                        <span>{getProductFitProfile(activeProduct).fitLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {reviewSummary && reviewSummary.fitSummary.total > 0
                            ? `${Math.round(
                                (reviewSummary.fitSummary.trueToSize / reviewSummary.fitSummary.total) *
                                  100,
                              )}% of shoppers rate this true to size`
                            : 'US women’s standard sizing'}
                        </span>
                      </p>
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

                    <div className="zc-pdp-pay-box">
                      <PaymentMethodsStrip
                        label="Guaranteed Safe Checkout · USD ($)"
                        align="left"
                        showLock
                      />
                    </div>

                    <div
                      style={{
                        marginTop: 24,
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
                        <span style={{ color: 'var(--zc-muted)' }}>
                          {cleanFabricSummary(activeProduct.fabric) || activeProduct.fabric}
                        </span>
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
                <Suspense fallback={null}>
                  <ProductReviewsSection
                    productId={activeProduct.id}
                    productTitle={activeProduct.title}
                    onSummaryChange={setReviewSummary}
                  />
                </Suspense>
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
                    navigate({ name: 'track', trackingId: view.orderNumber || undefined });
                  }}
                >
                  Track Live Progress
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

        {view.name === 'track' && (
          <Suspense
            fallback={
              <section className="zc-section zc-scheme-paper">
                <div className="zc-container" style={{ textAlign: 'center', color: 'var(--zc-muted)' }}>
                  Loading live tracking...
                </div>
              </section>
            }
          >
            <OrderTrackingView
              initialTrackingId={view.trackingId}
              onBackToStore={() => navigate({ name: 'home' })}
              onContactSupport={() => navigate({ name: 'contact' })}
              onUpdateUrlTrackingId={(id) => {
                const target = `/track?id=${encodeURIComponent(id)}`;
                if (window.location.pathname + window.location.search !== target) {
                  window.history.replaceState({}, '', target);
                }
              }}
            />
          </Suspense>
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
              supabaseAuthConfigured={supabaseAuthConfigured}
              initialTab={view.initialTab}
              authCallbackMessage={authCallbackMessage}
              onClearAuthCallbackMessage={() => setAuthCallbackMessage(null)}
              customerUser={customerUser}
              onCustomerAuthChange={setCustomerUser}
              paymentProviders={paymentProviders}
              onNavigateContact={() => navigate({ name: 'contact' })}
              onNavigateShop={() => navigate({ name: 'collection', handle: 'all' })}
              onNavigateTrack={(id) => navigate({ name: 'track', trackingId: id })}
              onRepeatOrder={handleRepeatOrder}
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
                  <input
                    className="zc-honeypot"
                    type="text"
                    name="website"
                    value={contactWebsite}
                    onChange={(e) => setContactWebsite(e.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                  />
                  <div className="zc-contact-fields">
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
                {view.handle === 'terms-and-conditions' && 'Terms & Conditions'}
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
                  <>
                    <p><strong>Effective date:</strong> To be confirmed. TODO: business owner must approve the effective date and provide the legal business name/address before launch.</p>
                    <h2>Information we collect</h2>
                    <p>When you use the store, we may process information you provide, including your name, email address, phone number, account profile, shipping address, order details, newsletter subscription, support messages, reviews, and any photos you submit with a review.</p>
                    <p>Checkout is handled by the payment method you select. The store receives payment status and transaction references needed to process orders; payment providers handle payment-card details.</p>
                    <p>Essential browser storage may be used to maintain shopping-cart, favorites, recently viewed items, and customer authentication state. Optional analytics are disabled unless you choose to allow them in Cookie Preferences.</p>
                    <h2>How information is used and shared</h2>
                    <p>We use information to operate customer accounts, accept and fulfill orders, provide shipment updates, respond to support requests, moderate reviews, send requested newsletter communications, prevent abuse, and meet applicable legal obligations.</p>
                    <p>Information is shared with service providers only as needed to provide the store, including the hosted database and authentication service, the payment provider selected at checkout, and shipping or tracking providers when needed to fulfill an order. Their handling is governed by their own terms and privacy notices.</p>
                    <h2>Retention, security, and your choices</h2>
                    <p>We retain records for as long as needed to provide the services, maintain order and accounting records, resolve disputes, and meet legal obligations. You may unsubscribe from marketing emails and contact us to request access, correction, or deletion, subject to records we must retain.</p>
                    <p>We use access controls and service-provider safeguards, but no online service can guarantee absolute security. Cookie Preferences can be changed from the site footer at any time.</p>
                    <p>TODO: business owner/legal reviewer must confirm jurisdictions served, legal basis and rights process, retention periods, business contact details, provider list, and any state-specific disclosures before publication.</p>
                  </>
                )}
                {view.handle === 'terms-and-conditions' && (
                  <>
                    <p><strong>Effective date:</strong> To be confirmed. TODO: business owner/legal reviewer must approve the effective date, governing law, and legal business identity before launch.</p>
                    <h2>Using this store</h2>
                    <p>These terms apply to your use of the Zebra Creation storefront and purchases made through it. By placing an order, you confirm that the information you provide is accurate and that you are authorized to use the selected payment method.</p>
                    <h2>Products, prices, and orders</h2>
                    <p>Product images and descriptions are provided to help identify each item; colors may vary by display. Prices are shown in US dollars. Taxes, shipping charges, and availability are calculated at checkout. An order is subject to verification and acceptance; we may contact you if information is incomplete or an item cannot be supplied. A payment authorization or order receipt does not by itself guarantee shipment.</p>
                    <h2>Payment, production, and delivery</h2>
                    <p>Payments are processed by the payment provider selected at checkout. Many items are made to order. Production, shipping, and carrier estimates are estimates rather than guaranteed delivery dates. See our <button type="button" className="zc-inline-link" onClick={() => navigate({ name: 'policy', handle: 'shipping-policy' })}>Shipping Policy</button> for current information.</p>
                    <h2>Returns and cancellations</h2>
                    <p>Returns, exchanges, damaged items, and cancellations are handled under the current <button type="button" className="zc-inline-link" onClick={() => navigate({ name: 'policy', handle: 'refund-policy' })}>Refund Policy</button>. Contact support with your order number before sending an item back.</p>
                    <h2>Accounts and submitted content</h2>
                    <p>You are responsible for keeping your account credentials private and for activity performed through your account. Do not submit unlawful, misleading, abusive, or infringing content. Reviews and images may be moderated or removed when they violate these terms or applicable law.</p>
                    <h2>Changes and legal review</h2>
                    <p>We may update product information and these terms as the store changes. TODO: legal review is required to define governing jurisdiction, dispute resolution, warranty disclaimers, liability limits, cancellation rules, and any mandatory consumer disclosures before launch.</p>
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {view.name === 'not-found' && (
          <section className="zc-section zc-scheme-paper">
            <div className="zc-container zc-empty-state" style={{ maxWidth: 720, textAlign: 'center' }}>
              <p className="zc-eyebrow">404 · Page not found</p>
              <h1 className="zc-heading" style={{ margin: '12px 0' }}>This page isn’t here</h1>
              <p>The address may be outdated or the page may have moved.</p>
              <button type="button" className="zc-btn" onClick={() => navigate({ name: 'home' })}>Return to the store</button>
            </div>
          </section>
        )}

        {view.name === 'size-guide' && (
          <section className="zc-section zc-scheme-paper">
            <div className="zc-container" style={{ maxWidth: 920 }}>
              <button
                type="button"
                className="zc-btn zc-btn--text"
                style={{ marginBottom: 20 }}
                onClick={() => navigate({ name: 'home' })}
              >
                <ArrowLeft size={16} /> Back to Home
              </button>
              <div style={{ marginBottom: 26 }}>
                <p className="zc-eyebrow">US Standard Sizing · XS–2XL</p>
                <h1
                  className="zc-heading"
                  style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3rem)', marginTop: 8 }}
                >
                  Size &amp; Fit Guide
                </h1>
                <p style={{ color: 'var(--zc-muted)', maxWidth: 620, marginTop: 8, fontSize: '0.96rem' }}>
                  Body measurements and garment dimensions across all departments, shown in inches and centimeters with US, UK, and EU conversions.
                </p>
              </div>
              <SizeGuidePanel />
            </div>
          </section>
        )}
      </main>

      <Footer onNavigate={navigate} />
      <CookieConsent pathname={view.name === 'track' ? '/track' : pathForView(view).split('?')[0]} />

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
