import {
  DEFAULT_SYNC_COOLDOWN_MS,
  fetchOrRegisterEasyPostTracker,
  getCarrierLabel,
  getTrackingProviderConfig,
  getTrackingStatusLabel,
  shouldSyncTrackingNow,
} from '../../../../../shared/tracking.ts';
import { jsonResponse, requireAdminFromRequest } from '../../../../_lib/auth.ts';
import type { PagesContext } from '../../../../_lib/env.ts';
import { fetchOrderById, getSupabaseRestConfig, patchOrderRow } from '../../../../_lib/supabase.ts';
import { buildSnapshotPatch } from '../../../../_lib/trackingPayload.ts';

export async function onRequestPost(context: PagesContext<{ id: string }>): Promise<Response> {
  const auth = await requireAdminFromRequest(context.request, context.env);
  if (!auth.ok) return auth.response;

  const orderId = context.params?.id?.trim();
  if (!orderId) {
    return jsonResponse({ error: 'Order ID is required.' }, 400);
  }

  if (!getSupabaseRestConfig(context.env)) {
    return jsonResponse(
      { error: 'Database environment variables are not configured on Cloudflare Pages.' },
      503,
    );
  }

  const providerConfig = getTrackingProviderConfig(context.env);
  if (!providerConfig.configured) {
    return jsonResponse(
      {
        error: 'Live carrier tracking is not configured. Missing EASYPOST_API_KEY secret.',
        code: 'tracking_not_configured',
        missingSecrets: providerConfig.missingSecrets,
      },
      503,
    );
  }

  try {
    const existing = await fetchOrderById(context.env, orderId);
    if (!existing) {
      return jsonResponse({ error: 'Order not found.' }, 404);
    }
    if (!existing.tracking_number || !existing.tracking_number.trim()) {
      return jsonResponse(
        { error: 'Assign a shipping carrier and tracking number before syncing.' },
        400,
      );
    }

    // Apply a light 30s manual sync cooldown to protect provider quota
    if (!shouldSyncTrackingNow(existing.tracking_last_synced_at, existing.tracking_status, false, 30_000)) {
      return jsonResponse(
        {
          ok: true,
          cached: true,
          message: 'Tracking was recently synced. Please wait a moment before refreshing again.',
          trackingStatus: existing.tracking_status ?? 'pending',
          trackingLastSyncedAt: existing.tracking_last_synced_at ?? null,
        },
        200,
      );
    }

    const carrierCode = existing.tracking_carrier || 'Other';
    const result = await fetchOrRegisterEasyPostTracker({
      trackingNumber: existing.tracking_number,
      carrierCode,
      existingProviderTrackerId: existing.tracking_provider_id,
      env: context.env,
    });

    if (!result.ok) {
      await patchOrderRow(context.env, orderId, {
        tracking_last_error: result.adminMessage,
      }).catch(() => undefined);
      const status = result.code === 'rate_limited' ? 429 : 502;
      return jsonResponse(
        { error: result.adminMessage, code: result.code },
        status,
        result.retryAfterSeconds ? { 'Retry-After': String(result.retryAfterSeconds) } : undefined,
      );
    }

    const { row, migrationRequired } = await patchOrderRow(
      context.env,
      orderId,
      buildSnapshotPatch(result.snapshot),
    );

    return jsonResponse({
      ok: true,
      cached: false,
      migrationRequired: Boolean(migrationRequired),
      trackingNumber: row?.tracking_number ?? existing.tracking_number,
      trackingCarrier: result.snapshot.carrierCode,
      trackingCarrierLabel: getCarrierLabel(result.snapshot.carrierCode),
      trackingStatus: result.snapshot.status,
      trackingStatusLabel: getTrackingStatusLabel(result.snapshot.status),
      trackingStatusDetail: result.snapshot.statusDetail,
      trackingLatestEvent: result.snapshot.latestEvent,
      trackingEvents: result.snapshot.events,
      trackingEstimatedDelivery: result.snapshot.estimatedDelivery,
      trackingLastSyncedAt: result.snapshot.lastSyncedAt,
      trackingSource: result.snapshot.source,
      cooldownMs: DEFAULT_SYNC_COOLDOWN_MS,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to sync tracking status.' },
      500,
    );
  }
}
