import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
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
  DbOrderInventoryReservation,
  DbPaymentTransaction,
  DbProduct,
  DbProductImage,
  DbProductVariant,
  DbStoreSettings,
  LocalStoreState,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'zebra-store.json');

const DEFAULT_STORE_SETTINGS: DbStoreSettings = {
  id: 'default',
  store_name: 'Zebra Creation',
  currency: 'USD',
  country_only: 'US',
  flat_shipping_rate: 8.95,
  free_shipping_threshold: 100.0,
  default_tax_rate: 0.06,
  state_tax_rates: {},
  low_stock_threshold: 5,
  enforce_us_geo_restriction: false,
  support_email: 'support@zebracreation.us',
  updated_at: new Date().toISOString(),
};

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

/**
 * Creates a fresh ephemeral Supabase client strictly for user-scoped auth calls
 * (signUp / signInWithPassword) so the singleton service_role client's in-memory
 * session is never overwritten by an end-user JWT.
 */
export function createSupabaseAuthClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  // Never fall back to the service-role key for end-user authentication.
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function getStorageMode(): 'supabase' | 'local' {
  return isSupabaseConfigured() ? 'supabase' : 'local';
}

function assertNoDbError(context: string, error: PostgrestError | null): void {
  if (!error) return;
  const code = error.code ? ` [${error.code}]` : '';
  const missingTableHint =
    error.code === '42P01' || error.code === 'PGRST205'
      ? ' (table missing — apply pending Supabase migrations)'
      : error.code === 'PGRST202' || error.code === '42883'
        ? ' (RPC function missing — apply pending Supabase migrations)'
        : '';
  throw new Error(`Supabase query failed for ${context}${code}: ${error.message}${missingTableHint}`);
}

function normalizeProduct(p: DbProduct): DbProduct {
  return {
    ...p,
    regular_price: Number(p.regular_price),
    sale_price: p.sale_price !== null && p.sale_price !== undefined ? Number(p.sale_price) : null,
  };
}

function normalizeVariant(v: DbProductVariant): DbProductVariant {
  return {
    ...v,
    regular_price: Number(v.regular_price),
    sale_price: v.sale_price !== null && v.sale_price !== undefined ? Number(v.sale_price) : null,
  };
}

function normalizeInventory(inv: DbInventory): DbInventory {
  return {
    ...inv,
    quantity_available: Number(inv.quantity_available),
    quantity_reserved: Number(inv.quantity_reserved ?? 0),
    low_stock_threshold: Number(inv.low_stock_threshold),
  };
}

function normalizeOrder(o: DbOrder): DbOrder {
  return {
    ...o,
    subtotal: Number(o.subtotal),
    discount_total: Number(o.discount_total),
    shipping_amount: Number(o.shipping_amount),
    tax_amount: Number(o.tax_amount),
    total_amount: Number(o.total_amount),
  };
}

function normalizeOrderItem(i: DbOrderItem): DbOrderItem {
  return {
    ...i,
    quantity: Number(i.quantity),
    unit_price: Number(i.unit_price),
    discount_amount: Number(i.discount_amount),
    line_total: Number(i.line_total),
  };
}

function normalizeSettings(s: DbStoreSettings): DbStoreSettings {
  return {
    ...s,
    flat_shipping_rate: Number(s.flat_shipping_rate),
    free_shipping_threshold: Number(s.free_shipping_threshold),
    default_tax_rate: Number(s.default_tax_rate),
    low_stock_threshold: Number(s.low_stock_threshold),
    state_tax_rates:
      s.state_tax_rates && typeof s.state_tax_rates === 'object' ? s.state_tax_rates : {},
  };
}

// Mutex queue to prevent race conditions and overselling in local fallback mode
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
      inventory: (parsed.inventory ?? createInitialSeedState().inventory).map((inv) => ({
        ...inv,
        quantity_reserved: Number((inv as DbInventory).quantity_reserved ?? 0),
      })),
      order_inventory_reservations: (parsed.order_inventory_reservations ?? []) as DbOrderInventoryReservation[],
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

