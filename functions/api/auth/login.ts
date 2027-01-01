import { authenticateAdminLogin, jsonResponse } from '../../_lib/auth.ts';
import type { PagesContext } from '../../_lib/env.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  let body: { email?: unknown; password?: unknown } | null = null;
  try {
    body = (await request.json()) as { email?: unknown; password?: unknown };
  } catch {
    return jsonResponse(
      { error: 'Invalid request body. Expected JSON with email and password.', code: 'invalid_json' },
      400,
    );
  }

  const result = await authenticateAdminLogin(body?.email, body?.password, env);
  if (!result.ok) {
    return jsonResponse(
      {
        error: result.error,
        code: result.code,
        ...(result.missingSecrets ? { missingSecrets: result.missingSecrets } : {}),
      },
      result.status,
    );
  }

  return jsonResponse({
    token: result.token,
    admin: result.admin,
    exp: result.exp,
  });
}
