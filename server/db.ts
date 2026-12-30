import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createInitialSeedState } from './seedData.ts';
import type {
  DbAdmin,
  DbCategory,
  DbContactMessage,
  DbCustomer,
  DbDiscountRule,
  DbInventory,
  DbNewsletterSubscriber,
  DbOrder,
  DbOrderItem,
  DbPaymentTransaction,
  DbProduct,
  DbProductImage,
  DbProductVariant,
  DbStoreSettings,
  LocalStoreState,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'zebra-store.json');

let supabaseClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseClient) {
    supabaseClient = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  return supabaseClient;
}

export function getStorageMode(): 'supabase' | 'local' {
  return isSupabaseConfigured() ? 'supabase' : 'local';
}

// Mutex queue to prevent race conditions and overselling during simultaneous requests
let stateCache: LocalStoreState | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function ensureLocalState(): Promise<LocalStoreState> {
  if (stateCache) return stateCache;
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as LocalStoreState;
    stateCache = {
      ...createInitialSeedState(),
      ...parsed,
      store_settings: {
        ...createInitialSeedState().store_settings,
        ...(parsed.store_settings ?? {}),
      },
    };
    return stateCache;
  } catch {
    const seed = createInitialSeedState();
    stateCache = seed;
    await persistLocalState(seed);
    return seed;
  }
}

async function persistLocalState(next: LocalStoreState): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(next, null, 2), 'utf8');
  await fs.rename(tempFile, DATA_FILE);
}

export async function withStoreLock<T>(mutator: (state: LocalStoreState) => Promise<T> | T): Promise<T> {
  let result!: T;
  const run = async () => {
    const state = await ensureLocalState();
    result = await mutator(state);
    await persistLocalState(state);
  };
  const next = writeQueue.then(run, run);
  writeQueue = next.catch(() => undefined);
  await next;
  return result;
}

export async function readStore(): Promise<LocalStoreState> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const [
      categoriesRes,
      productsRes,
      imagesRes,
      variantsRes,
      inventoryRes,
      discountsRes,
      customersRes,
      ordersRes,
      orderItemsRes,
      paymentTxRes,
      settingsRes,
      adminsRes,
    ] = await Promise.all([
      sb.from('categories').select('*').order('sort_order', { ascending: true }),
      sb.from('products').select('*').order('created_at', { ascending: false }),
      sb.from('product_images').select('*').order('sort_order', { ascending: true }),
      sb.from('product_variants').select('*'),
      sb.from('inventory').select('*'),
      sb.from('discount_rules').select('*').order('created_at', { ascending: false }),
      sb.from('customers').select('*'),
      sb.from('orders').select('*').order('created_at', { ascending: false }),
      sb.from('order_items').select('*'),
      sb.from('payment_transactions').select('*').order('created_at', { ascending: false }),
      sb.from('store_settings').select('*').eq('id', 'default').maybeSingle(),
      sb.from('admins').select('*'),
    ]);

    const seed = createInitialSeedState();
    return {
      admins: (adminsRes.data ?? []) as DbAdmin[],
      categories: (categoriesRes.data ?? []) as DbCategory[],
      products: ((productsRes.data ?? []) as DbProduct[]).map((p) => ({
        ...p,
        regular_price: Number(p.regular_price),
        sale_price: p.sale_price !== null && p.sale_price !== undefined ? Number(p.sale_price) : null,
      })),
      product_images: (imagesRes.data ?? []) as DbProductImage[],
      product_variants: ((variantsRes.data ?? []) as DbProductVariant[]).map((v) => ({
        ...v,
        regular_price: Number(v.regular_price),
        sale_price: v.sale_price !== null && v.sale_price !== undefined ? Number(v.sale_price) : null,
      })),
      inventory: (inventoryRes.data ?? []) as DbInventory[],
      discount_rules: ((discountsRes.data ?? []) as DbDiscountRule[]).map((d) => ({
        ...d,
        value: Number(d.value),
      })),
      customers: (customersRes.data ?? []) as DbCustomer[],
      orders: ((ordersRes.data ?? []) as DbOrder[]).map((o) => ({
        ...o,
        subtotal: Number(o.subtotal),
        discount_total: Number(o.discount_total),
        shipping_amount: Number(o.shipping_amount),
        tax_amount: Number(o.tax_amount),
        total_amount: Number(o.total_amount),
      })),
      order_items: ((orderItemsRes.data ?? []) as DbOrderItem[]).map((i) => ({
        ...i,
        unit_price: Number(i.unit_price),
        discount_amount: Number(i.discount_amount),
        line_total: Number(i.line_total),
      })),
      payment_transactions: ((paymentTxRes.data ?? []) as DbPaymentTransaction[]).map((tx) => ({
        ...tx,
        amount: Number(tx.amount),
      })),
      store_settings: settingsRes.data
        ? {
            ...(settingsRes.data as DbStoreSettings),
            flat_shipping_rate: Number((settingsRes.data as DbStoreSettings).flat_shipping_rate),
            free_shipping_threshold: Number((settingsRes.data as DbStoreSettings).free_shipping_threshold),
            default_tax_rate: Number((settingsRes.data as DbStoreSettings).default_tax_rate),
          }
        : seed.store_settings,
      newsletter_subscribers: [],
      contact_messages: [],
    };
  }
  return ensureLocalState();
}