function expireLocalReservationsInState(state: LocalStoreState, nowMs = Date.now()): number {
  let expired = 0;
  const now = new Date(nowMs).toISOString();
  for (const reservation of state.order_inventory_reservations) {
    if (reservation.status !== 'active' || new Date(reservation.expires_at).getTime() > nowMs) continue;
    const inventory = state.inventory.find((item) => item.variant_id === reservation.variant_id);
    if (inventory) {
      inventory.quantity_reserved = Math.max(0, Number(inventory.quantity_reserved ?? 0) - reservation.quantity);
      inventory.updated_at = now;
    }
    reservation.status = 'expired';
    reservation.updated_at = now;
    expired += 1;
  }
  if (expired > 0) {
    const expiredOrderIds = new Set(
      state.order_inventory_reservations
        .filter((reservation) => reservation.status === 'expired' && reservation.expires_at <= now)
        .map((reservation) => reservation.order_id),
    );
    for (const order of state.orders) {
      if (expiredOrderIds.has(order.id) && order.payment_status === 'pending' && order.order_status === 'Pending') {
        order.payment_status = 'failed';
        order.order_status = 'Cancelled';
        order.updated_at = now;
      }
    }
  }
  return expired;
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
      newsletterRes,
      contactRes,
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
      sb.from('newsletter_subscribers').select('*').order('created_at', { ascending: false }),
      sb.from('contact_messages').select('*').order('created_at', { ascending: false }),
    ]);

    // Strict error checking — never silently fall back to empty arrays or seed data on DB failures
    assertNoDbError('categories', categoriesRes.error);
    assertNoDbError('products', productsRes.error);
    assertNoDbError('product_images', imagesRes.error);
    assertNoDbError('product_variants', variantsRes.error);
    assertNoDbError('inventory', inventoryRes.error);
    assertNoDbError('discount_rules', discountsRes.error);
    assertNoDbError('customers', customersRes.error);
    assertNoDbError('orders', ordersRes.error);
    assertNoDbError('order_items', orderItemsRes.error);
    assertNoDbError('payment_transactions', paymentTxRes.error);
    assertNoDbError('store_settings', settingsRes.error);
    assertNoDbError('admins', adminsRes.error);
    assertNoDbError('newsletter_subscribers', newsletterRes.error);
    assertNoDbError('contact_messages', contactRes.error);

    return {
      admins: (adminsRes.data ?? []) as DbAdmin[],
      categories: ((categoriesRes.data ?? []) as DbCategory[]).map((c) => ({
        ...c,
        sort_order: Number(c.sort_order ?? 0),
      })),
      products: ((productsRes.data ?? []) as DbProduct[]).map(normalizeProduct),
      product_images: ((imagesRes.data ?? []) as DbProductImage[]).map((img) => ({
        ...img,
        sort_order: Number(img.sort_order ?? 0),
      })),
      product_variants: ((variantsRes.data ?? []) as DbProductVariant[]).map(normalizeVariant),
      inventory: ((inventoryRes.data ?? []) as DbInventory[]).map(normalizeInventory),
      discount_rules: ((discountsRes.data ?? []) as DbDiscountRule[]).map((d) => ({
        ...d,
        value: Number(d.value),
      })),
      customers: (customersRes.data ?? []) as DbCustomer[],
      orders: ((ordersRes.data ?? []) as DbOrder[]).map(normalizeOrder),
      order_items: ((orderItemsRes.data ?? []) as DbOrderItem[]).map(normalizeOrderItem),
      payment_transactions: ((paymentTxRes.data ?? []) as DbPaymentTransaction[]).map((tx) => ({
        ...tx,
        amount: Number(tx.amount),
      })),
      store_settings: settingsRes.data
        ? normalizeSettings(settingsRes.data as DbStoreSettings)
        : { ...DEFAULT_STORE_SETTINGS },
      newsletter_subscribers: (newsletterRes.data ?? []) as DbNewsletterSubscriber[],
      contact_messages: (contactRes.data ?? []) as DbContactMessage[],
      // Reservation records are managed by atomic RPCs; stock availability is read from inventory.quantity_reserved.
      order_inventory_reservations: [],
    };
  }
  return ensureLocalState();
}

export async function saveAdminRecord(admin: DbAdmin): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('admins').upsert(admin, { onConflict: 'email' });
    assertNoDbError('admins (upsert)', error);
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
    assertNoDbError('categories (upsert)', error);
    return { ...(data as DbCategory), sort_order: Number((data as DbCategory).sort_order ?? 0) };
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
    assertNoDbError('categories (delete)', error);
    return true;
  }
  return withStoreLock((state) => {
    const before = state.categories.length;
    state.categories = state.categories.filter((c) => c.id !== id);
    return state.categories.length < before;
  });
}

