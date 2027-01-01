import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import { createInitialSeedState } from './seedData.ts';
import type {
  DbAdmin,
  DbBtsMatrixItem,
  DbCategory,
  DbContactMessage,
  DbCustomer,
  DbCustomerAddress,
  DbDiscountRule,
  DbHomeContent,
  DbInventory,
  DbNewsletterSubscriber,
  DbOrder,
  DbOrderItem,
  DbPaymentTransaction,
  DbProduct,
  DbProductImage,
  DbProductReview,
  DbProductVariant,
  DbPromoCode,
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

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      (process.env.SUPABASE_ANON_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
  );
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
 * (signUp / signInWithPassword / signInWithOtp / verifyOtp / resetPasswordForEmail)
 * so the singleton service_role client's in-memory session is never overwritten.
 */
export function createSupabaseAuthClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_ANON_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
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
    const seed = createInitialSeedState();
    stateCache = {
      ...seed,
      ...parsed,
      categories: Array.isArray(parsed.categories) ? parsed.categories : seed.categories,
      products: Array.isArray(parsed.products) ? parsed.products : seed.products,
      product_images: Array.isArray(parsed.product_images) ? parsed.product_images : seed.product_images,
      product_variants: Array.isArray(parsed.product_variants) ? parsed.product_variants : seed.product_variants,
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : seed.inventory,
      store_settings: {
        ...seed.store_settings,
        ...(parsed.store_settings ?? {}),
        regional_calendars: Array.isArray(parsed.store_settings?.regional_calendars)
          ? parsed.store_settings.regional_calendars
          : seed.store_settings.regional_calendars,
        active_season_region: parsed.store_settings?.active_season_region ?? seed.store_settings.active_season_region,
      },
      product_reviews: Array.isArray(parsed.product_reviews) ? parsed.product_reviews : [],
      customer_addresses: Array.isArray(parsed.customer_addresses) ? parsed.customer_addresses : [],
      promo_codes: Array.isArray(parsed.promo_codes) ? parsed.promo_codes : [],
      bts_matrix: Array.isArray(parsed.bts_matrix) && parsed.bts_matrix.length > 0 ? parsed.bts_matrix : seed.bts_matrix,
      home_content: parsed.home_content ? { ...seed.home_content!, ...parsed.home_content } : seed.home_content,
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
      newsletterRes,
      contactRes,
      reviewsRes,
      promosRes,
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
      sb
        .from('product_reviews')
        .select('id, product_id, reviewer_name, educator_role, rating, fit_feedback, title, comment, photo_urls, verified_purchase, created_at')
        .order('created_at', { ascending: false })
        .limit(500),
      sb.from('promo_codes').select('*').order('created_at', { ascending: false }),
    ]);

    let finalReviewsRes = reviewsRes;
    if (
      reviewsRes.error &&
      (reviewsRes.error.code === '42703' || reviewsRes.error.code === 'PGRST204')
    ) {
      finalReviewsRes = (await sb
        .from('product_reviews')
        .select('id, product_id, reviewer_name, educator_role, rating, fit_feedback, title, comment, verified_purchase, created_at')
        .order('created_at', { ascending: false })
        .limit(500)) as typeof reviewsRes;
    }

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
    if (
      finalReviewsRes.error &&
      finalReviewsRes.error.code !== '42P01' &&
      finalReviewsRes.error.code !== 'PGRST205'
    ) {
      assertNoDbError('product_reviews', finalReviewsRes.error);
    }
    if (promosRes.error && promosRes.error.code !== '42P01' && promosRes.error.code !== 'PGRST205') {
      assertNoDbError('promo_codes', promosRes.error);
    }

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
      product_reviews: ((finalReviewsRes.error ? [] : finalReviewsRes.data ?? []) as DbProductReview[]).map((r) => ({
        ...r,
        rating: Number(r.rating),
        photo_urls: Array.isArray(r.photo_urls) ? r.photo_urls : [],
        verified_purchase: Boolean(r.verified_purchase),
      })),
      promo_codes: ((promosRes.error ? [] : promosRes.data ?? []) as DbPromoCode[]).map(normalizePromoCode),
    };
  }
  return ensureLocalState();
}

