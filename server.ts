import dotenv from 'dotenv';
dotenv.config();

import { randomBytes } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  createOrderRecord,
  deleteCategoryById,
  deleteDiscountRuleById,
  deleteProductById,
  finalizePaidOrder,
  getOrdersForCustomer,
  getStorageMode,
  getSupabaseAdmin,
  createSupabaseAuthClient,
  findOrderWithItemsByNumber,
  reserveOrderInventory,
  releaseOrderInventory,
  expireOrderInventoryReservations,
  isSupabaseConfigured,
  readStore,
  saveAdminRecord,
  saveContactMessage,
  saveNewsletterSubscriber,
  saveSettings,
  setVariantInventory,
  updateOrderRecord,
  updateProductStatus,
  upsertCategory,
  upsertDiscountRule,
  upsertProductBundle,
} from './server/db.ts';
import {
  buildServerQuote,
  hydrateCategory,
  hydrateProduct,
  isDiscountRuleActive,
} from './server/pricing.ts';
import {
  capturePayPalOrder,
  createPayoneerCheckoutSession,
  createPayPalOrder,
  createStripeCheckoutSession,
  getPaymentProviderConfig,
  getPayPalMode,
  isExactUsdAmount,
  isPayoneerConfigured,
  isPayPalConfigured,
  isStripeConfigured,
  verifyPayoneerWebhookSignature,
  verifyPayPalWebhookSignature,
  verifyStripeWebhookEvent,
} from './server/payments.ts';
import {
  detectVisitorCountry,
  hashPassword,
  isSafeUrl,
  isSearchCrawler,
  safeCompareStrings,
  sanitizeSlug,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
} from './server/security.ts';
import { buildRobotsTxt, buildSitemapXml, injectSeoIntoHtml } from './server/seo.ts';
import { US_STATE_CODES, US_ZIP_REGEX } from './src/lib/usStates.ts';
import type { DbOrder, DbOrderItem, DbProductImage, DbProductVariant, DbInventory } from './server/types.ts';
import type { OrderTrackingDetails, OrderTrackingStep } from './src/types/store.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function buildOrderTrackingDetails(
  order: DbOrder,
  items: DbOrderItem[],
  supportEmail: string,
  includeShippingAddress: boolean,
): OrderTrackingDetails {
  const status = order.order_status;
  const paid = order.payment_status === 'paid' || order.payment_status === 'authorized' ||
    ['Paid', 'Processing', 'Shipped', 'Delivered'].includes(status);
  const processing = ['Processing', 'Shipped', 'Delivered'].includes(status);
  const shipped = ['Shipped', 'Delivered'].includes(status);
  const delivered = status === 'Delivered';
  const halted = status === 'Cancelled' || status === 'Refunded';
  const timeline: OrderTrackingStep[] = [
    { key: 'placed', label: 'Order placed', description: 'Your order was received.', state: 'complete', timestamp: order.created_at },
    { key: 'paid', label: 'Payment confirmed', description: 'Payment verification for this order.', state: paid ? 'complete' : order.payment_status === 'failed' ? 'halted' : halted ? 'upcoming' : 'current', timestamp: null },
    { key: 'processing', label: 'Preparing your order', description: 'Your items are being prepared for dispatch.', state: shipped ? 'complete' : status === 'Processing' ? 'current' : paid && !halted ? 'current' : 'upcoming', timestamp: null },
    { key: 'shipped', label: 'Shipped', description: 'Your parcel has been handed to the carrier.', state: delivered ? 'complete' : status === 'Shipped' ? 'current' : 'upcoming', timestamp: null },
    { key: 'delivered', label: 'Delivered', description: 'Your parcel has reached its destination.', state: delivered ? 'complete' : 'upcoming', timestamp: null },
  ];
  if (status === 'Cancelled') {
    timeline.push({ key: 'cancelled', label: 'Cancelled', description: 'This order was cancelled.', state: 'halted', timestamp: order.updated_at });
  } else if (status === 'Refunded' || order.payment_status === 'refunded') {
    timeline.push({ key: 'refunded', label: 'Refunded', description: 'A refund has been recorded for this order.', state: 'halted', timestamp: order.updated_at });
  }

  return {
    orderNumber: order.order_number,
    paymentStatus: order.payment_status,
    orderStatus: order.order_status,
    paymentMethod: order.payment_method,
    subtotal: Number(order.subtotal),
    discountTotal: Number(order.discount_total),
    shippingAmount: Number(order.shipping_amount),
    taxAmount: Number(order.tax_amount),
    totalAmount: Number(order.total_amount),
    currency: 'USD',
    trackingNumber: order.tracking_number,
    carrier: order.tracking_number ? { name: 'Carrier', trackingUrl: null } : null,
    estimatedWindow: shipped
      ? 'Check with the carrier for the latest delivery estimate.'
      : 'A delivery estimate will be available after shipment.',
    destination: {
      city: order.shipping_city,
      state: order.shipping_state,
      country: 'US',
      ...(includeShippingAddress ? {
        name: order.customer_name,
        address: order.shipping_address,
        zip: order.shipping_zip,
      } : {}),
    },
    items: items.map((item) => ({
      id: item.id,
      orderId: item.order_id,
      productId: item.product_id,
      variantId: item.variant_id,
      productTitle: item.product_title,
      productImage: item.product_image || '',
      sku: item.sku,
      size: item.size,
      color: item.color,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      discountAmount: Number(item.discount_amount),
      lineTotal: Number(item.line_total),
    })),
    timeline,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    supportEmail,
    refreshedAt: new Date().toISOString(),
  };
}

declare global {
  namespace Express {
    interface Request {
      admin?: SessionPayload;
      rawBody?: Buffer;
    }
  }
}

