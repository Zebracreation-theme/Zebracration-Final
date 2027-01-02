import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInitialSeedState } from '../server/seedData.ts';
import {
  buildServerQuote,
  evaluatePromoCode,
  hydrateCategory,
  hydrateProduct,
} from '../server/pricing.ts';
import {
  isCustomerFacingProduct,
  isExplicitDemoProduct,
} from '../server/taxonomy.ts';
import {
  AUTHORIZED_ADMIN_EMAIL,
  evaluateSupabaseAdminAccess,
  hashPassword,
  isAuthorizedAdminEmail,
  isSafeUrl,
  sanitizeOriginParts,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../server/security.ts';
import {
  buildRobotsTxt,
  buildSitemapXml,
  evaluateProductCrawlReadiness,
  getValidatedIndexNowKey,
  injectSeoIntoHtml,
  preflightProductSeo,
  renderSeoHtml,
  verifyAndTriggerProductIndexing,
} from '../server/seo.ts';
import type { DbPromoCode } from '../server/types.ts';

const MOCK_PROVIDERS = {
  paypal: { configured: false, mode: 'sandbox' as const, clientId: null },
  stripe: { configured: false, publishableKey: null },
  payoneer: { configured: false, mode: 'sandbox' as const },
};

test('password hashing and verification reject mismatched secrets', () => {
  const hash = hashPassword('TeacherStyle2026!');
  assert.equal(verifyPassword('TeacherStyle2026!', hash), true);
  assert.equal(verifyPassword('WrongPassword!', hash), false);
  assert.equal(verifyPassword('TeacherStyle2026!', 'invalid-format'), false);
});

test('session tokens verify HMAC signatures and reject tampering or wrong role', () => {
  const token = signSessionToken({
    sub: 'adm-1',
    email: 'admin@zebracreation.us',
    name: 'Studio Admin',
    role: 'admin',
  });
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.email, 'admin@zebracreation.us');

  const [payloadPart, sigPart] = token.split('.');
  assert.equal(verifySessionToken(`${payloadPart}.tampered`), null);
  assert.equal(verifySessionToken(`tampered.${sigPart}`), null);

  const forgedPayload = Buffer.from(
    JSON.stringify({ sub: 'adm-1', email: 'admin@zebracreation.us', role: 'customer', exp: 'never' }),
  ).toString('base64url');
  assert.equal(verifySessionToken(`${forgedPayload}.${sigPart}`), null);
});

test('sanitizeOriginParts rejects host injection attempts', () => {
  assert.equal(sanitizeOriginParts('https', 'zebracreation.us', 3000), 'https://zebracreation.us');
  assert.equal(
    sanitizeOriginParts('http', 'evil.com@zebracreation.us', 3000),
    'http://localhost:3000',
  );
  assert.equal(
    sanitizeOriginParts('javascript', 'zebracreation.us/bad', 3000),
    'http://localhost:3000',
  );
});

test('isSafeUrl permits only relative root paths and http/https URLs', () => {
  assert.equal(isSafeUrl('/media/hero.jpg'), true);
  assert.equal(isSafeUrl('https://cdn.zebracreation.us/img.jpg'), true);
  assert.equal(isSafeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeUrl('//evil.example.com/payload.js'), false);
});

test('server checkout quote blocks demo/seed products and draft categories, and computes US totals for genuine products', () => {
  const state = createInitialSeedState();
  const prod = state.products[0];
  const variant = state.product_variants.find((v) => v.product_id === prod.id && v.is_active);
  assert.ok(variant);

  // Explicit demo/seed product must be rejected from checkout quotes
  const demoBlocked = buildServerQuote(
    state,
    [{ variantId: variant.id, quantity: 1 }],
    'CA',
    MOCK_PROVIDERS,
  );
  assert.equal(demoBlocked.quote, null);
  assert.ok(demoBlocked.error);

  // Convert test copy to genuine admin-created product
  prod.is_demo = false;
  prod.data_source = 'admin';

  const quoteRes = buildServerQuote(
    state,
    [{ variantId: variant.id, quantity: 1 }],
    'CA',
    MOCK_PROVIDERS,
  );
  assert.ok(quoteRes.quote);
  assert.equal(quoteRes.quote.currency, 'USD');
  assert.ok(quoteRes.quote.totalAmount > quoteRes.quote.subtotal);

  // Move product category to draft — server quote must block quoting/ordering it
  const category = state.categories.find((c) => c.id === prod.category_id);
  assert.ok(category);
  category.status = 'draft';

  const blockedRes = buildServerQuote(
    state,
    [{ variantId: variant.id, quantity: 1 }],
    'CA',
    MOCK_PROVIDERS,
  );
  assert.equal(blockedRes.quote, null);
  assert.ok(blockedRes.error);
});

