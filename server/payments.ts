import Stripe from 'stripe';
import crypto from 'node:crypto';
import type { CheckoutQuote } from '../src/types/store.ts';
import type { DbOrder } from './types.ts';

export function getPayPalMode(): 'sandbox' | 'live' {
  return process.env.PAYPAL_MODE?.toLowerCase() === 'live' ? 'live' : 'sandbox';
}

function getPayPalBaseUrl(): string {
  return getPayPalMode() === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

export function getPayoneerMode(): 'sandbox' | 'live' {
  const mode = (process.env.PAYONEER_MODE || process.env.PAYONEER_ENV || '').toLowerCase();
  return mode === 'live' ? 'live' : 'sandbox';
}

export function isPayPalConfigured(): boolean {
  return Boolean(process.env.PAYPAL_CLIENT_ID?.trim() && process.env.PAYPAL_CLIENT_SECRET?.trim());
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function isPayoneerConfigured(): boolean {
  return Boolean(
    process.env.PAYONEER_API_USERNAME?.trim() &&
      process.env.PAYONEER_API_TOKEN?.trim() &&
      process.env.PAYONEER_PROGRAM_ID?.trim(),
  );
}

export function getPaymentProviderConfig(): CheckoutQuote['paymentProviders'] {
  return {
    paypal: {
      configured: isPayPalConfigured(),
      mode: getPayPalMode(),
      clientId: isPayPalConfigured() ? process.env.PAYPAL_CLIENT_ID!.trim() : null,
    },
    stripe: {
      configured: isStripeConfigured(),
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY?.trim() || null,
    },
    payoneer: {
      configured: isPayoneerConfigured(),
      mode: getPayoneerMode(),
    },
  };
}

let stripeClient: Stripe | null = null;
function getStripe(): Stripe | null {
  if (!isStripeConfigured()) return null;
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY!.trim());
  }
  return stripeClient;
}

/**
 * Verifies exact USD cent-level equality between an actual provider amount and DB order total.
 */
export function isExactUsdAmount(actual: number, expected: number): boolean {
  if (!Number.isFinite(actual) || !Number.isFinite(expected) || actual <= 0 || expected <= 0) {
    return false;
  }
  return Math.round(actual * 100) === Math.round(expected * 100);
}

/**
 * Builds a PayPal REST v2 purchase_unit amount object where
 * item_total - discount + shipping + tax_total === total_amount to the exact cent.
 * Note: DbOrder.subtotal stores the net (post-discount) merchandise total from pricing.ts,
 * so PayPal gross item_total = net subtotal + discount_total.
 */
export function buildPayPalAmountBreakdown(
  order: Pick<DbOrder, 'subtotal' | 'discount_total' | 'shipping_amount' | 'tax_amount' | 'total_amount'>,
) {
  const toCents = (n: number) => Math.max(0, Math.round(Number(n || 0) * 100));
  const fmt = (cents: number) => (cents / 100).toFixed(2);

  const netSubtotalCents = toCents(order.subtotal);
  const discountCents = toCents(order.discount_total);
  const grossItemTotalCents = netSubtotalCents + discountCents;
  const shippingCents = toCents(order.shipping_amount);
  const taxCents = toCents(order.tax_amount);
  const orderTotalCents = toCents(order.total_amount);

  const computedTotalCents = netSubtotalCents + shippingCents + taxCents;
  if (computedTotalCents !== orderTotalCents || orderTotalCents <= 0) {
    throw new Error(
      `Order amount breakdown does not reconcile (expected ${fmt(orderTotalCents)}, breakdown ${fmt(computedTotalCents)}).`,
    );
  }

  const breakdown: Record<string, { currency_code: 'USD'; value: string }> = {
    item_total: { currency_code: 'USD', value: fmt(grossItemTotalCents) },
    shipping: { currency_code: 'USD', value: fmt(shippingCents) },
    tax_total: { currency_code: 'USD', value: fmt(taxCents) },
  };
  if (discountCents > 0) {
    breakdown.discount = { currency_code: 'USD', value: fmt(discountCents) };
  }

  return {
    currency_code: 'USD' as const,
    value: fmt(orderTotalCents),
    breakdown,
  };
}

// ---------------- PayPal ----------------

