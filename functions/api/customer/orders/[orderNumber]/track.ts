import {
  TRACKING_UNAVAILABLE_MESSAGE,
  fetchOrRegisterEasyPostTracker,
  getTrackingProviderConfig,
  shouldSyncTrackingNow,
} from '../../../../../shared/tracking.ts';
import { jsonResponse } from '../../../../_lib/auth.ts';
import type { PagesContext } from '../../../../_lib/env.ts';
import {
  fetchOrdersForVerifiedCustomer,
  getSupabaseRestConfig,
  patchOrderRow,
  verifyCustomerSupabaseJwt,
} from '../../../../_lib/supabase.ts';
import { buildSnapshotPatch, serializeCustomerOrderTracking } from '../../../../_lib/trackingPayload.ts';

export async function onRequestGet(
  context: PagesContext<{ orderNumber: string }>,
): Promise<Response> {
  if (!getSupabaseRestConfig(context.env)) {
    return jsonResponse({ error: TRACKING_UNAVAILABLE_MESSAGE }, 503);
  }

  const customer = await verifyCustomerSupabaseJwt(context.request, context.env);
  if (!customer) {
    return jsonResponse({ error: 'Please sign in to view your order tracking.' }, 401);
  }

  const orderNumber = (context.params?.orderNumber ?? '').trim().toUpperCase();
  if (!orderNumber) {
    return jsonResponse({ error: 'Order number is required.' }, 400);
  }

  try {
    // Strictly load only orders owned by this verified customer
    const ownOrders = await fetchOrdersForVerifiedCustomer(context.env, customer);
    const match = ownOrders.find((o) => o.order_number.toUpperCase() === orderNumber);
    if (!match) {
      return jsonResponse({ error: 'Order not found for your account.' }, 404);
    }

    let order = match;
    const providerConfig = getTrackingProviderConfig(context.env);
    let liveTrackingAvailable = providerConfig.configured;
    let trackingMessage: string | null = null;

    if (
      order.tracking_number &&
      providerConfig.configured &&
      shouldSyncTrackingNow(order.tracking_last_synced_at, order.tracking_status, false)
    ) {
      const syncResult = await fetchOrRegisterEasyPostTracker({
        trackingNumber: order.tracking_number,
        carrierCode: order.tracking_carrier || 'Other',
        existingProviderTrackerId: order.tracking_provider_id,
        env: context.env,
      });
      if (syncResult.ok) {
        const updated = await patchOrderRow(
          context.env,
          order.id,
          buildSnapshotPatch(syncResult.snapshot),
        ).catch(() => null);
        order = updated?.row
          ? { ...updated.row, items: match.items }
          : {
              ...order,
              tracking_carrier: syncResult.snapshot.carrierCode,
              tracking_status: syncResult.snapshot.status,
              tracking_status_detail: syncResult.snapshot.statusDetail,
              tracking_events: syncResult.snapshot.events,
              tracking_estimated_delivery: syncResult.snapshot.estimatedDelivery,
              tracking_last_synced_at: syncResult.snapshot.lastSyncedAt,
              tracking_source: syncResult.snapshot.source,
              tracking_provider_id: syncResult.snapshot.providerTrackerId,
              tracking_last_error: null,
            };
      } else {
        liveTrackingAvailable = false;
        trackingMessage = TRACKING_UNAVAILABLE_MESSAGE;
      }
    } else if (order.tracking_number && !providerConfig.configured) {
      liveTrackingAvailable = false;
      trackingMessage = TRACKING_UNAVAILABLE_MESSAGE;
    }

    return jsonResponse({
      tracking: serializeCustomerOrderTracking(order, order.items, {
        liveTrackingAvailable,
        providerConfigured: providerConfig.configured,
        trackingMessage,
      }),
    });
  } catch {
    return jsonResponse({ error: TRACKING_UNAVAILABLE_MESSAGE }, 500);
  }
}
