import type { CloudflareEnv } from './env.ts';
import type { VerifiedTrackingEvent } from '../../shared/tracking.ts';

export interface SupabaseOrderRow {
  id: string;
  order_number: string;
  customer_id: string | null;
  user_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: string;
  shipping_city: string;
  shipping_state: string;
  shipping_zip: string;
  shipping_country: 'US';
  subtotal: number;
  discount_total: number;
  shipping_amount: number;
  tax_amount: number;
  total_amount: number;
  currency: 'USD';
  payment_method: 'paypal' | 'stripe' | 'payoneer';
  payment_status: 'pending' | 'authorized' | 'paid' | 'failed' | 'refunded';
  order_status: 'Pending' | 'Paid' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled' | 'Refunded';
  payment_reference_id: string | null;
  tracking_number: string | null;
  tracking_carrier?: string | null;
  tracking_status?: string | null;
  tracking_status_detail?: string | null;
  tracking_events?: VerifiedTrackingEvent[] | null;
  tracking_estimated_delivery?: string | null;
  tracking_last_synced_at?: string | null;
  tracking_source?: string | null;
  tracking_provider_id?: string | null;
  tracking_last_error?: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SupabaseOrderItemRow {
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
}

export interface VerifiedCustomerUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

export function getSupabaseRestConfig(env: CloudflareEnv): {
  url: string;
  serviceRoleKey: string;
} | null {
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

function getServiceHeaders(serviceRoleKey: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    Accept: 'application/json',
    ...(extra ?? {}),
  };
}

export function isMissingColumnError(status: number, bodyText: string): boolean {
  if (status !== 400 && status !== 404) return false;
  return /column .* does not exist|PGRST204|42703/i.test(bodyText);
}

export async function verifyCustomerSupabaseJwt(
  request: Request,
  env: CloudflareEnv,
): Promise<VerifiedCustomerUser | null> {
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const apiKey = env.SUPABASE_ANON_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !apiKey) return null;

  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      id?: string;
      email?: string;
      email_confirmed_at?: string | null;
    };
    if (!data?.id) return null;
    return {
      id: data.id,
      email: (data.email ?? '').trim().toLowerCase(),
      emailVerified: Boolean(data.email_confirmed_at),
    };
  } catch {
    return null;
  }
}

export async function fetchAllOrdersWithItems(env: CloudflareEnv): Promise<{
  orders: Array<SupabaseOrderRow & { items: SupabaseOrderItemRow[] }>;
}> {
  const cfg = getSupabaseRestConfig(env);
  if (!cfg) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server environment.');
  }

  const [ordersRes, itemsRes] = await Promise.all([
    fetch(`${cfg.url}/rest/v1/orders?select=*&order=created_at.desc`, {
      headers: getServiceHeaders(cfg.serviceRoleKey),
    }),
    fetch(`${cfg.url}/rest/v1/order_items?select=*`, {
      headers: getServiceHeaders(cfg.serviceRoleKey),
    }),
  ]);

  if (!ordersRes.ok) {
    const text = await ordersRes.text();
    throw new Error(`Failed to load orders (${ordersRes.status}): ${text}`);
  }
  if (!itemsRes.ok) {
    const text = await itemsRes.text();
    throw new Error(`Failed to load order items (${itemsRes.status}): ${text}`);
  }

  const orders = (await ordersRes.json()) as SupabaseOrderRow[];
  const items = (await itemsRes.json()) as SupabaseOrderItemRow[];
  const itemsByOrder = new Map<string, SupabaseOrderItemRow[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.order_id, list);
  }

  return {
    orders: orders.map((order) => ({
      ...order,
      items: itemsByOrder.get(order.id) ?? [],
    })),
  };
}