test('promo code evaluation respects enabled state, min order, expiration, and usage limits', () => {
  const activePromo: DbPromoCode = {
    id: 'promo-1',
    code: 'TEACH15',
    description: '15% off $50+',
    discount_type: 'percentage',
    value: 15,
    min_order_amount: 50,
    max_uses: 100,
    uses_count: 5,
    starts_at: null,
    expires_at: null,
    is_enabled: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const valid = evaluatePromoCode('teach15', [activePromo], 100);
  assert.equal(valid.appliedCode, 'TEACH15');
  assert.equal(valid.discountAmount, 15);
  assert.equal(valid.error, null);

  const belowMin = evaluatePromoCode('TEACH15', [activePromo], 30);
  assert.equal(belowMin.appliedCode, null);
  assert.ok(belowMin.error);

  const maxedOut = evaluatePromoCode('TEACH15', [{ ...activePromo, uses_count: 100 }], 100);
  assert.equal(maxedOut.appliedCode, null);
  assert.ok(maxedOut.error);
});

test('SEO helpers sanitize hosts, omit draft URLs from sitemap, and noindex private routes', () => {
  const state = createInitialSeedState();
  const prevAppUrl = process.env.APP_URL;
  delete process.env.APP_URL;
  try {
    const robots = buildRobotsTxt('evil.com/path', 'https');
    assert.match(robots, /^Sitemap: https:\/\/localhost:\d+\/sitemap\.xml/m);
  } finally {
    if (prevAppUrl !== undefined) {
      process.env.APP_URL = prevAppUrl;
    } else {
      delete process.env.APP_URL;
    }
  }

  const prod = state.products[0];
  prod.status = 'draft';
  const sitemap = buildSitemapXml(state, 'shop.zebracreation.us', 'https');
  assert.equal(sitemap.includes(`/products/${encodeURIComponent(prod.slug)}`), false);

  const template =
    '<html><head><!--SSR_SEO_HEAD--><title>Default</title><!--/SSR_SEO_HEAD--></head><body><!--SSR_SEO_NOSCRIPT--></body></html>';
  const adminHtml = injectSeoIntoHtml(template, '/admin', state, 'shop.zebracreation.us', 'https');
  assert.match(adminHtml, /<meta name="robots" content="noindex, nofollow" \/>/);
});

test('explicit demo/seed flags exclude demo products from storefront and sitemap without demo image fallbacks', () => {
  const state = createInitialSeedState();
  assert.ok(state.products.length > 0);
  for (const p of state.products) {
    assert.equal(p.is_demo, true);
    assert.equal(p.data_source, 'seed');
    assert.equal(isExplicitDemoProduct(p), true);
  }

  const publishedCategoryIds = new Set(
    state.categories.filter((c) => c.status === 'published').map((c) => c.id),
  );
  const demoSitemap = buildSitemapXml(state, 'shop.zebracreation.us', 'https');
  assert.equal(demoSitemap.includes('/products/'), false);

  // Genuine product with no image must not receive a hardcoded demo image URL
  const genuine = {
    ...state.products[0],
    id: 'real-admin-1',
    slug: 'genuine-admin-dress',
    is_demo: false,
    data_source: 'admin' as const,
  };
  assert.equal(isExplicitDemoProduct(genuine), false);
  assert.equal(isCustomerFacingProduct(genuine, publishedCategoryIds), true);

  const hydrated = hydrateProduct(genuine, [], [], [], [], state.categories);
  assert.equal(hydrated.image, '');
  assert.equal(hydrated.isDemo, false);
  assert.equal(hydrated.dataSource, 'admin');

  state.products.push(genuine);
  const liveSitemap = buildSitemapXml(state, 'shop.zebracreation.us', 'https');
  assert.equal(liveSitemap.includes('/products/genuine-admin-dress'), true);
});

test('category counts reflect empty state when only demo products exist and preserve genuine provider SKU/inventory relationships', () => {
  const state = createInitialSeedState();
  const publishedCategories = state.categories.filter((c) => c.status === 'published');
  const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));

  // Only explicit demo products exist -> storefront sees 0 customer-facing products and 0 category count
  const emptyFacing = state.products.filter((p) => isCustomerFacingProduct(p, publishedCategoryIds));
  assert.equal(emptyFacing.length, 0);

  const dressesCat = publishedCategories.find((c) => c.slug === 'dresses')!;
  const emptyHydratedCat = hydrateCategory(dressesCat, emptyFacing, state.categories);
  assert.equal(emptyHydratedCat.productCount, 0);

  // Genuine provider-synced product preserves category links, SKUs, and inventory while demo rows stay untouched
  const providerProduct = {
    ...state.products[0],
    id: 'prov-dress-101',
    slug: 'provider-synced-dress',
    sku: 'PRV-101',
    category_id: 'cat-skater-dresses',
    department: 'dresses',
    is_demo: false,
    data_source: 'provider' as const,
  };
  const providerVariant = {
    ...state.product_variants[0],
    id: 'prov-var-101',
    product_id: 'prov-dress-101',
    sku: 'PRV-101-DEFAULT-M',
  };
  const providerInventory = {
    ...state.inventory[0],
    id: 'prov-inv-101',
    variant_id: 'prov-var-101',
    quantity_available: 18,
  };

  state.products.push(providerProduct);
  state.product_variants.push(providerVariant);
  state.inventory.push(providerInventory);

  const liveFacing = state.products.filter((p) => isCustomerFacingProduct(p, publishedCategoryIds));
  assert.equal(liveFacing.length, 1);
  assert.equal(liveFacing[0].id, 'prov-dress-101');

  const populatedDressesCat = hydrateCategory(dressesCat, liveFacing, state.categories);
  assert.equal(populatedDressesCat.productCount, 1);

  const hydratedProvider = hydrateProduct(
    providerProduct,
    [],
    state.product_variants,
    state.inventory,
    [],
    state.categories,
  );
  assert.equal(hydratedProvider.dataSource, 'provider');
  assert.equal(hydratedProvider.isDemo, false);
  assert.equal(hydratedProvider.variants[0]?.sku, 'PRV-101-DEFAULT-M');
  assert.equal(hydratedProvider.totalStock, 18);
});