export async function hasActiveAdminWithPassword(): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('admins')
      .select('id, is_active, password_hash')
      .eq('is_active', true);
    assertNoDbError('admins (setup status)', error);
    return (data ?? []).some((a) => Boolean((a as { password_hash?: string | null }).password_hash));
  }
  const state = await ensureLocalState();
  return state.admins.some((a) => a.is_active && Boolean(a.password_hash));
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
    for (const p of state.products) {
      if (p.category_id === id) {
        p.category_id = '';
      }
    }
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

    const { error: flagErr } = await sb
      .from('products')
      .update({
        is_demo: Boolean(payload.product.is_demo),
        data_source: payload.product.data_source ?? 'admin',
      })
      .eq('id', payload.product.id);
    if (flagErr && flagErr.code !== '42703' && flagErr.code !== 'PGRST204') {
      assertNoDbError('products (source flags)', flagErr);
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
    const { data: existingRow, error: lookupErr } = await sb
      .from('products')
      .select('id, published_at')
      .eq('id', id)
      .maybeSingle();
    assertNoDbError('products (status lookup)', lookupErr);
    if (!existingRow) return null;

    const patch: Record<string, unknown> = { status, updated_at: now };
    if (status === 'published' && !(existingRow as { published_at?: string | null }).published_at) {
      patch.published_at = now;
    }

    const { data, error } = await sb
      .from('products')
      .update(patch)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const retry = await sb
        .from('products')
        .update({ status, updated_at: now })
        .eq('id', id)
        .select()
        .maybeSingle();
      assertNoDbError('products (update status retry)', retry.error);
      return retry.data ? normalizeProduct(retry.data as DbProduct) : null;
    }
    assertNoDbError('products (update status)', error);
    return data ? normalizeProduct(data as DbProduct) : null;
  }
  return withStoreLock((state) => {
    const prod = state.products.find((p) => p.id === id);
    if (!prod) return null;
    prod.status = status;
    if (status === 'published' && !prod.published_at) {
      prod.published_at = now;
    }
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
    assertNoDbError('inventory (update)', error);
    return data ? normalizeInventory(data as DbInventory) : null;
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

export type FinalizeOrderStatus =
  | 'paid'
  | 'already_processed'
  | 'not_found'
  | 'provider_mismatch'
  | 'reference_mismatch'
  | 'currency_mismatch'
  | 'amount_mismatch'
  | 'insufficient_stock';

export interface FinalizeOrderResult {
  status: FinalizeOrderStatus;
  alreadyProcessed: boolean;
  order: DbOrder | null;
  insufficientStock?: string;
  errorReason?: string;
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

    if (status === 'insufficient_stock') {
      return {
        status,
        alreadyProcessed: false,
        order,
        insufficientStock: payload.message || 'Insufficient inventory for one or more items.',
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
    if (duplicate && duplicate.order_id !== order.id) {
      return {
        status: 'reference_mismatch',
        alreadyProcessed: false,
        order,
        errorReason: 'Payment transaction is already associated with a different order.',
      };
    }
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

    for (const [variantId, req] of sortedEntries) {
      const inv = state.inventory.find((i) => i.variant_id === variantId);
      if (!inv || inv.quantity_available < req.qty) {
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
  patch: Partial<
    Pick<
      DbOrder,
      | 'order_status'
      | 'payment_status'
      | 'tracking_number'
      | 'tracking_carrier'
      | 'tracking_status'
      | 'tracking_status_detail'
      | 'tracking_events'
      | 'tracking_estimated_delivery'
      | 'tracking_last_synced_at'
      | 'tracking_source'
      | 'tracking_provider_id'
      | 'tracking_last_error'
      | 'notes'
      | 'payment_reference_id'
    >
  >,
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
    if (
      error &&
      /column .* does not exist|PGRST204|42703/i.test(`${error.code ?? ''} ${error.message ?? ''}`)
    ) {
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
        if (!extendedKeys.includes(k)) fallbackPatch[k] = v;
      }
      const retry = await sb
        .from('orders')
        .update(fallbackPatch)
        .eq('id', id)
        .select()
        .maybeSingle();
      assertNoDbError('orders (update fallback)', retry.error);
      return retry.data ? normalizeOrder(retry.data as DbOrder) : null;
    }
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

export async function findOrderById(id: string): Promise<DbOrder | null> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.from('orders').select('*').eq('id', id).maybeSingle();
    assertNoDbError('orders (lookup by id)', error);
    return data ? normalizeOrder(data as DbOrder) : null;
  }
  const state = await ensureLocalState();
  const order = state.orders.find((o) => o.id === id);
  return order ? normalizeOrder(order) : null;
}

export async function findOrderByProviderTrackerId(
  providerTrackerId: string,
  trackingCode?: string,
): Promise<DbOrder | null> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    if (providerTrackerId) {
      const { data, error } = await sb
        .from('orders')
        .select('*')
        .eq('tracking_provider_id', providerTrackerId)
        .limit(1)
        .maybeSingle();
      if (!error && data) return normalizeOrder(data as DbOrder);
    }
    if (trackingCode) {
      const clean = trackingCode.trim().replace(/\s+/g, '').toUpperCase();
      if (/^[A-Z0-9-]+$/.test(clean)) {
        const { data, error } = await sb
          .from('orders')
          .select('*')
          .ilike('tracking_number', clean)
          .limit(1)
          .maybeSingle();
        if (!error && data) return normalizeOrder(data as DbOrder);
      }
    }
    return null;
  }
  const state = await ensureLocalState();
  if (providerTrackerId) {
    const byId = state.orders.find((o) => o.tracking_provider_id === providerTrackerId);
    if (byId) return normalizeOrder(byId);
  }
  if (trackingCode) {
    const clean = trackingCode.trim().replace(/\s+/g, '').toUpperCase();
    const byNum = state.orders.find(
      (o) => Boolean(o.tracking_number) && o.tracking_number!.replace(/\s+/g, '').toUpperCase() === clean,
    );
    if (byNum) return normalizeOrder(byNum);
  }
  return null;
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

export async function deleteNewsletterSubscriberById(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('newsletter_subscribers').delete().eq('id', id);
    assertNoDbError('newsletter_subscribers (delete)', error);
    return true;
  }
  return withStoreLock((state) => {
    const before = state.newsletter_subscribers.length;
    state.newsletter_subscribers = state.newsletter_subscribers.filter((s) => s.id !== id);
    return state.newsletter_subscribers.length < before;
  });
}

export async function updateCustomerProfileName(
  userId: string,
  email: string,
  fullName?: string,
  phone?: string,
  preferredPaymentMethod?: 'paypal' | 'stripe' | 'payoneer',
): Promise<void> {
  const cleanEmail = email.toLowerCase().trim();
  const cleanName = typeof fullName === 'string' ? fullName.trim() : undefined;
  const cleanPhone = typeof phone === 'string' ? phone.trim() : undefined;
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const metadataPatch: Record<string, unknown> = {};
    if (cleanName) metadataPatch.full_name = cleanName;
    if (cleanPhone !== undefined) metadataPatch.phone = cleanPhone;
    if (preferredPaymentMethod) metadataPatch.preferred_payment_method = preferredPaymentMethod;
    if (Object.keys(metadataPatch).length > 0) {
      const { data: existingAuth } = await sb.auth.admin.getUserById(userId);
      const currentMeta =
        existingAuth?.user?.user_metadata && typeof existingAuth.user.user_metadata === 'object'
          ? existingAuth.user.user_metadata
          : {};
      await sb.auth.admin.updateUserById(userId, {
        user_metadata: { ...currentMeta, ...metadataPatch },
      });
    }
    const customerPatch: Record<string, unknown> = { updated_at: now };
    if (cleanName) customerPatch.full_name = cleanName;
    if (cleanPhone !== undefined) customerPatch.phone = cleanPhone;
    if (cleanName || cleanPhone !== undefined) {
      const { error } = await sb
        .from('customers')
        .update(customerPatch)
        .eq('email', cleanEmail);
      assertNoDbError('customers (update profile)', error);
    }
    return;
  }
  await withStoreLock((state) => {
    const cust = state.customers.find(
      (c) => c.user_id === userId || c.email.toLowerCase() === cleanEmail,
    );
    if (cust) {
      if (cleanName) cust.full_name = cleanName;
      if (cleanPhone !== undefined) cust.phone = cleanPhone;
      cust.updated_at = now;
    }
  });
}

export async function getOrdersForCustomer(
  userId: string,
  verifiedEmail?: string | null,
): Promise<Array<DbOrder & { items: DbOrderItem[] }>> {
  const cleanEmail = verifiedEmail?.trim().toLowerCase() || null;
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const byUidRes = await sb
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    assertNoDbError('orders (customer lookup)', byUidRes.error);

    const seen = new Map<string, DbOrder>();
    for (const row of (byUidRes.data ?? []) as DbOrder[]) {
      seen.set(row.id, row);
    }

    if (cleanEmail) {
      const byEmailRes = await sb
        .from('orders')
        .select('*')
        .eq('customer_email', cleanEmail)
        .order('created_at', { ascending: false });
      assertNoDbError('orders (customer email lookup)', byEmailRes.error);
      for (const row of (byEmailRes.data ?? []) as DbOrder[]) {
        if (!seen.has(row.id)) seen.set(row.id, row);
      }
    }

    const safeOrders = Array.from(seen.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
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
    .filter((o) => o.user_id === userId || (cleanEmail !== null && o.customer_email.toLowerCase() === cleanEmail))
    .map((o) => ({
      ...normalizeOrder(o),
      items: state.order_items.filter((i) => i.order_id === o.id).map(normalizeOrderItem),
    }));
}

export async function findOrderWithItemsByNumber(
  orderNumber: string,
): Promise<{ order: DbOrder; items: DbOrderItem[]; supportEmail: string } | null> {
  const normalized = orderNumber.trim().toUpperCase();
  if (!normalized || !/^[A-Z0-9-]+$/.test(normalized)) return null;

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const [orderRes, settingsRes] = await Promise.all([
      sb.from('orders').select('*').eq('order_number', normalized).maybeSingle(),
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

export async function findOrderWithItemsByTrackingOrNumber(
  query: string,
): Promise<{ order: DbOrder; items: DbOrderItem[]; supportEmail: string } | null> {
  const compact = query.trim().replace(/\s+/g, '').toUpperCase();
  if (!compact || !/^[A-Z0-9-]+$/.test(compact)) return null;
  if (!compact.startsWith('ZC-') && compact.length < 6) return null;
  if (compact.startsWith('ZC-') && compact.length < 6) return null;

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const [byTrackingRes, settingsRes] = await Promise.all([
      sb.from('orders').select('*').ilike('tracking_number', compact).limit(1).maybeSingle(),
      sb.from('store_settings').select('support_email').eq('id', 'default').maybeSingle(),
    ]);
    assertNoDbError('orders (lookup by tracking_number)', byTrackingRes.error);
    assertNoDbError('store_settings (support email)', settingsRes.error);

    let matchedRow = byTrackingRes.data as DbOrder | null;
    if (!matchedRow) {
      const byNumberRes = await sb.from('orders').select('*').eq('order_number', compact).maybeSingle();
      assertNoDbError('orders (lookup by order_number)', byNumberRes.error);
      matchedRow = (byNumberRes.data as DbOrder | null) ?? null;
    }
    if (!matchedRow) return null;

    const order = normalizeOrder(matchedRow);
    const itemsRes = await sb.from('order_items').select('*').eq('order_id', order.id);
    assertNoDbError('order_items (tracking lookup)', itemsRes.error);
    const items = ((itemsRes.data ?? []) as DbOrderItem[]).map(normalizeOrderItem);
    const supportEmail =
      (settingsRes.data as { support_email?: string } | null)?.support_email ||
      DEFAULT_STORE_SETTINGS.support_email;
    return { order, items, supportEmail };
  }

  const state = await ensureLocalState();
  const byTracking = state.orders.find(
    (o) => Boolean(o.tracking_number) && o.tracking_number!.replace(/\s+/g, '').toUpperCase() === compact,
  );
  const order = byTracking ?? state.orders.find((o) => o.order_number.toUpperCase() === compact);
  if (!order) return null;
  const items = state.order_items.filter((i) => i.order_id === order.id).map(normalizeOrderItem);
  return {
    order: normalizeOrder(order),
    items,
    supportEmail: state.store_settings.support_email || DEFAULT_STORE_SETTINGS.support_email,
  };
}

export async function findPublishedProductById(productId: string): Promise<DbProduct | null> {
  const cleanId = productId.trim();
  if (!cleanId) return null;

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('products')
      .select('*')
      .eq('id', cleanId)
      .eq('status', 'published')
      .maybeSingle();
    assertNoDbError('products (lookup by id)', error);
    if (!data) return null;
    const product = normalizeProduct(data as DbProduct);
    if (product.category_id) {
      const { data: catData, error: catErr } = await sb
        .from('categories')
        .select('id, status')
        .eq('id', product.category_id)
        .maybeSingle();
      assertNoDbError('categories (product publish check)', catErr);
      if (!catData || (catData as { status?: string }).status !== 'published') {
        return null;
      }
    }
    return product;
  }

  const state = await ensureLocalState();
  const match = state.products.find((p) => p.id === cleanId && p.status === 'published');
  if (!match) return null;
  if (match.category_id) {
    const cat = state.categories.find((c) => c.id === match.category_id && c.status === 'published');
    if (!cat) return null;
  }
  return normalizeProduct(match);
}

export async function getProductReviews(productId: string): Promise<DbProductReview[]> {
  const cleanId = productId.trim();
  if (!cleanId) return [];

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    let res = await sb
      .from('product_reviews')
      .select('id, product_id, reviewer_name, educator_role, rating, fit_feedback, title, comment, photo_urls, verified_purchase, created_at')
      .eq('product_id', cleanId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
      res = (await sb
        .from('product_reviews')
        .select('id, product_id, reviewer_name, educator_role, rating, fit_feedback, title, comment, verified_purchase, created_at')
        .eq('product_id', cleanId)
        .order('created_at', { ascending: false })
        .limit(200)) as typeof res;
    }
    if (res.error && (res.error.code === '42P01' || res.error.code === 'PGRST205')) {
      return [];
    }
    assertNoDbError('product_reviews (list)', res.error);
    return ((res.data ?? []) as DbProductReview[]).map((r) => ({
      ...r,
      rating: Number(r.rating),
      photo_urls: Array.isArray(r.photo_urls) ? r.photo_urls : [],
      verified_purchase: Boolean(r.verified_purchase),
    }));
  }

  const state = await ensureLocalState();
  const list = Array.isArray(state.product_reviews) ? state.product_reviews : [];
  return list
    .filter((r) => r.product_id === cleanId)
    .map((r) => ({ ...r, photo_urls: Array.isArray(r.photo_urls) ? r.photo_urls : [] }))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function hasVerifiedPurchaseForProduct(
  userId: string,
  productId: string,
): Promise<boolean> {
  if (!userId || !productId) return false;
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data: orders, error: ordersErr } = await sb
      .from('orders')
      .select('id')
      .eq('user_id', userId)
      .eq('payment_status', 'paid');
    if (ordersErr || !orders || orders.length === 0) return false;
    const orderIds = orders.map((o) => (o as { id: string }).id);
    const { data: items, error: itemsErr } = await sb
      .from('order_items')
      .select('id')
      .in('order_id', orderIds)
      .eq('product_id', productId)
      .limit(1);
    return !itemsErr && Boolean(items && items.length > 0);
  }
  const state = await ensureLocalState();
  const paidOrderIds = new Set(
    state.orders
      .filter((o) => o.user_id === userId && o.payment_status === 'paid')
      .map((o) => o.id),
  );
  return state.order_items.some(
    (item) => paidOrderIds.has(item.order_id) && item.product_id === productId,
  );
}

export async function createProductReview(
  input: Omit<DbProductReview, 'id' | 'created_at'>,
): Promise<DbProductReview> {
  const createdAt = new Date().toISOString();
  const safePhotos = Array.isArray(input.photo_urls) ? input.photo_urls : [];

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    let res = await sb
      .from('product_reviews')
      .insert({
        product_id: input.product_id,
        reviewer_name: input.reviewer_name,
        educator_role: input.educator_role,
        rating: input.rating,
        fit_feedback: input.fit_feedback,
        title: input.title,
        comment: input.comment,
        photo_urls: safePhotos,
        verified_purchase: input.verified_purchase,
        created_at: createdAt,
      })
      .select('id, product_id, reviewer_name, educator_role, rating, fit_feedback, title, comment, photo_urls, verified_purchase, created_at')
      .single();

    if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
      res = (await sb
        .from('product_reviews')
        .insert({
          product_id: input.product_id,
          reviewer_name: input.reviewer_name,
          educator_role: input.educator_role,
          rating: input.rating,
          fit_feedback: input.fit_feedback,
          title: input.title,
          comment: input.comment,
          verified_purchase: input.verified_purchase,
          created_at: createdAt,
        })
        .select('id, product_id, reviewer_name, educator_role, rating, fit_feedback, title, comment, verified_purchase, created_at')
        .single()) as typeof res;
    }

    assertNoDbError('product_reviews (insert)', res.error);
    const row = res.data as DbProductReview;
    return {
      ...row,
      rating: Number(row.rating),
      photo_urls: Array.isArray(row.photo_urls) ? row.photo_urls : safePhotos,
      verified_purchase: Boolean(row.verified_purchase),
    };
  }

  const record: DbProductReview = {
    ...input,
    photo_urls: safePhotos,
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    created_at: createdAt,
  };
  return withStoreLock((state) => {
    if (!Array.isArray(state.product_reviews)) {
      state.product_reviews = [];
    }
    state.product_reviews.unshift(record);
    return record;
  });
}

