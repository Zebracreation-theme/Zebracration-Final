import {
  TRACKING_UNAVAILABLE_MESSAGE,
  fetchOrRegisterEasyPostTracker,
  getTrackingProviderConfig,
  isValidTrackingNumber,
  normalizeTrackingNumberInput,
  shouldSyncTrackingNow,
} from '../../../shared/tracking.ts';
import { jsonResponse } from '../../_lib/auth.ts';
import type { CloudflareEnv, PagesContext } from '../../_lib/env.ts';
import {
  fetchOrderByTrackingOrNumber,
  getSupabaseRestConfig,
  patchOrderRow,
} from '../../_lib/supabase.ts';
import { buildSnapshotPatch, serializePublicTracking } from '../../_lib/trackingPayload.ts';

export async function handlePublicTrackingLookup(
  rawQuery: string,
  env: CloudflareEnv,
): Promise<Response> {
  const clean = normalizeTrackingNumberInput(rawQuery);
  if (!clean) {
    return jsonResponse({ error: 'Please enter your Tracking ID.' }, 400);
  }
  if (!isValidTrackingNumber(clean)) {
    return jsonResponse(
      { error: 'Please enter a valid Tracking ID (6–80 letters, numbers, or hyphens).' },
      400,
    );
  }

  if (!getSupabaseRestConfig(env)) {
    return jsonResponse(
      {
        error: TRACKING_UNAVAILABLE_MESSAGE,
        code: 'tracking_unavailable',
        liveTrackingAvailable: false,
      },
      503,
    );
  }

  try {
    const match = await fetchOrderByTrackingOrNumber(env, clean);
    if (!match) {
      return jsonResponse(
        {
          error:
            'No shipment matched that Tracking ID. Please double-check the ID and try again.',
          code: 'not_found',
        },
        404,
      );
    }

    let order = match.order;
    const providerConfig = getTrackingProviderConfig(env);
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
        env,
      });
      if (syncResult.ok) {
        const patch = buildSnapshotPatch(syncResult.snapshot);
        const updated = await patchOrderRow(env, order.id, patch).catch(() => null);
        order = updated?.row ?? {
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
      tracking: serializePublicTracking(order, match.items, clean, {
        liveTrackingAvailable,
        providerConfigured: providerConfig.configured,
        trackingMessage,
      }),
    });
  } catch {
    return jsonResponse(
      {
        error: TRACKING_UNAVAILABLE_MESSAGE,
        code: 'tracking_unavailable',
        liveTrackingAvailable: false,
      },
      500,
    );
  }
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  let body: { trackingId?: unknown; trackingNumber?: unknown };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }
  const raw = typeof body.trackingId === 'string'
    ? body.trackingId
    : typeof body.trackingNumber === 'string'
      ? body.trackingNumber
      : '';
  return handlePublicTrackingLookup(raw, context.env);
}
