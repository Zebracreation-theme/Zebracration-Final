import {
  ADMIN_SESSION_TTL_HOURS,
  AUTHORIZED_ADMIN_EMAIL,
  type AdminSessionPayload,
} from './env.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) return null;
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Timing-safe string comparison using SHA-256 digests so comparison time
 * does not leak string length or prefix similarity in Web Crypto runtimes.
 */
export async function timingSafeEqualStrings(a: string, b: string): Promise<boolean> {
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest('SHA-256', toArrayBuffer(encoder.encode(a))),
    crypto.subtle.digest('SHA-256', toArrayBuffer(encoder.encode(b))),
  ]);
  return timingSafeEqualBytes(new Uint8Array(digestA), new Uint8Array(digestB));
}

export function normalizeEmail(email: string | null | undefined): string {
  if (!email || typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

export async function isAuthorizedAdminEmail(email: string | null | undefined): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return timingSafeEqualStrings(normalized, AUTHORIZED_ADMIN_EMAIL);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

/**
 * Signs a 12-hour administrator session token using the exact same
 * `<base64url-payload>.<base64url-hmac-sha256>` structure as `server/security.ts`.
 */
export async function signAdminSessionToken(
  payload: Omit<AdminSessionPayload, 'exp'>,
  sessionSecret: string,
  ttlHours = ADMIN_SESSION_TTL_HOURS,
): Promise<string> {
  if (!sessionSecret || sessionSecret.trim().length === 0) {
    throw new Error('SESSION_SECRET is required to sign administrator sessions.');
  }
  const fullPayload: AdminSessionPayload = {
    sub: payload.sub,
    email: normalizeEmail(payload.email),
    role: 'admin',
    name: payload.name,
    exp: Math.floor(Date.now() / 1000) + ttlHours * 3600,
  };
  const encoded = bytesToBase64Url(encoder.encode(JSON.stringify(fullPayload)));
  const key = await importHmacKey(sessionSecret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, toArrayBuffer(encoder.encode(encoded)));
  const sig = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${encoded}.${sig}`;
}

export type VerifySessionResult =
  | { valid: true; payload: AdminSessionPayload }
  | { valid: false; status: 401 | 403; error: string };

/**
 * Strictly validates signature, expiry, email allowlist, and admin role.
 * Never accepts malformed, tampered, expired, or non-allowlisted tokens.
 */
export async function verifyAdminSessionToken(
  token: string,
  sessionSecret: string,
): Promise<VerifySessionResult> {
  if (!sessionSecret || sessionSecret.trim().length === 0) {
    return { valid: false, status: 401, error: 'Invalid or expired admin session.' };
  }
  const trimmed = token.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 2) {
    return { valid: false, status: 401, error: 'Invalid or expired admin session.' };
  }
  const [encoded, sig] = parts;
  if (!encoded || !sig) {
    return { valid: false, status: 401, error: 'Invalid or expired admin session.' };
  }

  try {
    const key = await importHmacKey(sessionSecret);
    const expectedSigBuf = await crypto.subtle.sign(
      'HMAC',
      key,
      toArrayBuffer(encoder.encode(encoded)),
    );
    const expectedSig = bytesToBase64Url(new Uint8Array(expectedSigBuf));
    const sigMatch = await timingSafeEqualStrings(sig, expectedSig);
    if (!sigMatch) {
      return { valid: false, status: 401, error: 'Invalid or expired admin session.' };
    }

    const rawBytes = base64UrlToBytes(encoded);
    if (!rawBytes) {
      return { valid: false, status: 401, error: 'Invalid or expired admin session.' };
    }
    const parsed = JSON.parse(decoder.decode(rawBytes)) as Partial<AdminSessionPayload>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= nowSec
    ) {
      return { valid: false, status: 401, error: 'Your administrator session has expired. Please sign in again.' };
    }
    if (typeof parsed.sub !== 'string' || !parsed.sub.trim()) {
      return { valid: false, status: 401, error: 'Invalid or expired admin session.' };
    }
    if (parsed.role !== 'admin') {
      return {
        valid: false,
        status: 403,
        error: 'Administrator access is restricted to the authorized store administrator account.',
      };
    }
    if (typeof parsed.email !== 'string' || !(await isAuthorizedAdminEmail(parsed.email))) {
      return {
        valid: false,
        status: 403,
        error: 'Administrator access is restricted to the authorized store administrator account.',
      };
    }
    const name =
      typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim()
        : 'Store Administrator';

    return {
      valid: true,
      payload: {
        sub: parsed.sub,
        email: AUTHORIZED_ADMIN_EMAIL,
        role: 'admin',
        name,
        exp: parsed.exp,
      },
    };
  } catch {
    return { valid: false, status: 401, error: 'Invalid or expired admin session.' };
  }
}

/**
 * Verifies an EasyPost webhook signature.
 *
 * V2 signs: timestamp + uppercase HTTP method + URL path + raw request body.
 * The concatenation intentionally has no separators. Legacy signatures are
 * accepted only when the V2 header is absent, for older configured webhooks.
 */
export async function verifyEasyPostWebhookSignature(input: {
  rawBody: string;
  signatureV2: string | null | undefined;
  legacySignature?: string | null;
  timestamp?: string | null;
  method: string;
  pathname: string;
  secret: string;
}): Promise<boolean> {
  const { rawBody, signatureV2, legacySignature, timestamp, method, pathname, secret } = input;
  if (!secret) return false;

  const verify = async (value: string, message: string): Promise<boolean> => {
    const cleaned = value.trim().replace(/^hmac-sha256-hex=/i, '');
    if (!/^[a-f0-9]{64}$/i.test(cleaned)) return false;
    const key = await importHmacKey(secret);
    const sigBuf = await crypto.subtle.sign('HMAC', key, toArrayBuffer(encoder.encode(message)));
    const expectedHex = Array.from(new Uint8Array(sigBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return timingSafeEqualStrings(cleaned.toLowerCase(), expectedHex);
  };

  if (signatureV2) {
    if (!timestamp || !/^\\d+$/.test(timestamp)) return false;
    const timestampSeconds = Number(timestamp);
    if (!Number.isSafeInteger(timestampSeconds)) return false;
    // Reject stale/replayed requests outside EasyPost's normal retry window.
    if (Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) > 5 * 60) return false;
    return verify(signatureV2, timestamp + method.toUpperCase() + pathname + rawBody);
  }

  // Older X-Hmac-Signature integrations sign just the raw JSON body.
  if (legacySignature) return verify(legacySignature, rawBody);
  return false;
}