async function startServer() {
  if (IS_PROD && !isSupabaseConfigured()) {
    throw new Error('Production startup blocked: configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; local JSON fallback is disabled in production.');
  }
  const app = express();
  app.set('trust proxy', 1);

  // Serve product & editorial photography at clean, stable URLs used by SSR, sitemap & DB
  app.use('/media', express.static(path.resolve(process.cwd(), 'src/assets/images'), { maxAge: '7d' }));

  // Capture raw body for payment webhook HMAC verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req: express.Request, _res, buf) => {
        if (req.originalUrl.startsWith('/api/webhooks/')) {
          req.rawBody = Buffer.from(buf);
        }
      },
    }),
  );

  // Security headers (kept iframe-friendly for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Rate limiters
  const apiLimiter = rateLimit({
    windowMs: 60_000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again shortly.' },
  });
  const checkoutLimiter = rateLimit({
    windowMs: 60_000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
  });

  // Protect public order lookups against order-number and email guessing.
  const orderLookupLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 16,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many order lookup attempts. Please try again in 15 minutes.' },
  });

  app.use('/api', apiLimiter);

  // ---------------- Helpers ----------------

  async function requireAdmin(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    // HMAC sessions are reserved for local fallback mode. Supabase mode always requires a verified Auth JWT.
    if (!isSupabaseConfigured()) {
      const session = verifySessionToken(token);
      if (session) {
        req.admin = session;
        next();
        return;
      }
    }

    if (isSupabaseConfigured()) {
      try {
        const sb = getSupabaseAdmin()!;
        const { data, error } = await sb.auth.getUser(token);
        if (error || !data.user?.id || !data.user.email_confirmed_at) {
          res.status(401).json({ error: 'Invalid or unverified administrator session.' });
          return;
        }
        const { data: adminRow, error: adminErr } = await sb
          .from('admins')
          .select('id, email, full_name, is_active')
          .eq('user_id', data.user.id)
          .eq('is_active', true)
          .maybeSingle();
        if (adminErr) {
          console.error('Admin allowlist lookup error:', adminErr.message);
          res.status(500).json({ error: 'Unable to verify administrator access.' });
          return;
        }
        if (adminRow && adminRow.email?.toLowerCase() === data.user.email?.toLowerCase()) {
          req.admin = {
            sub: data.user.id,
            email: adminRow.email as string,
            name: (adminRow.full_name as string) || 'Store Admin',
            role: 'admin',
            exp: Math.floor(Date.now() / 1000) + 3600,
          };
          next();
          return;
        }
      } catch (err) {
        console.error('Supabase admin verification error:', err);
        res.status(500).json({ error: 'Unable to verify administrator session.' });
        return;
      }
    }

    res.status(401).json({ error: 'Invalid or expired admin session.' });
  }

  function resolveAppOrigin(req: express.Request): string {
    const configured = process.env.APP_URL?.trim();
    if (configured && /^https?:\/\//i.test(configured)) {
      return configured.replace(/\/+$/, '');
    }
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0] || req.protocol || 'http';
    const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0] || req.headers.host || `localhost:${PORT}`;
    return `${proto}://${host}`;
  }

  // ---------------- SEO Routes (Never geo-blocked) ----------------

  app.get('/robots.txt', (req, res) => {
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    res.type('text/plain').send(buildRobotsTxt(host, proto));
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const state = await readStore();
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      res.type('application/xml').send(buildSitemapXml(state, host, proto));
    } catch {
      res.status(500).type('text/plain').send('Failed to generate sitemap');
    }
  });

  // ---------------- Geo Check Status ----------------

  app.get('/api/geo-status', async (req, res) => {
    const state = await readStore();
    const crawler = isSearchCrawler(req.headers['user-agent']);
    const detected = detectVisitorCountry(req.headers);
    const enforce = state.store_settings.enforce_us_geo_restriction || process.env.ENFORCE_US_GEO_RESTRICTION === 'true';
    const allowed = !enforce || crawler || !detected || detected === 'US';
    res.json({
      allowed,
      country: detected ?? 'US',
      enforced: enforce,
      market: 'US',
      currency: 'USD',
    });
  });

  // ---------------- Public Storefront Catalog API ----------------

  app.get('/api/storefront/catalog', async (_req, res) => {
    try {
      const state = await readStore();
      const publishedCategories = state.categories
        .filter((c) => c.status === 'published')
        .sort((a, b) => a.sort_order - b.sort_order);
      const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
      const publishedProducts = state.products.filter(
        (p) =>
          p.status === 'published' &&
          (!p.category_id || publishedCategoryIds.has(p.category_id)),
      );

      const products = publishedProducts.map((p) =>
        hydrateProduct(
          p,
          state.product_images,
          state.product_variants,
          state.inventory,
          state.discount_rules,
          state.categories,
        ),
      );
      const categories = publishedCategories.map((c) => hydrateCategory(c, publishedProducts));

      res.json({
        products,
        categories,
        settings: {
          storeName: state.store_settings.store_name,
          currency: 'USD',
          countryOnly: 'US',
          flatShippingRate: state.store_settings.flat_shipping_rate,
          freeShippingThreshold: state.store_settings.free_shipping_threshold,
          supportEmail: state.store_settings.support_email,
        },
        paymentProviders: getPaymentProviderConfig(),
      });
    } catch (err) {
      console.error('Catalog read error:', err);
      res.status(500).json({ error: 'Unable to load catalog.' });
    }
  });

  app.get('/api/storefront/products/:slug', async (req, res) => {
    try {
      const state = await readStore();
      const publishedCategoryIds = new Set(
        state.categories.filter((c) => c.status === 'published').map((c) => c.id),
      );
      const prod = state.products.find(
        (p) =>
          p.slug === req.params.slug &&
          p.status === 'published' &&
          (!p.category_id || publishedCategoryIds.has(p.category_id)),
      );
      if (!prod) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      res.json({
        product: hydrateProduct(
          prod,
          state.product_images,
          state.product_variants,
          state.inventory,
          state.discount_rules,
          state.categories,
        ),
      });
    } catch (err) {
      console.error('Product read error:', err);
      res.status(500).json({ error: 'Unable to load product.' });
    }
  });

  // Public Newsletter & Contact
  app.post('/api/storefront/newsletter', async (req, res) => {
    const schema = z.object({ email: z.string().email().max(180) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    try {
      await saveNewsletterSubscriber(parsed.data.email);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to subscribe right now.' });
    }
  });

  app.post('/api/storefront/contact', async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(180),
      subject: z.string().trim().max(200).optional().default(''),
      message: z.string().trim().min(3).max(4000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required fields.' });
      return;
    }
    try {
      await saveContactMessage(parsed.data);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to send message right now.' });
    }
  });

  // ---------------- Checkout Quote & Order Creation (US-Only, Server-Validated) ----------------

  const quoteSchema = z.object({
    items: z
      .array(
        z.object({
          variantId: z.string().min(1).max(160),
          quantity: z.number().int().min(1).max(50),
        }),
      )
      .min(1)
      .max(50),
    stateCode: z.string().trim().max(2).optional().default(''),
  });

  app.post('/api/checkout/quote', checkoutLimiter, async (req, res) => {
    const parsed = quoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart items.' });
      return;
    }
    const stateCode = parsed.data.stateCode.toUpperCase();
    if (stateCode && !US_STATE_CODES.has(stateCode)) {
      res.status(400).json({ error: 'Shipping is restricted to United States addresses only.' });
      return;
    }
    try {
      const state = await readStore();
      const { quote, error } = buildServerQuote(
        state,
        parsed.data.items,
        stateCode,
        getPaymentProviderConfig(),
      );
      if (error || !quote) {
        res.status(409).json({ error: error || 'Unable to calculate order total.' });
        return;
      }
      res.json({ quote });
    } catch {
      res.status(500).json({ error: 'Unable to calculate checkout quote.' });
    }
  });

  const createOrderSchema = z.object({
    items: z
      .array(
        z.object({
          variantId: z.string().min(1).max(160),
          quantity: z.number().int().min(1).max(50),
        }),
      )
      .min(1)
      .max(50),
    customer: z.object({
      fullName: z.string().trim().min(2).max(140),
      email: z.string().trim().email().max(180),
      phone: z.string().trim().min(7).max(40),
      address: z.string().trim().min(5).max(240),
      city: z.string().trim().min(2).max(100),
      state: z.string().trim().length(2),
      zip: z.string().trim().regex(US_ZIP_REGEX, 'Please enter a valid US ZIP code (e.g., 10001).'),
      country: z.literal('US'),
    }),
    paymentMethod: z.enum(['paypal', 'stripe', 'payoneer']),
    notes: z.string().trim().max(500).optional().default(''),
  });

  app.post('/api/checkout/create-order', checkoutLimiter, async (req, res) => {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Please check your US shipping information.';
      res.status(400).json({ error: msg });
      return;
    }

    const { items, customer, paymentMethod, notes } = parsed.data;
    const stateCode = customer.state.toUpperCase();
    if (!US_STATE_CODES.has(stateCode)) {
      res.status(400).json({ error: 'We currently ship exclusively to the 50 US states and DC.' });
      return;
    }

    // Pre-check payment provider configuration BEFORE creating any pending order in the DB
    if (paymentMethod === 'paypal' && !isPayPalConfigured()) {
      res.status(503).json({
        error:
          'PayPal credentials are not yet configured. Add PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in environment secrets to enable PayPal checkout.',
        providerConfigured: false,
      });
      return;
    }
    if (paymentMethod === 'stripe' && !isStripeConfigured()) {
      res.status(503).json({
        error:
          'Stripe credentials are not yet configured. Add STRIPE_SECRET_KEY in environment secrets to enable Stripe card checkout.',
        providerConfigured: false,
      });
      return;
    }
    if (paymentMethod === 'payoneer' && !isPayoneerConfigured()) {
      res.status(503).json({
        error:
          'Payoneer Checkout credentials are not yet configured. Add PAYONEER_API_USERNAME, PAYONEER_API_TOKEN, and PAYONEER_PROGRAM_ID in environment secrets to enable Payoneer checkout.',
        providerConfigured: false,
      });
      return;
    }

    let orderForCleanup: DbOrder | null = null;
    let paymentSessionCreated = false;
    try {
      // Enforce server-side geo block on checkout when enabled
      const state = await readStore();
      const detectedCountry = detectVisitorCountry(req.headers);
      if (
        (state.store_settings.enforce_us_geo_restriction || process.env.ENFORCE_US_GEO_RESTRICTION === 'true') &&
        detectedCountry &&
        detectedCountry !== 'US'
      ) {
        res.status(403).json({ error: 'Checkout is only available to customers in the United States.' });
        return;
      }

      const { quote, error: quoteErr } = buildServerQuote(
        state,
        items,
        stateCode,
        getPaymentProviderConfig(),
      );
      if (quoteErr || !quote) {
        res.status(409).json({ error: quoteErr || 'Inventory check failed.' });
        return;
      }

      let customerUserId: string | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader) {
        if (!authHeader.startsWith('Bearer ') || !isSupabaseConfigured()) {
          res.status(401).json({ error: 'Invalid customer session. Sign in again or continue as a guest.' });
          return;
        }
        const token = authHeader.slice(7).trim();
        if (!token) {
          res.status(401).json({ error: 'Invalid customer session. Sign in again or continue as a guest.' });
          return;
        }
        const sb = getSupabaseAdmin()!;
        const { data, error: authError } = await sb.auth.getUser(token);
        if (authError || !data.user?.id || !data.user.email_confirmed_at) {
          res.status(401).json({ error: 'Customer session is invalid or email is not verified. Sign in again or continue as a guest.' });
          return;
        }
        if (data.user.email?.trim().toLowerCase() !== customer.email.trim().toLowerCase()) {
          res.status(400).json({ error: 'Use the same email address as your signed-in customer account.' });
          return;
        }
        customerUserId = data.user.id;
      }

      const now = new Date().toISOString();
      const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      // 128 bits of cryptographically secure entropy prevents predictable order-number enumeration.
      const orderNumber = `ZC-${new Date().getFullYear().toString().slice(-2)}-${randomBytes(16).toString('hex').toUpperCase()}`;

      const dbOrder: DbOrder = {
        id: orderId,
        order_number: orderNumber,
        customer_id: `cust-${customer.email.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)}`,
        user_id: customerUserId,
        customer_name: customer.fullName,
        customer_email: customer.email.toLowerCase(),
        customer_phone: customer.phone,
        shipping_address: customer.address,
        shipping_city: customer.city,
        shipping_state: stateCode,
        shipping_zip: customer.zip,
        shipping_country: 'US',
        subtotal: quote.subtotal,
        discount_total: quote.discountTotal,
        shipping_amount: quote.shippingAmount,
        tax_amount: quote.taxAmount,
        total_amount: quote.totalAmount,
        currency: 'USD',
        payment_method: paymentMethod,
        payment_status: 'pending',
        order_status: 'Pending',
        payment_reference_id: null,
        tracking_number: null,
        notes,
        created_at: now,
        updated_at: now,
      };

      const dbItems: DbOrderItem[] = quote.lines.map((line, idx) => ({
        id: `oi-${orderId}-${idx}`,
        order_id: orderId,
        product_id: line.productId,
        variant_id: line.variantId,
        product_title: line.title,
        product_image: line.image,
        sku: line.sku,
        size: line.size,
        color: line.color,
        quantity: line.quantity,
        unit_price: line.unitPrice,
        discount_amount: line.lineDiscount,
        line_total: line.lineTotal,
      }));

      const savedOrder = await createOrderRecord({
        customer: {
          id: dbOrder.customer_id!,
          user_id: customerUserId,
          full_name: customer.fullName,
          email: customer.email.toLowerCase(),
          phone: customer.phone,
          created_at: now,
          updated_at: now,
        },
        order: dbOrder,
        items: dbItems,
      });
      orderForCleanup = savedOrder;

      const reservation = await reserveOrderInventory(savedOrder.id, 120);
      if (reservation.status !== 'reserved' && reservation.status !== 'already_reserved') {
        const message = reservation.message ||
          (reservation.status === 'insufficient_stock'
            ? 'Some selected items are no longer available in the requested quantity.'
            : 'Unable to reserve inventory for this checkout. Please refresh your cart.');
        await updateOrderRecord(savedOrder.id, { payment_status: 'failed', order_status: 'Cancelled' });
        res.status(reservation.status === 'insufficient_stock' ? 409 : 503).json({ error: message });
        return;
      }

      const origin = resolveAppOrigin(req);
      const confirmationUrl = `${origin}/order-confirmation?order=${encodeURIComponent(savedOrder.order_number)}`;
      const cancelUrl = `${origin}/checkout?cancelled=1`;

      if (paymentMethod === 'paypal') {
        const pp = await createPayPalOrder(savedOrder, confirmationUrl, cancelUrl);
        if (!pp.approvalUrl) throw new Error('PayPal did not return a checkout approval URL.');
        paymentSessionCreated = true;
        await updateOrderRecord(savedOrder.id, { payment_reference_id: pp.paypalOrderId });
        res.status(201).json({
          orderId: savedOrder.id,
          orderNumber: savedOrder.order_number,
          totalAmount: savedOrder.total_amount,
          paymentMethod: 'paypal',
          providerConfigured: true,
          paypalOrderId: pp.paypalOrderId,
          redirectUrl: pp.approvalUrl,
          mode: getPayPalMode(),
        });
        return;
      }

      if (paymentMethod === 'stripe') {
        const session = await createStripeCheckoutSession(savedOrder, confirmationUrl, cancelUrl);
        if (!session.url) throw new Error('Stripe did not return a checkout URL.');
        paymentSessionCreated = true;
        await updateOrderRecord(savedOrder.id, { payment_reference_id: session.sessionId });
        res.status(201).json({
          orderId: savedOrder.id,
          orderNumber: savedOrder.order_number,
          totalAmount: savedOrder.total_amount,
          paymentMethod: 'stripe',
          providerConfigured: true,
          sessionId: session.sessionId,
          redirectUrl: session.url,
        });
        return;
      }

      const pn = await createPayoneerCheckoutSession(
        savedOrder,
        confirmationUrl,
        cancelUrl,
        `${origin}/api/webhooks/payoneer`,
      );
      if (!pn.redirectUrl) throw new Error('Payoneer did not return a checkout URL.');
      paymentSessionCreated = true;
      await updateOrderRecord(savedOrder.id, { payment_reference_id: pn.longId });
      res.status(201).json({
        orderId: savedOrder.id,
        orderNumber: savedOrder.order_number,
        totalAmount: savedOrder.total_amount,
        paymentMethod: 'payoneer',
        providerConfigured: true,
        redirectUrl: pn.redirectUrl,
      });
    } catch (err) {
      console.error('Checkout creation error:', err);
      if (orderForCleanup && !paymentSessionCreated) {
        try {
          await releaseOrderInventory(orderForCleanup.id);
          await updateOrderRecord(orderForCleanup.id, {
            payment_status: 'failed',
            order_status: 'Cancelled',
          });
        } catch (cleanupError) {
          console.error('Checkout reservation cleanup failed:', {
            orderId: orderForCleanup.id,
            error: cleanupError instanceof Error ? cleanupError.message : 'Unknown cleanup error',
          });
        }
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to start payment session.' });
    }
  });

  // Server-side PayPal capture endpoint (strictly validates order reference, provider, currency & amount)
  app.post('/api/payments/paypal/capture', checkoutLimiter, async (req, res) => {
    const schema = z.object({
      orderId: z.string().min(1).max(160),
      paypalOrderId: z.string().min(1).max(160),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid PayPal capture request.' });
      return;
    }
    if (!isPayPalConfigured()) {
      res.status(503).json({ error: 'PayPal credentials are not configured.' });
      return;
    }
    try {
      const state = await readStore();
      const order = state.orders.find((o) => o.id === parsed.data.orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.payment_method !== 'paypal') {
        res.status(400).json({ error: 'This order is not configured for PayPal payment.' });
        return;
      }
      if (order.payment_status === 'paid') {
        res.json({
          ok: true,
          alreadyProcessed: true,
          orderNumber: order.order_number,
          transactionId: order.payment_reference_id,
        });
        return;
      }
      if (!order.payment_reference_id || order.payment_reference_id !== parsed.data.paypalOrderId) {
        res.status(400).json({ error: 'PayPal order reference does not match this order.' });
        return;
      }

      const capture = await capturePayPalOrder(parsed.data.paypalOrderId);
      if (capture.status !== 'COMPLETED' || capture.captureStatus !== 'COMPLETED') {
        res.status(400).json({ error: `PayPal payment not completed (${capture.captureStatus || capture.status}).` });
        return;
      }
      if (!capture.captureId) {
        res.status(400).json({ error: 'PayPal capture transaction ID missing.' });
        return;
      }
      if (!capture.orderId || capture.orderId !== order.id) {
        res.status(400).json({ error: 'PayPal order custom reference mismatch.' });
        return;
      }
      if (capture.currency !== 'USD' || !isExactUsdAmount(capture.capturedAmount, order.total_amount)) {
        res.status(400).json({ error: 'Captured amount mismatch. Payment flagged for review.' });
        return;
      }

      const result = await finalizePaidOrder({
        orderId: order.id,
        provider: 'paypal',
        providerOrderId: capture.paypalOrderId,
        providerTransactionId: capture.captureId,
        idempotencyKey: `paypal-capture:${capture.captureId ?? capture.paypalOrderId}`,
        eventType: 'PAYMENT.CAPTURE.COMPLETED',
        amount: capture.capturedAmount,
        currency: capture.currency,
        rawPayload: capture,
      });
      if (result.insufficientStock || result.errorReason) {
        const manualReview = Boolean(result.reconciliationRecorded);
        if (manualReview) {
          console.error('Captured PayPal payment was durably queued for inventory/payment review:', {
            orderId: order.id,
            captureId: capture.captureId,
            status: result.status,
          });
        }
        res.status(manualReview ? 409 : 400).json({
          error: manualReview
            ? 'PayPal captured the payment, but stock could not be confirmed. A support review has been recorded. Do not pay again; contact support with your order number.'
            : result.insufficientStock || result.errorReason,
          manualReview,
          reconciliationRecorded: manualReview,
        });
        return;
      }
      if (!result.order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      res.json({
        ok: true,
        alreadyProcessed: result.alreadyProcessed,
        orderNumber: result.order.order_number,
        transactionId: capture.captureId,
      });
    } catch (err) {
      console.error('PayPal capture error:', err);
      res.status(500).json({ error: 'PayPal capture verification failed.' });
    }
  });

  // ---------------- Verified Payment Webhooks ----------------

  app.post('/api/webhooks/paypal', async (req, res) => {
    try {
      const event = req.body as Record<string, unknown>;
      const valid = await verifyPayPalWebhookSignature(req.headers, event);
      if (!valid) {
        res.status(400).json({ error: 'Invalid PayPal webhook signature.' });
        return;
      }
      const eventType = String(event.event_type ?? '');
      if (eventType === 'PAYMENT.CAPTURE.COMPLETED') {
        const resource = (event.resource ?? {}) as Record<string, unknown>;
        const captureStatus = String(resource.status ?? '').toUpperCase();
        const orderId = String(resource.custom_id ?? '').trim();
        const captureId = String(resource.id ?? '').trim();
        const relatedOrderId = String(
          ((resource.supplementary_data as Record<string, unknown> | undefined)?.related_ids as Record<string, unknown> | undefined)?.order_id ?? '',
        ).trim();
        const amountObj = (resource.amount ?? {}) as { value?: string; currency_code?: string };
        const currency = String(amountObj.currency_code ?? '').toUpperCase();
        const amount = Number(amountObj.value ?? 0);

        if (
          orderId &&
          captureId &&
          relatedOrderId &&
          currency === 'USD' &&
          amount > 0 &&
          (!captureStatus || captureStatus === 'COMPLETED')
        ) {
          const result = await finalizePaidOrder({
            orderId,
            provider: 'paypal',
            providerOrderId: relatedOrderId,
            providerTransactionId: captureId,
            idempotencyKey: `paypal-webhook:${captureId}`,
            eventType,
            amount,
            currency,
            rawPayload: event,
          });
          if ((result.errorReason || result.insufficientStock || !result.order) && !result.reconciliationRecorded) {
            console.error('PayPal captured payment could not be reconciled; manual review required:', {
              orderId,
              captureId,
              status: result.status,
              reason: result.errorReason || result.insufficientStock || 'Order not found',
            });
            res.status(500).json({ received: false, manualReview: true, status: result.status });
            return;
          }
          res.json({ received: true, status: result.status });
          return;
        }
      }
      res.json({ received: true, ignored: true });
    } catch (err) {
      console.error('PayPal webhook error:', err);
      res.status(500).json({ error: 'Webhook processing failed.' });
    }
  });

  app.post('/api/webhooks/stripe', async (req, res) => {
    const signature = req.headers['stripe-signature'] as string | undefined;
    if (!req.rawBody) {
      res.status(400).json({ error: 'Missing raw webhook body.' });
      return;
    }
    const event = verifyStripeWebhookEvent(req.rawBody, signature);
    if (!event) {
      res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
      return;
    }
    try {
      if (
        event.type === 'checkout.session.completed' ||
        event.type === 'checkout.session.async_payment_succeeded'
      ) {
        const session = event.data.object as {
          id: string;
          payment_status?: string | null;
          payment_intent?: string | null;
          amount_total?: number | null;
          currency?: string | null;
          metadata?: { orderId?: string };
        };
        const orderId = session.metadata?.orderId?.trim();
        const currency = String(session.currency ?? '').toUpperCase();
        if (
          orderId &&
          session.payment_status === 'paid' &&
          currency === 'USD' &&
          typeof session.amount_total === 'number' &&
          session.amount_total > 0
        ) {
          const result = await finalizePaidOrder({
            orderId,
            provider: 'stripe',
            providerOrderId: session.id,
            providerTransactionId: typeof session.payment_intent === 'string' ? session.payment_intent : session.id,
            idempotencyKey: `stripe-event:${event.id}`,
            eventType: event.type,
            amount: session.amount_total / 100,
            currency,
            rawPayload: { eventId: event.id, sessionId: session.id, paymentStatus: session.payment_status },
          });
          if ((result.errorReason || result.insufficientStock || !result.order) && !result.reconciliationRecorded) {
            console.error('Stripe paid checkout could not be reconciled; manual review required:', {
              orderId,
              sessionId: session.id,
              status: result.status,
              reason: result.errorReason || result.insufficientStock || 'Order not found',
            });
            res.status(500).json({ received: false, manualReview: true, status: result.status });
            return;
          }
          res.json({ received: true, status: result.status });
          return;
        }
      }
      res.json({ received: true, ignored: true });
    } catch (err) {
      console.error('Stripe webhook error:', err);
      res.status(500).json({ error: 'Webhook processing failed.' });
    }
  });

  app.post('/api/webhooks/payoneer', async (req, res) => {
    const signature = (req.headers['x-payoneer-signature'] || req.headers['x-optile-signature']) as string | undefined;
    if (!req.rawBody || !verifyPayoneerWebhookSignature(req.rawBody, signature)) {
      res.status(400).json({ error: 'Invalid Payoneer webhook signature.' });
      return;
    }
    try {
      const payload = req.body as {
        transactionId?: string;
        longId?: string;
        statusCode?: string;
        amount?: number;
        currency?: string;
      };
      const orderId = String(payload.transactionId ?? '').trim();
      const longId = String(payload.longId ?? '').trim();
      const statusCode = String(payload.statusCode ?? '').toLowerCase();
      const currency = String(payload.currency ?? '').toUpperCase();
      const amount = Number(payload.amount ?? 0);

      if (orderId && longId && statusCode === 'charged' && currency === 'USD' && Number.isFinite(amount) && amount > 0) {
        const result = await finalizePaidOrder({
          orderId,
          provider: 'payoneer',
          providerOrderId: longId,
          providerTransactionId: longId,
          idempotencyKey: `payoneer:${longId}`,
          eventType: 'CHARGE_COMPLETED',
          amount,
          currency,
          rawPayload: payload as Record<string, unknown>,
        });
        if ((result.errorReason || result.insufficientStock || !result.order) && !result.reconciliationRecorded) {
          console.error('Payoneer charged transaction could not be reconciled; manual review required:', {
            orderId,
            providerReference: longId,
            status: result.status,
            reason: result.errorReason || result.insufficientStock || 'Order not found',
          });
          res.status(500).json({ received: false, manualReview: true, status: result.status });
          return;
        }
        res.json({ received: true, status: result.status });
        return;
      }
      res.json({ received: true, ignored: true });
    } catch (err) {
      console.error('Payoneer webhook error:', err);
      res.status(500).json({ error: 'Webhook processing failed.' });
    }
  });

  // Public Order Status Lookup — require both the unpredictable order number and matching customer email.
  const orderLookupSchema = z.object({
    orderNumber: z.string().trim().min(1).max(80),
    email: z.string().trim().email().max(180),
  });

  // POST keeps the customer's email out of URL history, referrer headers, and routine URL logs.
  app.post('/api/orders/lookup', orderLookupLimiter, async (req, res) => {
    const parsed = orderLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A valid order number and customer email are required.' });
      return;
    }

    const orderNumber = parsed.data.orderNumber.toUpperCase();
    const email = parsed.data.email.toLowerCase();
    try {
      const found = await findOrderWithItemsByNumber(orderNumber);
      if (!found || found.order.customer_email.trim().toLowerCase() !== email) {
        res.status(404).json({ error: 'Order not found. Check the order number and email address.' });
        return;
      }
      res.json({ tracking: buildOrderTrackingDetails(found.order, found.items, found.supportEmail, false) });
    } catch (err) {
      console.error('Order lookup error:', err);
      res.status(500).json({ error: 'Unable to look up this order right now.' });
    }
  });

  // ---------------- Customer Supabase Auth & Own Orders ----------------

  app.post('/api/auth/customer/signup', authLimiter, async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase database is not configured.' });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(180),
      password: z.string().min(8, 'Password must be at least 8 characters.').max(120),
      fullName: z.string().trim().min(2).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup fields.' });
      return;
    }
    const authClient = createSupabaseAuthClient();
    if (!authClient) {
      res.status(503).json({ error: 'Supabase Auth requires SUPABASE_ANON_KEY to be configured on the server.' });
      return;
    }
    const { data, error } = await authClient.auth.signUp({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
      options: { data: { full_name: parsed.data.fullName } },
    });
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(201).json({
      user: data.user ? { id: data.user.id, email: data.user.email } : null,
      token: data.session?.access_token ?? null,
      confirmationRequired: !data.session,
    });
  });

  app.post('/api/auth/customer/login', authLimiter, async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase database is not configured.' });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(180),
      password: z.string().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid credentials.' });
      return;
    }
    const authClient = createSupabaseAuthClient();
    if (!authClient) {
      res.status(503).json({ error: 'Supabase Auth requires SUPABASE_ANON_KEY to be configured on the server.' });
      return;
    }
    const { data, error } = await authClient.auth.signInWithPassword({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
    });
    if (error || !data.session || !data.user?.id || !data.user.email) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    res.json({
      token: data.session.access_token,
      user: { id: data.user.id, email: data.user.email },
    });
  });

  app.get('/api/customer/orders', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
    if (error || !data.user?.id) {
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }
    try {
      const orders = await getOrdersForCustomer(data.user.id);
      const summaries = orders.map((order) => ({
        id: order.id,
        orderNumber: order.order_number,
        orderStatus: order.order_status,
        paymentStatus: order.payment_status,
        paymentMethod: order.payment_method,
        totalAmount: order.total_amount,
        currency: 'USD' as const,
        itemCount: order.items.reduce((total, item) => total + Number(item.quantity), 0),
        trackingNumber: order.tracking_number,
        destinationCity: order.shipping_city,
        destinationState: order.shipping_state,
        createdAt: order.created_at,
        updatedAt: order.updated_at,
        previewImage: order.items[0]?.product_image || null,
        previewTitle: order.items[0]?.product_title || 'Zebra Creation order',
      }));
      res.json({ orders: summaries });
    } catch (err) {
      console.error('Customer orders lookup error:', err);
      res.status(500).json({ error: 'Unable to load your orders.' });
    }
  });

  app.get('/api/customer/orders/:orderNumber/tracking', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
    if (error || !data.user?.id) {
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }
    try {
      const found = await findOrderWithItemsByNumber(req.params.orderNumber);
      if (!found || found.order.user_id !== data.user.id) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      res.json({ tracking: buildOrderTrackingDetails(found.order, found.items, found.supportEmail, true) });
    } catch (err) {
      console.error('Customer order tracking error:', err);
      res.status(500).json({ error: 'Unable to load order tracking.' });
    }
  });

  // ---------------- Admin Authentication ----------------

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const state = await readStore();
      const envConfigured = Boolean(process.env.ADMIN_PASSWORD?.trim());
      const hasClaimedAdmin = state.admins.some((a) => a.is_active && Boolean(a.password_hash));
      res.json({
        needsSetup: !envConfigured && !hasClaimedAdmin && !isSupabaseConfigured(),
        supabaseConfigured: isSupabaseConfigured(),
        supabaseAuthConfigured: Boolean(createSupabaseAuthClient()),
        storageMode: getStorageMode(),
        envAdminConfigured: envConfigured,
      });
    } catch (err) {
      console.error('Auth status read error:', err);
      res.status(500).json({ error: 'Unable to verify store status.' });
    }
  });

  app.post('/api/auth/setup-admin', authLimiter, async (req, res) => {
    if (isSupabaseConfigured()) {
      res.status(403).json({ error: 'Admin accounts are managed through Supabase Auth and the admins allowlist.' });
      return;
    }
    const state = await readStore();
    if (process.env.ADMIN_PASSWORD?.trim()) {
      res.status(403).json({ error: 'Admin credentials are managed via environment variables.' });
      return;
    }
    if (state.admins.some((a) => a.is_active && Boolean(a.password_hash))) {
      res.status(403).json({ error: 'Admin account is already initialized. Please sign in.' });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(180),
      fullName: z.string().trim().min(2).max(120),
      password: z.string().min(8, 'Password must be at least 8 characters.').max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup fields.' });
      return;
    }
    const admin = {
      id: `adm-${Date.now()}`,
      email: parsed.data.email.toLowerCase(),
      full_name: parsed.data.fullName,
      password_hash: hashPassword(parsed.data.password),
      is_active: true,
      created_at: new Date().toISOString(),
    };
    await saveAdminRecord(admin);
    const token = signSessionToken({
      sub: admin.id,
      email: admin.email,
      name: admin.full_name,
      role: 'admin',
    });
    res.status(201).json({ token, admin: { email: admin.email, name: admin.full_name } });
  });

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().max(180),
      password: z.string().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid admin email and password.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    // In Supabase mode, only verified Supabase Auth users linked by auth.users.id may administer the store.
    if (isSupabaseConfigured()) {
      const authClient = createSupabaseAuthClient();
      const adminClient = getSupabaseAdmin();
      if (!authClient || !adminClient) {
        res.status(503).json({ error: 'Supabase Auth requires SUPABASE_ANON_KEY to be configured on the server.' });
        return;
      }
      const { data, error } = await authClient.auth.signInWithPassword({ email, password });
      if (error || !data.session || !data.user?.id || !data.user.email_confirmed_at) {
        res.status(401).json({ error: 'Invalid email/password or unverified administrator email.' });
        return;
      }
      const { data: adminRow, error: adminErr } = await adminClient
        .from('admins')
        .select('id, email, full_name, is_active')
        .eq('user_id', data.user.id)
        .eq('is_active', true)
        .maybeSingle();
      if (adminErr) {
        console.error('Admin allowlist check error:', adminErr.message);
        res.status(500).json({ error: 'Unable to verify administrator access.' });
        return;
      }
      if (!adminRow || adminRow.email?.toLowerCase() !== data.user.email?.toLowerCase()) {
        res.status(403).json({ error: 'This account does not have administrator access.' });
        return;
      }
      res.json({ token: data.session.access_token, admin: { email: adminRow.email, name: adminRow.full_name } });
      return;
    }

    // Local-only fallback is deliberately unavailable when Supabase is configured.
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    const envEmail = (process.env.ADMIN_EMAIL?.trim() || 'admin@zebracreation.us').toLowerCase();
    if (envPass) {
      if (safeCompareStrings(email, envEmail) && safeCompareStrings(password, envPass)) {
        const token = signSessionToken({ sub: 'env-admin', email: envEmail, name: 'Store Administrator', role: 'admin' });
        res.json({ token, admin: { email: envEmail, name: 'Store Administrator' } });
        return;
      }
      res.status(401).json({ error: 'Invalid admin credentials.' });
      return;
    }

    const state = await readStore();
    const matched = state.admins.find((a) => a.is_active && a.email.toLowerCase() === email);
    if (!matched || !matched.password_hash || !verifyPassword(password, matched.password_hash)) {
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }
    const token = signSessionToken({ sub: matched.id, email: matched.email, name: matched.full_name, role: 'admin' });
    res.json({ token, admin: { email: matched.email, name: matched.full_name } });
  });

  app.get('/api/auth/me', requireAdmin, (req, res) => {
    res.json({ admin: { email: req.admin!.email, name: req.admin!.name } });
  });

  // ---------------- Admin Dashboard & CRUD API (Protected) ----------------

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    const state = await readStore();
    const threshold = state.store_settings.low_stock_threshold ?? 5;
    const paidOrders = state.orders.filter((o) => o.payment_status === 'paid' || o.order_status === 'Delivered' || o.order_status === 'Shipped' || o.order_status === 'Processing');
    const totalRevenue = paidOrders.reduce((sum, o) => sum + Number(o.total_amount), 0);

    const lowStockVariants = state.product_variants
      .map((v) => {
        const inv = state.inventory.find((i) => i.variant_id === v.id);
        const prod = state.products.find((p) => p.id === v.product_id);
        const stock = inv?.quantity_available ?? 0;
        const th = inv?.low_stock_threshold ?? threshold;
        if (!prod || stock > th) return null;
        return {
          productId: prod.id,
          productTitle: prod.title,
          productHandle: prod.slug,
          variantId: v.id,
          sku: v.sku,
          size: v.size,
          color: v.color,
          stock,
          lowStockThreshold: th,
        };
      })
      .filter(Boolean);

    const recentOrders = state.orders.slice(0, 8).map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      customerName: o.customer_name,
      customerEmail: o.customer_email,
      customerPhone: o.customer_phone,
      shippingAddress: o.shipping_address,
      shippingCity: o.shipping_city,
      shippingState: o.shipping_state,
      shippingZip: o.shipping_zip,
      shippingCountry: o.shipping_country,
      subtotal: o.subtotal,
      discountTotal: o.discount_total,
      shippingAmount: o.shipping_amount,
      taxAmount: o.tax_amount,
      totalAmount: o.total_amount,
      currency: o.currency,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      orderStatus: o.order_status,
      paymentReferenceId: o.payment_reference_id,
      trackingNumber: o.tracking_number,
      notes: o.notes,
      items: state.order_items
        .filter((i) => i.order_id === o.id)
        .map((i) => ({
          id: i.id,
          orderId: i.order_id,
          productId: i.product_id,
          variantId: i.variant_id,
          productTitle: i.product_title,
          productImage: i.product_image,
          sku: i.sku,
          size: i.size,
          color: i.color,
          quantity: i.quantity,
          unitPrice: i.unit_price,
          discountAmount: i.discount_amount,
          lineTotal: i.line_total,
        })),
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    }));

    res.json({
      totalProducts: state.products.length,
      publishedProducts: state.products.filter((p) => p.status === 'published').length,
      totalCategories: state.categories.length,
      totalOrders: state.orders.length,
      paidOrders: paidOrders.length,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      lowStockCount: lowStockVariants.length,
      activeDiscounts: state.discount_rules.filter((d) => isDiscountRuleActive(d)).length,
      recentOrders,
      lowStockVariants,
      storageMode: getStorageMode(),
      paymentModes: {
        paypalConfigured: isPayPalConfigured(),
        paypalMode: getPayPalMode(),
        stripeConfigured: isStripeConfigured(),
        payoneerConfigured: isPayoneerConfigured(),
      },
    });
  });

  // Durable provider-confirmed payment exceptions requiring an administrator decision.
  app.get('/api/admin/payment-reconciliations', requireAdmin, async (_req, res) => {
    if (!isSupabaseConfigured()) {
      res.json({ cases: [] });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb
        .from('payment_reconciliation_cases')
        .select('id, order_id, provider, provider_order_id, provider_transaction_id, event_type, amount, currency, reason, status, resolution_notes, created_at, updated_at, resolved_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      const state = await readStore();
      const cases = (data ?? []).map((item) => {
        const row = item as Record<string, unknown>;
        const order = state.orders.find((candidate) => candidate.id === row.order_id);
        return {
          id: row.id,
          orderId: row.order_id,
          orderNumber: order?.order_number ?? String(row.order_id),
          provider: row.provider,
          providerOrderId: row.provider_order_id,
          providerTransactionId: row.provider_transaction_id,
          eventType: row.event_type,
          amount: Number(row.amount),
          currency: row.currency,
          reason: row.reason,
          status: row.status,
          resolutionNotes: row.resolution_notes,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          resolvedAt: row.resolved_at,
        };
      });
      res.json({ cases });
    } catch (err) {
      console.error('Payment reconciliation queue read failed:', err);
      res.status(500).json({ error: 'Unable to load payment reconciliation cases.' });
    }
  });

  app.patch('/api/admin/payment-reconciliations/:id', requireAdmin, async (req, res) => {
    const parsed = z.object({
      status: z.enum(['resolved_fulfilled', 'refund_required', 'refunded', 'dismissed']),
      resolutionNotes: z.string().trim().min(3).max(2000),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Choose a valid resolution and provide at least 3 characters of notes.' });
      return;
    }
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Payment reconciliation requires Supabase.' });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb.rpc('resolve_payment_reconciliation_case', {
        p_case_id: req.params.id,
        p_status: parsed.data.status,
        p_resolution_notes: parsed.data.resolutionNotes,
        p_resolved_by: req.admin?.sub ?? null,
      });
      if (error) throw error;
      const result = (data ?? {}) as { status?: string; case?: { status?: string } };
      if (result.status !== 'resolved') {
        res.status(409).json({ error: 'Case not found or already resolved. Refresh the queue.' });
        return;
      }
      res.json({ ok: true, status: result.case?.status ?? parsed.data.status });
    } catch (err) {
      console.error('Payment reconciliation case update failed:', err);
      res.status(500).json({ error: 'Unable to save payment reconciliation resolution.' });
    }
  });

  // Admin-only product image upload. The public bucket serves files; all writes remain server-authorized.
  app.post('/api/admin/product-media', requireAdmin, async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Product media uploads require Supabase Storage.' });
      return;
    }
    const parsed = z.object({
      fileName: z.string().trim().min(1).max(120),
      contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
      data: z.string().min(16).max(1_900_000),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Choose a JPEG, PNG, or WebP image under 1.4 MB.' });
      return;
    }
    try {
      const bytes = Buffer.from(parsed.data.data, 'base64');
      if (bytes.length === 0 || bytes.length > 1_400_000) {
        res.status(413).json({ error: 'Product images must be smaller than 1.4 MB.' });
        return;
      }
      const isJpeg = parsed.data.contentType === 'image/jpeg' &&
        bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      const isPng = parsed.data.contentType === 'image/png' &&
        bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const isWebp = parsed.data.contentType === 'image/webp' &&
        bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
      if (!isJpeg && !isPng && !isWebp) {
        res.status(400).json({ error: 'The uploaded file content does not match its image type.' });
        return;
      }
      const extension = parsed.data.contentType === 'image/jpeg' ? 'jpg'
        : parsed.data.contentType === 'image/png' ? 'png' : 'webp';
      const objectPath = `uploads/${new Date().getUTCFullYear()}/${randomBytes(16).toString('hex')}.${extension}`;
      const sb = getSupabaseAdmin()!;
      const { error } = await sb.storage.from('product-media').upload(objectPath, bytes, {
        contentType: parsed.data.contentType,
        cacheControl: '31536000',
        upsert: false,
      });
      if (error) throw error;
      const { data } = sb.storage.from('product-media').getPublicUrl(objectPath);
      res.status(201).json({ url: data.publicUrl, path: objectPath });
    } catch (err) {
      console.error('Product media upload failed:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Unable to upload product image.' });
    }
  });

  // Admin Products CRUD
  app.get('/api/admin/products', requireAdmin, async (_req, res) => {
    const state = await readStore();
    const products = state.products.map((p) =>
      hydrateProduct(
        p,
        state.product_images,
        state.product_variants,
        state.inventory,
        state.discount_rules,
        state.categories,
      ),
    );
    res.json({ products });
  });

  const productSchema = z.object({
    id: z.string().optional(),
    title: z.string().trim().min(2).max(180),
    slug: z.string().trim().min(2).max(180).optional(),
    sku: z.string().trim().min(2).max(80),
    categoryId: z.string().trim().min(1),
    collections: z.array(z.string()).optional(),
    subject: z.string().trim().min(1).max(80).default('Teacher Edit'),
    shortDescription: z.string().trim().max(400).default(''),
    description: z.string().trim().min(5).max(5000),
    regularPrice: z.number().min(0.01).max(100000),
    salePrice: z.number().min(0).max(100000).nullable().optional(),
    badge: z.string().trim().max(40).nullable().optional(),
    fabric: z.string().trim().max(400).default(''),
    fitNotes: z.string().trim().max(400).default(''),
    colors: z.array(z.string().trim().min(1).max(60)).min(1),
    sizes: z.array(z.string().trim().min(1).max(20)).min(1),
    status: z.enum(['draft', 'published']).default('draft'),
    seoTitle: z.string().trim().max(180).default(''),
    metaDescription: z.string().trim().max(320).default(''),
    imageAlt: z.string().trim().max(240).default(''),
    images: z
      .array(
        z.object({
          url: z.string().trim().min(1),
          altText: z.string().trim().max(240).optional().default(''),
          isPrimary: z.boolean().optional().default(false),
        }),
      )
      .min(1),
    variants: z
      .array(
        z.object({
          id: z.string().optional(),
          sku: z.string().trim().min(2).max(80),
          size: z.string().trim().min(1).max(20),
          color: z.string().trim().min(1).max(60),
          regularPrice: z.number().min(0.01).max(100000),
          salePrice: z.number().min(0).max(100000).nullable().optional(),
          stock: z.number().int().min(0).max(100000),
          lowStockThreshold: z.number().int().min(0).max(10000).optional().default(5),
          isActive: z.boolean().optional().default(true),
        }),
      )
      .min(1),
  });

  app.post('/api/admin/products', requireAdmin, async (req, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product payload.' });
      return;
    }
    const data = parsed.data;
    for (const img of data.images) {
      if (!isSafeUrl(img.url)) {
        res.status(400).json({ error: 'All product image URLs must use http(s) or relative /media/ paths.' });
        return;
      }
    }
    if (data.salePrice !== null && data.salePrice !== undefined && data.salePrice > data.regularPrice) {
      res.status(400).json({ error: 'Sale price cannot exceed regular price.' });
      return;
    }
    for (const v of data.variants) {
      if (v.salePrice !== null && v.salePrice !== undefined && v.salePrice > v.regularPrice) {
        res.status(400).json({ error: `Variant ${v.sku} sale price cannot exceed regular price.` });
        return;
      }
    }
    const now = new Date().toISOString();
    let state;
    try {
      state = await readStore();
    } catch (err) {
      console.error('Product save read error:', err);
      res.status(500).json({ error: 'Database unavailable.' });
      return;
    }
    const id = data.id?.trim() || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const slug = sanitizeSlug(data.slug || data.title);
    const cat = state.categories.find((c) => c.id === data.categoryId);
    if (!cat) {
      res.status(400).json({ error: 'Selected category does not exist.' });
      return;
    }
    const existingCollections = new Set(data.collections ?? ['all']);
    existingCollections.add('all');
    existingCollections.add(cat.slug);

    // Ensure unique slug & SKU
    const dupSlug = state.products.find((p) => p.slug === slug && p.id !== id);
    if (dupSlug) {
      res.status(409).json({ error: `URL slug "${slug}" is already used by another product.` });
      return;
    }
    const dupSku = state.products.find((p) => p.sku.toLowerCase() === data.sku.toLowerCase() && p.id !== id);
    if (dupSku) {
      res.status(409).json({ error: `SKU "${data.sku}" is already used by another product.` });
      return;
    }

    const dbProduct = {
      id,
      slug,
      title: data.title,
      sku: data.sku.toUpperCase(),
      category_id: data.categoryId,
      collections: Array.from(existingCollections),
      subject: data.subject,
      short_description: data.shortDescription,
      description: data.description,
      regular_price: data.regularPrice,
      sale_price: data.salePrice ?? null,
      badge: data.badge || null,
      fabric: data.fabric,
      fit_notes: data.fitNotes,
      colors: data.colors,
      sizes: data.sizes,
      status: data.status,
      seo_title: data.seoTitle || `${data.title} | Zebra Creation USA`,
      meta_description: data.metaDescription || data.shortDescription || data.description.slice(0, 155),
      image_alt: data.imageAlt || data.title,
      created_at: state.products.find((p) => p.id === id)?.created_at ?? now,
      updated_at: now,
    };

    const images: DbProductImage[] = data.images.map((img, i) => ({
      id: `img-${id}-${i}`,
      product_id: id,
      url: img.url,
      alt_text: img.altText || data.imageAlt || data.title,
      is_primary: i === 0 ? true : img.isPrimary,
      sort_order: i,
    }));

    const variants: DbProductVariant[] = [];
    const inventory: DbInventory[] = [];
    const seenVariantSkus = new Set<string>();

    for (const v of data.variants) {
      const upperSku = v.sku.toUpperCase();
      if (seenVariantSkus.has(upperSku)) {
        res.status(400).json({ error: `Duplicate variant SKU: ${upperSku}` });
        return;
      }
      seenVariantSkus.add(upperSku);
      const vid =
        v.id?.trim() ||
        `${id}-${sanitizeSlug(v.color).slice(0, 6) || 'std'}-${sanitizeSlug(v.size) || 'm'}`;
      variants.push({
        id: vid,
        product_id: id,
        sku: upperSku,
        size: v.size,
        color: v.color,
        regular_price: v.regularPrice,
        sale_price: v.salePrice ?? null,
        is_active: v.isActive ?? true,
      });
      inventory.push({
        id: `inv-${vid}`,
        variant_id: vid,
        quantity_available: v.stock,
        quantity_reserved: 0,
        low_stock_threshold: v.lowStockThreshold ?? 5,
        updated_at: now,
      });
    }

    try {
      await upsertProductBundle({ product: dbProduct, images, variants, inventory });
      res.status(data.id ? 200 : 201).json({ id, slug, status: dbProduct.status });
    } catch (err) {
      console.error('Save product error:', err);
      res.status(500).json({ error: 'Unable to save product.' });
    }
  });

  app.patch('/api/admin/products/:id/status', requireAdmin, async (req, res) => {
    const schema = z.object({ status: z.enum(['draft', 'published']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const updated = await updateProductStatus(String(req.params.id), parsed.data.status);
    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ ok: true, status: updated.status });
  });

  app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
    await deleteProductById(String(req.params.id));
    res.json({ ok: true });
  });

  // Admin Categories CRUD
  app.get('/api/admin/categories', requireAdmin, async (_req, res) => {
    const state = await readStore();
    const categories = state.categories
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => hydrateCategory(c, state.products));
    res.json({ categories });
  });

  const categorySchema = z.object({
    id: z.string().optional(),
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().min(2).max(120).optional(),
    eyebrow: z.string().trim().max(80).default('Collection'),
    description: z.string().trim().max(1000).default(''),
    imageUrl: z.string().trim().nullable().optional(),
    imageAlt: z.string().trim().max(200).default(''),
    seoTitle: z.string().trim().max(180).default(''),
    metaDescription: z.string().trim().max(320).default(''),
    status: z.enum(['draft', 'published']).default('published'),
    sortOrder: z.number().int().min(0).max(999).default(10),
  });

  app.post('/api/admin/categories', requireAdmin, async (req, res) => {
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category payload.' });
      return;
    }
    const d = parsed.data;
    if (d.imageUrl && !isSafeUrl(d.imageUrl)) {
      res.status(400).json({ error: 'Category image URL must be http(s) or relative path.' });
      return;
    }
    const now = new Date().toISOString();
    const state = await readStore();
    const id = d.id?.trim() || `cat-${Date.now()}`;
    const slug = sanitizeSlug(d.slug || d.name);
    const saved = await upsertCategory({
      id,
      slug,
      name: d.name,
      eyebrow: d.eyebrow,
      description: d.description,
      image_url: d.imageUrl || null,
      image_alt: d.imageAlt || d.name,
      seo_title: d.seoTitle || `${d.name} | Zebra Creation USA`,
      meta_description: d.metaDescription || d.description.slice(0, 155),
      status: d.status,
      sort_order: d.sortOrder,
      created_at: state.categories.find((c) => c.id === id)?.created_at ?? now,
      updated_at: now,
    });
    res.status(d.id ? 200 : 201).json({ category: saved });
  });

  app.delete('/api/admin/categories/:id', requireAdmin, async (req, res) => {
    await deleteCategoryById(String(req.params.id));
    res.json({ ok: true });
  });

  // Admin Inventory Manual Update — physical on-hand stock cannot undercut active holds.
  app.patch('/api/admin/inventory/:variantId', requireAdmin, async (req, res) => {
    const schema = z.object({
      quantity: z.number().int().min(0).max(100000),
      lowStockThreshold: z.number().int().min(0).max(10000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inventory quantity.' });
      return;
    }
    try {
      const updated = await setVariantInventory(
        String(req.params.variantId),
        parsed.data.quantity,
        parsed.data.lowStockThreshold,
      );
      if (!updated) {
        res.status(404).json({ error: 'Variant inventory record not found.' });
        return;
      }
      res.json({
        ok: true,
        quantity: Math.max(0, updated.quantity_available - updated.quantity_reserved),
        reserved: updated.quantity_reserved,
        onHand: updated.quantity_available,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update inventory.';
      const status = /reserved|hold|active checkout/i.test(message) ? 409 : 500;
      res.status(status).json({ error: message });
    }
  });

  // Admin Discounts CRUD
  app.get('/api/admin/discounts', requireAdmin, async (_req, res) => {
    const state = await readStore();
    res.json({
      discounts: state.discount_rules.map((d) => ({
        id: d.id,
        name: d.name,
        scope: d.scope,
        targetId: d.target_id,
        discountType: d.discount_type,
        value: d.value,
        startsAt: d.starts_at,
        expiresAt: d.expires_at,
        isEnabled: d.is_enabled,
        combinable: d.combinable,
        createdAt: d.created_at,
      })),
    });
  });

  const discountSchema = z.object({
    id: z.string().optional(),
    name: z.string().trim().min(2).max(120),
    scope: z.enum(['product', 'category']),
    targetId: z.string().trim().min(1),
    discountType: z.enum(['percentage', 'fixed']),
    value: z.number().min(0.01).max(10000),
    startsAt: z.string().nullable().optional(),
    expiresAt: z.string().nullable().optional(),
    isEnabled: z.boolean().default(true),
    combinable: z.boolean().default(false),
  });

  app.post('/api/admin/discounts', requireAdmin, async (req, res) => {
    const parsed = discountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid discount rule.' });
      return;
    }
    const d = parsed.data;
    if (d.discountType === 'percentage' && d.value > 95) {
      res.status(400).json({ error: 'Percentage discounts cannot exceed 95%.' });
      return;
    }
    const now = new Date().toISOString();
    const state = await readStore();
    const id = d.id?.trim() || `disc-${Date.now()}`;
    const saved = await upsertDiscountRule({
      id,
      name: d.name,
      scope: d.scope,
      target_id: d.targetId,
      discount_type: d.discountType,
      value: d.value,
      starts_at: d.startsAt || null,
      expires_at: d.expiresAt || null,
      is_enabled: d.isEnabled,
      combinable: d.combinable,
      created_at: state.discount_rules.find((x) => x.id === id)?.created_at ?? now,
      updated_at: now,
    });
    res.status(d.id ? 200 : 201).json({ discount: saved });
  });

  app.delete('/api/admin/discounts/:id', requireAdmin, async (req, res) => {
    await deleteDiscountRuleById(String(req.params.id));
    res.json({ ok: true });
  });

  // Admin Orders Management
  app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
    const state = await readStore();
    const orders = state.orders.map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      customerName: o.customer_name,
      customerEmail: o.customer_email,
      customerPhone: o.customer_phone,
      shippingAddress: o.shipping_address,
      shippingCity: o.shipping_city,
      shippingState: o.shipping_state,
      shippingZip: o.shipping_zip,
      shippingCountry: o.shipping_country,
      subtotal: o.subtotal,
      discountTotal: o.discount_total,
      shippingAmount: o.shipping_amount,
      taxAmount: o.tax_amount,
      totalAmount: o.total_amount,
      currency: o.currency,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      orderStatus: o.order_status,
      paymentReferenceId: o.payment_reference_id,
      trackingNumber: o.tracking_number,
      notes: o.notes,
      items: state.order_items
        .filter((i) => i.order_id === o.id)
        .map((i) => ({
          id: i.id,
          orderId: i.order_id,
          productId: i.product_id,
          variantId: i.variant_id,
          productTitle: i.product_title,
          productImage: i.product_image,
          sku: i.sku,
          size: i.size,
          color: i.color,
          quantity: i.quantity,
          unitPrice: i.unit_price,
          discountAmount: i.discount_amount,
          lineTotal: i.line_total,
        })),
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    }));
    res.json({ orders });
  });

  app.patch('/api/admin/orders/:id', requireAdmin, async (req, res) => {
    const schema = z.object({
      orderStatus: z
        .enum(['Pending', 'Paid', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Refunded'])
        .optional(),
      trackingNumber: z.string().trim().max(120).nullable().optional(),
      notes: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid order update.' });
      return;
    }
    const patch: Partial<Pick<DbOrder, 'order_status' | 'tracking_number' | 'notes'>> = {};
    if (parsed.data.orderStatus) patch.order_status = parsed.data.orderStatus;
    if (parsed.data.trackingNumber !== undefined) patch.tracking_number = parsed.data.trackingNumber;
    if (parsed.data.notes !== undefined) patch.notes = parsed.data.notes;
    const updated = await updateOrderRecord(String(req.params.id), patch);
    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ ok: true, orderStatus: updated.order_status });
  });

  // Admin Store Settings
  app.get('/api/admin/settings', requireAdmin, async (_req, res) => {
    const state = await readStore();
    const s = state.store_settings;
    res.json({
      settings: {
        id: s.id,
        storeName: s.store_name,
        currency: 'USD',
        countryOnly: 'US',
        flatShippingRate: s.flat_shipping_rate,
        freeShippingThreshold: s.free_shipping_threshold,
        defaultTaxRate: s.default_tax_rate,
        stateTaxRates: s.state_tax_rates,
        lowStockThreshold: s.low_stock_threshold,
        enforceUsGeoRestriction: s.enforce_us_geo_restriction,
        supportEmail: s.support_email,
      },
    });
  });

  app.put('/api/admin/settings', requireAdmin, async (req, res) => {
    const schema = z.object({
      storeName: z.string().trim().min(2).max(120),
      flatShippingRate: z.number().min(0).max(500),
      freeShippingThreshold: z.number().min(0).max(5000),
      defaultTaxRate: z.number().min(0).max(0.25),
      lowStockThreshold: z.number().int().min(0).max(500),
      enforceUsGeoRestriction: z.boolean(),
      supportEmail: z.string().trim().email().max(180),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid store settings.' });
      return;
    }
    const current = (await readStore()).store_settings;
    const saved = await saveSettings({
      ...current,
      store_name: parsed.data.storeName,
      flat_shipping_rate: parsed.data.flatShippingRate,
      free_shipping_threshold: parsed.data.freeShippingThreshold,
      default_tax_rate: parsed.data.defaultTaxRate,
      low_stock_threshold: parsed.data.lowStockThreshold,
      enforce_us_geo_restriction: parsed.data.enforceUsGeoRestriction,
      support_email: parsed.data.supportEmail,
      updated_at: new Date().toISOString(),
    });
    res.json({ ok: true, settings: saved });
  });

  // ---------------- Frontend Serving + SSR SEO Injection ----------------

  if (!IS_PROD) {
    // Vite is a development dependency; load it only in the development server path.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = await fs.readFile(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const state = await readStore();
        const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
        const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
        const html = injectSeoIntoHtml(transformed, req.path, state, host, proto);
        res.status(200).type('html').send(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));

    app.use(async (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      try {
        const rawTemplate = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
        const state = await readStore();
        const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
        const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
        const html = injectSeoIntoHtml(rawTemplate, req.path, state, host, proto);
        res.status(200).type('html').send(html);
      } catch {
        res.status(500).send('Application unavailable.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zebra Creation US Storefront server running on http://0.0.0.0:${PORT} (storage: ${getStorageMode()})`);
  });

  if (isSupabaseConfigured()) {
    const cleanupExpiredReservations = () => {
      void expireOrderInventoryReservations().catch((err) => {
        console.error('Inventory reservation expiry job failed:', err instanceof Error ? err.message : err);
      });
    };
    cleanupExpiredReservations();
    const cleanupTimer = setInterval(cleanupExpiredReservations, 5 * 60_000);
    cleanupTimer.unref();
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