export async function getAllProductReviews(): Promise<DbProductReview[]> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    let res = await sb
      .from('product_reviews')
      .select('id, product_id, reviewer_name, educator_role, rating, fit_feedback, title, comment, photo_urls, verified_purchase, created_at')
      .order('created_at', { ascending: false })
      .limit(500);
    if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
      res = (await sb
        .from('product_reviews')
        .select('id, product_id, reviewer_name, educator_role, rating, fit_feedback, title, comment, verified_purchase, created_at')
        .order('created_at', { ascending: false })
        .limit(500)) as typeof res;
    }
    if (res.error && (res.error.code === '42P01' || res.error.code === 'PGRST205')) {
      return [];
    }
    assertNoDbError('product_reviews (admin list)', res.error);
    return ((res.data ?? []) as DbProductReview[]).map((r) => ({
      ...r,
      rating: Number(r.rating),
      photo_urls: Array.isArray(r.photo_urls) ? r.photo_urls : [],
      verified_purchase: Boolean(r.verified_purchase),
    }));
  }
  const state = await ensureLocalState();
  const list = Array.isArray(state.product_reviews) ? state.product_reviews : [];
  return [...list]
    .map((r) => ({ ...r, photo_urls: Array.isArray(r.photo_urls) ? r.photo_urls : [] }))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function deleteProductReviewById(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('product_reviews').delete().eq('id', id);
    assertNoDbError('product_reviews (delete)', error);
    return true;
  }
  return withStoreLock((state) => {
    if (!Array.isArray(state.product_reviews)) return false;
    const before = state.product_reviews.length;
    state.product_reviews = state.product_reviews.filter((r) => r.id !== id);
    return state.product_reviews.length < before;
  });
}

