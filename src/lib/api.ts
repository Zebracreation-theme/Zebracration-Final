import { supabaseBrowser, getCustomerAuthRedirectUrl } from './supabaseBrowser';
import {
  TRACKING_NO_SCANS_MESSAGE,
  TRACKING_PENDING_ASSIGNMENT_MESSAGE,
  TRACKING_UNAVAILABLE_MESSAGE,
  buildCarrierTrackingUrl,
  deriveStoredTrackingStatus,
  getCarrierLabel,
  getTrackingStatusLabel,
} from '../../shared/tracking';
import type {
  AdminCustomerRecord,
  AdminOverview,
  AdminReviewRecord,
  BtsMatrixItem,
  CarrierTrackingEvent,
  CategoryRecord,
  CheckoutQuote,
  ContactMessageRecord,
  CustomerOrderSummary,
  CustomerUser,
  DiscountRule,
  FitFeedback,
  HomeContent,
  NewsletterSubscriberRecord,
  OrderRecord,
  OrderStatus,
  OrderTrackingDetails,
  PaymentMethod,
  Product,
  ProductCrawlReadiness,
  ProductReview,
  ProductReviewSummary,
  ProductSeoPreflightReport,
  ProductStatus,
  PromoCode,
  PublicOrderTracking,
  RegionalSeasonCalendar,
  SavedAddress,
  StoreSettings,
  TrackingProviderStatus,
} from '../types/store';

const CUSTOMER_TOKEN_KEY = 'zc_customer_session_token';

// Admin session tokens held strictly in JS memory (never written to localStorage/sessionStorage)
let adminToken: string | null = null;
let customerToken: string | null = ((): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(CUSTOMER_TOKEN_KEY) || sessionStorage.getItem(CUSTOMER_TOKEN_KEY);
  } catch {
    return null;
  }
})();

export function setAdminToken(token: string | null) {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export function setCustomerToken(token: string | null) {
  customerToken = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) {
        localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
        sessionStorage.setItem(CUSTOMER_TOKEN_KEY, token);
      } else {
        localStorage.removeItem(CUSTOMER_TOKEN_KEY);
        sessionStorage.removeItem(CUSTOMER_TOKEN_KEY);
      }
    } catch {
      // In private browsing or storage disabled environments, fallback to in-memory customerToken
    }
  }
}

export function getCustomerToken(): string | null {
  return customerToken;
}

const PREFERRED_PAY_KEY = 'zc_preferred_payment_method';

export function getSavedPreferredPaymentMethod(): PaymentMethod | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = localStorage.getItem(PREFERRED_PAY_KEY);
    return val === 'paypal' || val === 'stripe' || val === 'payoneer' ? val : null;
  } catch {
    return null;
  }
}

export function setSavedPreferredPaymentMethod(method: PaymentMethod | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (method) localStorage.setItem(PREFERRED_PAY_KEY, method);
    else localStorage.removeItem(PREFERRED_PAY_KEY);
  } catch {
    // Ignore storage errors
  }
}

// Keep the legacy API bearer-token slot synchronized with Supabase's persisted
// session (including refreshed access tokens), without storing admin credentials.
supabaseBrowser.auth.onAuthStateChange((event, session) => {
  if (session?.access_token) {
    setCustomerToken(session.access_token);
  } else if (event === 'SIGNED_OUT') {
    setCustomerToken(null);
  }
});

type ApiFetchError = Error & {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
  isStaticFallback?: boolean;
};

function createApiError(
  message: string,
  status?: number,
  code?: string,
  retryAfterSeconds?: number,
  isStaticFallback?: boolean,
): ApiFetchError {
  const err = new Error(message) as ApiFetchError;
  if (status !== undefined) err.status = status;
  if (code) err.code = code;
  if (retryAfterSeconds !== undefined) err.retryAfterSeconds = retryAfterSeconds;
  if (isStaticFallback) err.isStaticFallback = true;
  return err;
}

function isStaticOrUnavailableBackendError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ApiFetchError;
  if (e.isStaticFallback) return true;
  if (e.status === 404 || e.status === 405 || e.status === 501 || e.status === 503) return true;
  return false;
}

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  authRole: 'none' | 'admin' | 'customer' = 'none',
): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authRole === 'admin' && adminToken) {
    headers.set('Authorization', `Bearer ${adminToken}`);
  } else if (authRole === 'customer' && customerToken) {
    headers.set('Authorization', `Bearer ${customerToken}`);
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  const trimmed = text.trim();
  const looksLikeHtml = trimmed.startsWith('<!') || trimmed.startsWith('<html');

  let json: unknown = {};
  if (!looksLikeHtml && trimmed) {
    try {
      json = JSON.parse(trimmed);
    } catch {
      json = {};
    }
  }

  if (res.ok && looksLikeHtml) {
    throw createApiError(
      'Service is temporarily unavailable from static hosting.',
      503,
      'static_fallback',
      undefined,
      true,
    );
  }

  if (!res.ok) {
    const errBody = json as { error?: string; code?: string };
    const isMethodBlocked = res.status === 405;
    const errMsg =
      errBody?.error ||
      (isMethodBlocked
        ? 'Live server endpoint is currently unreachable.'
        : `Request failed (${res.status})`);
    const retryAfterHeader = res.headers.get('Retry-After');
    const retryAfterSeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
    throw createApiError(
      errMsg,
      res.status,
      errBody?.code,
      Number.isFinite(retryAfterSeconds) && retryAfterSeconds! > 0 ? retryAfterSeconds : undefined,
      isMethodBlocked || looksLikeHtml,
    );
  }
  return json as T;
}

