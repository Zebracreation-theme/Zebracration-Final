import { escapeHtml, escapeXml, isSafeUrl, sanitizeOriginParts, sanitizeSlug } from './security.ts';
import { hydrateCategory, hydrateProduct } from './pricing.ts';
import {
  computeRealProductSales,
  getProductsForCollection,
  isCollectionActiveNow,
  isCollectionIndexable,
  isCustomerFacingProduct,
  isExplicitDemoProduct,
} from './taxonomy.ts';
import type { DbCategory, DbProduct, LocalStoreState } from './types.ts';
import type {
  IndexingPingVerification,
  ProductCrawlReadiness,
  ProductSeoPreflightReport,
} from '../src/types/store.ts';

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const FALLBACK_SEO_TEMPLATE =
  '<!doctype html><html><head><!--SSR_SEO_HEAD--><title>Zebra Creation</title><!--/SSR_SEO_HEAD--></head><body><!--SSR_SEO_NOSCRIPT--></body></html>';

export function getValidatedIndexNowKey(): string | null {
  const raw = process.env.INDEXNOW_KEY?.trim() || '';
  if (!raw) return null;
  return /^[a-zA-Z0-9-]{8,128}$/.test(raw) ? raw : null;
}

const HOME_SEO_TITLE = 'Women’s Dresses, Skirts & Teacher Styles USA | Zebra Creation';
const HOME_SEO_DESCRIPTION =
  'Shop US women’s dresses, tops, leggings, skater skirts & Back to School teacher styles in XS–2XL. USD pricing with fast United States shipping.';

const HOME_FAQ_SCHEMA = [
  {
    question: 'What sizes do your dresses, tops, leggings, and skirts come in?',
    answer:
      'Our skater dresses, t-shirt dresses, skater skirts, leggings, flare leggings, sweatshirts, long-sleeves, and ribbed tanks are offered primarily in XS–2XL. Check each product page size chart for exact garment measurements.',
  },
  {
    question: 'How are the prints applied?',
    answer:
      'Skater dresses, skater skirts, leggings, and flare leggings use vibrant edge-to-edge all-over sublimation printing. T-shirt dresses, crewneck sweatshirts, long-sleeve shirts, and tank tops feature crisp graphic and line-art prints.',
  },
  {
    question: 'Do you ship across the United States?',
    answer:
      'Yes — Zebra Creation ships across the United States in USD ($). Shipping rates and free US shipping thresholds are calculated automatically at checkout.',
  },
  {
    question: 'How do I care for printed dresses, skirts, and leggings?',
    answer:
      'Turn garments inside out and machine wash cold on a gentle cycle. Tumble dry low or hang dry to keep colors vibrant wash after wash.',
  },
  {
    question: 'Are items made to order?',
    answer:
      'Yes — each piece is printed and finished after you place your order to reduce overproduction waste while keeping colors bright and crisp.',
  },
  {
    question: 'What is the return policy?',
    answer:
      'Unused items in original condition may be returned or exchanged. See our Refund Policy for full return, exchange, and cancellation terms.',
  },
];

const BTS_FAQS = [
  {
    question: 'Which styles are included in the Back to School teacher edit?',
    answer:
      'Our educator collection features comfortable T-Shirt Dresses, Skater Dresses, Crewneck Sweatshirts, Long-Sleeve Shirts, Skater Skirts, and everyday Leggings designed for movement in the classroom.',
  },
  {
    question: 'Can I shop by grade level or teaching subject?',
    answer:
      'Yes — browse the Back to School navigation menu to find pieces suited for Preschool, Kindergarten, Elementary, Middle School, High School, Art, English, History, STEM, Librarians, and K-12 staff.',
  },
  {
    question: 'What sizes are available?',
    answer:
      'Most styles are available in XS–2XL with relaxed, classroom-friendly fits. Check the size chart on any product page for exact garment measurements.',
  },
];

const POLICY_SEO_MAP: Record<string, { title: string; h1: string; description: string }> = {
  'shipping-policy': {
    title: 'US Shipping Policy & Delivery Timelines | Zebra Creation',
    h1: 'US Shipping Policy',
    description:
      'Print-on-demand production and US shipping timelines, flat-rate USD shipping, and free shipping thresholds at Zebra Creation.',
  },
  'refund-policy': {
    title: 'Returns, Exchanges & Refund Policy | Zebra Creation',
    h1: 'Refund & Return Policy',
    description:
      'Learn about Zebra Creation returns, size exchanges, damaged-item replacements, and USD refund timelines for US orders.',
  },
  'privacy-policy': {
    title: 'Privacy Policy & Customer Data Protection | Zebra Creation',
    h1: 'Privacy Policy',
    description:
      'How Zebra Creation protects customer accounts, checkout details, and order records across the United States.',
  },
  'terms-and-conditions': {
    title: 'Terms & Conditions | Zebra Creation',
    h1: 'Terms & Conditions',
    description:
      'Terms for using the Zebra Creation storefront, product listings, orders, payment, fulfillment, and returns.',
  },
};

export function resolveBaseUrl(reqHost: string | undefined, proto: string | undefined): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  return sanitizeOriginParts(proto, reqHost, Number(process.env.PORT) || 3000);
}

function sortNewestFirst(products: DbProduct[]): DbProduct[] {
  return [...products].sort((a, b) => {
    const tA = new Date(a.published_at || a.updated_at || a.created_at).getTime() || 0;
    const tB = new Date(b.published_at || b.updated_at || b.created_at).getTime() || 0;
    return tB - tA;
  });
}

function renderDepartmentNavHtml(): string {
  return `<nav aria-label="Primary Store Navigation">
        <ul>
          <li><a href="/">Home</a></li>
          <li><a href="/collections/dresses">Dresses</a></li>
          <li><a href="/collections/tops">Tops</a></li>
          <li><a href="/collections/leggings">Leggings</a></li>
          <li><a href="/collections/bottoms">Bottoms</a></li>
          <li><a href="/collections/styles">Shop by Style</a></li>
          <li><a href="/collections/back-to-school">Back to School</a></li>
          <li><a href="/collections/all">All Products</a></li>
          <li><a href="/size-guide">Size Guide</a></li>
        </ul>
      </nav>`;
}