export async function deleteContactMessageById(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('contact_messages').delete().eq('id', id);
    assertNoDbError('contact_messages (delete)', error);
    return true;
  }
  return withStoreLock((state) => {
    const before = state.contact_messages.length;
    state.contact_messages = state.contact_messages.filter((m) => m.id !== id);
    return state.contact_messages.length < before;
  });
}

function normalizePromoCode(row: DbPromoCode): DbPromoCode {
  return {
    ...row,
    value: Number(row.value),
    min_order_amount: Number(row.min_order_amount ?? 0),
    max_uses: row.max_uses !== null && row.max_uses !== undefined ? Number(row.max_uses) : null,
    uses_count: Number(row.uses_count ?? 0),
  };
}

export async function getPromoCodes(): Promise<DbPromoCode[]> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('promo_codes')
      .select('*')
      .order('created_at', { ascending: false });
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) {
      return [];
    }
    assertNoDbError('promo_codes (list)', error);
    return ((data ?? []) as DbPromoCode[]).map(normalizePromoCode);
  }
  const state = await ensureLocalState();
  const list = Array.isArray(state.promo_codes) ? state.promo_codes : [];
  return [...list].map(normalizePromoCode).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}

export async function upsertPromoCode(promo: DbPromoCode): Promise<DbPromoCode> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('promo_codes')
      .upsert(promo, { onConflict: 'id' })
      .select('*')
      .single();
    assertNoDbError('promo_codes (upsert)', error);
    return normalizePromoCode(data as DbPromoCode);
  }
  return withStoreLock((state) => {
    if (!Array.isArray(state.promo_codes)) state.promo_codes = [];
    const idx = state.promo_codes.findIndex((p) => p.id === promo.id);
    if (idx >= 0) {
      state.promo_codes[idx] = promo;
    } else {
      state.promo_codes.unshift(promo);
    }
    return normalizePromoCode(promo);
  });
}