test('publishing a genuine listing immediately makes it index-ready, crawl-ready, in sitemap.xml, and linked in SSR HTML', () => {
  const state = createInitialSeedState();
  const template =
    '<html><head><!--SSR_SEO_HEAD--><title>Default</title><!--/SSR_SEO_HEAD--></head><body><!--SSR_SEO_NOSCRIPT--></body></html>';

  const newProduct = {
    ...state.products[0],
    id: 'prod-instant-seo-1',
    slug: 'celestial-library-skater-dress',
    title: 'Celestial Library Skater Dress',
    sku: 'ZC-LIB-901',
    category_id: 'cat-skater-dresses',
    collections: ['all', 'skater-dresses', 'dresses'],
    department: 'dresses',
    status: 'draft' as const,
    is_demo: false,
    data_source: 'admin' as const,
    seo_title: 'Celestial Library Skater Dress | Zebra Creation',
    meta_description: 'Whimsical celestial print skater dress tailored for teachers and book lovers in sizes XS–2XL.',
  };
  const newVariant = {
    ...state.product_variants[0],
    id: 'var-instant-seo-1',
    product_id: 'prod-instant-seo-1',
    sku: 'ZC-LIB-901-BLK-M',
  };
  const newInventory = {
    ...state.inventory[0],
    id: 'inv-instant-seo-1',
    variant_id: 'var-instant-seo-1',
    quantity_available: 12,
  };
  const newImage = {
    id: 'img-instant-seo-1',
    product_id: 'prod-instant-seo-1',
    url: '/media/hero_banner_1798357958610.webp',
    alt_text: 'Celestial Library Skater Dress',
    is_primary: true,
    sort_order: 0,
  };

  state.products.push(newProduct);
  state.product_variants.push(newVariant);
  state.inventory.push(newInventory);
  state.product_images.push(newImage);

  // While draft: excluded from sitemap and not indexable
  const draftCheck = evaluateProductCrawlReadiness(newProduct, state, 'zebracreation.us', 'https');
  assert.equal(draftCheck.indexReady, false);
  assert.equal(draftCheck.crawlReady, false);
  assert.equal(draftCheck.robots, 'noindex, follow');
  assert.equal(draftCheck.inSitemap, false);

  // Publish immediately -> indexReady, crawlReady, sitemap, JSON-LD, and SSR links are active
  newProduct.status = 'published';
  newProduct.published_at = new Date().toISOString();

  const liveCheck = evaluateProductCrawlReadiness(newProduct, state, 'zebracreation.us', 'https');
  assert.equal(liveCheck.indexReady, true);
  assert.equal(liveCheck.crawlReady, true);
  assert.equal(liveCheck.robots, 'index, follow');
  assert.equal(liveCheck.inSitemap, true);
  assert.equal(liveCheck.checks.internalLinksReady, true);
  assert.equal(liveCheck.jsonLdReady, true);
  assert.equal(liveCheck.blockingReasons.length, 0);

  const prevAppUrl = process.env.APP_URL;
  delete process.env.APP_URL;
  try {
    const sitemap = buildSitemapXml(state, 'zebracreation.us', 'https');
    assert.equal(sitemap.includes('/products/celestial-library-skater-dress'), true);

    const productSsr = renderSeoHtml(
      template,
      '/products/celestial-library-skater-dress',
      state,
      'zebracreation.us',
      'https',
    );
    assert.equal(productSsr.statusCode, 200);
    assert.match(productSsr.html, /<meta name="robots" content="index, follow" \/>/);
    assert.match(productSsr.html, /<link rel="canonical" href="https:\/\/zebracreation\.us\/products\/celestial-library-skater-dress" \/>/);
    assert.match(productSsr.html, /"@type":"Product"/);
    assert.match(productSsr.html, /"@type":"BreadcrumbList"/);
    assert.match(productSsr.html, /<meta property="product:price:currency" content="USD" \/>/);

    const homeSsr = renderSeoHtml(template, '/', state, 'zebracreation.us', 'https');
    assert.equal(homeSsr.statusCode, 200);
    assert.equal(homeSsr.html.includes('href="/products/celestial-library-skater-dress"'), true);

    const colSsr = renderSeoHtml(template, '/collections/skater-dresses', state, 'zebracreation.us', 'https');
    assert.equal(colSsr.statusCode, 200);
    assert.equal(colSsr.html.includes('href="/products/celestial-library-skater-dress"'), true);
    assert.match(colSsr.html, /"@type":"ItemList"/);

    // If assigned category becomes draft, readiness reports the exact blocker and SSR returns 404/noindex
    const cat = state.categories.find((c) => c.id === 'cat-skater-dresses')!;
    cat.status = 'draft';
    const blockedCheck = evaluateProductCrawlReadiness(newProduct, state, 'zebracreation.us', 'https');
    assert.equal(blockedCheck.indexReady, false);
    assert.equal(blockedCheck.checks.categoryPublished, false);
    assert.ok(blockedCheck.blockingReasons.some((r) => r.includes('Draft')));

    const blockedSsr = renderSeoHtml(
      template,
      '/products/celestial-library-skater-dress',
      state,
      'zebracreation.us',
      'https',
    );
    assert.equal(blockedSsr.statusCode, 404);
    assert.match(blockedSsr.html, /<meta name="robots" content="noindex, follow" \/>/);
  } finally {
    if (prevAppUrl !== undefined) {
      process.env.APP_URL = prevAppUrl;
    } else {
      delete process.env.APP_URL;
    }
  }
});

