import type {
  AppliedDiscount,
  CategoryRecord,
  CheckoutQuote,
  CheckoutQuoteLine,
  Product,
  ProductImage,
  ProductVariant,
} from '../src/types/store.ts';
import { getStateTaxRate } from '../src/lib/usStates.ts';
import type {
  DbCategory,
  DbDiscountRule,
  DbInventory,
  DbProduct,
  DbProductImage,
  DbProductReview,
  DbProductVariant,
  DbPromoCode,
  DbStoreSettings,
  LocalStoreState,
} from './types.ts';
import {
  getProductsForCollection,
  isCollectionActiveNow,
  isCollectionIndexable,
  isCustomerFacingProduct,
} from './taxonomy.ts';

function roundMoney(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function isDiscountRuleActive(rule: DbDiscountRule, now = new Date()): boolean {
  if (!rule.is_enabled) return false;
  if (rule.starts_at) {
    const start = new Date(rule.starts_at);
    if (!Number.isNaN(start.getTime()) && now < start) return false;
  }
  if (rule.expires_at) {
    const end = new Date(rule.expires_at);
    if (!Number.isNaN(end.getTime()) && now > end) return false;
  }
  return true;
}

export function computeDiscountsForProduct(
  basePrice: number,
  product: DbProduct,
  rules: DbDiscountRule[],
  now = new Date(),
): { finalPrice: number; totalSavings: number; applied: AppliedDiscount[] } {
  const matching = rules.filter((r) => {
    if (!isDiscountRuleActive(r, now)) return false;
    if (r.scope === 'product') return r.target_id === product.id;
    if (r.scope === 'category') {
      return r.target_id === product.category_id || product.collections.includes(r.target_id);
    }
    return false;
  });

  if (matching.length === 0) {
    return { finalPrice: roundMoney(basePrice), totalSavings: 0, applied: [] };
  }

  const calcSavings = (rule: DbDiscountRule, price: number): number => {
    if (rule.discount_type === 'percentage') {
      const pct = Math.min(95, Math.max(0, rule.value));
      return roundMoney((price * pct) / 100);
    }
    return roundMoney(Math.min(price, Math.max(0, rule.value)));
  };

  // Non-combinable rules take the single highest saving; combinable rules can stack
  const nonCombinable = matching.filter((r) => !r.combinable);
  const combinable = matching.filter((r) => r.combinable);

  let bestSingle: { rule: DbDiscountRule; savings: number } | null = null;
  for (const r of nonCombinable) {
    const s = calcSavings(r, basePrice);
    if (!bestSingle || s > bestSingle.savings) {
      bestSingle = { rule: r, savings: s };
    }
  }

  let runningPrice = basePrice;
  const combinableApplied: AppliedDiscount[] = [];
  let combinableTotal = 0;

  for (const r of combinable) {
    const s = calcSavings(r, runningPrice);
    if (s > 0) {
      runningPrice = roundMoney(Math.max(0, runningPrice - s));
      combinableTotal = roundMoney(combinableTotal + s);
      combinableApplied.push({
        ruleId: r.id,
        name: r.name,
        discountType: r.discount_type,
        value: r.value,
        savingsAmount: s,
        combinable: true,
      });
    }
  }

  if (bestSingle && bestSingle.savings >= combinableTotal) {
    return {
      finalPrice: roundMoney(Math.max(0, basePrice - bestSingle.savings)),
      totalSavings: bestSingle.savings,
      applied: [
        {
          ruleId: bestSingle.rule.id,
          name: bestSingle.rule.name,
          discountType: bestSingle.rule.discount_type,
          value: bestSingle.rule.value,
          savingsAmount: bestSingle.savings,
          combinable: false,
        },
      ],
    };
  }

  return {
    finalPrice: roundMoney(Math.max(0, basePrice - combinableTotal)),
    totalSavings: combinableTotal,
    applied: combinableApplied,
  };
}

export function hydrateProduct(
  product: DbProduct,
  images: DbProductImage[],
  variants: DbProductVariant[],
  inventory: DbInventory[],
  rules: DbDiscountRule[],
  categories: DbCategory[],
  salesByProductId?: Map<string, number>,
  reviews?: DbProductReview[],
): Product {
  const prodImages: ProductImage[] = images
    .filter((i) => i.product_id === product.id)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((i) => ({
      id: i.id,
      productId: i.product_id,
      url: i.url,
      altText: i.alt_text || product.image_alt || product.title,
      isPrimary: i.is_primary,
      sortOrder: i.sort_order,
    }));

  const primaryImage = prodImages.find((i) => i.isPrimary) ?? prodImages[0];

  const invMap = new Map<string, DbInventory>();
  for (const inv of inventory) {
    invMap.set(inv.variant_id, inv);
  }

  const prodVariants: ProductVariant[] = variants
    .filter((v) => v.product_id === product.id)
    .map((v) => {
      const inv = invMap.get(v.id);
      return {
        id: v.id,
        productId: v.product_id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        regularPrice: Number(v.regular_price),
        salePrice: v.sale_price !== null ? Number(v.sale_price) : null,
        isActive: v.is_active,
        stock: inv ? inv.quantity_available : 0,
        lowStockThreshold: inv ? inv.low_stock_threshold : 5,
      };
    });

  const baseSaleOrRegular =
    product.sale_price !== null && product.sale_price < product.regular_price
      ? product.sale_price
      : product.regular_price;

  const discounted = computeDiscountsForProduct(baseSaleOrRegular, product, rules);
  const totalSavings = roundMoney(product.regular_price - discounted.finalPrice);
  const cat = categories.find((c) => c.id === product.category_id);

  const uniqueSizes = Array.from(new Set(prodVariants.map((v) => v.size)));
  const uniqueColors = Array.from(new Set(prodVariants.map((v) => v.color)));

  const prodReviews = Array.isArray(reviews)
    ? reviews.filter((r) => r.product_id === product.id)
    : [];
  const reviewCount = prodReviews.length;
  const ratingAverage =
    reviewCount > 0
      ? Math.round(
          (prodReviews.reduce((sum, r) => sum + Math.min(5, Math.max(1, Number(r.rating) || 0)), 0) /
            reviewCount) *
            10,
        ) / 10
      : 0;
  let trueToSizeCount = 0;
  let runsSmallCount = 0;
  let runsLargeCount = 0;
  for (const r of prodReviews) {
    if (r.fit_feedback === 'true_to_size') trueToSizeCount += 1;
    else if (r.fit_feedback === 'runs_small') runsSmallCount += 1;
    else if (r.fit_feedback === 'runs_large') runsLargeCount += 1;
  }
  const fitTotal = trueToSizeCount + runsSmallCount + runsLargeCount;
  const trueToSizePercent = fitTotal > 0 ? Math.round((trueToSizeCount / fitTotal) * 100) : undefined;
  let fitConsensusLabel: string | undefined;
  if (fitTotal > 0) {
    if (trueToSizeCount >= runsSmallCount && trueToSizeCount >= runsLargeCount) {
      fitConsensusLabel = 'True to Size';
    } else if (runsSmallCount >= runsLargeCount) {
      fitConsensusLabel = 'Runs Slightly Small';
    } else {
      fitConsensusLabel = 'Runs Slightly Large';
    }
  }

  return {
    id: product.id,
    handle: product.slug,
    title: product.title,
    sku: product.sku,
    categoryId: product.category_id,
    category: cat?.slug ?? product.category_id,
    collections: product.collections,
    subject: product.subject,
    price: discounted.finalPrice,
    regularPrice: roundMoney(product.regular_price),
    salePrice: product.sale_price !== null ? roundMoney(product.sale_price) : null,
    compareAtPrice: totalSavings > 0 ? roundMoney(product.regular_price) : undefined,
    discountSavings: Math.max(0, totalSavings),
    appliedDiscounts: discounted.applied,
    badge: product.badge ?? (totalSavings > 0 ? 'Sale' : undefined),
    image: primaryImage?.url ?? '',
    imageAlt: primaryImage?.altText ?? product.image_alt ?? product.title,
    images: prodImages,
    sizes: uniqueSizes.length > 0 ? uniqueSizes : product.sizes,
    colors: uniqueColors.length > 0 ? uniqueColors : product.colors,
    variants: prodVariants,
    totalStock: prodVariants.reduce((sum, v) => sum + (v.isActive ? Math.max(0, v.stock) : 0), 0),
    shortDescription: product.short_description,
    description: product.description,
    fabric: product.fabric,
    fit: product.fit_notes,
    status: product.status,
    seoTitle: product.seo_title || `${product.title} | Zebra Creation USA`,
    metaDescription: product.meta_description || product.short_description || product.description.slice(0, 155),
    department: product.department,
    podProvider: product.pod_provider,
    productType: product.product_type,
    printMethod: product.print_method,
    designStatus: product.design_status,
    availabilityStatus: product.availability_status,
    targetAudience: Array.isArray(product.target_audience) ? product.target_audience : [],
    nicheTags: Array.isArray(product.niche_tags) ? product.niche_tags : [],
    aestheticTags: Array.isArray(product.aesthetic_tags) ? product.aesthetic_tags : [],
    seasonTags: Array.isArray(product.season_tags) ? product.season_tags : [],
    campaignTags: Array.isArray(product.campaign_tags) ? product.campaign_tags : [],
    occasionTags: Array.isArray(product.occasion_tags) ? product.occasion_tags : [],
    sleeveLength: product.sleeve_length,
    dressLength: product.dress_length,
    silhouette: product.silhouette,
    fitStyle: product.fit_style,
    neckline: product.neckline,
    skirtStyle: product.skirt_style,
    patternTheme: product.pattern_theme,
    careInfo: product.care_info,
    btsSkuCode: product.bts_sku_code,
    launchPriority: product.launch_priority,
    demandPriority: product.demand_priority,
    designTheme: product.design_theme,
    isDemo: Boolean(product.is_demo) || product.data_source === 'seed',
    dataSource: product.data_source,
    publishedAt: product.published_at ?? product.created_at,
    salesCount: salesByProductId?.get(product.id) ?? 0,
    ratingAverage: reviewCount > 0 ? ratingAverage : undefined,
    reviewCount: reviewCount > 0 ? reviewCount : undefined,
    fitConsensusLabel,
    trueToSizePercent,
  };
}

export function hydrateCategory(
  cat: DbCategory,
  publishedProducts: DbProduct[],
  allCategories: DbCategory[] = [],
  now = new Date(),
  activeRegion = 'US',
): CategoryRecord {
  const matched = getProductsForCollection(cat, publishedProducts, allCategories);
  const count = matched.length;
  const isActiveNow = isCollectionActiveNow(cat, now, activeRegion);
  const effectiveIndexable = isCollectionIndexable(cat, count, now, activeRegion);
  return {
    id: cat.id,
    slug: cat.slug,
    name: cat.name,
    eyebrow: cat.eyebrow,
    description: cat.description,
    imageUrl: cat.image_url,
    imageAlt: cat.image_alt || cat.name,
    seoTitle: cat.seo_title || `${cat.name} | Zebra Creation`,
    metaDescription: cat.meta_description || cat.description.slice(0, 155),
    status: cat.status,
    sortOrder: cat.sort_order,
    productCount: count,
    kind: cat.kind ?? 'department',
    parentId: cat.parent_id ?? null,
    h1Heading: cat.h1_heading || cat.name,
    longSeoDescription: cat.long_seo_description || '',
    featuredProductIds: Array.isArray(cat.featured_product_ids) ? cat.featured_product_ids : [],
    relatedCollections: Array.isArray(cat.related_collections) ? cat.related_collections : [],
    relatedDepartments: Array.isArray(cat.related_departments) ? cat.related_departments : [],
    faqs: Array.isArray(cat.faqs) ? cat.faqs : [],
    indexable: cat.indexable !== false,
    effectiveIndexable,
    isFeatured: Boolean(cat.is_featured),
    isActiveNow,
    scheduleStart: cat.schedule_start ?? null,
    scheduleEnd: cat.schedule_end ?? null,
    region: cat.region ?? 'US',
    seasonMonths: Array.isArray(cat.season_months) ? cat.season_months : undefined,
    campaignType: cat.campaign_type,
    filterTags: Array.isArray(cat.filter_tags) ? cat.filter_tags : [],
  };
}

export interface QuoteInputItem {
  variantId: string;
  quantity: number;
}

export function evaluatePromoCode(
  promoCodeRaw: string | undefined,
  promoCodes: DbPromoCode[],
  subtotalAfterItemDiscounts: number,
  now = new Date(),
): { appliedCode: string | null; discountAmount: number; error: string | null } {
  const cleaned = promoCodeRaw?.trim().toUpperCase() ?? '';
  if (!cleaned) {
    return { appliedCode: null, discountAmount: 0, error: null };
  }

  const matched = promoCodes.find((p) => p.code.trim().toUpperCase() === cleaned);
  if (!matched || !matched.is_enabled) {
    return { appliedCode: null, discountAmount: 0, error: 'That promo code is invalid or inactive.' };
  }
  if (matched.starts_at) {
    const start = new Date(matched.starts_at);
    if (!Number.isNaN(start.getTime()) && now < start) {
      return { appliedCode: null, discountAmount: 0, error: 'This promo code is not active yet.' };
    }
  }
  if (matched.expires_at) {
    const end = new Date(matched.expires_at);
    if (!Number.isNaN(end.getTime()) && now > end) {
      return { appliedCode: null, discountAmount: 0, error: 'This promo code has expired.' };
    }
  }
  if (matched.max_uses !== null && matched.uses_count >= matched.max_uses) {
    return { appliedCode: null, discountAmount: 0, error: 'This promo code has reached its usage limit.' };
  }
  if (matched.min_order_amount > 0 && subtotalAfterItemDiscounts < matched.min_order_amount) {
    return {
      appliedCode: null,
      discountAmount: 0,
      error: `Minimum order of $${matched.min_order_amount.toFixed(2)} required for code ${matched.code}.`,
    };
  }

  let discountAmount = 0;
  if (matched.discount_type === 'percentage') {
    const pct = Math.min(95, Math.max(0, Number(matched.value)));
    discountAmount = roundMoney((subtotalAfterItemDiscounts * pct) / 100);
  } else {
    discountAmount = roundMoney(Math.min(subtotalAfterItemDiscounts, Math.max(0, Number(matched.value))));
  }

  return {
    appliedCode: matched.code.toUpperCase(),
    discountAmount,
    error: null,
  };
}

export function buildServerQuote(
  state: LocalStoreState,
  items: QuoteInputItem[],
  stateCode: string,
  paymentProviders: CheckoutQuote['paymentProviders'],
  promoCode?: string,
  promoCodesOverride?: DbPromoCode[],
): { quote: CheckoutQuote | null; error?: string } {
  if (!Array.isArray(items) || items.length === 0) {
    return { quote: null, error: 'Your shopping bag is empty.' };
  }

  const invMap = new Map<string, DbInventory>();
  for (const inv of state.inventory) invMap.set(inv.variant_id, inv);

  const imgMap = new Map<string, string>();
  for (const img of state.product_images) {
    if (img.is_primary || !imgMap.has(img.product_id)) {
      imgMap.set(img.product_id, img.url);
    }
  }

  const lines: CheckoutQuoteLine[] = [];
  let subtotalBeforeDiscounts = 0;
  let discountTotal = 0;
  let subtotal = 0;

  // Consolidate duplicate variant IDs in quote request
  const mergedQty = new Map<string, number>();
  for (const item of items) {
    const qty = Math.floor(Number(item.quantity));
    if (!item.variantId || qty <= 0 || qty > 50) {
      return { quote: null, error: 'Invalid cart item quantity.' };
    }
    mergedQty.set(item.variantId, (mergedQty.get(item.variantId) ?? 0) + qty);
  }

  const publishedCategoryIds = new Set(
    state.categories.filter((c) => c.status === 'published').map((c) => c.id),
  );

  for (const [variantId, qty] of mergedQty.entries()) {
    const variant = state.product_variants.find((v) => v.id === variantId && v.is_active);
    if (!variant) {
      return { quote: null, error: 'One or more selected items are no longer available.' };
    }
    const product = state.products.find(
      (p) => p.id === variant.product_id && isCustomerFacingProduct(p, publishedCategoryIds),
    );
    if (!product) {
      return { quote: null, error: 'One or more products are currently unavailable.' };
    }
    const inv = invMap.get(variant.id);
    const available = inv ? inv.quantity_available : 0;
    if (available < qty) {
      return {
        quote: null,
        error:
          available <= 0
            ? `${product.title} (${variant.color} / ${variant.size}) is currently out of stock.`
            : `Only ${available} remaining for ${product.title} (${variant.color} / ${variant.size}).`,
      };
    }

    const baseSaleOrRegular =
      variant.sale_price !== null && variant.sale_price < variant.regular_price
        ? variant.sale_price
        : variant.regular_price;

    const discounted = computeDiscountsForProduct(baseSaleOrRegular, product, state.discount_rules);
    const unitDiscount = roundMoney(Math.max(0, variant.regular_price - discounted.finalPrice));
    const lineGross = roundMoney(variant.regular_price * qty);
    const lineDiscount = roundMoney(unitDiscount * qty);
    const lineTotal = roundMoney(discounted.finalPrice * qty);

    subtotalBeforeDiscounts = roundMoney(subtotalBeforeDiscounts + lineGross);
    discountTotal = roundMoney(discountTotal + lineDiscount);
    subtotal = roundMoney(subtotal + lineTotal);

    lines.push({
      productId: product.id,
      variantId: variant.id,
      sku: variant.sku,
      title: product.title,
      image: imgMap.get(product.id) ?? '',
      size: variant.size,
      color: variant.color,
      quantity: qty,
      regularUnitPrice: roundMoney(variant.regular_price),
      unitPrice: discounted.finalPrice,
      lineDiscount,
      lineTotal,
      stockAvailable: available,
      appliedDiscounts: discounted.applied,
    });
  }

  const availablePromos = promoCodesOverride ?? (Array.isArray(state.promo_codes) ? state.promo_codes : []);
  const promoResult = evaluatePromoCode(promoCode, availablePromos, subtotal);
  const finalSubtotal = roundMoney(Math.max(0, subtotal - promoResult.discountAmount));
  const combinedDiscountTotal = roundMoney(discountTotal + promoResult.discountAmount);

  const settings: DbStoreSettings = state.store_settings;
  const shippingAmount =
    finalSubtotal >= settings.free_shipping_threshold ? 0 : roundMoney(settings.flat_shipping_rate);
  const taxRate = stateCode
    ? getStateTaxRate(stateCode, settings.state_tax_rates, settings.default_tax_rate)
    : settings.default_tax_rate;
  const taxAmount = roundMoney(finalSubtotal * taxRate);
  const totalAmount = roundMoney(finalSubtotal + shippingAmount + taxAmount);

  return {
    quote: {
      lines,
      subtotalBeforeDiscounts,
      discountTotal: combinedDiscountTotal,
      subtotal: finalSubtotal,
      shippingAmount,
      freeShippingThreshold: settings.free_shipping_threshold,
      taxRate,
      taxAmount,
      totalAmount,
      currency: 'USD',
      appliedPromoCode: promoResult.appliedCode,
      promoDiscountAmount: promoResult.discountAmount,
      promoError: promoResult.error,
      paymentProviders,
    },
  };
}