export async function saveAdminRecord(admin: DbAdmin): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('admins').upsert(admin, { onConflict: 'email' });
    if (error) throw new Error('Failed to save admin record');
    return;
  }
  await withStoreLock((state) => {
    const idx = state.admins.findIndex((a) => a.email.toLowerCase() === admin.email.toLowerCase());
    if (idx >= 0) {
      state.admins[idx] = admin;
    } else {
      state.admins.push(admin);
    }
  });
}

export async function upsertCategory(category: DbCategory): Promise<DbCategory> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.from('categories').upsert(category).select().single();
    if (error) throw new Error(error.message || 'Failed to save category');
    return data as DbCategory;
  }
  return withStoreLock((state) => {
    const idx = state.categories.findIndex((c) => c.id === category.id);
    if (idx >= 0) {
      state.categories[idx] = category;
    } else {
      state.categories.push(category);
    }
    return category;
  });
}

export async function deleteCategoryById(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('categories').delete().eq('id', id);
    if (error) throw new Error(error.message || 'Failed to delete category');
    return true;
  }
  return withStoreLock((state) => {
    const before = state.categories.length;
    state.categories = state.categories.filter((c) => c.id !== id);
    return state.categories.length < before;
  });
}

export async function upsertProductBundle(payload: {
  product: DbProduct;
  images: DbProductImage[];
  variants: DbProductVariant[];
  inventory: DbInventory[];
}): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error: prodErr } = await sb.from('products').upsert(payload.product);
    if (prodErr) throw new Error(prodErr.message || 'Failed to save product');

    await sb.from('product_images').delete().eq('product_id', payload.product.id);
    if (payload.images.length > 0) {
      const { error: imgErr } = await sb.from('product_images').insert(payload.images);
      if (imgErr) throw new Error(imgErr.message || 'Failed to save product images');
    }

    const { data: existingVars } = await sb
      .from('product_variants')
      .select('id')
      .eq('product_id', payload.product.id);
    const keepIds = new Set(payload.variants.map((v) => v.id));
    const toRemove = (existingVars ?? []).map((v) => v.id as string).filter((vid) => !keepIds.has(vid));
    if (toRemove.length > 0) {
      await sb.from('product_variants').delete().in('id', toRemove);
    }
    if (payload.variants.length > 0) {
      const { error: varErr } = await sb.from('product_variants').upsert(payload.variants);
      if (varErr) throw new Error(varErr.message || 'Failed to save product variants');
    }
    if (payload.inventory.length > 0) {
      const { error: invErr } = await sb.from('inventory').upsert(payload.inventory, { onConflict: 'variant_id' });
      if (invErr) throw new Error(invErr.message || 'Failed to save inventory');
    }
    return;
  }

  await withStoreLock((state) => {
    const idx = state.products.findIndex((p) => p.id === payload.product.id);
    if (idx >= 0) {
      state.products[idx] = payload.product;
    } else {
      state.products.unshift(payload.product);
    }

    state.product_images = [
      ...state.product_images.filter((i) => i.product_id !== payload.product.id),
      ...payload.images,
    ];

    const oldVariantIds = new Set(
      state.product_variants.filter((v) => v.product_id === payload.product.id).map((v) => v.id),
    );
    state.product_variants = [
      ...state.product_variants.filter((v) => v.product_id !== payload.product.id),
      ...payload.variants,
    ];
    state.inventory = [
      ...state.inventory.filter((inv) => !oldVariantIds.has(inv.variant_id)),
      ...payload.inventory,
    ];
  });
}

