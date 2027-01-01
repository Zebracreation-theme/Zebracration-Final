import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { hydrateProduct } from '../server/pricing.ts';
import { renderSeoHtml } from '../server/seo.ts';
import { createInitialSeedState } from '../server/seedData.ts';
import type { DbProductReview } from '../server/types.ts';

function makeReview(overrides: Partial<DbProductReview>): DbProductReview {
  const now = new Date().toISOString();
  return {
    id: `rev-${Math.random().toString(36).slice(2, 7)}`,
    product_id: 'prod-1',
    reviewer_name: 'Maya L.',
    educator_role: 'Elementary Teacher',
    rating: 5,
    fit_feedback: 'true_to_size',
    title: 'Great fit',
    comment: 'Fits comfortably for full school days.',
    photo_urls: [],
    verified_purchase: true,
    created_at: now,
    ...overrides,
  };
}

test('hydrateProduct aggregates review ratings, counts, and fit consensus cleanly', () => {
  const state = createInitialSeedState();
  const baseProduct = {
    ...state.products[0],
    id: 'prod-rev-1',
    is_demo: false,
    data_source: 'admin' as const,
  };

  const noReviews = hydrateProduct(
    baseProduct,
    state.product_images,
    state.product_variants,
    state.inventory,
    state.discount_rules,
    state.categories,
    undefined,
    [],
  );
  assert.equal(noReviews.ratingAverage, undefined);
  assert.equal(noReviews.reviewCount, undefined);
  assert.equal(noReviews.fitConsensusLabel, undefined);
  assert.equal(noReviews.trueToSizePercent, undefined);

  const reviews: DbProductReview[] = [
    makeReview({ product_id: 'prod-rev-1', rating: 5, fit_feedback: 'true_to_size', photo_urls: ['/media/uploads/reviews/a.jpg'] }),
    makeReview({ product_id: 'prod-rev-1', rating: 4, fit_feedback: 'true_to_size' }),
    makeReview({ product_id: 'prod-rev-1', rating: 5, fit_feedback: 'runs_small' }),
    makeReview({ product_id: 'other-product', rating: 1, fit_feedback: 'runs_large' }),
  ];

  const hydrated = hydrateProduct(
    baseProduct,
    state.product_images,
    state.product_variants,
    state.inventory,
    state.discount_rules,
    state.categories,
    undefined,
    reviews,
  );
  assert.equal(hydrated.reviewCount, 3);
  assert.equal(hydrated.ratingAverage, 4.7);
  assert.equal(hydrated.fitConsensusLabel, 'True to Size');
  assert.equal(hydrated.trueToSizePercent, 67);

  const runsSmall = hydrateProduct(
    baseProduct,
    state.product_images,
    state.product_variants,
    state.inventory,
    state.discount_rules,
    state.categories,
    undefined,
    [
      makeReview({ product_id: 'prod-rev-1', rating: 4, fit_feedback: 'runs_small' }),
      makeReview({ product_id: 'prod-rev-1', rating: 3, fit_feedback: 'runs_small' }),
      makeReview({ product_id: 'prod-rev-1', rating: 5, fit_feedback: 'true_to_size' }),
    ],
  );
  assert.equal(runsSmall.fitConsensusLabel, 'Runs Slightly Small');
  assert.equal(runsSmall.trueToSizePercent, 33);
});

test('renderSeoHtml serves noindex, follow metadata and canonical URL for /track', () => {
  const state = createInitialSeedState();
  const template =
    '<html><head><!--SSR_SEO_HEAD--><title>Default</title><!--/SSR_SEO_HEAD--></head><body><!--SSR_SEO_NOSCRIPT--></body></html>';
  const prevAppUrl = process.env.APP_URL;
  delete process.env.APP_URL;
  try {
    const rendered = renderSeoHtml(template, '/track', state, 'zebracreation.store', 'https');
    assert.equal(rendered.statusCode, 200);
    assert.equal(rendered.robots, 'noindex, follow');
    assert.match(rendered.html, /<meta name="robots" content="noindex, follow" \/>/);
    assert.match(rendered.html, /<title>Track Your Order/);
    assert.match(rendered.html, /<link rel="canonical" href="https:\/\/zebracreation\.store\/track" \/>/);
  } finally {
    if (prevAppUrl !== undefined) process.env.APP_URL = prevAppUrl;
    else delete process.env.APP_URL;
  }
});

test('review photo and customer address migration preserves strict RLS ownership', async () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20270101000001_review_photos_and_customer_addresses.sql',
  );
  const sql = await fs.readFile(migrationPath, 'utf8');
  assert.match(sql, /ALTER TABLE public\.product_reviews\s+ADD COLUMN IF NOT EXISTS photo_urls text\[\]/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.customer_addresses/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.customer_addresses FROM anon/i);
  assert.match(sql, /auth\.uid\(\) = user_id/i);
  assert.match(sql, /public\.is_admin\(\)/i);
});

test('customerApi.updateProfile persists fullName, phone, and preferredPaymentMethod directly via Supabase', async () => {
  const { customerApi } = await import('../src/lib/api.ts');
  const { supabaseBrowser } = await import('../src/lib/supabaseBrowser.ts');
  const auth = supabaseBrowser.auth as any;
  const originalUpdateUser = auth.updateUser;
  const originalFetch = globalThis.fetch;

  let updatedMetadata: Record<string, unknown> = {};
  auth.updateUser = async ({ data }: { data: Record<string, unknown> }) => {
    updatedMetadata = data;
    return {
      data: {
        user: {
          id: 'usr-99',
          email: 'hidden@example.com',
          email_confirmed_at: '2026-12-31T00:00:00.000Z',
          user_metadata: {
            full_name: data.full_name,
            phone: data.phone,
            preferred_payment_method: data.preferred_payment_method,
          },
        },
      },
      error: null,
    };
  };

  globalThis.fetch = (async () =>
    new Response('Method Not Allowed', { status: 405 })) as typeof fetch;

  try {
    const res = await customerApi.updateProfile({
      fullName: 'Maya Lin',
      phone: '555-0192',
      preferredPaymentMethod: 'stripe',
    });
    assert.equal(updatedMetadata.full_name, 'Maya Lin');
    assert.equal(updatedMetadata.phone, '555-0192');
    assert.equal(updatedMetadata.preferred_payment_method, 'stripe');
    assert.equal(res.user.fullName, 'Maya Lin');
    assert.equal(res.user.phone, '555-0192');
    assert.equal(res.user.preferredPaymentMethod, 'stripe');
  } finally {
    auth.updateUser = originalUpdateUser;
    globalThis.fetch = originalFetch;
  }
});

test('storefrontApi.trackById handles static-host 405 without exposing developer 405 messages', async () => {
  const { storefrontApi } = await import('../src/lib/api.ts');
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/api/orders/track-by-id')) {
      return new Response('Method Not Allowed', { status: 405 });
    }
    return new Response(JSON.stringify({ error: 'Order not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    await assert.rejects(storefrontApi.trackById('ZC-999999'), (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.doesNotMatch(err.message, /405/);
      assert.doesNotMatch(err.message, /static preview/i);
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CustomerAccountView protects member email privacy and exposes Edit Profile, Payment Method, and Order Now CTA', async () => {
  const viewPath = path.resolve(process.cwd(), 'src/components/CustomerAccountView.tsx');
  const source = await fs.readFile(viewPath, 'utf8');
  assert.doesNotMatch(source, /customerUser\.email\b/);
  assert.match(source, /Order Now/);
  assert.match(source, /Edit Profile/);
  assert.match(source, /Payment Method/);
});