type SupabaseAuthErrorLike = {
  message: string;
  status?: number;
  code?: string;
};

function throwSupabaseAuthError(error: SupabaseAuthErrorLike): never {
  const authError = new Error(error.message) as Error & {
    status?: number;
    code?: string;
    retryAfterSeconds?: number;
  };
  if (typeof error.status === 'number') {
    authError.status = error.status;
    if (error.status === 429) authError.retryAfterSeconds = 60;
  }
  if (error.code) authError.code = error.code;
  throw authError;
}

function toCustomerUser(user: {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
}): CustomerUser {
  const fullName = user.user_metadata?.full_name;
  const phone = user.user_metadata?.phone;
  const prefPay = user.user_metadata?.preferred_payment_method;
  const validPay =
    prefPay === 'paypal' || prefPay === 'stripe' || prefPay === 'payoneer' ? prefPay : undefined;
  if (validPay) setSavedPreferredPaymentMethod(validPay);
  return {
    id: user.id,
    email: user.email ?? '',
    fullName: typeof fullName === 'string' && fullName.trim() ? fullName : undefined,
    ...(typeof phone === 'string' && phone.trim() ? { phone } : {}),
    ...(validPay ? { preferredPaymentMethod: validPay } : {}),
    emailVerified: Boolean(user.email_confirmed_at),
  };
}

function inferUsCarrierClient(trackingNumber: string | null): PublicOrderTracking['carrier'] {
  const raw = trackingNumber?.trim();
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, '');
  if (/^1Z[A-Z0-9]{16}$/i.test(cleaned)) {
    return { name: 'UPS', trackingUrl: `https://www.ups.com/track?tracknum=${encodeURIComponent(cleaned)}` };
  }
  if (/^(94|92|93|95|82)\d{18,22}$/.test(cleaned) || /^[A-Z]{2}\d{9}US$/i.test(cleaned)) {
    return { name: 'USPS', trackingUrl: `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(cleaned)}` };
  }
  if (/^\d{12}$|^\d{15}$|^\d{20}$|^\d{22}$/.test(cleaned)) {
    return { name: 'FedEx', trackingUrl: `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(cleaned)}` };
  }
  return { name: 'US Carrier', trackingUrl: null };
}

type SupabaseOrderRow = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  shipping_address: string;
  shipping_city: string;
  shipping_state: string;
  shipping_zip: string;
  subtotal: number;
  discount_total: number;
  shipping_amount: number;
  tax_amount: number;
  total_amount: number;
  payment_method: PaymentMethod;
  payment_status: CustomerOrderSummary['paymentStatus'];
  order_status: OrderStatus;
  tracking_number: string | null;
  tracking_carrier?: string | null;
  tracking_status?: string | null;
  tracking_status_detail?: string | null;
  tracking_events?: CarrierTrackingEvent[] | null;
  tracking_estimated_delivery?: string | null;
  tracking_last_synced_at?: string | null;
  tracking_source?: string | null;
  tracking_last_error?: string | null;
  created_at: string;
  updated_at: string;
};

type SupabaseOrderItemRow = {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_title: string;
  product_image: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  line_total: number;
};

function safeClientTrackingEvents(raw: unknown): CarrierTrackingEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (ev): ev is CarrierTrackingEvent =>
        Boolean(ev) &&
        typeof ev === 'object' &&
        typeof (ev as CarrierTrackingEvent).description === 'string' &&
        typeof (ev as CarrierTrackingEvent).timestamp === 'string',
    )
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

function buildClientTrackingFromRow(
  order: SupabaseOrderRow,
  items: SupabaseOrderItemRow[],
  includeFullAddress: boolean,
): OrderTrackingDetails {
  const hasTracking = Boolean(order.tracking_number && order.tracking_number.trim());
  const events = safeClientTrackingEvents(order.tracking_events);
  const trackingStatus = hasTracking ? deriveStoredTrackingStatus(order.tracking_status) : null;
  const trackingCarrier = order.tracking_carrier ?? null;
  const carrierLabel = getCarrierLabel(trackingCarrier);
  const trackingUrl = buildCarrierTrackingUrl(trackingCarrier, order.tracking_number);

  let trackingMessage: string | null = null;
  if (!hasTracking) {
    trackingMessage = TRACKING_PENDING_ASSIGNMENT_MESSAGE;
  } else if (events.length === 0 && order.tracking_last_error) {
    trackingMessage = TRACKING_UNAVAILABLE_MESSAGE;
  } else if (events.length === 0) {
    trackingMessage = TRACKING_UNAVAILABLE_MESSAGE;
  }

  return {
    orderNumber: order.order_number,
    paymentStatus: order.payment_status,
    orderStatus: order.order_status,
    paymentMethod: order.payment_method,
    subtotal: Number(order.subtotal),
    discountTotal: Number(order.discount_total),
    shippingAmount: Number(order.shipping_amount),
    taxAmount: Number(order.tax_amount),
    totalAmount: Number(order.total_amount),
    currency: 'USD',
    trackingNumber: order.tracking_number,
    carrier:
      hasTracking && (carrierLabel || trackingUrl)
        ? { code: trackingCarrier ?? undefined, name: carrierLabel || 'Carrier', trackingUrl }
        : inferUsCarrierClient(order.tracking_number),
    trackingCarrier,
    trackingCarrierLabel: carrierLabel,
    trackingStatus,
    trackingStatusLabel: trackingStatus ? getTrackingStatusLabel(trackingStatus) : null,
    trackingStatusDetail: order.tracking_status_detail ?? null,
    trackingEvents: events,
    trackingLatestEvent: events[0] ?? null,
    trackingEstimatedDelivery: order.tracking_estimated_delivery ?? null,
    trackingLastSyncedAt: order.tracking_last_synced_at ?? null,
    trackingSource: order.tracking_source ?? null,
    liveTrackingAvailable: events.length > 0,
    trackingMessage,
    estimatedWindow: order.tracking_estimated_delivery ?? '',
    destination: includeFullAddress
      ? {
          city: order.shipping_city,
          state: order.shipping_state,
          country: 'US',
          name: order.customer_name,
          address: order.shipping_address,
          zip: order.shipping_zip,
        }
      : {
          city: order.shipping_city,
          state: order.shipping_state,
          country: 'US',
        },
    items: items.map((item) => ({
      id: item.id,
      orderId: item.order_id,
      productId: item.product_id ?? null,
      variantId: item.variant_id ?? null,
      productTitle: item.product_title,
      productImage: item.product_image,
      sku: item.sku,
      size: item.size,
      color: item.color,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      discountAmount: Number(item.discount_amount),
      lineTotal: Number(item.line_total),
    })),
    timeline: [],
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    supportEmail: 'support@zebracreation.us',
    refreshedAt: new Date().toISOString(),
  };
}