test('getValidatedIndexNowKey enforces 8-128 char alphanumeric/hyphen format', () => {
  const prevKey = process.env.INDEXNOW_KEY;
  try {
    delete process.env.INDEXNOW_KEY;
    assert.equal(getValidatedIndexNowKey(), null);

    process.env.INDEXNOW_KEY = 'short';
    assert.equal(getValidatedIndexNowKey(), null);

    process.env.INDEXNOW_KEY = 'bad/key?with=chars';
    assert.equal(getValidatedIndexNowKey(), null);

    process.env.INDEXNOW_KEY = 'zc-indexnow-key-2026-valid';
    assert.equal(getValidatedIndexNowKey(), 'zc-indexnow-key-2026-valid');
  } finally {
    if (prevKey !== undefined) {
      process.env.INDEXNOW_KEY = prevKey;
    } else {
      delete process.env.INDEXNOW_KEY;
    }
  }
});

test('verifyAndTriggerProductIndexing verifies sitemap, live SSR HTML, and SSRF-safe IndexNow payload', async () => {
  const state = createInitialSeedState();
  const product = {
    ...state.products[0],
    id: 'prod-ping-verify-1',
    slug: 'botanical-teacher-skater-dress',
    title: 'Botanical Teacher Skater Dress',
    sku: 'ZC-BOT-501',
    category_id: 'cat-skater-dresses',
    collections: ['all', 'skater-dresses', 'dresses'],
    department: 'dresses',
    status: 'draft' as const,
    is_demo: false,
    data_source: 'admin' as const,
    seo_title: 'Botanical Teacher Skater Dress | Zebra Creation',
    meta_description:
      'Classroom-ready botanical skater dress designed for teachers and educators in XS–2XL.',
  };
  const variant = {
    ...state.product_variants[0],
    id: 'var-ping-verify-1',
    product_id: 'prod-ping-verify-1',
    sku: 'ZC-BOT-501-BLK-M',
  };
  const inv = {
    ...state.inventory[0],
    id: 'inv-ping-verify-1',
    variant_id: 'var-ping-verify-1',
    quantity_available: 15,
  };
  const img = {
    id: 'img-ping-verify-1',
    product_id: 'prod-ping-verify-1',
    url: '/media/hero_banner_1798357958610.webp',
    alt_text: 'Botanical Teacher Skater Dress',
    is_primary: true,
    sort_order: 0,
  };
  state.products.push(product);
  state.product_variants.push(variant);
  state.inventory.push(inv);
  state.product_images.push(img);

  const prevAppUrl = process.env.APP_URL;
  const prevKey = process.env.INDEXNOW_KEY;
  const prevFetch = globalThis.fetch;
  delete process.env.APP_URL;

  try {
    process.env.INDEXNOW_KEY = 'zc-test-indexnow-key-12345';

    // 1. Draft product blocks external ping and fails sitemap/SSR checks
    const draftVerification = await verifyAndTriggerProductIndexing(product, state, {
      reqHost: 'shop.zebracreation.us',
      proto: 'https',
      sendExternalPing: true,
    });
    assert.equal(draftVerification.crawlReady, false);
    assert.equal(draftVerification.indexingVerification?.sitemapVerified, false);
    assert.equal(draftVerification.indexingVerification?.ssrVerified, false);
    assert.equal(draftVerification.indexingVerification?.indexNow.status, 'blocked_draft');

    // 2. Publish product on localhost -> sitemap & SSR verified, external ping cleanly skipped
    product.status = 'published';
    product.published_at = new Date().toISOString();

    const localVerification = await verifyAndTriggerProductIndexing(product, state, {
      reqHost: 'localhost:3000',
      proto: 'http',
      sendExternalPing: true,
    });
    assert.equal(localVerification.crawlReady, true);
    assert.equal(localVerification.indexingVerification?.sitemapVerified, true);
    assert.equal(localVerification.indexingVerification?.ssrVerified, true);
    assert.equal(localVerification.indexingVerification?.robotsAllowsUrl, true);
    assert.equal(localVerification.indexingVerification?.indexNow.status, 'skipped_localhost');

    // 3. Publish on public domain -> dispatches exact IndexNow POST payload to api.indexnow.org
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response('', { status: 202 });
    }) as typeof globalThis.fetch;

    const liveVerification = await verifyAndTriggerProductIndexing(product, state, {
      reqHost: 'shop.zebracreation.us',
      proto: 'https',
      sendExternalPing: true,
    });

    assert.equal(capturedUrl, 'https://api.indexnow.org/indexnow');
    assert.ok(capturedBody);
    assert.equal(capturedBody.host, 'shop.zebracreation.us');
    assert.equal(capturedBody.key, 'zc-test-indexnow-key-12345');
    assert.equal(
      capturedBody.keyLocation,
      'https://shop.zebracreation.us/zc-test-indexnow-key-12345.txt',
    );
    assert.ok(Array.isArray(capturedBody.urlList));
    assert.ok(
      (capturedBody.urlList as string[]).includes(
        'https://shop.zebracreation.us/products/botanical-teacher-skater-dress',
      ),
    );
    assert.equal(liveVerification.indexingVerification?.indexNow.status, 'submitted');
    assert.equal(liveVerification.indexingVerification?.indexNow.httpStatus, 202);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevAppUrl !== undefined) {
      process.env.APP_URL = prevAppUrl;
    } else {
      delete process.env.APP_URL;
    }
    if (prevKey !== undefined) {
      process.env.INDEXNOW_KEY = prevKey;
    } else {
      delete process.env.INDEXNOW_KEY;
    }
  }
});

