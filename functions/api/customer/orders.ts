import { getTrackingProviderConfig } from '../../../shared/tracking.ts';
import { jsonResponse } from '../../_lib/auth.ts';
import type { PagesContext } from '../../_lib/env.ts';
import {
  fetchOrdersForVerifiedCustomer,
  getSupabaseRestConfig,
  verifyCustomerSupabaseJwt,
} from '../../_lib/supabase.ts';
import { serializeCustomerOrderSummary } from '../../_lib/trackingPayload.ts';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  if (!getSupabaseRestConfig(context.env)) {
    return jsonResponse(
      { error: 'Customer order history is currently unavailable.', code: 'database_not_configured' },
      503,
    );
  }

  const customer = await verifyCustomerSupabaseJwt(context.request, context.env);
  if (!customer) {
    return jsonResponse({ error: 'Please sign in to view your orders.', code: 'auth_required' }, 401);
  }

  try {
    const orders = await fetchOrdersForVerifiedCustomer(context.env, customer);
    const providerConfigured = getTrackingProviderConfig(context.env).configured;
    return jsonResponse({
      orders: orders.map((order) => serializeCustomerOrderSummary(order, providerConfigured)),
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to load your orders.' },
      500,
    );
  }
}