/**
 * Atomically saves a product together with its gallery images, variants, and inventory
 * using the transactional PostgreSQL `upsert_product_bundle` RPC.
 */
export async function upsertProductBundle(payload: {
  product: DbProduct;
  images: DbProductImage[];
  variants: DbProductVariant[];
  inventory: DbInventory[];
}): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.rpc('upsert_product_bundle', {
      p_product: payload.product,
      p_images: payload.images,
      p_variants: payload.variants,
      p_inventory: payload.inventory,
    });
    assertNoDbError('rpc:upsert_product_bundle', error);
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

    const keepIds = new Set(payload.variants.map((v) => v.id));
    const referencedVariantIds = new Set(
      state.order_items.map((oi) => oi.variant_id).filter((id): id is string => Boolean(id)),
    );
    const removedToDeactivate = state.product_variants.filter(
      (v) => v.product_id === payload.product.id && !keepIds.has(v.id) && referencedVariantIds.has(v.id),
    );
    const oldRemovedUnreferencedIds = new Set(
      state.product_variants
        .filter((v) => v.product_id === payload.product.id && !keepIds.has(v.id) && !referencedVariantIds.has(v.id))
        .map((v) => v.id),
    );

    const deactivated = removedToDeactivate.map((v) => ({ ...v, is_active: false }));
    state.product_variants = [
      ...state.product_variants.filter((v) => v.product_id !== payload.product.id),
      ...deactivated,
      ...payload.variants,
    ];

    const newInvByVariant = new Map(payload.inventory.map((inv) => [inv.variant_id, inv]));
    state.inventory = [
      ...state.inventory.filter(
        (inv) => !oldRemovedUnreferencedIds.has(inv.variant_id) && !newInvByVariant.has(inv.variant_id),
      ),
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
    assertNoDbError('products (update status)', error);
    return data ? normalizeProduct(data as DbProduct) : null;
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
    assertNoDbError('products (delete)', error);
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
  const safeQty = Math.max(0, Math.floor(quantityAvailable));
  const safeThreshold = typeof lowStockThreshold === 'number' && lowStockThreshold >= 0
    ? Math.floor(lowStockThreshold)
    : null;
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.rpc('set_variant_inventory', {
      p_variant_id: variantId,
      p_quantity_available: safeQty,
      p_low_stock_threshold: safeThreshold,
    });
    assertNoDbError('rpc:set_variant_inventory', error);
    const payload = (data ?? {}) as {
      status?: string;
      message?: string;
      inventory?: DbInventory;
    };
    if (payload.status === 'not_found') return null;
    if (payload.status === 'reserved_conflict') {
      throw new Error(payload.message || 'Physical stock cannot be reduced below units reserved by active checkouts.');
    }
    if (payload.status !== 'updated' || !payload.inventory) {
      throw new Error('Inventory update returned an unexpected result.');
    }
    return normalizeInventory(payload.inventory);
  }
  return withStoreLock((state) => {
    const inv = state.inventory.find((i) => i.variant_id === variantId);
    if (!inv) return null;
    if (safeQty < Number(inv.quantity_reserved ?? 0)) {
      throw new Error(
        `At least ${inv.quantity_reserved} units are reserved by active checkouts. Increase on-hand stock or wait for the reservation to release.`,
      );
    }
    inv.quantity_available = safeQty;
    if (safeThreshold !== null) inv.low_stock_threshold = safeThreshold;
    inv.updated_at = new Date().toISOString();
    return inv;
  });
}

export async function upsertDiscountRule(rule: DbDiscountRule): Promise<DbDiscountRule> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.from('discount_rules').upsert(rule).select().single();
    assertNoDbError('discount_rules (upsert)', error);
    return { ...(data as DbDiscountRule), value: Number((data as DbDiscountRule).value) };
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
    assertNoDbError('discount_rules (delete)', error);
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
    assertNoDbError('store_settings (upsert)', error);
    return normalizeSettings(data as DbStoreSettings);
  }
  return withStoreLock((state) => {
    state.store_settings = settings;
    return settings;
  });
}

/**
 * Atomically upserts the customer record, inserts the order, and inserts all order items
 * via the transactional PostgreSQL `create_order_with_items` RPC.
 */
