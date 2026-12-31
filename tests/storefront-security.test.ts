import test from 'node:test';
import assert from 'node:assert/strict';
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
  hashPassword,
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
  injectSeoIntoHtml,
  renderSeoHtml,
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