export async function deletePromoCodeById(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error } = await sb.from('promo_codes').delete().eq('id', id);
    assertNoDbError('promo_codes (delete)', error);
    return true;
  }
  return withStoreLock((state) => {
    if (!Array.isArray(state.promo_codes)) return false;
    const before = state.promo_codes.length;
    state.promo_codes = state.promo_codes.filter((p) => p.id !== id);
    return state.promo_codes.length < before;
  });
}

export async function incrementPromoCodeUse(code: string): Promise<void> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return;
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { error: rpcError } = await sb.rpc('increment_promo_code_use', { p_code: normalized });
    if (!rpcError) return;
    // Fallback strictly when the atomic RPC migration has not yet been applied
    if (rpcError.code === 'PGRST202' || rpcError.code === '42883') {
      const { data, error } = await sb
        .from('promo_codes')
        .select('id, uses_count, max_uses')
        .eq('code', normalized)
        .maybeSingle();
      if (error || !data) return;
      const row = data as { id: string; uses_count: number; max_uses: number | null };
      if (row.max_uses !== null && Number(row.uses_count ?? 0) >= Number(row.max_uses)) return;
      await sb
        .from('promo_codes')
        .update({ uses_count: Number(row.uses_count ?? 0) + 1, updated_at: new Date().toISOString() })
        .eq('id', row.id);
    }
    return;
  }
  await withStoreLock((state) => {
    if (!Array.isArray(state.promo_codes)) return;
    const matched = state.promo_codes.find((p) => p.code.toUpperCase() === normalized);
    if (matched && (matched.max_uses === null || matched.uses_count < matched.max_uses)) {
      matched.uses_count = Number(matched.uses_count ?? 0) + 1;
      matched.updated_at = new Date().toISOString();
    }
  });
}

