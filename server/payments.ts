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
 * Builds a PayPal REST v2 purchase_unit amount object where
 * item_total - discount + shipping + tax_total === value exactly (to the cent).
 */
export function buildPayPalAmountBreakdown(order: Pick<DbOrder, 'subtotal' | 'discount_total' | 'shipping_amount' | 'tax_amount' | 'total_amount'>) {
  const toCents = (n: number) => Math.max(0, Math.round(Number(n || 0) * 100));
  const fmt = (cents: number) => (cents / 100).toFixed(2);

  const itemTotalCents = toCents(order.subtotal);
  const discountCents = Math.min(itemTotalCents, toCents(order.discount_total));
  const shippingCents = toCents(order.shipping_amount);
  const taxCents = toCents(order.tax_amount);
  const computedTotalCents = Math.max(0, itemTotalCents - discountCents + shippingCents + taxCents);
  const orderTotalCents = toCents(order.total_amount);

  // Reconcile any rounding difference of at most a few cents cleanly against total
  if (Math.abs(computedTotalCents - orderTotalCents) > 2) {
    throw new Error(
      `Order amount breakdown does not reconcile (expected ${fmt(orderTotalCents)}, breakdown ${fmt(computedTotalCents)}).`,
    );
  }

  const finalTotalCents = computedTotalCents;
  const breakdown: Record<string, { currency_code: 'USD'; value: string }> = {
    item_total: { currency_code: 'USD', value: fmt(itemTotalCents) },
    shipping: { currency_code: 'USD', value: fmt(shippingCents) },
    tax_total: { currency_code: 'USD', value: fmt(taxCents) },
  };
  if (discountCents > 0) {
    breakdown.discount = { currency_code: 'USD', value: fmt(discountCents) };
  }

  return {
    currency_code: 'USD' as const,
    value: fmt(finalTotalCents),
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
    capturedAmount: capture ? Number(capture.amount.value) : 0,
    currency: (capture?.amount.currency_code ?? '').toUpperCase(),
  };
}

export async function verifyPayPalWebhookSignature(
  headers: Record<string, string | string[] | undefined>,
  rawEvent: Record<string, unknown>,
): Promise<boolean> {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
  if (!webhookId || !isPayPalConfigured()) return false;
  try {
    const token = await getPayPalAccessToken();
    const read = (key: string) => {
      const val = headers[key];
      return Array.isArray(val) ? val[0] : val;
    };
    const res = await fetch(`${getPayPalBaseUrl()}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        auth_algo: read('paypal-auth-algo'),
        cert_url: read('paypal-cert-url'),
        transmission_id: read('paypal-transmission-id'),
        transmission_sig: read('paypal-transmission-sig'),
        transmission_time: read('paypal-transmission-time'),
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
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: order.customer_email,
    shipping_address_collection: { allowed_countries: ['US'] },
    metadata: { orderId: order.id, orderNumber: order.order_number },
    line_items: [
      {
        price_data: {
          currency: 'usd',
          unit_amount: Math.round(order.total_amount * 100),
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
  });
  return { sessionId: session.id, url: session.url };
}

export function verifyStripeWebhookEvent(rawBody: Buffer, signature: string | undefined): Stripe.Event | null {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!stripe || !webhookSecret || !signature) return null;
  try {
    return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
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
  if (!secret || !signature) return false;
  const normalizedSig = signature.trim().toLowerCase();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex').toLowerCase();
  try {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(normalizedSig, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