export async function createOrderRecord(payload: {
  customer: DbCustomer;
  order: DbOrder;
  items: DbOrderItem[];
}): Promise<DbOrder> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.rpc('create_order_with_items', {
      p_customer: payload.customer,
      p_order: payload.order,
      p_items: payload.items,
    });
    assertNoDbError('rpc:create_order_with_items', error);
    if (!data) {
      throw new Error('Order creation RPC returned no order record.');
    }
    return normalizeOrder(data as DbOrder);
  }

  return withStoreLock((state) => {
    const existingCustomer = state.customers.find(
      (c) => c.email.toLowerCase() === payload.customer.email.toLowerCase(),
    );
    let canonicalCustomerId = payload.customer.id;
    if (existingCustomer) {
      canonicalCustomerId = existingCustomer.id;
      existingCustomer.user_id = payload.customer.user_id ?? existingCustomer.user_id;
      existingCustomer.full_name = payload.customer.full_name;
      existingCustomer.phone = payload.customer.phone || existingCustomer.phone;
      existingCustomer.updated_at = payload.customer.updated_at;
    } else {
      state.customers.push(payload.customer);
    }
    const orderToSave: DbOrder = {
      ...payload.order,
      customer_id: canonicalCustomerId,
    };
    state.orders.unshift(orderToSave);
    state.order_items.push(...payload.items);
    return orderToSave;
  });
}

export type ReserveOrderInventoryStatus =
  | 'reserved'
  | 'already_reserved'
  | 'already_processed'
  | 'not_found'
  | 'not_reservable'
  | 'insufficient_stock'
  | 'invalid_order_items';

export interface ReserveOrderInventoryResult {
  status: ReserveOrderInventoryStatus;
  expiresAt?: string;
  message?: string;
}

export async function reserveOrderInventory(
  orderId: string,
  ttlMinutes = 120,
): Promise<ReserveOrderInventoryResult> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.rpc('reserve_order_inventory', {
      p_order_id: orderId,
      p_ttl_minutes: ttlMinutes,
    });
    assertNoDbError('rpc:reserve_order_inventory', error);
    const payload = (data ?? {}) as { status?: ReserveOrderInventoryStatus; expires_at?: string; message?: string };
    return {
      status: payload.status ?? 'not_found',
      expiresAt: payload.expires_at,
      message: payload.message,
    };
  }

  return withStoreLock((state) => {
    const nowMs = Date.now();
    expireLocalReservationsInState(state, nowMs);
    const order = state.orders.find((item) => item.id === orderId);
    if (!order) return { status: 'not_found' as const };
    if (order.payment_status !== 'pending' || order.order_status !== 'Pending') {
      return { status: 'not_reservable' as const };
    }
    const existing = state.order_inventory_reservations.filter(
      (reservation) => reservation.order_id === orderId && reservation.status === 'active',
    );
    if (existing.length > 0) {
      return { status: 'already_reserved' as const, expiresAt: existing[0].expires_at };
    }
    const quantities = new Map<string, { quantity: number; sku: string }>();
    for (const item of state.order_items.filter((line) => line.order_id === orderId)) {
      if (!item.variant_id) continue;
      const current = quantities.get(item.variant_id);
      quantities.set(item.variant_id, {
        quantity: (current?.quantity ?? 0) + item.quantity,
        sku: current?.sku ?? item.sku,
      });
    }
    if (quantities.size === 0) return { status: 'invalid_order_items' as const };
    for (const [variantId, request] of [...quantities.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const inventory = state.inventory.find((item) => item.variant_id === variantId);
      const available = inventory
        ? inventory.quantity_available - Number(inventory.quantity_reserved ?? 0)
        : 0;
      if (!inventory || available < request.quantity) {
        return { status: 'insufficient_stock' as const, message: `Insufficient available stock for ${request.sku}.` };
      }
    }
    const expiresAt = new Date(nowMs + Math.min(240, Math.max(5, ttlMinutes)) * 60_000).toISOString();
    for (const [variantId, request] of quantities) {
      const inventory = state.inventory.find((item) => item.variant_id === variantId)!;
      inventory.quantity_reserved = Number(inventory.quantity_reserved ?? 0) + request.quantity;
      inventory.updated_at = new Date(nowMs).toISOString();
      state.order_inventory_reservations.push({
        order_id: orderId,
        variant_id: variantId,
        quantity: request.quantity,
        status: 'active',
        expires_at: expiresAt,
        created_at: new Date(nowMs).toISOString(),
        updated_at: new Date(nowMs).toISOString(),
      });
    }
    return { status: 'reserved' as const, expiresAt };
  });
}