async function queryOwnOrderViaSupabase(
  query: string,
  requireEmail?: string,
): Promise<{ order: SupabaseOrderRow; items: SupabaseOrderItemRow[] } | null> {
  const { data: userData } = await supabaseBrowser.auth.getUser(getCustomerToken() ?? undefined);
  if (!userData.user?.id) return null;

  const cleanQuery = query.trim().replace(/\s+/g, '').toUpperCase();
  const { data: orderRows, error } = await supabaseBrowser
    .from('orders')
    .select('*')
    .or(`tracking_number.ilike.${cleanQuery},order_number.eq.${cleanQuery}`)
    .limit(1);

  if (error || !orderRows || orderRows.length === 0) return null;
  const order = orderRows[0] as SupabaseOrderRow;
  if (requireEmail && order.customer_email.toLowerCase() !== requireEmail.trim().toLowerCase()) {
    return null;
  }

  const { data: itemRows } = await supabaseBrowser
    .from('order_items')
    .select('*')
    .eq('order_id', order.id);

  return { order, items: (itemRows ?? []) as SupabaseOrderItemRow[] };
}

export interface CatalogResponse {
  products: Product[];
  categories: CategoryRecord[];
  homeContent?: HomeContent;
  btsMatrix?: BtsMatrixItem[];
  hasOrderSalesData?: boolean;
  currentSeason?: 'spring' | 'summer' | 'fall' | 'winter';
  activeSeasonRegion?: string;
  regionalCalendars?: RegionalSeasonCalendar[];
  storageMode?: 'supabase' | 'local';
  databaseConnected?: boolean;
  excludedDemoCount?: number;
  settings: {
    storeName: string;
    currency: 'USD';
    countryOnly: 'US';
    flatShippingRate: number;
    freeShippingThreshold: number;
    supportEmail: string;
  };
  paymentProviders: CheckoutQuote['paymentProviders'];
}

