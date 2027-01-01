import { getTrackingProviderConfig } from '../../../shared/tracking.ts';
import { jsonResponse, requireAdminFromRequest } from '../../_lib/auth.ts';
import type { PagesContext } from '../../_lib/env.ts';
import { fetchAllOrdersWithItems, getSupabaseRestConfig } from '../../_lib/supabase.ts';
import { serializeAdminOrder } from '../../_lib/trackingPayload.ts';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const auth = await requireAdminFromRequest(context.request, context.env);
  if (!auth.ok) return auth.response;

  if (!getSupabaseRestConfig(context.env)) {
    return jsonResponse(
      {
        error: 'Database environment variables (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured on Cloudflare Pages.',
        code: 'database_not_configured',
      },
      503,
    );
  }

  try {
    const { orders } = await fetchAllOrdersWithItems(context.env);
    return jsonResponse({
      orders: orders.map(serializeAdminOrder),
      trackingProvider: getTrackingProviderConfig(context.env),
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to load orders.' },
      500,
    );
  }
}
