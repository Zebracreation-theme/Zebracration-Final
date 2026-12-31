import test from 'node:test';
import assert from 'node:assert/strict';
import { customerApi } from '../src/lib/api.ts';
import { resolveBaseUrl } from '../server/seo.ts';

test('password recovery redirect uses the configured app origin and reset-password path', () => {
  const originalAppUrl = process.env.APP_URL;
  process.env.APP_URL = 'https://store.example.test/';
  try {
    assert.equal(`${resolveBaseUrl('internal-service.local', 'http')}/reset-password`, 'https://store.example.test/reset-password');
  } finally {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
  }
});

test('password recovery preserves 429 and Retry-After details for the cooldown UI', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: 'Supabase is temporarily limiting password reset emails.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '75' },
    })) as typeof fetch;

  try {
    await assert.rejects(customerApi.forgotPassword('customer@example.com'), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal((error as Error & { status?: number }).status, 429);
      assert.equal((error as Error & { retryAfterSeconds?: number }).retryAfterSeconds, 75);
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('magic link redirect uses the configured app origin and /auth/callback path', () => {
  const originalAppUrl = process.env.APP_URL;
  process.env.APP_URL = 'https://zebra-creation.example.com/';
  try {
    assert.equal(`${resolveBaseUrl('internal-service.local', 'http')}/auth/callback`, 'https://zebra-creation.example.com/auth/callback');
  } finally {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
  }
});

test('customerApi.exchangeCallback calls /api/auth/customer/callback with code or token_hash', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = '';
  let requestedBody = '';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedUrl = String(input);
    requestedBody = String(init?.body || '');
    return new Response(
      JSON.stringify({
        token: 'test-access-token-123',
        user: { id: 'usr-1', email: 'customer@example.com', emailVerified: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const res = await customerApi.exchangeCallback({ code: 'pkce-test-code' });
    assert.equal(requestedUrl, '/api/auth/customer/callback');
    assert.ok(requestedBody.includes('pkce-test-code'));
    assert.equal(res.token, 'test-access-token-123');
    assert.equal(res.user.email, 'customer@example.com');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