export const storefrontApi = {
  getGeoStatus: () =>
    apiFetch<{ allowed: boolean; country: string; enforced: boolean }>('/api/geo-status'),
  getCatalog: () => apiFetch<CatalogResponse>('/api/storefront/catalog'),
  subscribeNewsletter: (email: string, website = '') =>
    apiFetch<{ ok: boolean }>('/api/storefront/newsletter', {
      method: 'POST',
      body: JSON.stringify({ email, website }),
    }),
  sendContact: (payload: { name: string; email: string; subject: string; message: string; website?: string }) =>
    apiFetch<{ ok: boolean }>('/api/storefront/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCheckoutQuote: (
    items: Array<{ variantId: string; quantity: number }>,
    stateCode: string,
    promoCode?: string,
  ) =>
    apiFetch<{ quote: CheckoutQuote }>('/api/checkout/quote', {
      method: 'POST',
      body: JSON.stringify({ items, stateCode, promoCode: promoCode?.trim() || undefined }),
    }),
  createOrder: (payload: {
    items: Array<{ variantId: string; quantity: number }>;
    customer: {
      fullName: string;
      email: string;
      phone: string;
      address: string;
      city: string;
      state: string;
      zip: string;
      country: 'US';
    };
    paymentMethod: PaymentMethod;
    notes?: string;
    promoCode?: string;
    saveAddress?: boolean;
    addressLabel?: string;
  }) =>
    apiFetch<{
      orderId: string;
      orderNumber: string;
      totalAmount: number;
      paymentMethod: PaymentMethod;
      providerConfigured: boolean;
      paypalOrderId?: string;
      sessionId?: string;
      redirectUrl?: string | null;
      mode?: 'sandbox' | 'live';
    }>(
      '/api/checkout/create-order',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      'customer',
    ),
  capturePayPalOrder: (payload: {
    orderId?: string;
    orderNumber?: string;
    paypalOrderId: string;
  }) =>
    apiFetch<{ ok: boolean; alreadyProcessed?: boolean; orderNumber?: string; transactionId?: string }>(
      '/api/payments/paypal/capture',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  verifyStripeSession: (payload: { orderNumber: string; sessionId: string }) =>
    apiFetch<{ ok: boolean; alreadyProcessed?: boolean; orderNumber?: string; transactionId?: string }>(
      '/api/payments/stripe/verify',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  lookupOrder: async (orderNumber: string, email: string): Promise<{ tracking: OrderTrackingDetails }> => {
    try {
      return await apiFetch<{ tracking: OrderTrackingDetails }>('/api/orders/lookup', {
        method: 'POST',
        body: JSON.stringify({ orderNumber, email }),
      });
    } catch (err) {
      if (!isStaticOrUnavailableBackendError(err)) throw err;
      const ownMatch = await queryOwnOrderViaSupabase(orderNumber, email);
      if (ownMatch) {
        return { tracking: buildClientTrackingFromRow(ownMatch.order, ownMatch.items, false) };
      }
      throw new Error(
        'We could not find an order matching that order number and email. Sign in to view orders linked to your account.',
      );
    }
  },
  trackById: async (trackingId: string): Promise<{ tracking: PublicOrderTracking }> => {
    const clean = trackingId.trim().replace(/\s+/g, '').toUpperCase();
    try {
      return await apiFetch<{ tracking: PublicOrderTracking }>('/api/orders/track-by-id', {
        method: 'POST',
        cache: 'no-store',
        body: JSON.stringify({ trackingId: clean }),
      });
    } catch (err) {
      if (!isStaticOrUnavailableBackendError(err)) throw err;
      // Fallback 1: GET endpoint if proxy only blocks POST
      try {
        return await apiFetch<{ tracking: PublicOrderTracking }>(
          `/api/orders/track-by-id/${encodeURIComponent(clean)}`,
          { cache: 'no-store' },
        );
      } catch (getErr) {
        if (!isStaticOrUnavailableBackendError(getErr)) throw getErr;
      }
      // Fallback 2: Authenticated customer's own order via Supabase RLS
      const ownMatch = await queryOwnOrderViaSupabase(clean);
      if (ownMatch) {
        const full = buildClientTrackingFromRow(ownMatch.order, ownMatch.items, false);
        return {
          tracking: {
            trackingQuery: clean,
            orderNumber: full.orderNumber,
            orderStatus: full.orderStatus,
            paymentStatus: full.paymentStatus,
            trackingNumber: full.trackingNumber,
            carrier: full.carrier,
            trackingCarrier: full.trackingCarrier,
            trackingCarrierLabel: full.trackingCarrierLabel,
            trackingStatus: full.trackingStatus,
            trackingStatusLabel: full.trackingStatusLabel,
            trackingStatusDetail: full.trackingStatusDetail,
            trackingEvents: full.trackingEvents,
            trackingLatestEvent: full.trackingLatestEvent,
            trackingEstimatedDelivery: full.trackingEstimatedDelivery,
            trackingLastSyncedAt: full.trackingLastSyncedAt,
            trackingSource: full.trackingSource,
            liveTrackingAvailable: full.liveTrackingAvailable,
            trackingMessage: full.trackingMessage,
            estimatedWindow: full.estimatedWindow,
            destination: {
              city: ownMatch.order.shipping_city,
              state: ownMatch.order.shipping_state,
              country: 'US',
            },
            itemCount: ownMatch.items.reduce((sum, item) => sum + Number(item.quantity), 0),
            timeline: [],
            createdAt: full.createdAt,
            updatedAt: full.updatedAt,
            supportEmail: full.supportEmail,
            refreshedAt: full.refreshedAt,
          },
        };
      }
      throw new Error(TRACKING_UNAVAILABLE_MESSAGE);
    }
  },
  uploadReviewPhoto: async (file: File): Promise<{ url: string; storage: 'supabase' | 'local' }> => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    if (!allowedTypes.includes(file.type)) {
      throw new Error('Only JPEG, PNG, WebP, or AVIF photos are supported.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('Each review photo must be 5 MB or smaller.');
    }
    const dataBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read image file.'));
      reader.readAsDataURL(file);
    });
    return apiFetch<{ url: string; storage: 'supabase' | 'local' }>('/api/reviews/media', {
      method: 'POST',
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type,
        dataBase64,
      }),
    });
  },
  getProductReviews: (productId: string) =>
    apiFetch<{ summary: ProductReviewSummary; reviews: ProductReview[] }>(
      `/api/products/${encodeURIComponent(productId)}/reviews`,
    ),
  submitProductReview: (
    productId: string,
    payload: {
      reviewerName: string;
      educatorRole?: string;
      rating: number;
      fitFeedback?: FitFeedback | null;
      title: string;
      comment: string;
      photoUrls?: string[];
    },
  ) =>
    apiFetch<{
      review: ProductReview;
      summary: ProductReviewSummary;
      reviews: ProductReview[];
    }>(
      `/api/products/${encodeURIComponent(productId)}/reviews`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      'customer',
    ),
};

