import {
  normalizeEasyPostTracker,
  type EasyPostTrackerResponse,
} from '../../../shared/tracking.ts';
import { jsonResponse } from '../../_lib/auth.ts';
import { verifyEasyPostWebhookSignature } from '../../_lib/crypto.ts';
import type { PagesContext } from '../../_lib/env.ts';
import {
  fetchOrderByProviderTrackerId,
  getSupabaseRestConfig,
  patchOrderRow,
} from '../../_lib/supabase.ts';
import { buildSnapshotPatch } from '../../_lib/trackingPayload.ts';

interface EasyPostWebhookPayload {
  description?: string;
  result?: EasyPostTrackerResponse;
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const webhookSecret = context.env.EASYPOST_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return jsonResponse(
      { error: 'Webhook secret (EASYPOST_WEBHOOK_SECRET) is not configured.' },
      503,
    );
  }

  const rawBody = await context.request.text();
  const signatureV2 = context.request.headers.get('X-Hmac-Signature-V2');
  const legacySignature = context.request.headers.get('X-Hmac-Signature');
  const timestamp = context.request.headers.get('X-Timestamp');
  const requestUrl = new URL(context.request.url);

  const valid = await verifyEasyPostWebhookSignature({
    rawBody,
    signatureV2,
    legacySignature,
    timestamp,
    method: context.request.method,
    pathname: requestUrl.pathname,
    secret: webhookSecret,
  });
  if (!valid) {
    return jsonResponse({ error: 'Invalid webhook signature.' }, 401);
  }

  let payload: EasyPostWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as EasyPostWebhookPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON webhook payload.' }, 400);
  }

  const eventType = payload.description ?? '';
  if (eventType !== 'tracker.created' && eventType !== 'tracker.updated') {
    return jsonResponse({ ok: true, ignored: true, eventType });
  }

  const tracker = payload.result;
  if (!tracker || typeof tracker !== 'object') {
    return jsonResponse({ ok: true, ignored: true, reason: 'missing_tracker_result' });
  }

  if (!getSupabaseRestConfig(context.env)) {
    return jsonResponse({ error: 'Database environment variables are not configured.' }, 503);
  }

  try {
    const order = await fetchOrderByProviderTrackerId(
      context.env,
      tracker.id ?? '',
      tracker.tracking_code,
    );
    if (!order) {
      return jsonResponse({ ok: true, matched: false });
    }

    const snapshot = normalizeEasyPostTracker(
      tracker,
      order.tracking_carrier || tracker.carrier || 'Other',
      order.tracking_number || tracker.tracking_code || '',
    );

    const patch = buildSnapshotPatch(snapshot);
    await patchOrderRow(context.env, order.id, patch);

    return jsonResponse({
      ok: true,
      matched: true,
      orderNumber: order.order_number,
      trackingStatus: snapshot.status,
      eventCount: snapshot.events.length,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to process tracker webhook.' },
      500,
    );
  }
}