export async function fetchOrderById(
  env: CloudflareEnv,
  orderId: string,
): Promise<SupabaseOrderRow | null> {
  const cfg = getSupabaseRestConfig(env);
  if (!cfg) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server environment.');
  }
  const res = await fetch(
    `${cfg.url}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`,
    { headers: getServiceHeaders(cfg.serviceRoleKey) },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to load order (${res.status}): ${text}`);
  }
  const rows = (await res.json()) as SupabaseOrderRow[];
  return rows[0] ?? null;
}

export async function fetchOrderByTrackingOrNumber(
  env: CloudflareEnv,
  compactQuery: string,
): Promise<{ order: SupabaseOrderRow; items: SupabaseOrderItemRow[] } | null> {
  const cfg = getSupabaseRestConfig(env);
  if (!cfg) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server environment.');
  }

  const safe = compactQuery.trim().replace(/\s+/g, '').toUpperCase();
  if (!safe || !/^[A-Z0-9-]+$/.test(safe) || safe.length < 6) return null;

  let order: SupabaseOrderRow | null = null;
  const byTrackRes = await fetch(
    `${cfg.url}/rest/v1/orders?tracking_number=ilike.${encodeURIComponent(safe)}&select=*&limit=1`,
    { headers: getServiceHeaders(cfg.serviceRoleKey) },
  );
  if (byTrackRes.ok) {
    const rows = (await byTrackRes.json()) as SupabaseOrderRow[];
    order = rows[0] ?? null;
  }

  if (!order) {
    const byNumRes = await fetch(
      `${cfg.url}/rest/v1/orders?order_number=eq.${encodeURIComponent(safe)}&select=*&limit=1`,
      { headers: getServiceHeaders(cfg.serviceRoleKey) },
    );
    if (!byNumRes.ok) {
      const text = await byNumRes.text();
      throw new Error(`Failed to look up order (${byNumRes.status}): ${text}`);
    }
    const rows = (await byNumRes.json()) as SupabaseOrderRow[];
    order = rows[0] ?? null;
  }

  if (!order) return null;

  const itemsRes = await fetch(
    `${cfg.url}/rest/v1/order_items?order_id=eq.${encodeURIComponent(order.id)}&select=*`,
    { headers: getServiceHeaders(cfg.serviceRoleKey) },
  );
  const items = itemsRes.ok ? ((await itemsRes.json()) as SupabaseOrderItemRow[]) : [];
  return { order, items };
}

export async function fetchOrderByProviderTrackerId(
  env: CloudflareEnv,
  providerTrackerId: string,
  trackingCode?: string,
): Promise<SupabaseOrderRow | null> {
  const cfg = getSupabaseRestConfig(env);
  if (!cfg) return null;

  if (providerTrackerId) {
    const res = await fetch(
      `${cfg.url}/rest/v1/orders?tracking_provider_id=eq.${encodeURIComponent(providerTrackerId)}&select=*&limit=1`,
      { headers: getServiceHeaders(cfg.serviceRoleKey) },
    );
    if (res.ok) {
      const rows = (await res.json()) as SupabaseOrderRow[];
      if (rows[0]) return rows[0];
    }
  }

  if (trackingCode) {
    const clean = trackingCode.trim().replace(/\s+/g, '').toUpperCase();
    if (/^[A-Z0-9-]+$/.test(clean)) {
      const res = await fetch(
        `${cfg.url}/rest/v1/orders?tracking_number=ilike.${encodeURIComponent(clean)}&select=*&limit=1`,
        { headers: getServiceHeaders(cfg.serviceRoleKey) },
      );
      if (res.ok) {
        const rows = (await res.json()) as SupabaseOrderRow[];
        return rows[0] ?? null;
      }
    }
  }

  return null;
}

export async function patchOrderRow(
  env: CloudflareEnv,
  orderId: string,
  patch: Record<string, unknown>,
): Promise<{ row: SupabaseOrderRow | null; migrationRequired?: boolean }> {
  const cfg = getSupabaseRestConfig(env);
  if (!cfg) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server environment.');
  }

  const now = new Date().toISOString();
  const payload = { ...patch, updated_at: now };

  const res = await fetch(`${cfg.url}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: getServiceHeaders(cfg.serviceRoleKey, {
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    }),
    body: JSON.stringify(payload),
  });

  if (res.ok) {
    const rows = (await res.json()) as SupabaseOrderRow[];
    return { row: rows[0] ?? null };
  }

  const errText = await res.text();
  if (isMissingColumnError(res.status, errText)) {
    // Only strip extended carrier-tracking columns so tracking_number/order_status/notes still save safely
    const extendedKeys = [
      'tracking_carrier',
      'tracking_status',
      'tracking_status_detail',
      'tracking_events',
      'tracking_estimated_delivery',
      'tracking_last_synced_at',
      'tracking_source',
      'tracking_provider_id',
      'tracking_last_error',
    ];
    const fallbackPatch: Record<string, unknown> = { updated_at: now };
    for (const [k, v] of Object.entries(patch)) {
      if (!extendedKeys.includes(k)) {
        fallbackPatch[k] = v;
      }
    }
    const retryRes = await fetch(`${cfg.url}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: getServiceHeaders(cfg.serviceRoleKey, {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      }),
      body: JSON.stringify(fallbackPatch),
    });
    if (!retryRes.ok) {
      const retryText = await retryRes.text();
      throw new Error(`Failed to update order (${retryRes.status}): ${retryText}`);
    }
    const rows = (await retryRes.json()) as SupabaseOrderRow[];
    return { row: rows[0] ?? null, migrationRequired: true };
  }

  throw new Error(`Failed to update order (${res.status}): ${errText}`);
}

export async function fetchOrdersForVerifiedCustomer(
  env: CloudflareEnv,
  customer: VerifiedCustomerUser,
): Promise<Array<SupabaseOrderRow & { items: SupabaseOrderItemRow[] }>> {
  const cfg = getSupabaseRestConfig(env);
  if (!cfg) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server environment.');
  }

  const byUidRes = await fetch(
    `${cfg.url}/rest/v1/orders?user_id=eq.${encodeURIComponent(customer.id)}&select=*&order=created_at.desc`,
    { headers: getServiceHeaders(cfg.serviceRoleKey) },
  );
  if (!byUidRes.ok) {
    const text = await byUidRes.text();
    throw new Error(`Failed to load customer orders (${byUidRes.status}): ${text}`);
  }

  const seen = new Map<string, SupabaseOrderRow>();
  for (const row of (await byUidRes.json()) as SupabaseOrderRow[]) {
    seen.set(row.id, row);
  }

  // Only match by customer_email when Supabase confirms the customer's email is verified
  if (customer.emailVerified && customer.email) {
    const byEmailRes = await fetch(
      `${cfg.url}/rest/v1/orders?customer_email=eq.${encodeURIComponent(customer.email)}&select=*&order=created_at.desc`,
      { headers: getServiceHeaders(cfg.serviceRoleKey) },
    );
    if (byEmailRes.ok) {
      for (const row of (await byEmailRes.json()) as SupabaseOrderRow[]) {
        if (!seen.has(row.id)) seen.set(row.id, row);
      }
    }
  }

  const orders = Array.from(seen.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  if (orders.length === 0) return [];

  const inFilter = orders.map((o) => encodeURIComponent(o.id)).join(',');
  const itemsRes = await fetch(
    `${cfg.url}/rest/v1/order_items?order_id=in.(${inFilter})&select=*`,
    { headers: getServiceHeaders(cfg.serviceRoleKey) },
  );
  const items = itemsRes.ok ? ((await itemsRes.json()) as SupabaseOrderItemRow[]) : [];

  return orders.map((order) => ({
    ...order,
    items: items.filter((i) => i.order_id === order.id),
  }));
}