const PRODUCT_MEDIA_BUCKET = 'product-media';

export async function uploadMediaAsset(params: {
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';
  fileName: string;
  folder?: 'catalog' | 'reviews';
}): Promise<{ url: string; storage: 'supabase' | 'local' }> {
  const folder = params.folder === 'reviews' ? 'reviews' : 'catalog';
  const extByMime: Record<typeof params.mimeType, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
  };
  const baseStem = params.fileName
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || (folder === 'reviews' ? 'review' : 'product');
  const uniqueName = `${baseStem}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${extByMime[params.mimeType]}`;

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data: existingBucket, error: bucketErr } = await sb.storage.getBucket(PRODUCT_MEDIA_BUCKET);
    if (bucketErr || !existingBucket) {
      const { error: createErr } = await sb.storage.createBucket(PRODUCT_MEDIA_BUCKET, {
        public: true,
        fileSizeLimit: 5 * 1024 * 1024,
        allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
      });
      if (createErr && !createErr.message.toLowerCase().includes('already exists')) {
        throw new Error(`Unable to initialize media storage bucket: ${createErr.message}`);
      }
    }
    const objectPath = `${folder}/${uniqueName}`;
    const { error: uploadErr } = await sb.storage
      .from(PRODUCT_MEDIA_BUCKET)
      .upload(objectPath, params.buffer, {
        contentType: params.mimeType,
        cacheControl: '31536000',
        upsert: false,
      });
    if (uploadErr) {
      throw new Error(`Supabase media upload failed: ${uploadErr.message}`);
    }
    const { data: urlData } = sb.storage.from(PRODUCT_MEDIA_BUCKET).getPublicUrl(objectPath);
    if (!urlData?.publicUrl) {
      throw new Error('Supabase Storage did not return a public media URL.');
    }
    return { url: urlData.publicUrl, storage: 'supabase' };
  }

  const subDir = folder === 'reviews' ? 'uploads/reviews' : 'uploads';
  const uploadDir = path.resolve(process.cwd(), 'src/assets/images', subDir);
  await fs.mkdir(uploadDir, { recursive: true });
  await fs.writeFile(path.join(uploadDir, uniqueName), params.buffer);
  return { url: `/media/${subDir}/${uniqueName}`, storage: 'local' };
}