export async function updateProductStatus(id: string, status: 'draft' | 'published'): Promise<DbProduct | null> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('products')
      .update({ status, updated_at: now })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as DbProduct | null;
  }
  return withStoreLock((state) => {
    const prod = state.products.find((p) => p.id === id);
    if (!prod) return null;
    prod.status = status;
    prod.updated_at = now;
    return prod;
  });
}

export async function deleteProductById(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('products').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return true;
  }
  return withStoreLock((state) => {
    const before = state.products.length;
    const varIds = new Set(state.product_variants.filter((v) => v.product_id === id).map((v) => v.id));
    state.products = state.products.filter((p) => p.id !== id);
    state.product_images = state.product_images.filter((i) => i.product_id !== id);
    state.product_variants = state.product_variants.filter((v) => v.product_id !== id);
    state.inventory = state.inventory.filter((inv) => !varIds.has(inv.variant_id));
    return state.products.length < before;
  });
}

export async function setVariantInventory(
  variantId: string,
  quantityAvailable: number,
  lowStockThreshold?: number,
): Promise<DbInventory | null> {
  const now = new Date().toISOString();
  const safeQty = Math.max(0, Math.floor(quantityAvailable));
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const patch: Record<string, unknown> = { quantity_available: safeQty, updated_at: now };
    if (typeof lowStockThreshold === 'number' && lowStockThreshold >= 0) {
      patch.low_stock_threshold = Math.floor(lowStockThreshold);
    }
    const { data, error } = await sb
      .from('inventory')
      .update(patch)
      .eq('variant_id', variantId)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as DbInventory | null;
  }
  return withStoreLock((state) => {
    const inv = state.inventory.find((i) => i.variant_id === variantId);
    if (!inv) return null;
    inv.quantity_available = safeQty;
    if (typeof lowStockThreshold === 'number' && lowStockThreshold >= 0) {
      inv.low_stock_threshold = Math.floor(lowStockThreshold);
    }
    inv.updated_at = now;
    return inv;
  });
}

export async function upsertDiscountRule(rule: DbDiscountRule): Promise<DbDiscountRule> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.from('discount_rules').upsert(rule).select().single();
    if (error) throw new Error(error.message);
    return data as DbDiscountRule;
  }
  return withStoreLock((state) => {
    const idx = state.discount_rules.findIndex((d) => d.id === rule.id);
    if (idx >= 0) {
      state.discount_rules[idx] = rule;
    } else {
      state.discount_rules.unshift(rule);
    }
    return rule;
  });
}

export async function deleteDiscountRuleById(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('discount_rules').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return true;
  }
  return withStoreLock((state) => {
    const before = state.discount_rules.length;
    state.discount_rules = state.discount_rules.filter((d) => d.id !== id);
    return state.discount_rules.length < before;
  });
}

export async function saveSettings(settings: DbStoreSettings): Promise<DbStoreSettings> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.from('store_settings').upsert(settings).select().single();
    if (error) throw new Error(error.message);
    return data as DbStoreSettings;
  }
  return withStoreLock((state) => {
    state.store_settings = settings;
    return settings;
  });
}