export async function releaseOrderInventory(
  orderId: string,
  status: 'released' | 'expired' = 'released',
): Promise<number> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.rpc('release_order_inventory', {
      p_order_id: orderId,
      p_status: status,
    });
    assertNoDbError('rpc:release_order_inventory', error);
    return Number(data ?? 0);
  }
  return withStoreLock((state) => {
    const now = new Date().toISOString();
    let released = 0;
    for (const reservation of state.order_inventory_reservations) {
      if (reservation.order_id !== orderId || reservation.status !== 'active') continue;
      const inventory = state.inventory.find((item) => item.variant_id === reservation.variant_id);
      if (inventory) {
        inventory.quantity_reserved = Math.max(0, Number(inventory.quantity_reserved ?? 0) - reservation.quantity);
        inventory.updated_at = now;
      }
      reservation.status = status;
      reservation.updated_at = now;
      released += 1;
    }
    return released;
  });
}

export async function expireOrderInventoryReservations(): Promise<number> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.rpc('expire_order_inventory_reservations');
    assertNoDbError('rpc:expire_order_inventory_reservations', error);
    return Number(data ?? 0);
  }
  return withStoreLock((state) => expireLocalReservationsInState(state));
}

export type FinalizeOrderStatus =
  | 'paid'
  | 'already_processed'
  | 'not_found'
  | 'provider_mismatch'
  | 'reference_mismatch'
  | 'currency_mismatch'
  | 'amount_mismatch'
  | 'insufficient_stock'
  | 'reservation_expired';

export interface FinalizeOrderResult {
  status: FinalizeOrderStatus;
  alreadyProcessed: boolean;
  order: DbOrder | null;
  insufficientStock?: string;
  errorReason?: string;
  reconciliationRecorded?: boolean;
}

/**
 * Atomically locks the order, verifies provider/reference/currency/amount/idempotency,
 * locks and checks every variant's inventory in deterministic order, deducts stock,
 * inserts the payment transaction, and marks the order paid in ONE PostgreSQL transaction.
 */
