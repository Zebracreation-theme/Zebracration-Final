import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {
  TRACKING_PENDING_ASSIGNMENT_MESSAGE,
  TRACKING_UNAVAILABLE_MESSAGE,
  fetchOrRegisterEasyPostTracker,
  mapEasyPostStatus,
  normalizeEasyPostTracker,
  shouldSyncTrackingNow,
} from '../shared/tracking.ts';
import {
  serializeCustomerOrderSummary,
  serializePublicTracking,
} from '../functions/_lib/trackingPayload.ts';
import { onRequestPatch as patchAdminOrder } from '../functions/api/admin/orders/[id].ts';
import { onRequestPost as easyPostWebhook } from '../functions/api/webhooks/easypost.ts';
import { onRequestGet as customerOrdersGet } from '../functions/api/customer/orders.ts';
import { AUTHORIZED_ADMIN_EMAIL } from '../functions/_lib/env.ts';
import { signAdminSessionToken } from '../functions/_lib/crypto.ts';
import type { SupabaseOrderItemRow, SupabaseOrderRow } from '../functions/_lib/supabase.ts';

function makeOrderRow(overrides: Partial<SupabaseOrderRow> = {}): SupabaseOrderRow {
  return {
    id: 'ord-1',
    order_number: 'ZC-26-TEST01',
    customer_id: 'cust-1',
    user_id: 'user-a',
    customer_name: 'Private Customer Name',
    customer_email: 'private.customer@example.com',
    customer_phone: '555-123-4567',
    shipping_address: '123 Secret Street Apt 4B',
    shipping_city: 'Austin',
    shipping_state: 'TX',
    shipping_zip: '78701',
    shipping_country: 'US',
    subtotal: 68,
    discount_total: 0,
    shipping_amount: 0,
    tax_amount: 5.61,
    total_amount: 73.61,
    currency: 'USD',
    payment_method: 'stripe',
    payment_status: 'paid',
    order_status: 'Processing',
    payment_reference_id: 'pi_secret_ref_12345',
    tracking_number: null,
    tracking_carrier: null,
    tracking_status: null,
    tracking_status_detail: null,
    tracking_events: [],
    tracking_estimated_delivery: null,
    tracking_last_synced_at: null,
    tracking_source: null,
    tracking_provider_id: null,
    tracking_last_error: null,
    notes: 'Internal studio secret note',
    created_at: '2027-01-01T10:00:00.000Z',
    updated_at: '2027-01-01T10:00:00.000Z',
    ...overrides,
  };
}

const SAMPLE_ITEMS: SupabaseOrderItemRow[] = [
  {
    id: 'itm-1',
    order_id: 'ord-1',
    product_id: 'prod-1',
    variant_id: 'var-1',
    product_title: 'Test Dress',
    product_image: 'https://cdn.example.com/dress.jpg',
    sku: 'ZC-DRESS-M',
    size: 'M',
    color: 'Berry',
    quantity: 2,
    unit_price: 34,
    discount_amount: 0,
    line_total: 68,
  },
];

test('Carrier status mapping covers all required real shipment lifecycle states', () => {
  assert.equal(mapEasyPostStatus('pre_transit', 'label_created', 'Shipping Label Created'), 'label_created');
  assert.equal(mapEasyPostStatus('pre_transit', 'status_update', 'Electronic Info Received'), 'info_received');
  assert.equal(mapEasyPostStatus('in_transit', 'picked_up', 'Picked up'), 'picked_up');
  assert.equal(mapEasyPostStatus('in_transit', 'in_transit', 'Departed hub'), 'in_transit');
  assert.equal(mapEasyPostStatus('in_transit', 'arrived_at_facility', 'Arrived at USPS Facility'), 'arrived_at_facility');
  assert.equal(mapEasyPostStatus('out_for_delivery', null, 'Out for delivery'), 'out_for_delivery');
  assert.equal(mapEasyPostStatus('delivered', null, 'Delivered, Front Door'), 'delivered');
  assert.equal(mapEasyPostStatus('failure', null, 'Address not found'), 'exception');
  assert.equal(mapEasyPostStatus('return_to_sender', 'return', 'Returned to sender'), 'returned_to_sender');
  assert.equal(mapEasyPostStatus('cancelled', null, 'Cancelled'), 'cancelled');
  assert.equal(mapEasyPostStatus('something_new', null, ''), 'unknown');
  assert.equal(mapEasyPostStatus('', null, ''), 'pending');
});

