import type {
  AdminOverview,
  CategoryRecord,
  CheckoutQuote,
  DiscountRule,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  Product,
  ProductStatus,
  StoreSettings,
  CustomerOrderSummary,
  CustomerUser,
  OrderTrackingDetails,
  PaymentReconciliationCase,
  PaymentReconciliationStatus,
} from '../types/store';

// Admin session token held strictly in JS memory (never written to localStorage/sessionStorage)
let adminToken: string | null = null;
let customerToken: string | null = null;

export function setCustomerToken(token: string | null) {
  customerToken = token;
}

export function setAdminToken(token: string | null) {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  requireAdmin = false,
  requireCustomer = false,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (requireAdmin && adminToken) {
    headers.set('Authorization', `Bearer ${adminToken}`);
  } else if (requireCustomer && customerToken) {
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
    const errMsg =
      (json as { error?: string })?.error || `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return json as T;
}

export interface CatalogResponse {
  products: Product[];
  categories: CategoryRecord[];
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
  getCheckoutQuote: (items: Array<{ variantId: string; quantity: number }>, stateCode: string) =>
    apiFetch<{ quote: CheckoutQuote }>('/api/checkout/quote', {
      method: 'POST',
      body: JSON.stringify({ items, stateCode }),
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
    }>('/api/checkout/create-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, false, true),
  capturePayPalOrder: (orderId: string, paypalOrderId: string) =>
    apiFetch<{ ok: boolean; orderNumber?: string; transactionId?: string }>(
      '/api/payments/paypal/capture',
      {
        method: 'POST',
        body: JSON.stringify({ orderId, paypalOrderId }),
      },
    ),
  lookupOrder: (orderNumber: string, email: string) =>
    apiFetch<{ tracking: OrderTrackingDetails }>('/api/orders/lookup', {
      method: 'POST',
      body: JSON.stringify({ orderNumber, email }),
    }),
};

export const customerApi = {
  signup: (payload: { fullName: string; email: string; password: string }) =>
    apiFetch<{ user: CustomerUser | null; token: string | null; confirmationRequired: boolean }>(
      '/api/auth/customer/signup',
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: CustomerUser }>(
      '/api/auth/customer/login',
      { method: 'POST', body: JSON.stringify({ email, password }) },
    ),
  getOrders: () =>
    apiFetch<{ orders: CustomerOrderSummary[] }>('/api/customer/orders', {}, false, true),
  trackOrder: (orderNumber: string) =>
    apiFetch<{ tracking: OrderTrackingDetails }>(
      `/api/customer/orders/${encodeURIComponent(orderNumber)}/tracking`,
      {},
      false,
      true,
    ),
};

export const adminApi = {
  getAuthStatus: () =>
    apiFetch<{
      needsSetup: boolean;
      supabaseConfigured: boolean;
      supabaseAuthConfigured: boolean;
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
  me: () => apiFetch<{ admin: { email: string; name: string } }>('/api/auth/me', {}, true),
  getOverview: () => apiFetch<AdminOverview>('/api/admin/overview', {}, true),
  uploadProductMedia: (payload: { fileName: string; contentType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }) =>
    apiFetch<{ url: string; path: string }>('/api/admin/product-media', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, true),
  getProducts: () => apiFetch<{ products: Product[] }>('/api/admin/products', {}, true),
  saveProduct: (payload: Record<string, unknown>) =>
    apiFetch<{ id: string; slug: string; status: ProductStatus }>(
      '/api/admin/products',
      { method: 'POST', body: JSON.stringify(payload) },
      true,
    ),
  setProductStatus: (id: string, status: ProductStatus) =>
    apiFetch<{ ok: boolean; status: ProductStatus }>(
      `/api/admin/products/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      true,
    ),
  deleteProduct: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      true,
    ),
  getCategories: () => apiFetch<{ categories: CategoryRecord[] }>('/api/admin/categories', {}, true),
  saveCategory: (payload: Record<string, unknown>) =>
    apiFetch<{ category: CategoryRecord }>(
      '/api/admin/categories',
      { method: 'POST', body: JSON.stringify(payload) },
      true,
    ),
  deleteCategory: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/categories/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      true,
    ),
  updateInventory: (variantId: string, quantity: number, lowStockThreshold?: number) =>
    apiFetch<{ ok: boolean; quantity: number; reserved: number; onHand: number }>(
      `/api/admin/inventory/${encodeURIComponent(variantId)}`,
      { method: 'PATCH', body: JSON.stringify({ quantity, lowStockThreshold }) },
      true,
    ),
  getDiscounts: () => apiFetch<{ discounts: DiscountRule[] }>('/api/admin/discounts', {}, true),
  saveDiscount: (payload: Record<string, unknown>) =>
    apiFetch<{ discount: DiscountRule }>(
      '/api/admin/discounts',
      { method: 'POST', body: JSON.stringify(payload) },
      true,
    ),
  deleteDiscount: (id: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/discounts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      true,
    ),
  getOrders: () => apiFetch<{ orders: OrderRecord[] }>('/api/admin/orders', {}, true),
  getPaymentReconciliations: () =>
    apiFetch<{ cases: PaymentReconciliationCase[] }>('/api/admin/payment-reconciliations', {}, true),
  resolvePaymentReconciliation: (id: string, status: Exclude<PaymentReconciliationStatus, 'needs_review'>, resolutionNotes: string) =>
    apiFetch<{ ok: boolean; status: PaymentReconciliationStatus }>(
      `/api/admin/payment-reconciliations/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status, resolutionNotes }) },
      true,
    ),
  updateOrder: (id: string, patch: { orderStatus?: OrderStatus; trackingNumber?: string | null; notes?: string }) =>
    apiFetch<{ ok: boolean; orderStatus: OrderStatus }>(
      `/api/admin/orders/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      true,
    ),
  getSettings: () => apiFetch<{ settings: StoreSettings }>('/api/admin/settings', {}, true),
  saveSettings: (payload: Omit<StoreSettings, 'id' | 'currency' | 'countryOnly' | 'stateTaxRates'>) =>
    apiFetch<{ ok: boolean }>(
      '/api/admin/settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      true,
    ),
};