test('preflightProductSeo detects duplicate slugs, evaluates title/meta lengths, and computes indexability flags', () => {
  const state = createInitialSeedState();
  const existing = state.products[0];

  // 1. Conflicting slug against an existing catalog product + short title + draft category
  const conflict = preflightProductSeo(
    {
      title: 'Short',
      slug: existing.slug,
      sku: 'ZC-PREFLIGHT-1',
      categoryId: existing.category_id,
      status: 'published',
      regularPrice: 68,
      seoTitle: 'Short Title',
      metaDescription: 'Too short.',
      imageUrls: ['/media/hero_banner_1798357958610.webp'],
      activeVariantCount: 3,
    },
    state,
    'shop.zebracreation.us',
    'https',
  );
  assert.equal(conflict.checks.slugUnique, false);
  assert.equal(conflict.conflictingSlugProductTitle, existing.title);
  assert.equal(conflict.suggestedSlug, `${existing.slug}-2`);
  assert.equal(conflict.titleLengthStatus, 'short');
  assert.equal(conflict.metaLengthStatus, 'short');
  assert.equal(conflict.indexReady, false);
  assert.equal(conflict.robots, 'noindex, follow');
  assert.equal(conflict.inSitemap, false);

  // 2. Same slug allowed when editing that same existing product (id exclusion)
  const selfEdit = preflightProductSeo(
    {
      id: existing.id,
      title: 'Teacher Floral Skater Dress',
      slug: existing.slug,
      sku: existing.sku,
      categoryId: existing.category_id,
      status: 'published',
      regularPrice: 68,
      seoTitle: 'Teacher Floral Botanical Skater Dress | Zebra Creation',
      metaDescription:
        'Shop our classroom-friendly botanical skater dress with vibrant edge-to-edge printing in sizes XS to 2XL and fast US delivery.',
      imageAlt: 'Teacher wearing botanical print skater dress',
      imageUrls: ['/media/hero_banner_1798357958610.webp'],
      activeVariantCount: 3,
    },
    state,
    'shop.zebracreation.us',
    'https',
  );
  assert.equal(selfEdit.checks.slugUnique, true);
  assert.equal(selfEdit.checks.skuUnique, true);
  assert.equal(selfEdit.titleLengthStatus, 'optimal');
  assert.equal(selfEdit.metaLengthStatus, 'optimal');
  assert.equal(selfEdit.indexReady, true);
  assert.equal(selfEdit.crawlReady, true);
  assert.equal(selfEdit.robots, 'index, follow');
  assert.equal(selfEdit.inSitemap, true);
  assert.equal(selfEdit.jsonLdType, 'ProductGroup');
  assert.equal(selfEdit.blockingReasons.length, 0);

  // 3. Draft status switches robots to noindex and blocks sitemap inclusion cleanly
  const draftState = preflightProductSeo(
    {
      title: 'New Classroom Dress',
      slug: 'brand-new-unique-classroom-dress',
      sku: 'ZC-NEW-777',
      categoryId: existing.category_id,
      status: 'draft',
      regularPrice: 68,
      seoTitle: 'Classroom Botanical Dress for Teachers | Zebra Creation',
      metaDescription:
        'Shop our classroom-friendly botanical dress with vibrant edge-to-edge printing in sizes XS to 2XL and fast US delivery today.',
      imageUrls: ['/media/hero_banner_1798357958610.webp'],
      activeVariantCount: 1,
    },
    state,
    'shop.zebracreation.us',
    'https',
  );
  assert.equal(draftState.checks.slugUnique, true);
  assert.equal(draftState.indexReady, false);
  assert.equal(draftState.inSitemap, false);
  assert.equal(draftState.robots, 'noindex, follow');
  assert.equal(draftState.jsonLdType, 'Product');
});