async function getPayPalAccessToken(): Promise<string> {
  const clientId = process.env.PAYPAL_CLIENT_ID?.trim();
  const secret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  if (!clientId || !secret) {
    throw new Error('PayPal credentials are not configured on the server.');
  }
  const auth = Buffer.from(`${clientId}:${secret}`).toString('base64');
  const res = await fetch(`${getPayPalBaseUrl()}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) {
    throw new Error(`PayPal authentication failed (${res.status})`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

export async function createPayPalOrder(order: DbOrder, returnUrl: string, cancelUrl: string) {
  const token = await getPayPalAccessToken();
  const amount = buildPayPalAmountBreakdown(order);

  const res = await fetch(`${getPayPalBaseUrl()}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'PayPal-Request-Id': `zc-order-${order.id}`,
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: order.order_number,
          custom_id: order.id,
          description: `Zebra Creation Order ${order.order_number}`,
          amount,
          shipping: {
            name: { full_name: order.customer_name },
            address: {
              address_line_1: order.shipping_address,
              admin_area_2: order.shipping_city,
              admin_area_1: order.shipping_state,
              postal_code: order.shipping_zip,
              country_code: 'US',
            },
          },
        },
      ],
      application_context: {
        brand_name: 'Zebra Creation',
        shipping_preference: 'SET_PROVIDED_ADDRESS',
        user_action: 'PAY_NOW',
        return_url: returnUrl,
        cancel_url: cancelUrl,
      },
    }),
  });
  const data = (await res.json()) as {
    id: string;
    status: string;
    links?: Array<{ rel: string; href: string }>;
  };
  if (!res.ok) {
    throw new Error(`PayPal order creation failed (${res.status})`);
  }
  const approvalUrl = data.links?.find((l) => l.rel === 'approve')?.href ?? null;
  return { paypalOrderId: data.id, status: data.status, approvalUrl };
}

export async function capturePayPalOrder(paypalOrderId: string) {
  const token = await getPayPalAccessToken();
  const res = await fetch(`${getPayPalBaseUrl()}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'PayPal-Request-Id': `zc-capture-${paypalOrderId}`,
    },
  });
  const data = (await res.json()) as {
    id: string;
    status: string;
    purchase_units?: Array<{
      reference_id?: string;
      custom_id?: string;
      payments?: {
        captures?: Array<{
          id: string;
          status: string;
          custom_id?: string;
          amount: { value: string; currency_code: string };
        }>;
      };
    }>;
  };
  if (!res.ok) {
    throw new Error(`PayPal capture failed (${res.status})`);
  }
  const unit = data.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  return {
    paypalOrderId: data.id,
    status: data.status,
    captureStatus: capture?.status ?? null,
    orderId: capture?.custom_id ?? unit?.custom_id ?? null,
    referenceId: unit?.reference_id ?? null,
    captureId: capture?.id ?? null,
    capturedAmount: capture?.amount?.value ? Number(capture.amount.value) : 0,
    currency: (capture?.amount?.currency_code ?? '').toUpperCase(),
  };
}

function readHeaderCaseInsensitive(
  headers: Record<string, string | string[] | undefined>,
  targetKey: string,
): string | undefined {
  const lower = targetKey.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      const val = Array.isArray(v) ? v[0] : v;
      return typeof val === 'string' ? val.trim() : undefined;
    }
  }
  return undefined;
}

export async function verifyPayPalWebhookSignature(
  headers: Record<string, string | string[] | undefined>,
  rawEvent: Record<string, unknown>,
): Promise<boolean> {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
  if (!webhookId || !isPayPalConfigured()) return false;

  const authAlgo = readHeaderCaseInsensitive(headers, 'paypal-auth-algo');
  const certUrl = readHeaderCaseInsensitive(headers, 'paypal-cert-url');
  const transmissionId = readHeaderCaseInsensitive(headers, 'paypal-transmission-id');
  const transmissionSig = readHeaderCaseInsensitive(headers, 'paypal-transmission-sig');
  const transmissionTime = readHeaderCaseInsensitive(headers, 'paypal-transmission-time');

  if (!authAlgo || !certUrl || !transmissionId || !transmissionSig || !transmissionTime) {
    return false;
  }

  try {
    const parsedCert = new URL(certUrl);
    if (parsedCert.protocol !== 'https:' || !parsedCert.hostname.endsWith('.paypal.com')) {
      return false;
    }
  } catch {
    return false;
  }

  try {
    const token = await getPayPalAccessToken();
    const res = await fetch(`${getPayPalBaseUrl()}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: webhookId,
        webhook_event: rawEvent,
      }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { verification_status?: string };
    return data.verification_status === 'SUCCESS';
  } catch {
    return false;
  }
}

// ---------------- Stripe ----------------

