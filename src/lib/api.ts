import type {
  AdminCustomerRecord,
  AdminOverview,
  AdminReviewRecord,
  BtsMatrixItem,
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
  RegionalSeasonCalendar,
  StoreSettings,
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
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    const errBody = json as { error?: string; code?: string };
    const errMsg =
      errBody?.error ||
      (res.status === 405
        ? 'The backend API rejected this request method (405). Open the live full-stack app URL rather than a static preview so server login routes are active.'
        : `Request failed (${res.status})`);
    const retryAfterHeader = res.headers.get('Retry-After');
    const retryAfterSeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
    const err = new Error(errMsg) as Error & {
      status?: number;
      code?: string;
      retryAfterSeconds?: number;
    };
    err.status = res.status;
    if (errBody?.code) err.code = errBody.code;
    if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds! > 0) {
      err.retryAfterSeconds = retryAfterSeconds;
    }
    throw err;
  }
  return json as T;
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
  subscribeNewsletter: (email: string) =>
    apiFetch<{ ok: boolean }>('/api/storefront/newsletter', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  sendContact: (payload: { name: string; email: string; subject: string; message: string }) =>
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
  lookupOrder: (orderNumber: string, email: string) =>
    apiFetch<{ tracking: OrderTrackingDetails }>('/api/orders/lookup', {
      method: 'POST',
      body: JSON.stringify({ orderNumber, email }),
    }),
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
  signup: (payload: { fullName: string; email: string; password: string }) =>
    apiFetch<{
      user: CustomerUser | null;
      token: string | null;
      confirmationRequired: boolean;
    }>('/api/auth/customer/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: CustomerUser }>('/api/auth/customer/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  googleLogin: () =>
    apiFetch<{ url: string }>('/api/auth/customer/google', {
      method: 'POST',
    }),
  sendMagicLink: (email: string) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/customer/magic-link', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  exchangeCallback: (payload: { code?: string; token_hash?: string; type?: string }) =>
    apiFetch<{ token: string; user: CustomerUser }>('/api/auth/customer/callback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyOtp: (email: string, token: string) =>
    apiFetch<{ token: string; user: CustomerUser }>('/api/auth/customer/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, token }),
    }),
  forgotPassword: (email: string) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/customer/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resendVerification: (email: string) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/customer/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  updatePassword: (password: string) =>
    apiFetch<{ ok: boolean; message: string }>(
      '/api/auth/customer/update-password',
      { method: 'POST', body: JSON.stringify({ password }) },
      'customer',
    ),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/customer/logout', { method: 'POST' }, 'customer'),
  me: () => apiFetch<{ user: CustomerUser }>('/api/auth/customer/me', {}, 'customer'),
  updateProfile: (fullName: string) =>
    apiFetch<{ user: CustomerUser }>(
      '/api/auth/customer/profile',
      { method: 'PATCH', body: JSON.stringify({ fullName }) },
      'customer',
    ),
  getOrders: () =>
    apiFetch<{ orders: CustomerOrderSummary[] }>('/api/customer/orders', {}, 'customer'),
  trackOrder: (orderNumber: string) =>
    apiFetch<{ tracking: OrderTrackingDetails }>(
      `/api/customer/orders/${encodeURIComponent(orderNumber)}/track`,
      {},
      'customer',
    ),
};

export const adminApi = {
  getAuthStatus: () =>
    apiFetch<{
      needsSetup: boolean;
      supabaseConfigured: boolean;
      supabaseAuthConfigured?: boolean;
      storageMode: 'supabase' | 'local';
      envAdminConfigured: boolean;
    }>('/api/auth/status'),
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
  getOrders: () => apiFetch<{ orders: OrderRecord[] }>('/api/admin/orders', {}, 'admin'),
  updateOrder: (id: string, patch: { orderStatus?: OrderStatus; trackingNumber?: string | null; notes?: string }) =>
    apiFetch<{ ok: boolean; orderStatus: OrderStatus; paymentStatus?: string }>(
      `/api/admin/orders/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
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
