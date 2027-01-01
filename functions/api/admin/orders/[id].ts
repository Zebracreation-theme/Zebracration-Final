import {
  SUPPORTED_CARRIERS,
  fetchOrRegisterEasyPostTracker,
  getCarrierLabel,
  getTrackingProviderConfig,
  getTrackingStatusLabel,
  isValidTrackingNumber,
  normalizeTrackingNumberInput,
  resolveCarrierOption,
} from '../../../../shared/tracking.ts';
import { jsonResponse, requireAdminFromRequest } from '../../../_lib/auth.ts';
import type { PagesContext } from '../../../_lib/env.ts';
import { fetchOrderById, getSupabaseRestConfig, patchOrderRow } from '../../../_lib/supabase.ts';
import { buildSnapshotPatch } from '../../../_lib/trackingPayload.ts';

const VALID_ORDER_STATUSES = [
  'Pending',
  'Paid',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Refunded',
] as const;

type ValidOrderStatus = (typeof VALID_ORDER_STATUSES)[number];

export async function onRequestPatch(context: PagesContext<{ id: string }>): Promise<Response> {
  const auth = await requireAdminFromRequest(context.request, context.env);
  if (!auth.ok) return auth.response;

  const orderId = context.params?.id?.trim();
  if (!orderId) {
    return jsonResponse({ error: 'Order ID is required.' }, 400);
  }

  if (!getSupabaseRestConfig(context.env)) {
    return jsonResponse(
      {
        error: 'Database environment variables (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured on Cloudflare Pages.',
        code: 'database_not_configured',
      },
      503,
    );
  }

  let body: {
    orderStatus?: unknown;
    trackingNumber?: unknown;
    trackingCarrier?: unknown;
    notes?: unknown;
  };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const patch: Record<string, unknown> = {};

  if (body.orderStatus !== undefined) {
    if (
      typeof body.orderStatus !== 'string' ||
      !VALID_ORDER_STATUSES.includes(body.orderStatus as ValidOrderStatus)
    ) {
      return jsonResponse({ error: 'Invalid order status value.' }, 400);
    }
    patch.order_status = body.orderStatus;
  }

  if (body.notes !== undefined) {
    if (typeof body.notes !== 'string' || body.notes.length > 2000) {
      return jsonResponse({ error: 'Order notes must be text up to 2,000 characters.' }, 400);
    }
    patch.notes = body.notes;
  }

  let normalizedTrackingNumber: string | null | undefined;
  let normalizedCarrierCode: string | null | undefined;

  if (body.trackingNumber !== undefined) {
    if (body.trackingNumber === null || String(body.trackingNumber).trim() === '') {
      normalizedTrackingNumber = null;
    } else if (typeof body.trackingNumber === 'string') {
      const cleaned = normalizeTrackingNumberInput(body.trackingNumber);
      if (!isValidTrackingNumber(cleaned)) {
        return jsonResponse(
          { error: 'Please enter a valid tracking number (6–80 letters, numbers, or hyphens).' },
          400,
        );
      }
      normalizedTrackingNumber = cleaned;
    } else {
      return jsonResponse({ error: 'Tracking number must be a string or null.' }, 400);
    }
  }

  if (body.trackingCarrier !== undefined) {
    if (body.trackingCarrier === null || String(body.trackingCarrier).trim() === '') {
      normalizedCarrierCode = null;
    } else if (typeof body.trackingCarrier === 'string') {
      const resolved = resolveCarrierOption(body.trackingCarrier);
      if (!resolved) {
        const supported = SUPPORTED_CARRIERS.map((c) => c.label).join(', ');
        return jsonResponse(
          { error: `Please select a supported shipping carrier (${supported}).` },
          400,
        );
      }
      normalizedCarrierCode = resolved.code;
    } else {
      return jsonResponse({ error: 'Shipping carrier must be a string or null.' }, 400);
    }
  }

  try {
    const existing = await fetchOrderById(context.env, orderId);
    if (!existing) {
      return jsonResponse({ error: 'Order not found.' }, 404);
    }

    const trackingChanged =
      normalizedTrackingNumber !== undefined &&
      normalizedTrackingNumber !== existing.tracking_number;
    const carrierChanged =
      normalizedCarrierCode !== undefined &&
      normalizedCarrierCode !== (existing.tracking_carrier ?? null);

    if (normalizedTrackingNumber !== undefined) {
      patch.tracking_number = normalizedTrackingNumber;
    }
    if (normalizedCarrierCode !== undefined) {
      patch.tracking_carrier = normalizedCarrierCode;
    }

    // Require carrier when assigning a new tracking number
    const finalTrackingNumber =
      normalizedTrackingNumber !== undefined ? normalizedTrackingNumber : existing.tracking_number;
    const finalCarrierCode =
      normalizedCarrierCode !== undefined
        ? normalizedCarrierCode
        : existing.tracking_carrier ?? null;

    if (normalizedTrackingNumber && !finalCarrierCode) {
      return jsonResponse(
        { error: 'Please select a shipping carrier for this tracking number.' },
        400,
      );
    }

    // Clearing tracking number also clears cached carrier events without modifying order_status
    if (normalizedTrackingNumber === null) {
      patch.tracking_carrier = null;
      patch.tracking_status = null;
      patch.tracking_status_detail = null;
      patch.tracking_events = [];
      patch.tracking_estimated_delivery = null;
      patch.tracking_last_synced_at = null;
      patch.tracking_source = null;
      patch.tracking_provider_id = null;
      patch.tracking_last_error = null;
    } else if (trackingChanged || carrierChanged) {
      // Reset stale carrier events from any previous tracking ID; never fabricate events
      patch.tracking_status = 'pending';
      patch.tracking_status_detail = null;
      patch.tracking_events = [];
      patch.tracking_estimated_delivery = null;
      patch.tracking_last_synced_at = null;
      patch.tracking_source = null;
      patch.tracking_provider_id = null;
      patch.tracking_last_error = null;
    }

    let syncStatus: 'synced' | 'pending' | 'unavailable' | 'skipped' = 'skipped';
    let syncMessage: string | null = null;
    const providerConfig = getTrackingProviderConfig(context.env);

    // If a tracking number + carrier are assigned and changed, register/sync with real EasyPost API.
    // Saving a tracking ID NEVER auto-marks order_status as Shipped or Delivered.
    if (finalTrackingNumber && finalCarrierCode && (trackingChanged || carrierChanged)) {
      if (!providerConfig.configured) {
        syncStatus = 'unavailable';
        syncMessage = 'Tracking ID saved. Live tracking sync requires EASYPOST_API_KEY in Cloudflare Pages Production secrets.';
        patch.tracking_last_error = syncMessage;
      } else {
        const result = await fetchOrRegisterEasyPostTracker({
          trackingNumber: finalTrackingNumber,
          carrierCode: finalCarrierCode,
          env: context.env,
        });
        if (result.ok) {
          Object.assign(patch, buildSnapshotPatch(result.snapshot));
          syncStatus = result.snapshot.events.length > 0 ? 'synced' : 'pending';
          syncMessage =
            result.snapshot.events.length > 0
              ? `Live carrier tracking synced from ${result.snapshot.carrierName}.`
              : 'Tracking ID registered with carrier provider. Awaiting first carrier scan event.';
        } else {
          syncStatus = 'unavailable';
          syncMessage = result.adminMessage;
          patch.tracking_last_error = result.adminMessage;
        }
      }
    }

    const { row, migrationRequired } = await patchOrderRow(context.env, orderId, patch);
    if (!row) {
      return jsonResponse({ error: 'Order not found.' }, 404);
    }

    return jsonResponse({
      ok: true,
      orderStatus: row.order_status,
      paymentStatus: row.payment_status,
      trackingNumber: row.tracking_number,
      trackingCarrier: row.tracking_carrier ?? finalCarrierCode ?? null,
      trackingCarrierLabel: getCarrierLabel(row.tracking_carrier ?? finalCarrierCode ?? null),
      trackingStatus: row.tracking_status ?? null,
      trackingStatusLabel: row.tracking_status
        ? getTrackingStatusLabel(row.tracking_status as Parameters<typeof getTrackingStatusLabel>[0])
        : null,
      trackingLastSyncedAt: row.tracking_last_synced_at ?? null,
      trackingSource: row.tracking_source ?? null,
      trackingError: row.tracking_last_error ?? null,
      syncStatus,
      syncMessage,
      migrationRequired: Boolean(migrationRequired),
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to update order.' },
      500,
    );
  }
}