test('Normalization never fabricates events, locations, or estimated delivery dates', () => {
  const empty = normalizeEasyPostTracker(
    {
      id: 'trk_empty',
      tracking_code: '9400111899223847123456',
      carrier: 'USPS',
      status: 'unknown',
      tracking_details: [],
    },
    'USPS',
    '9400111899223847123456',
  );
  assert.equal(empty.status, 'pending');
  assert.equal(empty.events.length, 0);
  assert.equal(empty.latestEvent, null);
  assert.equal(empty.estimatedDelivery, null);

  const real = normalizeEasyPostTracker(
    {
      id: 'trk_real',
      tracking_code: '1Z999AA10123456784',
      carrier: 'UPS',
      status: 'in_transit',
      est_delivery_date: '2027-01-06T00:00:00Z',
      tracking_details: [
        {
          status: 'pre_transit',
          status_detail: 'label_created',
          message: 'Label created',
          datetime: '2027-01-01T10:00:00Z',
        },
        {
          status: 'in_transit',
          status_detail: 'arrived_at_facility',
          message: 'Arrived at Sort Facility',
          datetime: '2027-01-02T15:30:00Z',
          tracking_location: { city: 'Dallas', state: 'TX', country: 'US' },
        },
      ],
    },
    'UPS',
    '1Z999AA10123456784',
  );
  assert.equal(real.carrierName, 'UPS');
  assert.equal(real.events.length, 2);
  assert.equal(real.latestEvent?.description, 'Arrived at Sort Facility');
  assert.equal(real.latestEvent?.location, 'Dallas, TX, US');
  assert.equal(real.events[1].location, null);
  assert.ok(real.estimatedDelivery);
});

test('Missing EASYPOST_API_KEY fails honestly with unavailable state and no fake events', async () => {
  const result = await fetchOrRegisterEasyPostTracker({
    trackingNumber: '1Z999AA10123456784',
    carrierCode: 'UPS',
    env: {},
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, 'not_configured');
    assert.equal(result.message, TRACKING_UNAVAILABLE_MESSAGE);
  }
});

test('Controlled polling respects 5-minute cooldown and skips delivered/cancelled unless forced', () => {
  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const tenMinutesAgo = new Date(Date.now() - 10 * 60_000).toISOString();
  assert.equal(shouldSyncTrackingNow(oneMinuteAgo, 'in_transit', false), false);
  assert.equal(shouldSyncTrackingNow(tenMinutesAgo, 'in_transit', false), true);
  assert.equal(shouldSyncTrackingNow(tenMinutesAgo, 'delivered', false), false);
  assert.equal(shouldSyncTrackingNow(tenMinutesAgo, 'delivered', true), true);
  assert.equal(shouldSyncTrackingNow(null, 'pending', false), true);
});

test('Public tracking serializer strips all private customer, payment, and internal fields', () => {
  const order = makeOrderRow({
    tracking_number: '9400111899223847123456',
    tracking_carrier: 'USPS',
    tracking_status: 'in_transit',
  });
  const payload = serializePublicTracking(order, SAMPLE_ITEMS, '9400111899223847123456', {
    liveTrackingAvailable: false,
    providerConfigured: false,
    trackingMessage: TRACKING_UNAVAILABLE_MESSAGE,
  });
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('private.customer@example.com'), false);
  assert.equal(serialized.includes('555-123-4567'), false);
  assert.equal(serialized.includes('123 Secret Street'), false);
  assert.equal(serialized.includes('Private Customer Name'), false);
  assert.equal(serialized.includes('pi_secret_ref_12345'), false);
  assert.equal(serialized.includes('Internal studio secret note'), false);
  assert.equal(serialized.includes('78701'), false);
  assert.equal(payload.trackingEvents.length, 0);
  assert.equal(payload.timeline.length, 0);
  assert.equal(payload.trackingMessage, TRACKING_UNAVAILABLE_MESSAGE);
});

test('Customer order summary shows exact unassigned message when tracking ID is absent', () => {
  const unassigned = serializeCustomerOrderSummary(
    { ...makeOrderRow({ tracking_number: null }), items: SAMPLE_ITEMS },
    false,
  );
  assert.equal(unassigned.trackingAvailable, false);
  assert.equal(unassigned.trackingUnavailableReason, TRACKING_PENDING_ASSIGNMENT_MESSAGE);
});