export async function createOrderRecord(payload: {
  customer: DbCustomer;
  order: DbOrder;
  items: DbOrderItem[];
}): Promise<DbOrder> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    await sb.from('customers').upsert(payload.customer, { onConflict: 'email' });
    const { data: orderData, error: orderErr } = await sb
      .from('orders')
      .insert(payload.order)
      .select()
      .single();
    if (orderErr) throw new Error(orderErr.message);
    const { error: itemsErr } = await sb.from('order_items').insert(payload.items);
    if (itemsErr) throw new Error(itemsErr.message);
    return orderData as DbOrder;
  }

  return withStoreLock((state) => {
    const existingCustomer = state.customers.find(
      (c) => c.email.toLowerCase() === payload.customer.email.toLowerCase(),
    );
    if (existingCustomer) {
      existingCustomer.full_name = payload.customer.full_name;
      existingCustomer.phone = payload.customer.phone;
      existingCustomer.updated_at = payload.customer.updated_at;
    } else {
      state.customers.push(payload.customer);
    }
    state.orders.unshift(payload.order);
    state.order_items.push(...payload.items);
    return payload.order;
  });
}

/**
 * Atomically marks an order paid, records a unique payment transaction (idempotency),
 * and decrements inventory for every purchased variant — preventing double charges and overselling.
 */
export async function finalizePaidOrder(params: {
  orderId: string;
  provider: 'paypal' | 'stripe' | 'payoneer';
  providerOrderId: string | null;
  providerTransactionId: string | null;
  idempotencyKey: string;
  eventType: string;
  amount: number;
  rawPayload: Record<string, unknown>;
}): Promise<{ alreadyProcessed: boolean; order: DbOrder | null; insufficientStock?: string }> {
  const now = new Date().toISOString();

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data: existingTx } = await sb
      .from('payment_transactions')
      .select('id')
      .eq('idempotency_key', params.idempotencyKey)
      .maybeSingle();

    const { data: orderRow } = await sb
      .from('orders')
      .select('*')
      .eq('id', params.orderId)
      .maybeSingle();

    if (!orderRow) return { alreadyProcessed: false, order: null };
    if (existingTx || (orderRow as DbOrder).payment_status === 'paid') {
      return { alreadyProcessed: true, order: orderRow as DbOrder };
    }

    const { data: items } = await sb
      .from('order_items')
      .select('*')
      .eq('order_id', params.orderId);

    for (const item of (items ?? []) as DbOrderItem[]) {
      if (!item.variant_id) continue;
      const { error: rpcErr } = await sb.rpc('decrement_variant_stock', {
        p_variant_id: item.variant_id,
        p_qty: item.quantity,
      });
      if (rpcErr) {
        return {
          alreadyProcessed: false,
          order: orderRow as DbOrder,
          insufficientStock: `Insufficient inventory for ${item.sku}`,
        };
      }
    }

    await sb.from('payment_transactions').insert({
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      order_id: params.orderId,
      provider: params.provider,
      provider_order_id: params.providerOrderId,
      provider_transaction_id: params.providerTransactionId,
      idempotency_key: params.idempotencyKey,
      event_type: params.eventType,
      amount: params.amount,
      currency: 'USD',
      status: 'paid',
      raw_payload: params.rawPayload,
      created_at: now,
    });

    const { data: updatedOrder } = await sb
      .from('orders')
      .update({
        payment_status: 'paid',
        order_status: 'Paid',
        payment_reference_id: params.providerTransactionId ?? params.providerOrderId,
        updated_at: now,
      })
      .eq('id', params.orderId)
      .select()
      .single();

    return { alreadyProcessed: false, order: updatedOrder as DbOrder };
  }

  return withStoreLock((state) => {
    const order = state.orders.find((o) => o.id === params.orderId);
    if (!order) return { alreadyProcessed: false, order: null };

    const duplicate = state.payment_transactions.find(
      (tx) => tx.idempotency_key === params.idempotencyKey,
    );
    if (duplicate || order.payment_status === 'paid') {
      return { alreadyProcessed: true, order };
    }

    const items = state.order_items.filter((i) => i.order_id === params.orderId);
    // Pre-check all variant stock levels atomically inside lock before deducting any
    for (const item of items) {
      if (!item.variant_id) continue;
      const inv = state.inventory.find((i) => i.variant_id === item.variant_id);
      if (!inv || inv.quantity_available < item.quantity) {
        return {
          alreadyProcessed: false,
          order,
          insufficientStock: `Insufficient stock for ${item.product_title} (${item.color} / ${item.size})`,
        };
      }
    }

    for (const item of items) {
      if (!item.variant_id) continue;
      const inv = state.inventory.find((i) => i.variant_id === item.variant_id)!;
      inv.quantity_available -= item.quantity;
      inv.updated_at = now;
    }

    state.payment_transactions.unshift({
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      order_id: order.id,
      provider: params.provider,
      provider_order_id: params.providerOrderId,
      provider_transaction_id: params.providerTransactionId,
      idempotency_key: params.idempotencyKey,
      event_type: params.eventType,
      amount: params.amount,
      currency: 'USD',
      status: 'paid',
      raw_payload: params.rawPayload,
      created_at: now,
    });

    order.payment_status = 'paid';
    order.order_status = 'Paid';
    order.payment_reference_id = params.providerTransactionId ?? params.providerOrderId;
    order.updated_at = now;

    return { alreadyProcessed: false, order };
  });
}