function renderProductLinksHtml(
  products: DbProduct[],
  state: LocalStoreState,
  salesByProductId: Map<string, number>,
): string {
  const sorted = sortNewestFirst(products).slice(0, 60);
  if (sorted.length === 0) return '';
  const items = sorted
    .map((p) => {
      const hydrated = hydrateProduct(
        p,
        state.product_images,
        state.product_variants,
        state.inventory,
        state.discount_rules,
        state.categories,
        salesByProductId,
      );
      const href = `/products/${encodeURIComponent(hydrated.handle)}`;
      const safeImg = hydrated.image && isSafeUrl(hydrated.image) ? hydrated.image : '';
      return `<li>
          <a href="${escapeHtml(href)}">
            ${safeImg ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(hydrated.imageAlt)}" />` : ''}
            <span>${escapeHtml(hydrated.title)}</span>
          </a>
          <span>$${hydrated.price.toFixed(2)} USD</span>
        </li>`;
    })
    .join('\n        ');
  return `<section aria-label="Catalog Listings">
      <ul>
        ${items}
      </ul>
    </section>`;
}

export function buildRobotsTxt(reqHost?: string, proto?: string): string {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /products/',
    'Allow: /collections/',
    'Disallow: /admin',
    'Disallow: /account',
    'Disallow: /auth/callback',
    'Disallow: /login',
    'Disallow: /signup',
    'Disallow: /reset-password',
    'Disallow: /checkout',
    'Disallow: /order-confirmation',
    'Disallow: /api/',
    'Disallow: /*?*sort_by*',
    'Disallow: /*?*filter*&*filter*',
    'Disallow: /*?*preview_theme_id*',
    '',
    'User-agent: adsbot-google',
    'Allow: /products/',
    'Allow: /collections/',
    'Allow: /size-guide',
    'Allow: /contact',
    'Allow: /policies/',
    'Disallow: /admin',
    'Disallow: /checkout',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(state: LocalStoreState, reqHost?: string, proto?: string): string {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  const now = new Date();
  const activeRegion = state.store_settings.active_season_region || 'US';

  const publishedCategories = state.categories.filter((c) => c.status === 'published');
  const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
  const publishedProducts = sortNewestFirst(
    state.products.filter((p) => isCustomerFacingProduct(p, publishedCategoryIds)),
  );
  const today = now.toISOString().slice(0, 10);
  const latestCatalogMod =
    publishedProducts[0]?.updated_at?.slice(0, 10) ||
    publishedProducts[0]?.published_at?.slice(0, 10) ||
    today;

  const entries: Array<{ loc: string; lastmod: string; priority: string; changefreq: string }> = [
    { loc: `${baseUrl}/`, lastmod: latestCatalogMod, priority: '1.0', changefreq: 'daily' },
    { loc: `${baseUrl}/collections/all`, lastmod: latestCatalogMod, priority: '0.9', changefreq: 'daily' },
    { loc: `${baseUrl}/collections/styles`, lastmod: latestCatalogMod, priority: '0.9', changefreq: 'weekly' },
    { loc: `${baseUrl}/collections/back-to-school`, lastmod: latestCatalogMod, priority: '0.9', changefreq: 'weekly' },
    { loc: `${baseUrl}/size-guide`, lastmod: today, priority: '0.6', changefreq: 'monthly' },
    { loc: `${baseUrl}/contact`, lastmod: today, priority: '0.5', changefreq: 'monthly' },
    { loc: `${baseUrl}/policies/shipping-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/refund-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/privacy-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/terms-and-conditions`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
  ];

  const seenSlugs = new Set(['all', 'styles', 'back-to-school']);

  for (const cat of publishedCategories) {
    if (seenSlugs.has(cat.slug)) continue;
    const matched = getProductsForCollection(cat, publishedProducts, state.categories);
    if (!isCollectionIndexable(cat, matched.length, now, activeRegion)) continue;
    seenSlugs.add(cat.slug);
    const newestProdMod = matched[0]?.updated_at?.slice(0, 10);
    const catMod = (cat.updated_at || today).slice(0, 10);
    const effectiveMod = newestProdMod && newestProdMod > catMod ? newestProdMod : catMod;
    entries.push({
      loc: `${baseUrl}/collections/${encodeURIComponent(cat.slug)}`,
      lastmod: effectiveMod,
      priority: cat.kind === 'department' ? '0.9' : '0.8',
      changefreq: cat.kind === 'campaign' ? 'weekly' : 'weekly',
    });
  }

  for (const prod of publishedProducts) {
    entries.push({
      loc: `${baseUrl}/products/${encodeURIComponent(prod.slug)}`,
      lastmod: (prod.updated_at || prod.published_at || today).slice(0, 10),
      priority: '0.9',
      changefreq: 'daily',
    });
  }

  const urlsXml = entries
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <xhtml:link rel="alternate" hreflang="en-US" href="${escapeXml(u.loc)}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(u.loc)}" />
    <lastmod>${escapeXml(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlsXml}
</urlset>`;
}

export function evaluateProductCrawlReadiness(
  product: DbProduct,
  state: LocalStoreState,
  reqHost?: string,
  proto?: string,
): ProductCrawlReadiness {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  const publishedCategories = state.categories.filter((c) => c.status === 'published');
  const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
  const assignedCat = state.categories.find((c) => c.id === product.category_id);

  const published = product.status === 'published';
  const notDemo = !isExplicitDemoProduct(product);
  const categoryPublished = !product.category_id || publishedCategoryIds.has(product.category_id);
  const validSlug = Boolean(product.slug && /^[a-z0-9-]+$/i.test(product.slug));
  const prodImages = state.product_images.filter((i) => i.product_id === product.id);
  const hasImage = prodImages.length > 0 && prodImages.some((i) => isSafeUrl(i.url));
  const activeVariants = state.product_variants.filter(
    (v) => v.product_id === product.id && v.is_active,
  );
  const invMap = new Map(state.inventory.map((i) => [i.variant_id, i.quantity_available]));
  const totalStock = activeVariants.reduce(
    (sum, v) => sum + Math.max(0, Number(invMap.get(v.id) ?? 0)),
    0,
  );
  const hasPriceAndVariant = Number(product.regular_price) > 0 && activeVariants.length > 0;
  const effectiveSeoTitle = (product.seo_title || `${product.title} | Zebra Creation USA`).trim();
  const effectiveMetaDesc = (
    product.meta_description ||
    product.short_description ||
    product.description ||
    ''
  ).trim();
  const hasSeoTitle = effectiveSeoTitle.length >= 5;
  const hasMetaDescription = effectiveMetaDesc.length >= 25;

  const customerFacing = isCustomerFacingProduct(product, publishedCategoryIds);
  const inSitemap = customerFacing && validSlug;
  const internalLinksReady = customerFacing && validSlug;
  const indexReady = customerFacing && validSlug && hasPriceAndVariant;
  const crawlReady = indexReady && inSitemap && internalLinksReady;
  const robots: 'index, follow' | 'noindex, follow' = indexReady ? 'index, follow' : 'noindex, follow';

  const blockingReasons: string[] = [];
  if (!published) {
    blockingReasons.push('Listing status is currently Draft — click Publish to make it live.');
  }
  if (!notDemo) {
    blockingReasons.push('Product is marked as demo/seed and is hidden from the live storefront & sitemap.');
  }
  if (product.category_id && !categoryPublished) {
    if (assignedCat) {
      blockingReasons.push(
        `Assigned category "${assignedCat.name}" is currently Draft — publish that category or choose a published category so search engines can index this product.`,
      );
    } else {
      blockingReasons.push(
        'Assigned category was removed or does not exist — assign a published category.',
      );
    }
  }
  if (!validSlug) {
    blockingReasons.push('URL slug is missing or contains invalid characters.');
  }
  if (!hasPriceAndVariant) {
    blockingReasons.push('At least one active size/color variant with a valid USD price is required.');
  }

  const warnings: string[] = [];
  if (!hasImage) {
    warnings.push('No valid product image found — add at least one product photo for rich snippets and OpenGraph cards.');
  }
  if (totalStock <= 0) {
    warnings.push('All active variants currently have 0 stock (Schema.org marks this OutOfStock).');
  }
  if (effectiveSeoTitle.length > 70) {
    warnings.push(`SEO title is ${effectiveSeoTitle.length} chars (recommended 30–60 chars).`);
  }
  if (effectiveMetaDesc.length < 50) {
    warnings.push('Meta description is short (< 50 chars) — add a richer summary for Google snippets.');
  } else if (effectiveMetaDesc.length > 165) {
    warnings.push(`Meta description is ${effectiveMetaDesc.length} chars (recommended 120–160 chars).`);
  }
  if (!(product.image_alt || '').trim()) {
    warnings.push('Image ALT text fell back to product title — adding descriptive ALT text helps image search.');
  }

  const safeSlug = product.slug ? encodeURIComponent(product.slug) : '';
  return {
    productId: product.id,
    slug: product.slug,
    canonicalUrl: `${baseUrl}/products/${safeSlug}`,
    sitemapUrl: `${baseUrl}/sitemap.xml`,
    robots,
    indexReady,
    crawlReady,
    inSitemap,
    inCollectionFeeds: customerFacing,
    categoryPublished,
    jsonLdReady: indexReady,
    checks: {
      published,
      notDemo,
      categoryPublished,
      validSlug,
      hasImage,
      hasSeoTitle,
      hasMetaDescription,
      hasPriceAndVariant,
      inSitemap,
      internalLinksReady,
    },
    blockingReasons,
    warnings,
    checkedAt: new Date().toISOString(),
  };
}

export interface IndexingTriggerOptions {
  reqHost?: string;
  proto?: string;
  templateHtml?: string;
  sendExternalPing?: boolean;
}

export async function verifyAndTriggerProductIndexing(
  product: DbProduct,
  state: LocalStoreState,
  options: IndexingTriggerOptions = {},
): Promise<ProductCrawlReadiness> {
  const { reqHost, proto, templateHtml, sendExternalPing = false } = options;
  const baseReport = evaluateProductCrawlReadiness(product, state, reqHost, proto);
  const baseUrl = resolveBaseUrl(reqHost, proto);

  // 1. Automated sitemap regeneration & strict <loc> verification
  const sitemapXml = buildSitemapXml(state, reqHost, proto);
  const locs: string[] = [];
  const locRegex = /<loc>([^<]+)<\/loc>/g;
  let match: RegExpExecArray | null;
  while ((match = locRegex.exec(sitemapXml)) !== null) {
    locs.push(match[1]);
  }
  const locSet = new Set(locs);
  const productUrl = baseReport.canonicalUrl;
  const sitemapVerified = baseReport.inSitemap && locSet.has(productUrl);

  const candidateCollectionUrls: string[] = [`${baseUrl}/collections/all`];
  const assignedCat = state.categories.find(
    (c) => c.id === product.category_id && c.status === 'published',
  );
  if (assignedCat?.slug) {
    candidateCollectionUrls.push(`${baseUrl}/collections/${encodeURIComponent(assignedCat.slug)}`);
  }
  if (product.department) {
    candidateCollectionUrls.push(
      `${baseUrl}/collections/${encodeURIComponent(product.department.toLowerCase())}`,
    );
  }
  const matchedUrls = Array.from(
    new Set([
      ...(sitemapVerified ? [productUrl] : []),
      ...candidateCollectionUrls.filter((u) => locSet.has(u)),
    ]),
  );

  // 2. Robots.txt crawler allowance check
  const robotsTxt = buildRobotsTxt(reqHost, proto);
  const robotsAllowsUrl =
    baseReport.crawlReady &&
    robotsTxt.includes('Allow: /products/') &&
    robotsTxt.includes(`Sitemap: ${baseUrl}/sitemap.xml`);

  // 3. Live SSR crawler verification (meta canonical, robots, and Schema.org JSON-LD)
  const template = templateHtml || FALLBACK_SEO_TEMPLATE;
  let ssrStatusCode = 404;
  let ssrVerified = false;
  if (baseReport.slug) {
    const ssr = renderSeoHtml(
      template,
      `/products/${encodeURIComponent(baseReport.slug)}`,
      state,
      reqHost,
      proto,
    );
    ssrStatusCode = ssr.statusCode;
    const hasCanonical = ssr.html.includes(`href="${escapeHtml(productUrl)}"`);
    const hasIndexRobots = ssr.html.includes('<meta name="robots" content="index, follow" />');
    const hasProductJsonLd =
      ssr.html.includes('"@type":"Product"') || ssr.html.includes('"@type":"ProductGroup"');
    ssrVerified = ssr.statusCode === 200 && hasCanonical && hasIndexRobots && hasProductJsonLd;
  }

  // 4. Direct IndexNow search-engine ping (strictly allowlisted endpoint & validated host/URLs)
  const indexNowKey = getValidatedIndexNowKey();
  let parsedHostname = 'localhost';
  try {
    parsedHostname = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    parsedHostname = 'localhost';
  }
  const isLocalHost =
    parsedHostname === 'localhost' ||
    parsedHostname === '127.0.0.1' ||
    parsedHostname === '0.0.0.0' ||
    parsedHostname.endsWith('.local');

  const submittedUrls = matchedUrls.slice(0, 10);
  let indexNow: IndexingPingVerification['indexNow'];

  if (!baseReport.crawlReady) {
    indexNow = {
      configured: Boolean(indexNowKey),
      status: 'blocked_draft',
      endpoint: INDEXNOW_ENDPOINT,
      submittedUrls: [],
      message:
        baseReport.blockingReasons[0] ||
        'Listing is not live and crawl-ready yet; external crawler ping was skipped.',
    };
  } else if (!indexNowKey) {
    indexNow = {
      configured: false,
      status: 'not_configured',
      endpoint: INDEXNOW_ENDPOINT,
      submittedUrls: [],
      message:
        'Sitemap XML & SSR crawler output verified. Add INDEXNOW_KEY in server environment settings to push instant pings to Bing/IndexNow.',
    };
  } else if (isLocalHost) {
    indexNow = {
      configured: true,
      status: 'skipped_localhost',
      endpoint: INDEXNOW_ENDPOINT,
      submittedUrls: [],
      message:
        'Sitemap XML & SSR crawler output verified. IndexNow external push skips localhost and triggers automatically on your public domain.',
    };
  } else if (!sendExternalPing) {
    indexNow = {
      configured: true,
      status: 'ready',
      endpoint: INDEXNOW_ENDPOINT,
      submittedUrls,
      message:
        'Ready for instant IndexNow push. Click "Re-Verify Sitemap & Ping Crawlers" to submit right now.',
    };
  } else {
    try {
      const response = await fetch(INDEXNOW_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host: parsedHostname,
          key: indexNowKey,
          keyLocation: `${baseUrl}/${indexNowKey}.txt`,
          urlList: submittedUrls,
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (response.ok || response.status === 202) {
        indexNow = {
          configured: true,
          status: 'submitted',
          endpoint: INDEXNOW_ENDPOINT,
          httpStatus: response.status,
          submittedUrls,
          message: `Submitted ${submittedUrls.length} URL(s) to IndexNow (HTTP ${response.status}).`,
        };
      } else {
        indexNow = {
          configured: true,
          status: 'failed',
          endpoint: INDEXNOW_ENDPOINT,
          httpStatus: response.status,
          submittedUrls,
          message: `IndexNow returned HTTP ${response.status}; sitemap.xml and SSR HTML remain live for crawlers.`,
        };
      }
    } catch {
      indexNow = {
        configured: true,
        status: 'failed',
        endpoint: INDEXNOW_ENDPOINT,
        submittedUrls,
        message: 'IndexNow network ping timed out or failed; sitemap.xml and SSR HTML remain live.',
      };
    }
  }

  return {
    ...baseReport,
    indexingVerification: {
      triggeredAt: new Date().toISOString(),
      sitemapVerified,
      sitemapUrlCount: locs.length,
      matchedUrls,
      ssrVerified,
      ssrStatusCode,
      robotsAllowsUrl,
      indexNow,
    },
  };
}

export interface ProductPreflightInput {
  id?: string;
  title?: string;
  slug?: string;
  sku?: string;
  categoryId?: string;
  status?: 'draft' | 'published';
  regularPrice?: number;
  shortDescription?: string;
  description?: string;
  seoTitle?: string;
  metaDescription?: string;
  imageAlt?: string;
  imageUrls?: string[];
  activeVariantCount?: number;
  isDemo?: boolean;
}

export function preflightProductSeo(
  input: ProductPreflightInput,
  state: LocalStoreState,
  reqHost?: string,
  proto?: string,
): ProductSeoPreflightReport {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  const editId = (input.id || '').trim();
  const titleTrim = (input.title || '').trim();
  const skuTrim = (input.sku || '').trim();
  const rawSlug = (input.slug || '').trim();

  const computedSlug = sanitizeSlug(rawSlug || titleTrim) || sanitizeSlug(skuTrim) || '';
  const slugValid = Boolean(computedSlug && /^[a-z0-9-]+$/i.test(computedSlug));

  const conflictingSlugProd = slugValid
    ? state.products.find((p) => p.slug === computedSlug && p.id !== editId)
    : undefined;
  const slugUnique = slugValid && !conflictingSlugProd;

  let suggestedSlug = computedSlug || sanitizeSlug(titleTrim) || sanitizeSlug(skuTrim) || 'new-product';
  if (conflictingSlugProd) {
    const taken = new Set(state.products.filter((p) => p.id !== editId).map((p) => p.slug));
    let counter = 2;
    while (taken.has(`${computedSlug}-${counter}`) && counter < 999) {
      counter += 1;
    }
    suggestedSlug = `${computedSlug}-${counter}`;
  }

  const conflictingSkuProd = skuTrim
    ? state.products.find((p) => p.sku.toLowerCase() === skuTrim.toLowerCase() && p.id !== editId)
    : undefined;
  const skuUnique = Boolean(skuTrim) && !conflictingSkuProd;

  const assignedCat = input.categoryId
    ? state.categories.find((c) => c.id === input.categoryId)
    : undefined;
  const categoryPublished = Boolean(assignedCat && assignedCat.status === 'published');

  const effectiveSeoTitle = (
    input.seoTitle?.trim() ||
    (titleTrim ? `${titleTrim} | Zebra Creation USA` : '')
  ).trim();
  const seoTitleLength = effectiveSeoTitle.length;
  const titleLengthStatus: ProductSeoPreflightReport['titleLengthStatus'] =
    seoTitleLength === 0
      ? 'missing'
      : seoTitleLength < 30
        ? 'short'
        : seoTitleLength > 60
          ? 'long'
          : 'optimal';
  const titleLengthOptimal = titleLengthStatus === 'optimal';

  const effectiveMetaDescription = (
    input.metaDescription?.trim() ||
    input.shortDescription?.trim() ||
    input.description?.trim() ||
    ''
  ).trim();
  const metaDescriptionLength = effectiveMetaDescription.length;
  const metaLengthStatus: ProductSeoPreflightReport['metaLengthStatus'] =
    metaDescriptionLength === 0
      ? 'missing'
      : metaDescriptionLength < 120
        ? 'short'
        : metaDescriptionLength > 160
          ? 'long'
          : 'optimal';
  const metaLengthOptimal = metaLengthStatus === 'optimal';

  const safeImages = (input.imageUrls ?? [])
    .map((u) => u.trim())
    .filter((u) => u.length > 0 && isSafeUrl(u));
  const hasImage = safeImages.length > 0;
  const hasImageAlt = Boolean((input.imageAlt || '').trim());
  const activeCount = Math.max(0, Number(input.activeVariantCount ?? 0));
  const hasPriceAndVariant = Number(input.regularPrice ?? 0) > 0 && activeCount > 0;

  const published = input.status === 'published';
  const notDemo = !Boolean(input.isDemo);
  const indexReady =
    published && notDemo && categoryPublished && slugValid && slugUnique && hasPriceAndVariant;
  const inSitemap = published && notDemo && categoryPublished && slugValid && slugUnique;
  const inCollectionFeeds = published && notDemo && categoryPublished;
  const crawlReady = indexReady && inSitemap;
  const robots: 'index, follow' | 'noindex, follow' = indexReady
    ? 'index, follow'
    : 'noindex, follow';
  const jsonLdReady = indexReady;
  const jsonLdType: 'Product' | 'ProductGroup' = activeCount > 1 ? 'ProductGroup' : 'Product';

  const blockingReasons: string[] = [];
  if (!published) {
    blockingReasons.push('Status is Draft — switch to Published so search engines can index this listing.');
  }
  if (!slugValid) {
    blockingReasons.push('Enter a valid product title or URL slug (letters, numbers, and hyphens).');
  } else if (conflictingSlugProd) {
    blockingReasons.push(
      `URL slug "/products/${computedSlug}" is already assigned to "${conflictingSlugProd.title}". Use "${suggestedSlug}" instead.`,
    );
  }
  if (!skuTrim) {
    blockingReasons.push('Base SKU is required.');
  } else if (conflictingSkuProd) {
    blockingReasons.push(
      `Base SKU "${skuTrim.toUpperCase()}" is already used by "${conflictingSkuProd.title}".`,
    );
  }
  if (!input.categoryId) {
    blockingReasons.push('Select a published category before publishing.');
  } else if (!assignedCat) {
    blockingReasons.push('Selected category no longer exists.');
  } else if (assignedCat.status !== 'published') {
    blockingReasons.push(
      `Selected category "${assignedCat.name}" is Draft — publish that category or pick a published category.`,
    );
  }
  if (!hasPriceAndVariant) {
    blockingReasons.push('Add at least one active size/color variant with a valid USD price.');
  }

  const warnings: string[] = [];
  if (titleLengthStatus === 'missing') {
    warnings.push('Enter a Product Title or SEO Title (recommended 30–60 characters).');
  } else if (titleLengthStatus === 'short') {
    warnings.push(`SEO title is ${seoTitleLength} chars — expand to 30–60 chars for richer search snippets.`);
  } else if (titleLengthStatus === 'long') {
    warnings.push(`SEO title is ${seoTitleLength} chars — trim to 60 chars or fewer to avoid Google truncation.`);
  }
  if (metaLengthStatus === 'missing') {
    warnings.push('Add a Meta Description or Short Description (recommended 120–160 characters).');
  } else if (metaLengthStatus === 'short') {
    warnings.push(`Meta description is ${metaDescriptionLength} chars — expand toward 120–160 chars for stronger CTR.`);
  } else if (metaLengthStatus === 'long') {
    warnings.push(`Meta description is ${metaDescriptionLength} chars — trim to 160 chars or fewer to prevent snippet cutoff.`);
  }
  if (!hasImage) {
    warnings.push('Add at least one valid product image URL (https:// or /media/) for rich cards and OpenGraph.');
  }
  if (!hasImageAlt) {
    warnings.push('Add descriptive Primary Image ALT Text to improve image search accessibility.');
  }

  const safeSlug = computedSlug ? encodeURIComponent(computedSlug) : '';
  return {
    slug: computedSlug,
    suggestedSlug,
    canonicalUrl: `${baseUrl}/products/${safeSlug}`,
    effectiveSeoTitle,
    effectiveMetaDescription,
    seoTitleLength,
    metaDescriptionLength,
    titleLengthStatus,
    metaLengthStatus,
    robots,
    indexReady,
    crawlReady,
    inSitemap,
    inCollectionFeeds,
    jsonLdReady,
    jsonLdType,
    conflictingSlugProductTitle: conflictingSlugProd?.title ?? null,
    conflictingSkuProductTitle: conflictingSkuProd?.title ?? null,
    checks: {
      published,
      slugValid,
      slugUnique,
      skuUnique,
      categoryPublished,
      titleLengthOptimal,
      metaLengthOptimal,
      hasImage,
      hasImageAlt,
      hasPriceAndVariant,
    },
    blockingReasons,
    warnings,
    checkedAt: new Date().toISOString(),
  };
}

export interface SeoRenderResult {
  html: string;
  statusCode: number;
  robots: string;
}

export function renderSeoHtml(
  template: string,
  pathname: string,
  state: LocalStoreState,
  reqHost?: string,
  proto?: string,
): SeoRenderResult {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  const now = new Date();
  const activeRegion = state.store_settings.active_season_region || 'US';

  const publishedCategories = state.categories.filter((c) => c.status === 'published');
  const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
  const publishedProducts = sortNewestFirst(
    state.products.filter((p) => isCustomerFacingProduct(p, publishedCategoryIds)),
  );
  const { salesByProductId } = computeRealProductSales(state.orders, state.order_items);

  let title = HOME_SEO_TITLE;
  let description = HOME_SEO_DESCRIPTION;
  let canonical = `${baseUrl}${pathname === '/' ? '/' : pathname}`;
  let ogImage = `${baseUrl}/media/hero_banner_1798357958610.webp`;
  let ogImageAlt = 'Zebra Creation Women’s Fashion & Teacher Styles';
  let robots = 'index, follow';
  let statusCode = 200;
  let extraMetaTags: string[] = [];
  let jsonLdBlocks: Record<string, unknown>[] = [];
  let initialContentHtml = '';

  const productMatch = pathname.match(/^\/products\/([^/]+)\/?$/);
  const collectionMatch = pathname.match(/^\/collections\/([^/]+)\/?$/);
  const policyMatch = pathname.match(/^\/policies\/([^/]+)\/?$/);

  if (pathname.startsWith('/track')) {
    robots = 'noindex, follow';
    title = 'Track Your Order — Live US Fulfillment Status | Zebra Creation';
    description =
      'Enter your Zebra Creation order number or US carrier tracking ID for real-time fulfillment and delivery progress.';
    canonical = `${baseUrl}/track`;
  } else if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/account') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/reset-password') ||
    pathname.startsWith('/auth/callback') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/order-confirmation')
  ) {
    robots = 'noindex, nofollow';
    title = 'Zebra Creation — Secure Storefront';
  } else if (pathname === '/size-guide' || pathname === '/size-guide/') {
    title = 'Size & Fit Guide — US Standard Sizing (XS–2XL) | Zebra Creation';
    description =
      'Complete US women’s apparel sizing charts for dresses, tops, leggings, skater skirts, and occasionwear in inches and centimeters, with UK/EU equivalents.';
    canonical = `${baseUrl}/size-guide`;
    initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
      ${renderDepartmentNavHtml()}
      <h1>Size &amp; Fit Guide</h1>
      <p>${escapeHtml(description)}</p>
    </main>`;
  } else if (pathname === '/contact' || pathname === '/contact/') {
    title = 'Contact Information | Zebra Creation';
    description =
      'Questions about custom print sizing, Back to School classroom orders, or US shipping? Contact Zebra Creation support.';
    canonical = `${baseUrl}/contact`;
    initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
      ${renderDepartmentNavHtml()}
      <h1>Contact Zebra Creation</h1>
      <p>${escapeHtml(description)}</p>
    </main>`;
  } else if (policyMatch) {
    const policyKey = decodeURIComponent(policyMatch[1]);
    const policy = POLICY_SEO_MAP[policyKey];
    if (policy) {
      title = policy.title;
      description = policy.description;
      canonical = `${baseUrl}/policies/${encodeURIComponent(policyKey)}`;
      const policySections: Record<string, Array<{ heading: string; paragraphs: string[] }>> = {
        'privacy-policy': [
          {
            heading: 'Information we collect',
            paragraphs: [
              'When you use the store, we may process information you provide, including your name, email address, phone number, account profile, shipping address, order details, newsletter subscription, support messages, reviews, and any photos you submit with a review.',
              'Checkout is handled by the payment method you select. The store receives payment status and transaction references needed to process orders; payment providers handle payment-card details.',
              'Essential browser storage may be used to maintain shopping-cart, favorites, recently viewed items, and customer authentication state. Optional analytics are disabled unless you choose to allow them in Cookie Preferences.',
            ],
          },
          {
            heading: 'How information is used and shared',
            paragraphs: [
              'We use information to operate customer accounts, accept and fulfill orders, provide shipment updates, respond to support requests, moderate reviews, send requested newsletter communications, prevent abuse, and meet applicable legal obligations.',
              'Information is shared with service providers only as needed to provide the store, including the hosted database and authentication service, the payment provider selected at checkout, and shipping or tracking providers when needed to fulfill an order. Their handling is governed by their own terms and privacy notices.',
            ],
          },
          {
            heading: 'Retention, security, and your choices',
            paragraphs: [
              'We retain records for as long as needed to provide the services, maintain order and accounting records, resolve disputes, and meet legal obligations. You may unsubscribe from marketing emails and contact us to request access, correction, or deletion, subject to records we must retain.',
              'We use access controls and service-provider safeguards, but no online service can guarantee absolute security. Cookie Preferences can be changed from the site footer at any time.',
              'TODO: business owner/legal reviewer must confirm jurisdictions served, legal basis and rights process, retention periods, business contact details, provider list, and any state-specific disclosures before publication.',
            ],
          },
        ],
        'terms-and-conditions': [
          {
            heading: 'Using this store',
            paragraphs: [
              'These terms apply to your use of the Zebra Creation storefront and purchases made through it. By placing an order, you confirm that the information you provide is accurate and that you are authorized to use the selected payment method.',
            ],
          },
          {
            heading: 'Products, prices, and orders',
            paragraphs: [
              'Product images and descriptions are provided to help identify each item; colors may vary by display. Prices are shown in US dollars. Taxes, shipping charges, and availability are calculated at checkout. An order is subject to verification and acceptance; we may contact you if information is incomplete or an item cannot be supplied. A payment authorization or order receipt does not by itself guarantee shipment.',
            ],
          },
          {
            heading: 'Payment, production, and delivery',
            paragraphs: [
              'Payments are processed by the payment provider selected at checkout. Many items are made to order. Production, shipping, and carrier estimates are estimates rather than guaranteed delivery dates. See the Shipping Policy for current information.',
            ],
          },
          {
            heading: 'Returns and cancellations',
            paragraphs: [
              'Returns, exchanges, damaged items, and cancellations are handled under the current Refund Policy. Contact support with your order number before sending an item back.',
            ],
          },
          {
            heading: 'Accounts and submitted content',
            paragraphs: [
              'You are responsible for keeping your account credentials private and for activity performed through your account. Do not submit unlawful, misleading, abusive, or infringing content. Reviews and images may be moderated or removed when they violate these terms or applicable law.',
            ],
          },
          {
            heading: 'Changes and legal review',
            paragraphs: [
              'We may update product information and these terms as the store changes. TODO: legal review is required to define governing jurisdiction, dispute resolution, warranty disclaimers, liability limits, cancellation rules, and any mandatory consumer disclosures before launch.',
            ],
          },
        ],
      };
      const sections = (policySections[policyKey] ?? [])
        .map(
          (section) =>
            `<section><h2>${escapeHtml(section.heading)}</h2>${section.paragraphs
              .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
              .join('')}</section>`,
        )
        .join('');
      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        ${renderDepartmentNavHtml()}
        <h1>${escapeHtml(policy.h1)}</h1>
        <p>${escapeHtml(policy.description)}</p>
        ${policyKey === 'privacy-policy' || policyKey === 'terms-and-conditions'
          ? `<p><strong>Effective date:</strong> To be confirmed. TODO: business owner must approve the effective date and provide the legal business name/address before launch.</p>`
          : ''}
        ${sections}
      </main>`;
    } else {
      robots = 'noindex, follow';
      statusCode = 404;
      title = 'Policy Not Found | Zebra Creation';
    }
  } else if (productMatch) {
    const slug = decodeURIComponent(productMatch[1]);
    const dbProduct = publishedProducts.find((p) => p.slug === slug);
    if (dbProduct) {
      const hydrated = hydrateProduct(
        dbProduct,
        state.product_images,
        state.product_variants,
        state.inventory,
        state.discount_rules,
        state.categories,
        salesByProductId,
      );
      const primaryCat = publishedCategories.find((c) => c.id === dbProduct.category_id);
      const parentCat: DbCategory | undefined =
        primaryCat?.parent_id
          ? publishedCategories.find((c) => c.id === primaryCat.parent_id)
          : dbProduct.department
            ? publishedCategories.find(
                (c) => c.kind === 'department' && c.slug === dbProduct.department,
              )
            : undefined;

      title = hydrated.seoTitle;
      description = hydrated.metaDescription;
      canonical = `${baseUrl}/products/${encodeURIComponent(hydrated.handle)}`;
      if (hydrated.image && isSafeUrl(hydrated.image)) {
        ogImage = hydrated.image.startsWith('http') ? hydrated.image : `${baseUrl}${hydrated.image}`;
      }
      ogImageAlt = hydrated.imageAlt || hydrated.title;

      const availability =
        hydrated.totalStock > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock';

      extraMetaTags = [
        `<meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}" />`,
        `<meta property="product:price:amount" content="${hydrated.price.toFixed(2)}" />`,
        `<meta property="product:price:currency" content="USD" />`,
        `<meta property="product:availability" content="${hydrated.totalStock > 0 ? 'in stock' : 'out of stock'}" />`,
      ];

      const validImageUrls = hydrated.images
        .filter((i) => isSafeUrl(i.url))
        .map((i) => (i.url.startsWith('http') ? i.url : `${baseUrl}${i.url}`));
      const schemaImages = validImageUrls.length > 0 ? validImageUrls : [ogImage];

      const activeVariants = hydrated.variants.filter((v) => v.isActive);
      const productReviews = (state.product_reviews ?? []).filter(
        (r) => r.product_id === hydrated.id,
      );
      const avgRating =
        productReviews.length > 0
          ? Math.round(
              (productReviews.reduce((acc, r) => acc + r.rating, 0) / productReviews.length) * 10,
            ) / 10
          : null;

      if (activeVariants.length > 1) {
        const groupSchema: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': 'ProductGroup',
          productGroupID: hydrated.sku,
          name: hydrated.title,
          description: hydrated.description,
          url: canonical,
          brand: { '@type': 'Brand', name: 'Zebra Creation' },
          category: primaryCat?.name ?? hydrated.department ?? hydrated.subject,
          variesBy: ['https://schema.org/size', 'https://schema.org/color'],
          image: schemaImages,
          hasVariant: activeVariants.map((v) => ({
            '@type': 'Product',
            name: `${hydrated.title} — ${v.color} / ${v.size}`,
            sku: v.sku,
            color: v.color,
            size: v.size,
            image: ogImage,
            offers: {
              '@type': 'Offer',
              url: canonical,
              priceCurrency: 'USD',
              price: (v.salePrice ?? v.regularPrice).toFixed(2),
              availability:
                v.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              itemCondition: 'https://schema.org/NewCondition',
              shippingDetails: {
                '@type': 'OfferShippingDetails',
                shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'US' },
              },
            },
          })),
        };
        if (avgRating !== null && productReviews.length > 0) {
          groupSchema.aggregateRating = {
            '@type': 'AggregateRating',
            ratingValue: avgRating,
            reviewCount: productReviews.length,
          };
        }
        jsonLdBlocks.push(groupSchema);
      } else {
        const productSchema: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: hydrated.title,
          sku: hydrated.sku,
          image: schemaImages,
          description: hydrated.description,
          brand: { '@type': 'Brand', name: 'Zebra Creation' },
          category: primaryCat?.name ?? hydrated.department ?? hydrated.subject,
          url: canonical,
          offers: {
            '@type': 'Offer',
            url: canonical,
            priceCurrency: 'USD',
            price: hydrated.price.toFixed(2),
            availability,
            itemCondition: 'https://schema.org/NewCondition',
            shippingDetails: {
              '@type': 'OfferShippingDetails',
              shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'US' },
            },
          },
        };
        if (avgRating !== null && productReviews.length > 0) {
          productSchema.aggregateRating = {
            '@type': 'AggregateRating',
            ratingValue: avgRating,
            reviewCount: productReviews.length,
          };
        }
        jsonLdBlocks.push(productSchema);
      }

      const breadcrumbItems: Array<{ '@type': string; position: number; name: string; item: string }> = [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      ];
      if (parentCat && parentCat.id !== primaryCat?.id) {
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: breadcrumbItems.length + 1,
          name: parentCat.name,
          item: `${baseUrl}/collections/${encodeURIComponent(parentCat.slug)}`,
        });
      }
      if (primaryCat) {
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: breadcrumbItems.length + 1,
          name: primaryCat.name,
          item: `${baseUrl}/collections/${encodeURIComponent(primaryCat.slug)}`,
        });
      }
      breadcrumbItems.push({
        '@type': 'ListItem',
        position: breadcrumbItems.length + 1,
        name: hydrated.title,
        item: canonical,
      });

      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbItems,
      });

      const breadcrumbNavLinks = [
        '<a href="/">Home</a>',
        ...(parentCat && parentCat.id !== primaryCat?.id
          ? [`<a href="/collections/${encodeURIComponent(parentCat.slug)}">${escapeHtml(parentCat.name)}</a>`]
          : []),
        ...(primaryCat
          ? [`<a href="/collections/${encodeURIComponent(primaryCat.slug)}">${escapeHtml(primaryCat.name)}</a>`]
          : []),
      ].join(' / ');

      const safeProdImages = hydrated.images.filter((i) => isSafeUrl(i.url));
      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        <nav aria-label="Breadcrumb">${breadcrumbNavLinks}</nav>
        <article>
          <h1>${escapeHtml(hydrated.title)}</h1>
          <p>SKU: ${escapeHtml(hydrated.sku)}${hydrated.productType ? ` · ${escapeHtml(hydrated.productType)}` : ''}</p>
          <p>Price: $${hydrated.price.toFixed(2)} USD — ${hydrated.totalStock > 0 ? 'In stock &amp; made to order' : 'Out of stock'}</p>
          <p>${escapeHtml(hydrated.description)}</p>
          ${hydrated.fabric ? `<p>Fabric: ${escapeHtml(hydrated.fabric)}</p>` : ''}
          ${hydrated.fit ? `<p>Fit: ${escapeHtml(hydrated.fit)}</p>` : ''}
          ${hydrated.sizes.length ? `<p>Available Sizes: ${escapeHtml(hydrated.sizes.join(', '))}</p>` : ''}
          ${hydrated.colors.length ? `<p>Colors: ${escapeHtml(hydrated.colors.join(', '))}</p>` : ''}
          ${safeProdImages.map((img) => `<img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.altText || hydrated.title)}" />`).join('\n          ')}
          <p><a href="/size-guide">View Size &amp; Fit Guide</a></p>
        </article>
      </main>`;
    } else {
      robots = 'noindex, follow';
      statusCode = 404;
      title = 'Product Not Found | Zebra Creation';
      description = 'This product is currently unavailable or unpublished.';
      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        ${renderDepartmentNavHtml()}
        <h1>Product Not Found</h1>
        <p><a href="/collections/all">Browse all live Zebra Creation styles</a></p>
      </main>`;
    }
  } else if (collectionMatch) {
    const slug = decodeURIComponent(collectionMatch[1]);
    if (slug === 'all') {
      title = 'All Women’s Fashion & Teacher Styles | Zebra Creation';
      description =
        'Browse all verified dresses, tops, leggings, skater skirts, seasonal collections, and Back to School teacher clothing in sizes XS–2XL.';
      canonical = `${baseUrl}/collections/all`;
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'All Styles',
        description,
        url: canonical,
      });
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'All Styles', item: canonical },
        ],
      });
      if (publishedProducts.length > 0) {
        jsonLdBlocks.push({
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          numberOfItems: publishedProducts.length,
          itemListElement: publishedProducts.slice(0, 24).map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${baseUrl}/products/${encodeURIComponent(p.slug)}`,
            name: p.title,
          })),
        });
      }
      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        ${renderDepartmentNavHtml()}
        <h1>All Women’s Fashion &amp; Teacher Styles</h1>
        <p>${escapeHtml(description)}</p>
        ${renderProductLinksHtml(publishedProducts, state, salesByProductId)}
      </main>`;
    } else if (slug === 'styles') {
      title = 'Shop by Style — Curated Aesthetics & Seasonal Edits | Zebra Creation';
      description =
        'Explore cross-department fashion aesthetics including Dark Academia, Cottagecore, Coquette, Celestial, Gothic, Boho, Preppy, Vintage & Retro, Y2K, and dynamic seasonal edits.';
      canonical = `${baseUrl}/collections/styles`;
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Shop by Style',
        description,
        url: canonical,
      });
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'Shop by Style', item: canonical },
        ],
      });
      const styleLinks = publishedCategories
        .filter((c) => c.kind === 'style' || c.kind === 'season' || c.kind === 'campaign')
        .map((c) => `<li><a href="/collections/${encodeURIComponent(c.slug)}">${escapeHtml(c.name)}</a></li>`)
        .join('\n          ');
      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        ${renderDepartmentNavHtml()}
        <h1>Shop by Style</h1>
        <p>${escapeHtml(description)}</p>
        ${styleLinks ? `<ul>${styleLinks}</ul>` : ''}
        ${renderProductLinksHtml(publishedProducts, state, salesByProductId)}
      </main>`;
    } else if (slug === 'back-to-school') {
      title = 'Back to School Teacher Clothing & Classroom Outfits | Zebra Creation';
      description =
        'Shop comfortable, classroom-appropriate clothing for American teachers, librarians, and K-12 staff. Browse by role, garment silhouette, and Back to School design collections.';
      canonical = `${baseUrl}/collections/back-to-school`;
      const btsCat = publishedCategories.find((c) => c.slug === 'back-to-school');
      const btsProducts = btsCat
        ? getProductsForCollection(btsCat, publishedProducts, state.categories)
        : publishedProducts.filter((p) => (p.campaign_tags ?? []).includes('back-to-school'));
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Back to School Teacher Edit',
        description,
        url: canonical,
      });
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'Back to School', item: canonical },
        ],
      });
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: BTS_FAQS.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: { '@type': 'Answer', text: faq.answer },
        })),
      });
      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        ${renderDepartmentNavHtml()}
        <h1>Back to School — Teacher Clothing &amp; Classroom Edit</h1>
        <p>${escapeHtml(description)}</p>
        ${renderProductLinksHtml(btsProducts, state, salesByProductId)}
      </main>`;
    } else {
      const dbCat = state.categories.find((c) => c.slug === slug);
      if (dbCat) {
        const matchedProducts = getProductsForCollection(dbCat, publishedProducts, state.categories);
        const hydrated = hydrateCategory(
          dbCat,
          publishedProducts,
          state.categories,
          now,
          activeRegion,
        );
        title = hydrated.seoTitle;
        description = hydrated.metaDescription;
        canonical = `${baseUrl}/collections/${encodeURIComponent(hydrated.slug)}`;
        if (hydrated.imageUrl && isSafeUrl(hydrated.imageUrl)) {
          ogImage = hydrated.imageUrl.startsWith('http')
            ? hydrated.imageUrl
            : `${baseUrl}${hydrated.imageUrl}`;
        }

        // Strict indexability rule: prevent indexing empty, thin, draft, or inactive collections
        const activeNow = isCollectionActiveNow(dbCat, now, activeRegion);
        if (!hydrated.effectiveIndexable || !activeNow) {
          robots = 'noindex, follow';
        }

        const breadcrumbs: Array<{ '@type': string; position: number; name: string; item: string }> = [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
        ];
        if (dbCat.parent_id) {
          const parent = state.categories.find((c) => c.id === dbCat.parent_id);
          if (parent) {
            breadcrumbs.push({
              '@type': 'ListItem',
              position: breadcrumbs.length + 1,
              name: parent.name,
              item: `${baseUrl}/collections/${encodeURIComponent(parent.slug)}`,
            });
          }
        } else if (dbCat.kind === 'style' || dbCat.kind === 'season' || dbCat.kind === 'campaign') {
          breadcrumbs.push({
            '@type': 'ListItem',
            position: breadcrumbs.length + 1,
            name: 'Shop by Style',
            item: `${baseUrl}/collections/styles`,
          });
        }
        breadcrumbs.push({
          '@type': 'ListItem',
          position: breadcrumbs.length + 1,
          name: hydrated.name,
          item: canonical,
        });

        jsonLdBlocks.push({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: hydrated.h1Heading || hydrated.name,
          description: hydrated.description,
          url: canonical,
          inLanguage: 'en-US',
          audience: {
            '@type': 'PeopleAudience',
            geographicArea: { '@type': 'Country', name: 'United States' },
          },
        });
        jsonLdBlocks.push({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: breadcrumbs,
        });
        if (matchedProducts.length > 0) {
          jsonLdBlocks.push({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            numberOfItems: matchedProducts.length,
            itemListElement: matchedProducts.slice(0, 24).map((p, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              url: `${baseUrl}/products/${encodeURIComponent(p.slug)}`,
              name: p.title,
            })),
          });
        }
        if (hydrated.faqs && hydrated.faqs.length > 0) {
          jsonLdBlocks.push({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: hydrated.faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: { '@type': 'Answer', text: faq.answer },
            })),
          });
        }

        const childCats = publishedCategories.filter((c) => c.parent_id === dbCat.id);
        const childLinks = childCats.length
          ? `<ul>${childCats
              .map(
                (c) =>
                  `<li><a href="/collections/${encodeURIComponent(c.slug)}">${escapeHtml(c.name)}</a></li>`,
              )
              .join('')}</ul>`
          : '';

        initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
          ${renderDepartmentNavHtml()}
          <h1>${escapeHtml(hydrated.h1Heading || hydrated.name)}</h1>
          <p>${escapeHtml(hydrated.description)}</p>
          ${childLinks}
          ${hydrated.longSeoDescription ? `<p>${escapeHtml(hydrated.longSeoDescription)}</p>` : ''}
          ${renderProductLinksHtml(matchedProducts, state, salesByProductId)}
        </main>`;
      } else {
        robots = 'noindex, follow';
        statusCode = 404;
        title = 'Collection Not Found | Zebra Creation';
        initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
          ${renderDepartmentNavHtml()}
          <h1>Collection Not Found</h1>
          <p><a href="/collections/all">Browse all styles</a></p>
        </main>`;
      }
    }
  } else if (pathname === '/') {
    jsonLdBlocks.push({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: state.store_settings.store_name || 'Zebra Creation',
      url: baseUrl,
      logo: `${baseUrl}/media/hero_banner_1798357958610.webp`,
      areaServed: { '@type': 'Country', name: 'United States' },
      address: { '@type': 'PostalAddress', addressCountry: 'US' },
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer service',
        areaServed: 'US',
        availableLanguage: 'English',
      },
      sameAs: ['https://zebracreation.store/'],
    });
    jsonLdBlocks.push({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: state.store_settings.store_name || 'Zebra Creation',
      url: baseUrl,
      inLanguage: 'en-US',
      potentialAction: {
        '@type': 'SearchAction',
        target: `${baseUrl}/collections/all?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    });
    jsonLdBlocks.push({
      '@context': 'https://schema.org',
      '@type': 'OnlineStore',
      name: state.store_settings.store_name || 'Zebra Creation',
      url: baseUrl,
      currenciesAccepted: 'USD',
      paymentAccepted: 'PayPal, Credit Card (Stripe), Payoneer',
      areaServed: { '@type': 'Country', name: 'United States' },
      description,
      sameAs: ['https://zebracreation.store/'],
    });
    jsonLdBlocks.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: HOME_FAQ_SCHEMA.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    });
    initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
      ${renderDepartmentNavHtml()}
      <h1>${escapeHtml(state.home_content?.hero_title || 'Zebra Creation — Women’s Fashion & Teacher Styles')}</h1>
      <p>${escapeHtml(description)}</p>
      ${renderProductLinksHtml(publishedProducts, state, salesByProductId)}
    </main>`;
  } else {
    robots = 'noindex, follow';
    statusCode = 404;
    title = 'Page Not Found | Zebra Creation';
    description = 'The page you requested could not be found. Browse current Zebra Creation styles.';
    canonical = `${baseUrl}${pathname}`;
    initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
      ${renderDepartmentNavHtml()}
      <h1>Page Not Found</h1>
      <p>The address may be outdated or the page may have moved.</p>
      <p><a href="/collections/all">Browse all live Zebra Creation styles</a></p>
    </main>`;
  }

  const headInjection = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="${escapeHtml(robots)}" />`,
    `<meta http-equiv="content-language" content="en-US" />`,
    `<meta name="geo.region" content="US" />`,
    `<meta name="geo.placename" content="United States" />`,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<link rel="alternate" hreflang="en-US" href="${escapeHtml(canonical)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:type" content="${productMatch ? 'product' : 'website'}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:site_name" content="Zebra Creation" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(ogImageAlt)}" />`,
    ...extraMetaTags,
    ...jsonLdBlocks.map(
      (block) =>
        `<script type="application/ld+json">${JSON.stringify(block).replace(/</g, '\\u003c')}</script>`,
    ),
  ].join('\n    ');

  let html = template.replace(/<!--SSR_SEO_HEAD-->[\s\S]*?<!--\/SSR_SEO_HEAD-->/, headInjection);
  if (initialContentHtml) {
    html = html.replace('<!--SSR_SEO_NOSCRIPT-->', initialContentHtml);
  }
  return { html, statusCode, robots };
}

export function injectSeoIntoHtml(
  template: string,
  pathname: string,
  state: LocalStoreState,
  reqHost?: string,
  proto?: string,
): string {
  return renderSeoHtml(template, pathname, state, reqHost, proto).html;
}
