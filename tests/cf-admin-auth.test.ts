import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { onRequestGet as statusGet } from '../functions/api/auth/status.ts';
import { onRequestPost as loginPost } from '../functions/api/auth/login.ts';
import { onRequestGet as meGet } from '../functions/api/auth/me.ts';
import { AUTHORIZED_ADMIN_EMAIL, type CloudflareEnv } from '../functions/_lib/env.ts';
import {
  signAdminSessionToken,
  verifyAdminSessionToken,
} from '../functions/_lib/crypto.ts';

const TEST_SECRET = 'test-cloudflare-old-session-secret-99887766';
const TEST_PASS = 'UnitTest-Only-Password-NotReal!';

function makeEnv(overrides: Partial<CloudflareEnv> = {}): CloudflareEnv {
  return {
    ADMIN_EMAIL: AUTHORIZED_ADMIN_EMAIL,
    ADMIN_PASSWORD: TEST_PASS,
    SESSION_SECRET: TEST_SECRET,
    ...overrides,
  };
}

function makeLoginRequest(body: Record<string, unknown>): Request {
  return new Request('https://zebracreation.store/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('CF /api/auth/status reports env admin configured and never exposes secrets or setup flow', async () => {
  const res = await statusGet({
    request: new Request('https://zebracreation.store/api/auth/status'),
    env: makeEnv(),
    params: {},
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  const body = (await res.json()) as Record<string, unknown>;
  assert.equal(body.needsSetup, false);
  assert.equal(body.envAdminConfigured, true);
  assert.equal(body.sessionSecretConfigured, true);
  assert.equal(JSON.stringify(body).includes(TEST_PASS), false);
  assert.equal(JSON.stringify(body).includes(TEST_SECRET), false);
});

test('CF /api/auth/status and /api/auth/login report exact missing secret names with 503', async () => {
  const statusRes = await statusGet({
    request: new Request('https://zebracreation.store/api/auth/status'),
    env: { ADMIN_EMAIL: AUTHORIZED_ADMIN_EMAIL },
    params: {},
  });
  const statusJson = (await statusRes.json()) as { missingSecrets?: string[]; needsSetup: boolean };
  assert.equal(statusJson.needsSetup, false);
  assert.deepEqual(statusJson.missingSecrets, ['ADMIN_PASSWORD', 'SESSION_SECRET']);

  const loginRes = await loginPost({
    request: makeLoginRequest({ email: AUTHORIZED_ADMIN_EMAIL, password: TEST_PASS }),
    env: { ADMIN_EMAIL: AUTHORIZED_ADMIN_EMAIL, ADMIN_PASSWORD: TEST_PASS },
    params: {},
  });
  assert.equal(loginRes.status, 503);
  const loginJson = (await loginRes.json()) as { error: string; missingSecrets?: string[] };
  assert.deepEqual(loginJson.missingSecrets, ['SESSION_SECRET']);
  assert.match(loginJson.error, /SESSION_SECRET/);
});

test('CF /api/auth/login accepts authorized normalized email and issues 12-hour HMAC-SHA256 session', async () => {
  const beforeSec = Math.floor(Date.now() / 1000);
  const res = await loginPost({
    request: makeLoginRequest({
      email: '  CREATIXSTUDIO9@GMAIL.COM  ',
      password: TEST_PASS,
    }),
    env: makeEnv(),
    params: {},
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  const body = (await res.json()) as {
    token: string;
    admin: { email: string; name: string };
  };
  assert.equal(body.admin.email, AUTHORIZED_ADMIN_EMAIL);
  assert.equal(JSON.stringify(body).includes(TEST_PASS), false);
  assert.equal(JSON.stringify(body).includes(TEST_SECRET), false);

  // Verify token format matches <base64url>.<base64url-hmac-sha256> and Node HMAC verification
  const parts = body.token.split('.');
  assert.equal(parts.length, 2);
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(encoded)
    .digest('base64url');
  assert.equal(sig, expectedSig);

  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
    sub: string;
    email: string;
    role: string;
    name: string;
    exp: number;
  };
  assert.equal(payload.sub, 'env-admin');
  assert.equal(payload.email, AUTHORIZED_ADMIN_EMAIL);
  assert.equal(payload.role, 'admin');
  assert.ok(payload.name.length > 0);
  const ttl = payload.exp - beforeSec;
  assert.ok(ttl >= 12 * 3600 - 10 && ttl <= 12 * 3600 + 10);
});

test('CF /api/auth/login rejects incorrect password with 401 and unauthorized email with 403', async () => {
  const wrongPassRes = await loginPost({
    request: makeLoginRequest({ email: AUTHORIZED_ADMIN_EMAIL, password: 'wrong-password' }),
    env: makeEnv(),
    params: {},
  });
  assert.equal(wrongPassRes.status, 401);

  const unauthEmailRes = await loginPost({
    request: makeLoginRequest({ email: 'customer@example.com', password: TEST_PASS }),
    env: makeEnv(),
    params: {},
  });
  assert.equal(unauthEmailRes.status, 403);
});

test('CF /api/auth/me validates signature, expiry, role, and email allowlist', async () => {
  const validToken = await signAdminSessionToken(
    { sub: 'env-admin', email: AUTHORIZED_ADMIN_EMAIL, name: 'Store Administrator', role: 'admin' },
    TEST_SECRET,
  );
  const okRes = await meGet({
    request: new Request('https://zebracreation.store/api/auth/me', {
      headers: { Authorization: `Bearer ${validToken}` },
    }),
    env: makeEnv(),
    params: {},
  });
  assert.equal(okRes.status, 200);
  const okJson = (await okRes.json()) as { admin: { email: string } };
  assert.equal(okJson.admin.email, AUTHORIZED_ADMIN_EMAIL);

  // Missing header -> 401
  const missingRes = await meGet({
    request: new Request('https://zebracreation.store/api/auth/me'),
    env: makeEnv(),
    params: {},
  });
  assert.equal(missingRes.status, 401);

  // Tampered signature -> 401
  const tamperedRes = await meGet({
    request: new Request('https://zebracreation.store/api/auth/me', {
      headers: { Authorization: `Bearer ${validToken.slice(0, -2)}AA` },
    }),
    env: makeEnv(),
    params: {},
  });
  assert.equal(tamperedRes.status, 401);

  // Different SESSION_SECRET -> 401
  const wrongSecretRes = await meGet({
    request: new Request('https://zebracreation.store/api/auth/me', {
      headers: { Authorization: `Bearer ${validToken}` },
    }),
    env: makeEnv({ SESSION_SECRET: 'different-secret-value-112233' }),
    params: {},
  });
  assert.equal(wrongSecretRes.status, 401);

  // Expired token -> 401
  const expiredPayload = Buffer.from(
    JSON.stringify({
      sub: 'env-admin',
      email: AUTHORIZED_ADMIN_EMAIL,
      role: 'admin',
      name: 'Store Administrator',
      exp: Math.floor(Date.now() / 1000) - 60,
    }),
  ).toString('base64url');
  const expiredSig = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(expiredPayload)
    .digest('base64url');
  const expiredCheck = await verifyAdminSessionToken(`${expiredPayload}.${expiredSig}`, TEST_SECRET);
  assert.equal(expiredCheck.valid, false);
  if (!expiredCheck.valid) assert.equal(expiredCheck.status, 401);

  // Non-allowlisted email signed with real secret -> 403
  const intruderToken = await signAdminSessionToken(
    { sub: 'adm-2', email: 'intruder@example.com', name: 'Other', role: 'admin' },
    TEST_SECRET,
  );
  const intruderRes = await meGet({
    request: new Request('https://zebracreation.store/api/auth/me', {
      headers: { Authorization: `Bearer ${intruderToken}` },
    }),
    env: makeEnv(),
    params: {},
  });
  assert.equal(intruderRes.status, 403);
});

test('CF admin auth rejects non-allowlisted ADMIN_EMAIL env value safely', async () => {
  const res = await loginPost({
    request: makeLoginRequest({ email: 'other@example.com', password: TEST_PASS }),
    env: makeEnv({ ADMIN_EMAIL: 'other@example.com' }),
    params: {},
  });
  assert.equal(res.status, 503);
});

test('Frontend keeps admin tokens in JS memory only and omits customer login controls on /admin', async () => {
  const apiSource = await fs.readFile('src/lib/api.ts', 'utf8');
  assert.equal(/localStorage\.setItem\([^)]*admin/i.test(apiSource), false);
  assert.equal(/sessionStorage\.setItem\([^)]*admin/i.test(apiSource), false);
  assert.match(apiSource, /let adminToken: string \| null = null;/);

  const adminSource = await fs.readFile('src/components/AdminDashboard.tsx', 'utf8');
  assert.equal(/signInWithOAuth|Google login|magic-link|forgotPassword/i.test(adminSource), false);
  assert.match(adminSource, /Authorized Administrator Only/);
  assert.match(adminSource, /showLoginPassword/);
});