test('Admin tracking update endpoint rejects unauthenticated (401) and non-admin (403) callers', async () => {
  const env = {
    ADMIN_EMAIL: AUTHORIZED_ADMIN_EMAIL,
    ADMIN_PASSWORD: 'test-only-password',
    SESSION_SECRET: 'test-secret-for-tracking-auth-checks',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-placeholder',
  };

  const unauthRes = await patchAdminOrder({
    request: new Request('https://zebracreation.store/api/admin/orders/ord-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackingNumber: '1Z999AA10123456784', trackingCarrier: 'UPS' }),
    }),
    env,
    params: { id: 'ord-1' },
  });
  assert.equal(unauthRes.status, 401);

  const nonAdminToken = await signAdminSessionToken(
    { sub: 'u-2', email: 'customer@example.com', name: 'Not Admin', role: 'admin' },
    env.SESSION_SECRET,
  );
  const forbiddenRes = await patchAdminOrder({
    request: new Request('https://zebracreation.store/api/admin/orders/ord-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nonAdminToken}`,
      },
      body: JSON.stringify({ trackingNumber: '1Z999AA10123456784', trackingCarrier: 'UPS' }),
    }),
    env,
    params: { id: 'ord-1' },
  });
  assert.equal(forbiddenRes.status, 403);
});

test('EasyPost webhook verifies HMAC-SHA256 signature and fails safely without secret', async () => {
  const body = JSON.stringify({ description: 'tracker.updated', result: { id: 'trk_123' } });

  const noSecretRes = await easyPostWebhook({
    request: new Request('https://zebracreation.store/api/webhooks/easypost', {
      method: 'POST',
      body,
    }),
    env: {},
    params: {},
  });
  assert.equal(noSecretRes.status, 503);

  const webhookSecret = 'whsec_test_easypost_secret';
  const badSigRes = await easyPostWebhook({
    request: new Request('https://zebracreation.store/api/webhooks/easypost', {
      method: 'POST',
      headers: { 'X-Hmac-Signature-V2': '0'.repeat(64) },
      body,
    }),
    env: { EASYPOST_WEBHOOK_SECRET: webhookSecret },
    params: {},
  });
  assert.equal(badSigRes.status, 401);

  const goodSig = crypto
    .createHmac('sha256', webhookSecret)
    .update(body)
    .digest('hex');
  const validNoEventRes = await easyPostWebhook({
    request: new Request('https://zebracreation.store/api/webhooks/easypost', {
      method: 'POST',
      headers: { 'X-Hmac-Signature-V2': `hmac-sha256-hex=${goodSig}` },
      body: JSON.stringify({ description: 'batch.updated' }),
    }),
    env: { EASYPOST_WEBHOOK_SECRET: webhookSecret },
    params: {},
  });
  assert.equal(validNoEventRes.status, 401);

  const ignoredBody = JSON.stringify({ description: 'batch.updated' });
  const ignoredSig = crypto.createHmac('sha256', webhookSecret).update(ignoredBody).digest('hex');
  const okIgnored = await easyPostWebhook({
    request: new Request('https://zebracreation.store/api/webhooks/easypost', {
      method: 'POST',
      headers: { 'X-Hmac-Signature-V2': `hmac-sha256-hex=${ignoredSig}` },
      body: ignoredBody,
    }),
    env: { EASYPOST_WEBHOOK_SECRET: webhookSecret },
    params: {},
  });
  assert.equal(okIgnored.status, 200);
});

test('Customer orders endpoint requires valid Supabase customer JWT', async () => {
  const res = await customerOrdersGet({
    request: new Request('https://zebracreation.store/api/customer/orders'),
    env: {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-placeholder',
    },
    params: {},
  });
  assert.equal(res.status, 401);
});

test('Footer, /track, and CustomerAccountView uphold UX and privacy contracts', async () => {
  const footer = await fs.readFile('src/components/Footer.tsx', 'utf8');
  assert.match(footer, /onNavigate\(\{ name: 'track', trackingId: clean \}\)/);
  assert.match(footer, /Please enter your Tracking ID\./);
  assert.equal(/name: 'account'/.test(footer.slice(footer.indexOf('handleTrackSubmit'), footer.indexOf('handleSubmit'))), false);

  const trackView = await fs.readFile('src/components/OrderTrackingView.tsx', 'utf8');
  assert.equal(/Live updates active \(every 10s\)/.test(trackView), false);
  assert.match(trackView, /TRACKING_UNAVAILABLE_MESSAGE/);
  assert.match(trackView, /TRACKING_PENDING_ASSIGNMENT_MESSAGE/);

  const accountView = await fs.readFile('src/components/CustomerAccountView.tsx', 'utf8');
  assert.equal(/customerUser\.email\b/.test(accountView), false);
  assert.match(accountView, /Tracking information is not available yet\. Your order has not been assigned a shipment tracking number\./);
  assert.match(accountView, /onNavigateTrack\(order\.trackingNumber!\)/);
});
