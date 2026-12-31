import type { DbCategory, DbOrder, DbOrderItem, DbProduct } from './types.ts';

/**
 * Permanent 301 redirect map preserving all legacy URLs cleanly.
 */
export const LEGACY_COLLECTION_REDIRECTS: Record<string, string> = {
  'skater-dresses-zebra-creation': 'skater-dresses',
  'teacher-t-shirt-dresses-zebra-creation': 't-shirt-dresses',
  skirts: 'skater-skirts',
  'sweatshirts-zebra-creation': 'crewneck-sweatshirts',
  'tops-tees-zebra-creation': 'tops',
  'best-selling': 'all',
  autumn: 'fall',
  'teacher-clothing': 'back-to-school',
  'shop-by-style': 'styles',
};

export function normalizeSlugKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Identifies demo/seed products strictly via explicit flags — never by SKU/title heuristics.
 */
export function isExplicitDemoProduct(
  product: Pick<DbProduct, 'is_demo' | 'data_source'>,
): boolean {
  return Boolean(product.is_demo) || product.data_source === 'seed';
}

/**
 * Single customer-facing visibility predicate used consistently across catalog API,
 * product detail API, checkout quotes, sitemap, and SSR SEO routes.
 */
export function isCustomerFacingProduct(
  product: DbProduct,
  publishedCategoryIds: Set<string>,
): boolean {
  if (product.status !== 'published') return false;
  if (isExplicitDemoProduct(product)) return false;
  if (product.category_id && !publishedCategoryIds.has(product.category_id)) return false;
  return true;
}

/**
 * Evaluates whether a category/seasonal campaign is currently active for the given timestamp and region.
 */
export function isCollectionActiveNow(
  cat: DbCategory,
  now = new Date(),
  activeRegion = 'US',
): boolean {
  if (cat.status !== 'published') return false;
  if (cat.region && cat.region !== 'ALL' && cat.region !== activeRegion) return false;
  if (cat.schedule_start) {
    const start = new Date(cat.schedule_start);
    if (!Number.isNaN(start.getTime()) && now < start) return false;
  }
  if (cat.schedule_end) {
    const end = new Date(cat.schedule_end);
    if (!Number.isNaN(end.getTime()) && now > end) return false;
  }
  return true;
}

/**
 * Dynamically checks whether a single product belongs to a category/collection
 * using hierarchical relationships & tags — zero duplicate product records!
 */
export function productMatchesCollection(
  product: DbProduct,
  cat: DbCategory,
  allCategories: DbCategory[] = [],
): boolean {
  if (product.status !== 'published') return false;

  const slug = cat.slug.toLowerCase();
  if (slug === 'all') return true;

  // Direct category id or explicit collection assignment
  if (product.category_id === cat.id) return true;
  if (product.collections?.some((c) => c.toLowerCase() === slug)) return true;

  // Child category membership (department -> product_type)
  if (cat.kind === 'department') {
    if (product.department?.toLowerCase() === slug) return true;
    const childIds = new Set(
      allCategories.filter((c) => c.parent_id === cat.id).map((c) => c.id),
    );
    if (childIds.has(product.category_id)) return true;
  }

  // Dynamic tag-based resolution by kind
  if (cat.kind === 'product_type') {
    const normType = normalizeSlugKey(product.product_type ?? '');
    if (normType && (normType === slug || normType === normalizeSlugKey(cat.name))) return true;
    if (cat.filter_tags?.some((t) => normalizeSlugKey(t) === normType)) return true;
  }

  if (cat.kind === 'style') {
    const tags = new Set([
      ...(product.aesthetic_tags ?? []).map(normalizeSlugKey),
      ...(product.niche_tags ?? []).map(normalizeSlugKey),
    ]);
    if (tags.has(slug)) return true;
    if (cat.filter_tags?.some((t) => tags.has(normalizeSlugKey(t)))) return true;
  }

  if (cat.kind === 'season') {
    const sTags = new Set((product.season_tags ?? []).map(normalizeSlugKey));
    if (sTags.has(slug)) return true;
    if (slug === 'fall' && sTags.has('autumn')) return true;
    if (cat.filter_tags?.some((t) => sTags.has(normalizeSlugKey(t)))) return true;
  }

  if (cat.kind === 'campaign') {
    const cTags = new Set((product.campaign_tags ?? []).map(normalizeSlugKey));
    if (cTags.has(slug)) return true;
    if (cat.filter_tags?.some((t) => cTags.has(normalizeSlugKey(t)))) return true;
  }

  if (cat.kind === 'audience') {
    const aTags = new Set((product.target_audience ?? []).map(normalizeSlugKey));
    if (aTags.has(slug)) return true;
    if (cat.filter_tags?.some((t) => aTags.has(normalizeSlugKey(t)))) return true;
  }

  if (cat.kind === 'occasion') {
    const oTags = new Set((product.occasion_tags ?? []).map(normalizeSlugKey));
    if (oTags.has(slug)) return true;
    if (cat.filter_tags?.some((t) => oTags.has(normalizeSlugKey(t)))) return true;
  }

  return false;
}

export function getProductsForCollection(
  cat: DbCategory,
  publishedProducts: DbProduct[],
  allCategories: DbCategory[] = [],
): DbProduct[] {
  return publishedProducts.filter((p) => productMatchesCollection(p, cat, allCategories));
}

/**
 * Only allow indexing for collections that are active, marked indexable, AND contain real products.
 */
export function isCollectionIndexable(
  cat: DbCategory,
  productCount: number,
  now = new Date(),
  activeRegion = 'US',
): boolean {
  if (cat.indexable === false) return false;
  if (!isCollectionActiveNow(cat, now, activeRegion)) return false;
  if (productCount <= 0) return false;
  return true;
}

/**
 * Determines the current primary US season slug based on configured calendar months.
 */
export function getCurrentSeasonSlug(
  calendarMonths: { spring: number[]; summer: number[]; fall: number[]; winter: number[] },
  now = new Date(),
): 'spring' | 'summer' | 'fall' | 'winter' {
  const month = now.getUTCMonth() + 1; // 1..12
  if (calendarMonths.spring.includes(month)) return 'spring';
  if (calendarMonths.summer.includes(month)) return 'summer';
  if (calendarMonths.fall.includes(month)) return 'fall';
  return 'winter';
}

/**
 * Calculates genuine sales counts per product strictly from verified paid/fulfilled orders.
 */
export function computeRealProductSales(
  orders: DbOrder[],
  orderItems: DbOrderItem[],
): { salesByProductId: Map<string, number>; hasOrderSalesData: boolean } {
  const validOrderIds = new Set(
    orders
      .filter(
        (o) =>
          o.payment_status === 'paid' ||
          o.order_status === 'Processing' ||
          o.order_status === 'Shipped' ||
          o.order_status === 'Delivered',
      )
      .map((o) => o.id),
  );

  const salesByProductId = new Map<string, number>();
  let totalUnits = 0;

  for (const item of orderItems) {
    if (!validOrderIds.has(item.order_id) || !item.product_id) continue;
    const qty = Math.max(0, Number(item.quantity) || 0);
    if (qty > 0) {
      salesByProductId.set(item.product_id, (salesByProductId.get(item.product_id) ?? 0) + qty);
      totalUnits += qty;
    }
  }

  return { salesByProductId, hasOrderSalesData: totalUnits > 0 };
}