export async function createStripeCheckoutSession(
  order: DbOrder,
  successUrl: string,
  cancelUrl: string,
): Promise<{ sessionId: string; url: string | null }> {
  const stripe = getStripe();
  if (!stripe) {
    throw new Error('Stripe credentials are not configured on the server.');
  }
  const unitAmountCents = Math.round(Number(order.total_amount) * 100);
  if (!Number.isFinite(unitAmountCents) || unitAmountCents <= 0) {
    throw new Error('Invalid order total for Stripe Checkout.');
  }
  const session = await stripe.checkout.sessions.create(
    {
      mode: 'payment',
      customer_email: order.customer_email,
      shipping_address_collection: { allowed_countries: ['US'] },
      metadata: { orderId: order.id, orderNumber: order.order_number },
      line_items: [
        {
          price_data: {
            currency: 'usd',
            unit_amount: unitAmountCents,
            product_data: {
              name: `Zebra Creation Order ${order.order_number}`,
              description: 'US Domestic Order (includes applicable discounts, shipping & tax)',
            },
          },
          quantity: 1,
        },
      ],
      success_url: successUrl,
      cancel_url: cancelUrl,
    },
    { idempotencyKey: `zc-stripe-session-${order.id}` },
  );
  return { sessionId: session.id, url: session.url };
}

export async function verifyStripeCheckoutSession(sessionId: string): Promise<{
  sessionId: string;
  paymentStatus: string | null;
  paymentIntentId: string | null;
  orderId: string | null;
  amountTotal: number;
  currency: string;
}> {
  const stripe = getStripe();
  if (!stripe) {
    throw new Error('Stripe credentials are not configured on the server.');
  }
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id ?? null;
  return {
    sessionId: session.id,
    paymentStatus: session.payment_status ?? null,
    paymentIntentId,
    orderId: session.metadata?.orderId?.trim() || null,
    amountTotal: typeof session.amount_total === 'number' ? session.amount_total / 100 : 0,
    currency: String(session.currency ?? '').toUpperCase(),
  };
}

export function verifyStripeWebhookEvent(rawBody: Buffer, signature: string | undefined): Stripe.Event | null {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const sig = signature?.trim();
  if (!webhookSecret || !sig || !rawBody || rawBody.length === 0) return null;
  try {
    const webhooks = getStripe()?.webhooks ?? Stripe.webhooks;
    return webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch {
    return null;
  }
}

// ---------------- Payoneer ----------------

export async function createPayoneerCheckoutSession(
  order: DbOrder,
  returnUrl: string,
  cancelUrl: string,
  webhookUrl: string,
): Promise<{ redirectUrl: string; longId: string }> {
  const username = process.env.PAYONEER_API_USERNAME?.trim();
  const apiToken = process.env.PAYONEER_API_TOKEN?.trim();
  const programId = process.env.PAYONEER_PROGRAM_ID?.trim();
  if (!username || !apiToken || !programId) {
    throw new Error('Payoneer credentials are not configured on the server.');
  }
  const isLive = getPayoneerMode() === 'live';
  const baseUrl = isLive ? 'https://api.live.oscato.com' : 'https://api.sandbox.oscato.com';
  const auth = Buffer.from(`${username}:${apiToken}`).toString('base64');

  const res = await fetch(`${baseUrl}/api/lists`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/vnd.optile.payment.enterprise-v1-extensible+json',
    },
    body: JSON.stringify({
      transactionId: order.id,
      integration: 'HOSTED',
      country: 'US',
      customer: {
        email: order.customer_email,
        name: {
          firstName: order.customer_name.split(' ')[0] || order.customer_name,
          lastName: order.customer_name.split(' ').slice(1).join(' ') || 'Customer',
        },
      },
      payment: {
        amount: Number(order.total_amount.toFixed(2)),
        currency: 'USD',
        reference: order.order_number,
      },
      callback: {
        returnUrl,
        cancelUrl,
        notificationUrl: webhookUrl,
      },
      style: { hostedVersion: 'v4' },
      division: programId,
    }),
  });
  const data = (await res.json()) as {
    identification?: { longId?: string };
    redirect?: { url?: string };
  };
  if (!res.ok || !data.redirect?.url || !data.identification?.longId) {
    throw new Error(`Payoneer session creation failed (${res.status})`);
  }
  return { redirectUrl: data.redirect.url, longId: data.identification.longId };
}

export function verifyPayoneerWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
  const secret = process.env.PAYONEER_WEBHOOK_SECRET?.trim();
  if (!secret || !signature || !rawBody || rawBody.length === 0) return false;
  let normalizedSig = signature.trim().toLowerCase();
  if (normalizedSig.startsWith('sha256=')) {
    normalizedSig = normalizedSig.slice(7);
  }
  if (!/^[a-f0-9]{64}$/.test(normalizedSig)) return false;

  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex').toLowerCase();
  try {
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(normalizedSig, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