export async function finalizePaidOrder(params: {
  orderId: string;
  provider: 'paypal' | 'stripe' | 'payoneer';
  providerOrderId: string | null;
  providerTransactionId: string | null;
  idempotencyKey: string;
  eventType: string;
  amount: number;
  currency?: string;
  rawPayload: Record<string, unknown>;
}): Promise<FinalizeOrderResult> {
  const currency = (params.currency ?? 'USD').toUpperCase();

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.rpc('finalize_paid_order', {
      p_order_id: params.orderId,
      p_provider: params.provider,
      p_provider_order_id: params.providerOrderId,
      p_provider_transaction_id: params.providerTransactionId,
      p_idempotency_key: params.idempotencyKey,
      p_event_type: params.eventType,
      p_amount: params.amount,
      p_currency: currency,
      p_raw_payload: params.rawPayload,
    });
    assertNoDbError('rpc:finalize_paid_order', error);

    const payload = (data ?? {}) as {
      status?: FinalizeOrderStatus;
      message?: string;
      order?: DbOrder;
    };
    const status = payload.status ?? 'not_found';
    const order = payload.order ? normalizeOrder(payload.order) : null;

    if (status === 'insufficient_stock' || status === 'reservation_expired') {
      const reason = payload.message ||
        (status === 'insufficient_stock'
          ? 'Provider confirmed payment but inventory is insufficient.'
          : 'Provider confirmed payment after the inventory reservation expired.');
      const { data: reviewData, error: reviewError } = await sb.rpc('record_payment_reconciliation_case', {
        p_order_id: params.orderId,
        p_provider: params.provider,
        p_provider_order_id: params.providerOrderId,
        p_provider_transaction_id: params.providerTransactionId,
        p_idempotency_key: `reconcile:${params.idempotencyKey}`,
        p_event_type: params.eventType,
        p_amount: params.amount,
        p_currency: currency,
        p_reason: reason,
        p_raw_payload: params.rawPayload,
      });
      assertNoDbError('rpc:record_payment_reconciliation_case', reviewError);
      const review = (reviewData ?? {}) as { status?: string };
      if (review.status !== 'recorded' && review.status !== 'already_recorded') {
        throw new Error('Payment requires review, but its reconciliation record could not be confirmed.');
      }
      return {
        status,
        alreadyProcessed: false,
        order,
        reconciliationRecorded: true,
        ...(status === 'insufficient_stock'
          ? { insufficientStock: reason }
          : { errorReason: reason }),
      };
    }
    if (
      status === 'provider_mismatch' ||
      status === 'reference_mismatch' ||
      status === 'currency_mismatch' ||
      status === 'amount_mismatch'
    ) {
      return {
        status,
        alreadyProcessed: false,
        order,
        errorReason: payload.message || 'Payment verification mismatch.',
      };
    }
    return {
      status,
      alreadyProcessed: status === 'already_processed',
      order,
    };
  }

  const now = new Date().toISOString();
  return withStoreLock((state): FinalizeOrderResult => {
    expireLocalReservationsInState(state);
    const order = state.orders.find((o) => o.id === params.orderId);
    if (!order) return { status: 'not_found', alreadyProcessed: false, order: null };

    const normalizedProvider = params.provider.trim().toLowerCase();
    const normalizedTxId = params.providerTransactionId?.trim() || null;
    const duplicate = state.payment_transactions.find(
      (tx) =>
        tx.idempotency_key === params.idempotencyKey ||
        (Boolean(normalizedTxId) &&
          tx.provider.trim().toLowerCase() === normalizedProvider &&
          tx.provider_transaction_id === normalizedTxId),
    );
    if (duplicate || order.payment_status === 'paid') {
      return { status: 'already_processed', alreadyProcessed: true, order };
    }

    if (params.provider.toLowerCase() !== order.payment_method.toLowerCase()) {
      return {
        status: 'provider_mismatch',
        alreadyProcessed: false,
        order,
        errorReason: `Expected payment provider ${order.payment_method}, received ${params.provider}`,
      };
    }

    if (
      order.payment_reference_id &&
      (!params.providerOrderId || params.providerOrderId !== order.payment_reference_id)
    ) {
      return {
        status: 'reference_mismatch',
        alreadyProcessed: false,
        order,
        errorReason: 'Payment reference does not match stored order reference.',
      };
    }

    if (currency !== 'USD' || order.currency !== 'USD') {
      return {
        status: 'currency_mismatch',
        alreadyProcessed: false,
        order,
        errorReason: `Expected USD currency, received ${currency}`,
      };
    }

    if (
      !Number.isFinite(params.amount) ||
      params.amount <= 0 ||
      Math.round(params.amount * 100) !== Math.round(order.total_amount * 100)
    ) {
      return {
        status: 'amount_mismatch',
        alreadyProcessed: false,
        order,
        errorReason: `Expected amount ${order.total_amount.toFixed(2)} USD, received ${Number(params.amount || 0).toFixed(2)} USD`,
      };
    }

    // Aggregate requested quantities per variant_id in deterministic sorted order
    const qtyMap = new Map<string, { qty: number; label: string }>();
    for (const item of state.order_items.filter((i) => i.order_id === params.orderId)) {
      if (!item.variant_id) continue;
      const existing = qtyMap.get(item.variant_id);
      if (existing) {
        existing.qty += item.quantity;
      } else {
        qtyMap.set(item.variant_id, { qty: item.quantity, label: item.sku });
      }
    }

    const sortedEntries = Array.from(qtyMap.entries()).sort(([a], [b]) => a.localeCompare(b));
    const activeReservations = state.order_inventory_reservations.filter(
      (reservation) => reservation.order_id === params.orderId && reservation.status === 'active',
    );
    if (activeReservations.length !== sortedEntries.length) {
      return {
        status: 'reservation_expired',
        alreadyProcessed: false,
        order,
        errorReason: 'The checkout inventory reservation expired. This payment requires manual review before another payment attempt.',
      };
    }
    for (const [variantId, req] of sortedEntries) {
      const reservation = activeReservations.find((item) => item.variant_id === variantId);
      if (!reservation || reservation.quantity !== req.qty || new Date(reservation.expires_at).getTime() <= Date.now()) {
        return {
          status: 'reservation_expired',
          alreadyProcessed: false,
          order,
          errorReason: 'The checkout inventory reservation expired. This payment requires manual review before another payment attempt.',
        };
      }
      const inv = state.inventory.find((i) => i.variant_id === variantId);
      if (!inv || inv.quantity_available < req.qty || Number(inv.quantity_reserved ?? 0) < req.qty) {
        return {
          status: 'insufficient_stock',
          alreadyProcessed: false,
          order,
          insufficientStock: `Insufficient inventory for ${req.label}`,
        };
      }
    }

    for (const [variantId, req] of sortedEntries) {
      const inv = state.inventory.find((i) => i.variant_id === variantId)!;
      inv.quantity_available -= req.qty;
      inv.quantity_reserved = Math.max(0, Number(inv.quantity_reserved ?? 0) - req.qty);
      inv.updated_at = now;
      const reservation = state.order_inventory_reservations.find(
        (item) => item.order_id === params.orderId && item.variant_id === variantId && item.status === 'active',
      );
      if (reservation) {
        reservation.status = 'consumed';
        reservation.updated_at = now;
      }
    }

    state.payment_transactions.unshift({
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      order_id: order.id,
      provider: params.provider,
      provider_order_id: params.providerOrderId,
      provider_transaction_id: params.providerTransactionId,
      idempotency_key: params.idempotencyKey,
      event_type: params.eventType,
      amount: Math.round(params.amount * 100) / 100,
      currency: 'USD',
      status: 'paid',
      raw_payload: params.rawPayload,
      created_at: now,
    });

    order.payment_status = 'paid';
    order.order_status = 'Paid';
    order.payment_reference_id =
      params.providerTransactionId ?? params.providerOrderId ?? order.payment_reference_id;
    order.updated_at = now;

    return { status: 'paid', alreadyProcessed: false, order };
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
    assertNoDbError('orders (update)', error);
    return data ? normalizeOrder(data as DbOrder) : null;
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
    assertNoDbError('newsletter_subscribers (upsert)', error);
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
    assertNoDbError('contact_messages (insert)', error);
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
    const { data: orders, error: ordersErr } = await sb
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    assertNoDbError('orders (customer lookup)', ordersErr);

    const safeOrders = (orders ?? []) as DbOrder[];
    if (safeOrders.length === 0) return [];

    const orderIds = safeOrders.map((o) => o.id);
    const { data: items, error: itemsErr } = await sb
      .from('order_items')
      .select('*')
      .in('order_id', orderIds);
    assertNoDbError('order_items (customer lookup)', itemsErr);

    const normalizedItems = ((items ?? []) as DbOrderItem[]).map(normalizeOrderItem);
    return safeOrders.map((o) => ({
      ...normalizeOrder(o),
      items: normalizedItems.filter((i) => i.order_id === o.id),
    }));
  }
  const state = await ensureLocalState();
  return state.orders
    .filter((o) => o.user_id === userId)
    .map((o) => ({
      ...normalizeOrder(o),
      items: state.order_items.filter((i) => i.order_id === o.id).map(normalizeOrderItem),
    }));
}

