import test from 'node:test';
import assert from 'node:assert/strict';
import { customerApi } from '../src/lib/api.ts';
import { supabaseBrowser } from '../src/lib/supabaseBrowser.ts';
import { resolveBaseUrl } from '../server/seo.ts';

test('password recovery redirect uses the configured app origin and reset-password path', () => {
  const originalAppUrl = process.env.APP_URL;
  process.env.APP_URL = 'https://store.example.test/';
  try {
    assert.equal(
      `${resolveBaseUrl('internal-service.local', 'http')}/reset-password`,
      'https://store.example.test/reset-password',
    );
  } finally {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
  }
});

test('magic link uses Supabase Auth directly and targets the production callback', async () => {
  const auth = supabaseBrowser.auth as any;
  const original = auth.signInWithOtp;
  let received: any = null;

  auth.signInWithOtp = async (payload: any) => {
    received = payload;
    return { data: { user: null, session: null }, error: null };
  };

  try {
    const response = await customerApi.sendMagicLink(' Customer@Example.com ');
    assert.equal(response.ok, true);
    assert.equal(received.email, 'customer@example.com');
    assert.equal(
      received.options.emailRedirectTo,
      'https://zebracreation.store/auth/callback',
    );
    assert.equal(received.options.shouldCreateUser, true);
  } finally {
    auth.signInWithOtp = original;
  }
});

test('magic link preserves Supabase 429 rate-limit errors for the cooldown UI', async () => {
  const auth = supabaseBrowser.auth as any;
  const original = auth.signInWithOtp;
  auth.signInWithOtp = async () => ({
    data: { user: null, session: null },
    error: {
      message: 'Email rate limit exceeded',
      status: 429,
      code: 'over_email_send_rate_limit',
    },
  });

  try {
    await assert.rejects(customerApi.sendMagicLink('customer@example.com'), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal((error as Error & { status?: number }).status, 429);
      assert.equal((error as Error & { retryAfterSeconds?: number }).retryAfterSeconds, 60);
      assert.equal((error as Error & { code?: string }).code, 'over_email_send_rate_limit');
      return true;
    });
  } finally {
    auth.signInWithOtp = original;
  }
});

test('Google login starts Supabase OAuth directly without the storefront API', async () => {
  const auth = supabaseBrowser.auth as any;
  const original = auth.signInWithOAuth;
  let received: any = null;
  auth.signInWithOAuth = async (payload: any) => {
    received = payload;
    return { data: { provider: 'google', url: 'https://accounts.google.com/o/oauth2/auth' }, error: null };
  };

  try {
    const response = await customerApi.googleLogin();
    assert.equal(received.provider, 'google');
    assert.equal(received.options.redirectTo, 'https://zebracreation.store/auth/callback');
    assert.equal(response.url, 'https://accounts.google.com/o/oauth2/auth');
  } finally {
    auth.signInWithOAuth = original;
  }
});

test('customer callback exchanges PKCE code directly with Supabase and returns a customer session', async () => {
  const auth = supabaseBrowser.auth as any;
  const original = auth.exchangeCodeForSession;
  let receivedCode = '';
  const user = {
    id: 'usr-1',
    email: 'customer@example.com',
    email_confirmed_at: '2026-12-31T00:00:00.000Z',
    user_metadata: { full_name: 'Customer Example' },
  };

  auth.exchangeCodeForSession = async (code: string) => {
    receivedCode = code;
    return {
      data: {
        session: { access_token: 'test-access-token-123', user },
        user,
      },
      error: null,
    };
  };

  try {
    const response = await customerApi.exchangeCallback({ code: 'pkce-test-code' });
    assert.equal(receivedCode, 'pkce-test-code');
    assert.equal(response.token, 'test-access-token-123');
    assert.equal(response.user.id, 'usr-1');
    assert.equal(response.user.email, 'customer@example.com');
    assert.equal(response.user.fullName, 'Customer Example');
    assert.equal(response.user.emailVerified, true);
  } finally {
    auth.exchangeCodeForSession = original;
  }
});
