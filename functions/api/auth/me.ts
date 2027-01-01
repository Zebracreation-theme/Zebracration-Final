import { jsonResponse, requireAdminFromRequest } from '../../_lib/auth.ts';
import type { PagesContext } from '../../_lib/env.ts';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const auth = await requireAdminFromRequest(context.request, context.env);
  if (!auth.ok) {
    return auth.response;
  }

  return jsonResponse({
    admin: {
      email: auth.admin.email,
      name: auth.admin.name,
    },
    exp: auth.admin.exp,
  });
}