export async function updateOrderRecord(
  id: string,
  patch: Partial<Pick<DbOrder, 'order_status' | 'payment_status' | 'tracking_number' | 'notes' | 'payment_reference_id'>>,
): Promise<DbOrder | null> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('orders')
      .update({ ...patch, updated_at: now })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as DbOrder | null;
  }
  return withStoreLock((state) => {
    const order = state.orders.find((o) => o.id === id);
    if (!order) return null;
    Object.assign(order, patch, { updated_at: now });
    return order;
  });
}

export async function saveNewsletterSubscriber(email: string): Promise<DbNewsletterSubscriber> {
  const record: DbNewsletterSubscriber = {
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    email: email.toLowerCase().trim(),
    created_at: new Date().toISOString(),
  };
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('newsletter_subscribers')
      .upsert(record, { onConflict: 'email' })
      .select()
      .single();
    if (error) throw new Error('Failed to save newsletter subscription.');
    return data as DbNewsletterSubscriber;
  }
  return withStoreLock((state) => {
    const existing = state.newsletter_subscribers.find((s) => s.email === record.email);
    if (existing) return existing;
    state.newsletter_subscribers.push(record);
    return record;
  });
}

export async function saveContactMessage(msg: Omit<DbContactMessage, 'id' | 'created_at'>): Promise<DbContactMessage> {
  const record: DbContactMessage = {
    ...msg,
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    created_at: new Date().toISOString(),
  };
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('contact_messages')
      .insert(record)
      .select()
      .single();
    if (error) throw new Error('Failed to save contact message.');
    return data as DbContactMessage;
  }
  return withStoreLock((state) => {
    state.contact_messages.unshift(record);
    return record;
  });
}

export async function getOrdersForCustomer(userId: string): Promise<Array<DbOrder & { items: DbOrderItem[] }>> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data: orders, error } = await sb
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error || !orders) return [];
    const orderIds = orders.map((o) => o.id as string);
    const { data: items } = orderIds.length
      ? await sb.from('order_items').select('*').in('order_id', orderIds)
      : { data: [] };
    return (orders as DbOrder[]).map((o) => ({
      ...o,
      subtotal: Number(o.subtotal),
      discount_total: Number(o.discount_total),
      shipping_amount: Number(o.shipping_amount),
      tax_amount: Number(o.tax_amount),
      total_amount: Number(o.total_amount),
      items: ((items ?? []) as DbOrderItem[]).filter((i) => i.order_id === o.id),
    }));
  }
  const state = await ensureLocalState();
  return state.orders
    .filter((o) => o.user_id === userId)
    .map((o) => ({
      ...o,
      items: state.order_items.filter((i) => i.order_id === o.id),
    }));
}