export async function findOrderWithItemsByNumber(
  orderNumber: string,
): Promise<{ order: DbOrder; items: DbOrderItem[]; supportEmail: string } | null> {
  const normalized = orderNumber.trim().toUpperCase();
  if (!normalized) return null;

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const [orderRes, settingsRes] = await Promise.all([
      sb.from('orders').select('*').ilike('order_number', normalized).maybeSingle(),
      sb.from('store_settings').select('support_email').eq('id', 'default').maybeSingle(),
    ]);
    assertNoDbError('orders (lookup by number)', orderRes.error);
    assertNoDbError('store_settings (support email)', settingsRes.error);
    if (!orderRes.data) return null;
    const order = normalizeOrder(orderRes.data as DbOrder);

    const itemsRes = await sb.from('order_items').select('*').eq('order_id', order.id);
    assertNoDbError('order_items (lookup by order)', itemsRes.error);
    const items = ((itemsRes.data ?? []) as DbOrderItem[]).map(normalizeOrderItem);
    const supportEmail =
      (settingsRes.data as { support_email?: string } | null)?.support_email ||
      DEFAULT_STORE_SETTINGS.support_email;
    return { order, items, supportEmail };
  }

  const state = await ensureLocalState();
  const order = state.orders.find((o) => o.order_number.toUpperCase() === normalized);
  if (!order) return null;
  const items = state.order_items.filter((i) => i.order_id === order.id).map(normalizeOrderItem);
  return {
    order: normalizeOrder(order),
    items,
    supportEmail: state.store_settings.support_email || DEFAULT_STORE_SETTINGS.support_email,
  };
}