test('isAuthorizedAdminEmail restricts access strictly to creatixstudio9@gmail.com', () => {
  assert.equal(AUTHORIZED_ADMIN_EMAIL, 'creatixstudio9@gmail.com');
  assert.equal(isAuthorizedAdminEmail('creatixstudio9@gmail.com'), true);
  assert.equal(isAuthorizedAdminEmail('  CREATIXSTUDIO9@GMAIL.COM  '), true);
  assert.equal(isAuthorizedAdminEmail('admin@zebracreation.us'), false);
  assert.equal(isAuthorizedAdminEmail('creatixstudio9+alias@gmail.com'), false);
  assert.equal(isAuthorizedAdminEmail('customer@example.com'), false);
  assert.equal(isAuthorizedAdminEmail(''), false);
  assert.equal(isAuthorizedAdminEmail(null), false);
});

test('evaluateSupabaseAdminAccess enforces verified email, authorized admin email, active allowlist, and UID binding', () => {
  // Missing user ID -> 401
  assert.equal(
    evaluateSupabaseAdminAccess({
      userId: null,
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: true,
      requireAllowlistRow: false,
    }).status,
    401,
  );

  // Unverified authorized email -> 403
  assert.equal(
    evaluateSupabaseAdminAccess({
      userId: 'uid-admin-1',
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: false,
      requireAllowlistRow: false,
    }).status,
    403,
  );

  // Other verified authenticated email -> 403
  assert.equal(
    evaluateSupabaseAdminAccess({
      userId: 'uid-customer-1',
      email: 'customer@example.com',
      emailVerified: true,
      requireAllowlistRow: false,
    }).status,
    403,
  );

  // Authorized email without active allowlist row when required -> 403
  assert.equal(
    evaluateSupabaseAdminAccess({
      userId: 'uid-admin-1',
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: true,
      adminRow: null,
      requireAllowlistRow: true,
    }).status,
    403,
  );

  // Inactive allowlist row -> 403
  assert.equal(
    evaluateSupabaseAdminAccess({
      userId: 'uid-admin-1',
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: true,
      adminRow: { id: 'a-1', email: AUTHORIZED_ADMIN_EMAIL, user_id: 'uid-admin-1', is_active: false },
      requireAllowlistRow: true,
    }).status,
    403,
  );

  // Mismatched UID binding on allowlist row -> 403
  assert.equal(
    evaluateSupabaseAdminAccess({
      userId: 'uid-attacker',
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: true,
      adminRow: { id: 'a-1', email: AUTHORIZED_ADMIN_EMAIL, user_id: 'uid-real-admin', is_active: true },
      requireAllowlistRow: true,
    }).status,
    403,
  );

  // Allowlist row belonging to a different email -> 403
  assert.equal(
    evaluateSupabaseAdminAccess({
      userId: 'uid-admin-1',
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: true,
      adminRow: { id: 'a-2', email: 'rogue@example.com', user_id: 'uid-admin-1', is_active: true },
      requireAllowlistRow: true,
    }).status,
    403,
  );

  // Authorized verified admin with matching active allowlist row -> 200
  const okWithRow = evaluateSupabaseAdminAccess({
    userId: 'uid-admin-1',
    email: 'CREATIXSTUDIO9@gmail.com',
    emailVerified: true,
    adminRow: { id: 'a-1', email: AUTHORIZED_ADMIN_EMAIL, user_id: 'uid-admin-1', is_active: true },
    requireAllowlistRow: true,
  });
  assert.equal(okWithRow.allowed, true);
  assert.equal(okWithRow.status, 200);

  // Authorized verified admin before UID is first bound -> 200
  const okUnbound = evaluateSupabaseAdminAccess({
    userId: 'uid-admin-1',
    email: AUTHORIZED_ADMIN_EMAIL,
    emailVerified: true,
    adminRow: { id: 'a-1', email: AUTHORIZED_ADMIN_EMAIL, user_id: null, is_active: true },
    requireAllowlistRow: true,
  });
  assert.equal(okUnbound.allowed, true);
  assert.equal(okUnbound.status, 200);

  // Authorized verified admin in anon-key-only mode -> 200
  const okAnonMode = evaluateSupabaseAdminAccess({
    userId: 'uid-admin-1',
    email: AUTHORIZED_ADMIN_EMAIL,
    emailVerified: true,
    requireAllowlistRow: false,
  });
  assert.equal(okAnonMode.allowed, true);
  assert.equal(okAnonMode.status, 200);
});




