import crypto from 'node:crypto';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export const AUTHORIZED_ADMIN_EMAIL = 'creatixstudio9@gmail.com';

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return safeCompareStrings(normalized, AUTHORIZED_ADMIN_EMAIL);
}

export interface SupabaseAdminAccessResult {
  allowed: boolean;
  status: 200 | 401 | 403;
  reason: string;
}

export function evaluateSupabaseAdminAccess(input: {
  userId: string | null | undefined;
  email: string | null | undefined;
  emailVerified: boolean;
  adminRow?: {
    id: string;
    email: string;
    user_id?: string | null;
    is_active: boolean;
  } | null;
  requireAllowlistRow: boolean;
}): SupabaseAdminAccessResult {
  if (!input.userId || typeof input.userId !== 'string') {
    return {
      allowed: false,
      status: 401,
      reason: 'Invalid or expired admin session.',
    };
  }
  if (!input.emailVerified) {
    return {
      allowed: false,
      status: 403,
      reason: 'Your email address must be verified before accessing the admin panel.',
    };
  }
  if (!isAuthorizedAdminEmail(input.email)) {
    return {
      allowed: false,
      status: 403,
      reason: 'Administrator access is restricted to the authorized store administrator account.',
    };
  }
  if (input.requireAllowlistRow) {
    const row = input.adminRow;
    if (!row || !row.is_active) {
      return {
        allowed: false,
        status: 403,
        reason: 'This account does not have active administrator access.',
      };
    }
    if (!isAuthorizedAdminEmail(row.email)) {
      return {
        allowed: false,
        status: 403,
        reason: 'Administrator access is restricted to the authorized store administrator account.',
      };
    }
    if (row.user_id && row.user_id !== input.userId) {
      return {
        allowed: false,
        status: 403,
        reason: 'Administrator account binding does not match this authenticated user.',
      };
    }
  }
  return {
    allowed: true,
    status: 200,
    reason: 'authorized',
  };
}

export interface SessionPayload {
  sub: string;
  email: string;
  role: 'admin';
  name: string;
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>, ttlHours = 12): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlHours * 3600,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (!safeCompareStrings(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp) ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    if (
      payload.role !== 'admin' ||
      typeof payload.email !== 'string' ||
      !payload.email ||
      typeof payload.sub !== 'string' ||
      !payload.sub
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeOriginParts(
  rawProto: string | undefined,
  rawHost: string | undefined,
  fallbackPort: number,
): string {
  const proto = rawProto?.split(',')[0]?.trim().toLowerCase() === 'https' ? 'https' : 'http';
  const candidateHost = rawHost?.split(',')[0]?.trim() || '';
  const validHost = /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(candidateHost)
    ? candidateHost
    : `localhost:${fallbackPort}`;
  return `${proto}://${validHost}`;
}

export function escapeHtml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

const KNOWN_CRAWLER_PATTERNS = [
  /googlebot/i,
  /adsbot-google/i,
  /google-inspectiontool/i,
  /googleother/i,
  /bingbot/i,
  /bingpreview/i,
  /duckduckbot/i,
  /applebot/i,
  /slurp/i,
  /yandexbot/i,
  /baiduspider/i,
];

export function isSearchCrawler(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  return KNOWN_CRAWLER_PATTERNS.some((pattern) => pattern.test(userAgent));
}

export function detectVisitorCountry(headers: Record<string, string | string[] | undefined>): string | null {
  const candidateKeys = [
    'cf-ipcountry',
    'x-vercel-ip-country',
    'x-appengine-country',
    'x-country-code',
    'cloudfront-viewer-country',
    'x-geo-country',
  ];
  for (const key of candidateKeys) {
    const val = headers[key];
    const str = Array.isArray(val) ? val[0] : val;
    if (str && /^[A-Za-z]{2}$/.test(str.trim())) {
      return str.trim().toUpperCase();
    }
  }
  return null;
}