export async function getCustomerAddresses(userId: string): Promise<DbCustomerAddress[]> {
  if (!userId) return [];
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('customer_addresses')
      .select('*')
      .eq('user_id', userId)
      .order('is_default', { ascending: false })
      .order('updated_at', { ascending: false });
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) {
      return [];
    }
    assertNoDbError('customer_addresses (list)', error);
    return (data ?? []) as DbCustomerAddress[];
  }
  const state = await ensureLocalState();
  const list = Array.isArray(state.customer_addresses) ? state.customer_addresses : [];
  return list
    .filter((a) => a.user_id === userId)
    .sort((a, b) => {
      if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
}

export async function saveCustomerAddress(
  userId: string,
  input: {
    id?: string;
    label: string;
    full_name: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    is_default: boolean;
  },
): Promise<DbCustomerAddress> {
  const now = new Date().toISOString();
  const normalizedState = input.state.trim().toUpperCase();

  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const existing = await getCustomerAddresses(userId);
    const matchingId = input.id?.trim();
    const editingExisting = matchingId ? existing.find((a) => a.id === matchingId) : undefined;
    if (!editingExisting && existing.length >= 10) {
      throw new Error('You can store up to 10 shipping addresses per account.');
    }
    const shouldBeDefault = input.is_default || existing.length === 0;
    const recordId = editingExisting?.id || `addr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    if (shouldBeDefault) {
      await sb.from('customer_addresses').update({ is_default: false, updated_at: now }).eq('user_id', userId);
    }

    const rowPayload = {
      id: recordId,
      user_id: userId,
      label: input.label.trim() || 'Home',
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      state: normalizedState,
      zip: input.zip.trim(),
      is_default: shouldBeDefault,
      updated_at: now,
      ...(editingExisting ? {} : { created_at: now }),
    };

    const { data, error } = editingExisting
      ? await sb
          .from('customer_addresses')
          .update(rowPayload)
          .eq('id', recordId)
          .eq('user_id', userId)
          .select('*')
          .single()
      : await sb.from('customer_addresses').insert(rowPayload).select('*').single();

    assertNoDbError('customer_addresses (save)', error);
    return data as DbCustomerAddress;
  }

  return withStoreLock((state) => {
    if (!Array.isArray(state.customer_addresses)) {
      state.customer_addresses = [];
    }
    const existing = state.customer_addresses.filter((a) => a.user_id === userId);
    const matchingIdx = input.id
      ? state.customer_addresses.findIndex((a) => a.id === input.id && a.user_id === userId)
      : -1;
    if (matchingIdx < 0 && existing.length >= 10) {
      throw new Error('You can store up to 10 shipping addresses per account.');
    }
    const shouldBeDefault = input.is_default || existing.length === 0;
    if (shouldBeDefault) {
      for (const item of state.customer_addresses) {
        if (item.user_id === userId) item.is_default = false;
      }
    }
    const record: DbCustomerAddress = {
      id: matchingIdx >= 0 ? state.customer_addresses[matchingIdx].id : `addr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      user_id: userId,
      label: input.label.trim() || 'Home',
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      state: normalizedState,
      zip: input.zip.trim(),
      is_default: shouldBeDefault,
      created_at: matchingIdx >= 0 ? state.customer_addresses[matchingIdx].created_at : now,
      updated_at: now,
    };
    if (matchingIdx >= 0) {
      state.customer_addresses[matchingIdx] = record;
    } else {
      state.customer_addresses.unshift(record);
    }
    return record;
  });
}