test('customer and admin authentication use separate, appropriately sized retry windows', () => {
  const source = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(source, /const customerAuthLimiter = rateLimit\(\{[\s\S]*?max:\s*120/);
  assert.match(source, /const customerEmailSendLimiter = rateLimit\(\{[\s\S]*?max:\s*8/);
  assert.match(source, /const customerVerifyLimiter = rateLimit\(\{[\s\S]*?max:\s*120/);
  assert.match(source, /const adminLoginLimiter = rateLimit\(\{[\s\S]*?max:\s*30/);
  assert.match(source, /const adminSetupLimiter = rateLimit\(\{[\s\S]*?max:\s*5/);

  assert.match(source, /\/api\/auth\/customer\/login', customerAuthLimiter/);
  assert.match(source, /\/api\/auth\/customer\/forgot-password', customerEmailSendLimiter/);
  assert.match(source, /\/api\/auth\/customer\/verify-otp', customerVerifyLimiter/);
  assert.match(source, /\/api\/auth\/login', adminLoginLimiter/);

  // The retired shared limiter must not reappear and couple customer/admin retries.
  assert.doesNotMatch(source, /const authLimiter = rateLimit/);
  assert.doesNotMatch(source, /\/api\/auth\/customer\/login', authLimiter/);
  assert.doesNotMatch(source, /\/api\/auth\/login', authLimiter/);
});

test('Terms is crawlable, sitemap-listed, and unknown routes return a real noindex 404', () => {
  const state = createInitialSeedState();
  const template = '<!doctype html><html><head><!--SSR_SEO_HEAD--><!--/SSR_SEO_HEAD--></head><body><!--SSR_SEO_NOSCRIPT--></body></html>';
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /if \(path === '\/'\) return \{ name: 'home' \}/);
  const sitemap = buildSitemapXml(state, 'zebracreation.store', 'https');
  assert.match(sitemap, /https:\/\/zebracreation\.store\/policies\/terms-and-conditions/);
  assert.doesNotMatch(sitemap, /\/(admin|account|checkout)(?:\/|<)/);
  const terms = renderSeoHtml(template, '/policies/terms-and-conditions', state, 'zebracreation.store', 'https');
  assert.equal(terms.statusCode, 200);
  assert.match(terms.html, /<title>Terms &amp; Conditions \| Zebra Creation<\/title>/);
  assert.match(terms.html, /Effective date:<\/strong> To be confirmed/);
  assert.doesNotMatch(terms.html, /January 2, 2027/);
  assert.match(terms.html, /governing jurisdiction/);

  const notFound = renderSeoHtml(template, '/missing-launch-route', state, 'zebracreation.store', 'https');
  assert.equal(notFound.statusCode, 404);
  assert.equal(notFound.robots, 'noindex, follow');
  assert.match(notFound.html, /<h1>Page Not Found<\/h1>/);
  assert.match(notFound.html, /content="noindex, follow"/);
});

test('public contact and newsletter endpoints isolate spam with honeypots and dedicated limits', () => {
  const source = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(source, /app\.post\('\/api\/storefront\/newsletter', newsletterLimiter/);
  assert.match(source, /app\.post\('\/api\/storefront\/contact', contactFormLimiter/);
  assert.match(source, /if \(parsed\.data\.website\.trim\(\)\)/);
  assert.match(source, /website: z\.string\(\)\.max\(500\)\.optional\(\)\.default\(''\)/);
});

test('analytics requires stored opt-in and a valid public measurement ID', () => {
  const source = readFileSync(new URL('../src/lib/analytics.ts', import.meta.url), 'utf8');
  assert.match(source, /if \(!hasAnalyticsConsent\(\) \|\| !\/\^G-\[A-Z0-9\]\+\$\/i\.test\(GA_MEASUREMENT_ID\)\)/);
  assert.match(source, /VITE_GA_MEASUREMENT_ID/);
  assert.match(source, /G-\[A-Z0-9\]\+/);
  assert.match(source, /analytics_storage: 'denied'/);
  assert.match(source, /getElementById\('zc-google-analytics'\)\?\.remove\(\)/);
  assert.match(source, /delete window\.gtag/);
  assert.match(source, /analytics_storage: 'granted'/);
});