export const customerApi = {
  signup: async (payload: { fullName: string; email: string; password: string }) => {
    const { data, error } = await supabaseBrowser.auth.signUp({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      options: {
        data: { full_name: payload.fullName.trim() },
        emailRedirectTo: getCustomerAuthRedirectUrl(),
      },
    });
    if (error) throwSupabaseAuthError(error);
    if (data.session?.access_token && data.user) {
      setCustomerToken(data.session.access_token);
    }
    return {
      user: data.user ? toCustomerUser(data.user) : null,
      token: data.session?.access_token ?? null,
      confirmationRequired: !data.session,
    };
  },
  login: async (email: string, password: string) => {
    const { data, error } = await supabaseBrowser.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throwSupabaseAuthError(error);
    if (!data.session?.access_token || !data.user) {
      throw new Error('Supabase did not return a customer session.');
    }
    setCustomerToken(data.session.access_token);
    return { token: data.session.access_token, user: toCustomerUser(data.user) };
  },
  googleLogin: async () => {
    const { data, error } = await supabaseBrowser.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: getCustomerAuthRedirectUrl() },
    });
    if (error) throwSupabaseAuthError(error);
    if (!data.url) throw new Error('Supabase did not return a Google authorization URL.');
    return { url: data.url };
  },
  sendMagicLink: async (email: string) => {
    const { error } = await supabaseBrowser.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: getCustomerAuthRedirectUrl(),
        shouldCreateUser: true,
      },
    });
    if (error) throwSupabaseAuthError(error);
    return {
      ok: true,
      message: 'We sent a secure magic sign-in link to your email address.',
    };
  },
  exchangeCallback: async (payload: { code?: string; token_hash?: string; type?: string }) => {
    const result = payload.code
      ? await supabaseBrowser.auth.exchangeCodeForSession(payload.code)
      : payload.token_hash
        ? await supabaseBrowser.auth.verifyOtp({
            token_hash: payload.token_hash,
            type: (payload.type || 'magiclink') as Parameters<
              typeof supabaseBrowser.auth.verifyOtp
            >[0]['type'],
          })
        : null;
    if (!result) throw new Error('Authentication callback did not include a code or token.');
    if (result.error) throwSupabaseAuthError(result.error);
    const session = result.data.session;
    const user = result.data.user ?? session?.user;
    if (!session?.access_token || !user) {
      throw new Error('Supabase did not return an authenticated customer session.');
    }
    setCustomerToken(session.access_token);
    return { token: session.access_token, user: toCustomerUser(user) };
  },
  verifyOtp: async (email: string, token: string) => {
    const { data, error } = await supabaseBrowser.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: token.trim(),
      type: 'email',
    });
    if (error) throwSupabaseAuthError(error);
    if (!data.session?.access_token || !data.user) {
      throw new Error('Supabase did not return a verified customer session.');
    }
    setCustomerToken(data.session.access_token);
    return { token: data.session.access_token, user: toCustomerUser(data.user) };
  },
  forgotPassword: async (email: string) => {
    const redirectTo =
      typeof window === 'undefined'
        ? 'https://zebracreation.store/reset-password'
        : new URL('/reset-password', window.location.origin).toString();
    const { error } = await supabaseBrowser.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo },
    );
    if (error) throwSupabaseAuthError(error);
    return {
      ok: true,
      message: 'If an account matches that email, we sent a password reset link.',
    };
  },
  resendVerification: async (email: string) => {
    const { error } = await supabaseBrowser.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: getCustomerAuthRedirectUrl() },
    });
    if (error) throwSupabaseAuthError(error);
    return {
      ok: true,
      message: 'If that email is pending verification, a new confirmation link has been sent.',
    };
  },
  updatePassword: async (password: string) => {
    const { data, error } = await supabaseBrowser.auth.updateUser({ password });
    if (error) throwSupabaseAuthError(error);
    if (!data.user) throw new Error('Supabase did not confirm the password update.');
    return { ok: true, message: 'Your password has been updated.' };
  },
  logout: async () => {
    const { error } = await supabaseBrowser.auth.signOut();
    if (error) throwSupabaseAuthError(error);
    setCustomerToken(null);
    return { ok: true };
  },
  me: async () => {
    const { data, error } = await supabaseBrowser.auth.getUser(getCustomerToken() ?? undefined);
    if (error) throwSupabaseAuthError(error);
    if (!data.user) throw new Error('Customer session is not authenticated.');
    return { user: toCustomerUser(data.user) };
  },
  updateProfile: async (
    input:
      | string
      | {
          fullName?: string;
          phone?: string;
          preferredPaymentMethod?: PaymentMethod;
        },
  ): Promise<{ user: CustomerUser }> => {
    const payload = typeof input === 'string' ? { fullName: input } : input;
    const metadataPatch: Record<string, unknown> = {};
    if (payload.fullName?.trim()) metadataPatch.full_name = payload.fullName.trim();
    if (payload.phone !== undefined) metadataPatch.phone = payload.phone.trim();
    if (payload.preferredPaymentMethod) {
      metadataPatch.preferred_payment_method = payload.preferredPaymentMethod;
      setSavedPreferredPaymentMethod(payload.preferredPaymentMethod);
    }

    const { data, error } = await supabaseBrowser.auth.updateUser({ data: metadataPatch });
    if (error) throwSupabaseAuthError(error);
    if (!data.user) throw new Error('Unable to update your profile.');

    // Best-effort sync to server DB if Express backend is active
    void apiFetch<{ user: CustomerUser }>(
      '/api/auth/customer/profile',
      { method: 'PATCH', body: JSON.stringify(payload) },
      'customer',
    ).catch(() => undefined);

    return { user: toCustomerUser(data.user) };
  },
  getOrders: async (): Promise<{ orders: CustomerOrderSummary[] }> => {
    try {
      return await apiFetch<{ orders: CustomerOrderSummary[] }>('/api/customer/orders', {}, 'customer');
    } catch (err) {
      if (!isStaticOrUnavailableBackendError(err)) throw err;
      const { data: userData, error: authErr } = await supabaseBrowser.auth.getUser(
        getCustomerToken() ?? undefined,
      );
      if (authErr || !userData.user?.id) return { orders: [] };
      const { data: orderRows, error } = await supabaseBrowser
        .from('orders')
        .select('*')
        .eq('user_id', userData.user.id)
        .order('created_at', { ascending: false });
      if (error) return { orders: [] };
      const rows = (orderRows ?? []) as SupabaseOrderRow[];
      if (rows.length === 0) return { orders: [] };

      const { data: itemRows } = await supabaseBrowser
        .from('order_items')
        .select('*')
        .in(
          'order_id',
          rows.map((r) => r.id),
        );
      const itemsList = (itemRows ?? []) as SupabaseOrderItemRow[];
      return {
        orders: rows.map((order) => {
          const matchedItems = itemsList.filter((i) => i.order_id === order.id);
          const hasTracking = Boolean(order.tracking_number && order.tracking_number.trim());
          const events = safeClientTrackingEvents(order.tracking_events);
          const trackingStatus = hasTracking ? deriveStoredTrackingStatus(order.tracking_status) : null;
          const trackingCarrier = order.tracking_carrier ?? null;
          const trackingUnavailableReason = !hasTracking
            ? TRACKING_PENDING_ASSIGNMENT_MESSAGE
            : events.length === 0 && order.tracking_last_error
              ? TRACKING_UNAVAILABLE_MESSAGE
              : events.length === 0
                ? TRACKING_NO_SCANS_MESSAGE
                : null;
          return {
            id: order.id,
            orderNumber: order.order_number,
            orderStatus: order.order_status,
            paymentStatus: order.payment_status,
            paymentMethod: order.payment_method,
            totalAmount: Number(order.total_amount),
            currency: 'USD',
            itemCount: matchedItems.reduce((sum, i) => sum + Number(i.quantity), 0),
            trackingNumber: order.tracking_number,
            trackingAvailable: hasTracking,
            trackingCarrier,
            trackingCarrierLabel: getCarrierLabel(trackingCarrier),
            trackingStatus,
            trackingStatusLabel: trackingStatus ? getTrackingStatusLabel(trackingStatus) : null,
            trackingLatestEvent: events[0] ?? null,
            trackingLastSyncedAt: order.tracking_last_synced_at ?? null,
            trackingSource: order.tracking_source ?? null,
            trackingUnavailableReason,
            destinationCity: order.shipping_city,
            destinationState: order.shipping_state,
            createdAt: order.created_at,
            updatedAt: order.updated_at,
            previewImage: matchedItems[0]?.product_image || null,
            previewTitle: matchedItems[0]?.product_title || 'Zebra Creation Order',
            items: matchedItems.map((i) => ({
              id: i.id,
              productId: i.product_id,
              variantId: i.variant_id,
              productTitle: i.product_title,
              productImage: i.product_image,
              sku: i.sku,
              size: i.size,
              color: i.color,
              quantity: Number(i.quantity),
              unitPrice: Number(i.unit_price),
              lineTotal: Number(i.line_total),
            })),
          };
        }),
      };
    }
  },
  trackOrder: async (orderNumber: string): Promise<{ tracking: OrderTrackingDetails }> => {
    try {
      return await apiFetch<{ tracking: OrderTrackingDetails }>(
        `/api/customer/orders/${encodeURIComponent(orderNumber)}/track`,
        {},
        'customer',
      );
    } catch (err) {
      if (!isStaticOrUnavailableBackendError(err)) throw err;
      const ownMatch = await queryOwnOrderViaSupabase(orderNumber);
      if (!ownMatch) throw new Error('Order tracking details could not be loaded right now.');
      return { tracking: buildClientTrackingFromRow(ownMatch.order, ownMatch.items, true) };
    }
  },
  getAddresses: async (): Promise<{ addresses: SavedAddress[] }> => {
    try {
      return await apiFetch<{ addresses: SavedAddress[] }>('/api/customer/addresses', {}, 'customer');
    } catch (err) {
      if (!isStaticOrUnavailableBackendError(err)) throw err;
      const { data: userData } = await supabaseBrowser.auth.getUser(getCustomerToken() ?? undefined);
      if (!userData.user?.id) return { addresses: [] };
      const { data, error } = await supabaseBrowser
        .from('customer_addresses')
        .select('*')
        .eq('user_id', userData.user.id)
        .order('is_default', { ascending: false })
        .order('updated_at', { ascending: false });
      if (error || !data) return { addresses: [] };
      return {
        addresses: (data as Array<Record<string, unknown>>).map((row) => ({
          id: String(row.id),
          label: String(row.label ?? 'Home'),
          fullName: String(row.full_name ?? ''),
          phone: String(row.phone ?? ''),
          address: String(row.address ?? ''),
          city: String(row.city ?? ''),
          state: String(row.state ?? ''),
          zip: String(row.zip ?? ''),
          isDefault: Boolean(row.is_default),
          createdAt: String(row.created_at ?? ''),
          updatedAt: String(row.updated_at ?? ''),
        })),
      };
    }
  },
  saveAddress: async (payload: {
    id?: string;
    label: string;
    fullName: string;
    phone?: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    isDefault?: boolean;
  }): Promise<{ address: SavedAddress; addresses: SavedAddress[] }> => {
    try {
      return await apiFetch<{ address: SavedAddress; addresses: SavedAddress[] }>(
        '/api/customer/addresses',
        { method: 'POST', body: JSON.stringify(payload) },
        'customer',
      );
    } catch (err) {
      if (!isStaticOrUnavailableBackendError(err)) throw err;
      const { data: userData } = await supabaseBrowser.auth.getUser(getCustomerToken() ?? undefined);
      if (!userData.user?.id) throw new Error('Please sign in again to save your shipping address.');
      const userId = userData.user.id;
      const now = new Date().toISOString();
      const { addresses: current } = await customerApi.getAddresses();
      const shouldBeDefault = Boolean(payload.isDefault) || current.length === 0;
      if (shouldBeDefault) {
        await supabaseBrowser
          .from('customer_addresses')
          .update({ is_default: false, updated_at: now })
          .eq('user_id', userId);
      }
      const id = payload.id || `addr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const row = {
        id,
        user_id: userId,
        label: payload.label.trim() || 'Home',
        full_name: payload.fullName.trim(),
        phone: (payload.phone ?? '').trim(),
        address: payload.address.trim(),
        city: payload.city.trim(),
        state: payload.state.trim().toUpperCase(),
        zip: payload.zip.trim(),
        is_default: shouldBeDefault,
        updated_at: now,
        created_at: now,
      };
      const { error } = await supabaseBrowser.from('customer_addresses').upsert(row, { onConflict: 'id' });
      if (error) {
        throw new Error('Saved addresses require the customer_addresses migration in Supabase.');
      }
      const { addresses } = await customerApi.getAddresses();
      const saved = addresses.find((a) => a.id === id) ?? {
        id,
        label: row.label,
        fullName: row.full_name,
        phone: row.phone,
        address: row.address,
        city: row.city,
        state: row.state,
        zip: row.zip,
        isDefault: row.is_default,
        createdAt: now,
        updatedAt: now,
      };
      return { address: saved, addresses };
    }
  },
  setDefaultAddress: async (id: string): Promise<{ addresses: SavedAddress[] }> => {
    try {
      return await apiFetch<{ addresses: SavedAddress[] }>(
        `/api/customer/addresses/${encodeURIComponent(id)}/default`,
        { method: 'PATCH' },
        'customer',
      );
    } catch (err) {
      if (!isStaticOrUnavailableBackendError(err)) throw err;
      const { data: userData } = await supabaseBrowser.auth.getUser(getCustomerToken() ?? undefined);
      if (!userData.user?.id) throw new Error('Please sign in again to update your address.');
      const now = new Date().toISOString();
      await supabaseBrowser
        .from('customer_addresses')
        .update({ is_default: false, updated_at: now })
        .eq('user_id', userData.user.id);
      await supabaseBrowser
        .from('customer_addresses')
        .update({ is_default: true, updated_at: now })
        .eq('id', id)
        .eq('user_id', userData.user.id);
      return customerApi.getAddresses();
    }
  },
  deleteAddress: async (id: string): Promise<{ addresses: SavedAddress[] }> => {
    try {
      return await apiFetch<{ addresses: SavedAddress[] }>(
        `/api/customer/addresses/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        'customer',
      );
    } catch (err) {
      if (!isStaticOrUnavailableBackendError(err)) throw err;
      const { data: userData } = await supabaseBrowser.auth.getUser(getCustomerToken() ?? undefined);
      if (!userData.user?.id) throw new Error('Please sign in again to remove this address.');
      await supabaseBrowser
        .from('customer_addresses')
        .delete()
        .eq('id', id)
        .eq('user_id', userData.user.id);
      return customerApi.getAddresses();
    }
  },
};

