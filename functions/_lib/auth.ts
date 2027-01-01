import {
  isAuthorizedAdminEmail,
  normalizeEmail,
  signAdminSessionToken,
  timingSafeEqualStrings,
  verifyAdminSessionToken,
} from './crypto.ts';
import {
  AUTHORIZED_ADMIN_EMAIL,
  type AdminSessionPayload,
  type CloudflareEnv,
} from './env.ts';

export const SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      ...(extraHeaders ?? {}),
    },
  });
}

export function getMissingAdminSecrets(env: CloudflareEnv): string[] {
  const missing: string[] = [];
  if (!env.ADMIN_EMAIL || !env.ADMIN_EMAIL.trim()) missing.push('ADMIN_EMAIL');
  if (!env.ADMIN_PASSWORD || !env.ADMIN_PASSWORD.trim()) missing.push('ADMIN_PASSWORD');
  if (!env.SESSION_SECRET || !env.SESSION_SECRET.trim()) missing.push('SESSION_SECRET');
  return missing;
}

export function getSessionSecretFromEnv(env: CloudflareEnv): string | null {
  const val = env.SESSION_SECRET?.trim();
  return val && val.length > 0 ? val : null;
}

export type AdminLoginResult =
  | {
      ok: true;
      token: string;
      admin: { email: string; name: string };
      exp: number;
    }
  | {
      ok: false;
      status: 400 | 401 | 403 | 503;
      error: string;
      code: string;
      missingSecrets?: string[];
    };

export async function authenticateAdminLogin(
  rawEmail: unknown,
  rawPassword: unknown,
  env: CloudflareEnv,
): Promise<AdminLoginResult> {
  const missingSecrets = getMissingAdminSecrets(env);
  if (missingSecrets.length > 0) {
    return {
      ok: false,
      status: 503,
      code: 'missing_secrets',
      error: `Administrator authentication is missing required Cloudflare secret(s): ${missingSecrets.join(', ')}.`,
      missingSecrets,
    };
  }

  if (typeof rawEmail !== 'string' || typeof rawPassword !== 'string') {
    return {
      ok: false,
      status: 400,
      code: 'invalid_input',
      error: 'Please enter a valid administrator email and password.',
    };
  }

  const email = normalizeEmail(rawEmail);
  const password = rawPassword;

  if (!email || !email.includes('@') || email.length > 180) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_email',
      error: 'Please enter a valid administrator email address.',
    };
  }

  if (!password || password.length > 200) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_password',
      error: 'Please enter your administrator password.',
    };
  }

  // Enforce the exact authorized administrator email allowlist before password acceptance
  const configuredEmail = normalizeEmail(env.ADMIN_EMAIL);
  if (!(await isAuthorizedAdminEmail(configuredEmail))) {
    return {
      ok: false,
      status: 503,
      code: 'unauthorized_env_email',
      error: 'Server administrator email configuration does not match the authorized administrator account.',
    };
  }

  if (!(await isAuthorizedAdminEmail(email))) {
    return {
      ok: false,
      status: 403,
      code: 'unauthorized_email',
      error: 'Administrator access is restricted to the authorized store administrator account.',
    };
  }

  // Always compare against the saved Cloudflare ADMIN_EMAIL and ADMIN_PASSWORD using timing-safe comparison
  const emailMatches = await timingSafeEqualStrings(email, configuredEmail);
  const passwordMatches = await timingSafeEqualStrings(password, env.ADMIN_PASSWORD!);

  if (!emailMatches || !passwordMatches) {
    return {
      ok: false,
      status: 401,
      code: 'invalid_credentials',
      error: 'Invalid administrator password. Please check your credentials and try again.',
    };
  }

  const sessionSecret = getSessionSecretFromEnv(env)!;
  const token = await signAdminSessionToken(
    {
      sub: 'env-admin',
      email: AUTHORIZED_ADMIN_EMAIL,
      name: 'Store Administrator',
      role: 'admin',
    },
    sessionSecret,
  );
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;

  return {
    ok: true,
    token,
    admin: {
      email: AUTHORIZED_ADMIN_EMAIL,
      name: 'Store Administrator',
    },
    exp,
  };
}

export type RequireAdminResult =
  | { ok: true; admin: AdminSessionPayload }
  | { ok: false; response: Response };

export async function requireAdminFromRequest(
  request: Request,
  env: CloudflareEnv,
): Promise<RequireAdminResult> {
  const sessionSecret = getSessionSecretFromEnv(env);
  if (!sessionSecret) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: 'Administrator authentication is missing required Cloudflare secret: SESSION_SECRET.',
          code: 'missing_secrets',
          missingSecrets: ['SESSION_SECRET'],
        },
        503,
      ),
    };
  }

  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'Administrator authentication required.', code: 'auth_required' },
        401,
      ),
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'Administrator authentication required.', code: 'auth_required' },
        401,
      ),
    };
  }

  const verification = await verifyAdminSessionToken(token, sessionSecret);
  if (!verification.valid) {
    return {
      ok: false,
      response: jsonResponse(
        { error: verification.error, code: verification.status === 403 ? 'forbidden' : 'invalid_session' },
        verification.status,
      ),
    };
  }

  return { ok: true, admin: verification.payload };
}