export async function setDefaultCustomerAddress(
  userId: string,
  addressId: string,
): Promise<DbCustomerAddress | null> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data: target, error: findErr } = await sb
      .from('customer_addresses')
      .select('*')
      .eq('id', addressId)
      .eq('user_id', userId)
      .maybeSingle();
    assertNoDbError('customer_addresses (find default target)', findErr);
    if (!target) return null;

    const { error: resetErr } = await sb
      .from('customer_addresses')
      .update({ is_default: false, updated_at: now })
      .eq('user_id', userId);
    assertNoDbError('customer_addresses (reset defaults)', resetErr);

    const { data: updated, error: setErr } = await sb
      .from('customer_addresses')
      .update({ is_default: true, updated_at: now })
      .eq('id', addressId)
      .eq('user_id', userId)
      .select('*')
      .single();
    assertNoDbError('customer_addresses (set default)', setErr);
    return updated as DbCustomerAddress;
  }

  return withStoreLock((state) => {
    if (!Array.isArray(state.customer_addresses)) return null;
    const target = state.customer_addresses.find((a) => a.id === addressId && a.user_id === userId);
    if (!target) return null;
    for (const item of state.customer_addresses) {
      if (item.user_id === userId) {
        item.is_default = item.id === addressId;
        item.updated_at = now;
      }
    }
    return target;
  });
}

export async function deleteCustomerAddress(userId: string, addressId: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseAdmin()!;
    const { data: existing, error: findErr } = await sb
      .from('customer_addresses')
      .select('id, is_default')
      .eq('id', addressId)
      .eq('user_id', userId)
      .maybeSingle();
    assertNoDbError('customer_addresses (delete lookup)', findErr);
    if (!existing) return false;

    const { error: delErr } = await sb
      .from('customer_addresses')
      .delete()
      .eq('id', addressId)
      .eq('user_id', userId);
    assertNoDbError('customer_addresses (delete)', delErr);

    if ((existing as { is_default?: boolean }).is_default) {
      const remaining = await getCustomerAddresses(userId);
      if (remaining[0]) {
        await setDefaultCustomerAddress(userId, remaining[0].id);
      }
    }
    return true;
  }

  return withStoreLock((state) => {
    if (!Array.isArray(state.customer_addresses)) return false;
    const target = state.customer_addresses.find((a) => a.id === addressId && a.user_id === userId);
    if (!target) return false;
    state.customer_addresses = state.customer_addresses.filter(
      (a) => !(a.id === addressId && a.user_id === userId),
    );
    if (target.is_default) {
      const next = state.customer_addresses.find((a) => a.user_id === userId);
      if (next) next.is_default = true;
    }
    return true;
  });
}

export async function saveHomeContent(content: DbHomeContent): Promise<DbHomeContent> {
  if (isSupabaseConfigured()) {
    // Store in local state cache fallback until a dedicated Supabase table migration is applied
    return withStoreLock((state) => {
      state.home_content = content;
      return content;
    });
  }
  return withStoreLock((state) => {
    state.home_content = content;
    return content;
  });
}

export async function updateBtsMatrixItem(
  code: string,
  patch: Partial<DbBtsMatrixItem>,
): Promise<DbBtsMatrixItem | null> {
  return withStoreLock((state) => {
    if (!Array.isArray(state.bts_matrix)) {
      state.bts_matrix = createInitialSeedState().bts_matrix ?? [];
    }
    const idx = state.bts_matrix.findIndex((i) => i.code.toUpperCase() === code.toUpperCase());
    if (idx < 0) return null;
    state.bts_matrix[idx] = { ...state.bts_matrix[idx], ...patch, code: state.bts_matrix[idx].code };
    return state.bts_matrix[idx];
  });
}