export const adminApi = {
  getAuthStatus: () =>
    apiFetch<{
      needsSetup: boolean;
      supabaseConfigured: boolean;
      supabaseAuthConfigured?: boolean;
      storageMode: 'supabase' | 'local';
      envAdminConfigured: boolean;
      sessionSecretConfigured?: boolean;
      missingSecrets?: string[];
    }>('/api/auth/status', { cache: 'no-store' }),
  setupAdmin: (payload: { email: string; fullName: string; password: string }) =>
    apiFetch<{ token: string; admin: { email: string; name: string } }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (email: string, password: string) =>
    apiFetch<{ token: string; admin: { email: string; name: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => apiFetch<{ admin: { email: string; name: string } }>('/api/auth/me', {}, 'admin'),
  getOverview: () => apiFetch<AdminOverview>('/api/admin/overview', {}, 'admin'),
  getProducts: () =>
    apiFetch<{
      products: Product[];
      storageMode?: 'supabase' | 'local';
      databaseConnected?: boolean;
      demoSummary?: {
        explicitDemoCount: number;
        unflaggedSeedMatchCount: number;
        genuineProductCount: number;
      };
    }>('/api/admin/products', {}, 'admin'),
  saveProduct: (payload: Record<string, unknown>) =>
    apiFetch<{ id: string; slug: string; status: ProductStatus; crawlReadiness?: ProductCrawlReadiness }>(
      '/api/admin/products',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin',
    ),
  preflightProductSeo: (payload: Record<string, unknown>) =>
    apiFetch<{ preflight: ProductSeoPreflightReport }>(
      '/api/admin/products/seo-preflight',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin',
    ),
  checkProductSeo: (id: string) =>
    apiFetch<{ crawlReadiness: ProductCrawlReadiness }>(
      `/api/admin/products/${encodeURIComponent(id)}/seo-check`,
      {},
      'admin',
    ),
  triggerIndexPing: (id: string) =>
    apiFetch<{ crawlReadiness: ProductCrawlReadiness }>(
      `/api/admin/products/${encodeURIComponent(id)}/index-ping`,
      { method: 'POST' },
      'admin',
    ),
  setProductStatus: (id: string, status: ProductStatus) =>
    apiFetch<{ ok: boolean; status: ProductStatus; crawlReadiness?: ProductCrawlReadiness }>(
      `/api/admin/products/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      'admin',
    ),
  deleteProduct: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),
  getCategories: () => apiFetch<{ categories: CategoryRecord[] }>('/api/admin/categories', {}, 'admin'),
  saveCategory: (payload: Record<string, unknown>) =>
    apiFetch<{ category: CategoryRecord }>(
      '/api/admin/categories',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin',
    ),
  deleteCategory: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/categories/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),
  updateInventory: (variantId: string, quantity: number, lowStockThreshold?: number) =>
    apiFetch<{ ok: boolean; quantity: number }>(
      `/api/admin/inventory/${encodeURIComponent(variantId)}`,
      { method: 'PATCH', body: JSON.stringify({ quantity, lowStockThreshold }) },
      'admin',
    ),
  getDiscounts: () => apiFetch<{ discounts: DiscountRule[] }>('/api/admin/discounts', {}, 'admin'),
  saveDiscount: (payload: Record<string, unknown>) =>
    apiFetch<{ discount: DiscountRule }>(
      '/api/admin/discounts',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin',
    ),
  deleteDiscount: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/discounts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),
  getPromos: () => apiFetch<{ promos: PromoCode[] }>('/api/admin/promos', {}, 'admin'),
  savePromo: (payload: Record<string, unknown>) =>
    apiFetch<{ promo: PromoCode }>(
      '/api/admin/promos',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin',
    ),
  deletePromo: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/promos/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),
  getReviews: () => apiFetch<{ reviews: AdminReviewRecord[] }>('/api/admin/reviews', {}, 'admin'),
  deleteReview: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/reviews/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),
  getMessages: () =>
    apiFetch<{ messages: ContactMessageRecord[] }>('/api/admin/messages', {}, 'admin'),
  deleteMessage: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/messages/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),
  getOrders: () =>
    apiFetch<{ orders: OrderRecord[]; trackingProvider?: TrackingProviderStatus }>(
      '/api/admin/orders',
      { cache: 'no-store' },
      'admin',
    ),
  updateOrder: (
    id: string,
    patch: {
      orderStatus?: OrderStatus;
      trackingNumber?: string | null;
      trackingCarrier?: string | null;
      notes?: string;
    },
  ) =>
    apiFetch<{
      ok: boolean;
      orderStatus: OrderStatus;
      paymentStatus?: string;
      trackingNumber?: string | null;
      trackingCarrier?: string | null;
      trackingCarrierLabel?: string | null;
      trackingStatus?: string | null;
      trackingStatusLabel?: string | null;
      trackingLastSyncedAt?: string | null;
      trackingSource?: string | null;
      trackingError?: string | null;
      syncStatus?: 'synced' | 'pending' | 'unavailable' | 'skipped';
      syncMessage?: string | null;
      migrationRequired?: boolean;
    }>(
      `/api/admin/orders/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      'admin',
    ),
  syncOrderTracking: (id: string) =>
    apiFetch<{
      ok: boolean;
      cached: boolean;
      message?: string;
      migrationRequired?: boolean;
      trackingNumber?: string | null;
      trackingCarrier?: string | null;
      trackingCarrierLabel?: string | null;
      trackingStatus?: string | null;
      trackingStatusLabel?: string | null;
      trackingStatusDetail?: string | null;
      trackingLatestEvent?: CarrierTrackingEvent | null;
      trackingEvents?: CarrierTrackingEvent[];
      trackingEstimatedDelivery?: string | null;
      trackingLastSyncedAt?: string | null;
      trackingSource?: string | null;
    }>(
      `/api/admin/orders/${encodeURIComponent(id)}/tracking-sync`,
      { method: 'POST' },
      'admin',
    ),
  getCustomers: () =>
    apiFetch<{
      customers: AdminCustomerRecord[];
      subscribers: NewsletterSubscriberRecord[];
    }>('/api/admin/customers', {}, 'admin'),
  deleteSubscriber: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/subscribers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),
  uploadMedia: async (file: File): Promise<{ url: string; storage: 'supabase' | 'local' }> => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    if (!allowedTypes.includes(file.type)) {
      throw new Error('Only JPEG, PNG, WebP, or AVIF images are supported.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('Image size must be 5 MB or smaller.');
    }
    const dataBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read image file.'));
      reader.readAsDataURL(file);
    });
    return apiFetch<{ url: string; storage: 'supabase' | 'local' }>(
      '/api/admin/media/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
        }),
      },
      'admin',
    );
  },
  getSettings: () => apiFetch<{ settings: StoreSettings }>('/api/admin/settings', {}, 'admin'),
  saveSettings: (payload: Omit<StoreSettings, 'id' | 'currency' | 'countryOnly' | 'stateTaxRates'>) =>
    apiFetch<{ ok: boolean }>(
      '/api/admin/settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),
  saveHomeContent: (payload: HomeContent) =>
    apiFetch<{ ok: boolean; homeContent: HomeContent; updatedAt: string }>(
      '/api/admin/home-content',
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),
  updateBtsMatrixItem: (
    code: string,
    patch: Partial<
      Pick<
        BtsMatrixItem,
        'designStatus' | 'availabilityStatus' | 'launchPriority' | 'provider' | 'printMethod' | 'mappedProductSlug' | 'notes'
      >
    >,
  ) =>
    apiFetch<{ ok: boolean; item: BtsMatrixItem }>(
      `/api/admin/bts-matrix/${encodeURIComponent(code)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      'admin',
    ),
};
