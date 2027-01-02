import dotenv from 'dotenv';
dotenv.config();

import { randomBytes } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  createOrderRecord,
  createProductReview,
  createSupabaseAuthClient,
  deleteCategoryById,
  deleteContactMessageById,
  deleteCustomerAddress,
  deleteDiscountRuleById,
  deleteNewsletterSubscriberById,
  deleteProductById,
  deleteProductReviewById,
  deletePromoCodeById,
  finalizePaidOrder,
  findOrderById,
  findOrderByProviderTrackerId,
  findOrderWithItemsByNumber,
  findOrderWithItemsByTrackingOrNumber,
  findPublishedProductById,
  getAllProductReviews,
  getCustomerAddresses,
  getOrdersForCustomer,
  getProductReviews,
  getPromoCodes,
  getStorageMode,
  getSupabaseAdmin,
  hasActiveAdminWithPassword,
  hasVerifiedPurchaseForProduct,
  incrementPromoCodeUse,
  isSupabaseAuthConfigured,
  isSupabaseConfigured,
  readStore,
  saveAdminRecord,
  saveContactMessage,
  saveCustomerAddress,
  saveHomeContent,
  saveNewsletterSubscriber,
  saveSettings,
  setDefaultCustomerAddress,
  setVariantInventory,
  updateBtsMatrixItem,
  updateCustomerProfileName,
  updateOrderRecord,
  updateProductStatus,
  uploadMediaAsset,
  upsertCategory,
  upsertDiscountRule,
  upsertProductBundle,
  upsertPromoCode,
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
  verifyStripeCheckoutSession,
  verifyStripeWebhookEvent,
} from './server/payments.ts';
import {
  AUTHORIZED_ADMIN_EMAIL,
  detectVisitorCountry,
  evaluateSupabaseAdminAccess,
  hashPassword,
  isAuthorizedAdminEmail,
  isSafeUrl,
  isSearchCrawler,
  safeCompareStrings,
  sanitizeOriginParts,
  sanitizeSlug,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
} from './server/security.ts';
import {
  buildRobotsTxt,
  buildSitemapXml,
  evaluateProductCrawlReadiness,
  getValidatedIndexNowKey,
  preflightProductSeo,
  renderSeoHtml,
  resolveBaseUrl,
  verifyAndTriggerProductIndexing,
} from './server/seo.ts';
import {
  computeRealProductSales,
  getCurrentSeasonSlug,
  isCustomerFacingProduct,
  isExplicitDemoProduct,
  LEGACY_COLLECTION_REDIRECTS,
} from './server/taxonomy.ts';
import { getSeedProductIds } from './server/seedData.ts';
import { US_STATE_CODES, US_ZIP_REGEX } from './src/lib/usStates.ts';
import {
  DEFAULT_SYNC_COOLDOWN_MS,
  SUPPORTED_CARRIERS,
  TRACKING_NO_SCANS_MESSAGE,
  TRACKING_PENDING_ASSIGNMENT_MESSAGE,
  TRACKING_UNAVAILABLE_MESSAGE,
  buildCarrierTrackingUrl,
  deriveStoredTrackingStatus,
  fetchOrRegisterEasyPostTracker,
  getCarrierLabel,
  getTrackingProviderConfig,
  getTrackingStatusLabel,
  isValidTrackingNumber,
  normalizeEasyPostTracker,
  normalizeTrackingNumberInput,
  resolveCarrierOption,
  shouldSyncTrackingNow,
  type CarrierTrackingSnapshot,
  type EasyPostTrackerResponse,
  type VerifiedTrackingEvent,
} from './shared/tracking.ts';
import { verifyHmacSha256Hex } from './functions/_lib/crypto.ts';
import type {
  DbCustomerAddress,
  DbInventory,
  DbOrder,
  DbOrderItem,
  DbProductImage,
  DbProductReview,
  DbProductVariant,
} from './server/types.ts';
import type {
  AdminCustomerRecord,
  AdminReviewRecord,
  ContactMessageRecord,
  CustomerOrderItemSummary,
  CustomerOrderSummary,
  NewsletterSubscriberRecord,
  OrderTrackingCarrier,
  OrderTrackingDetails,
  OrderTrackingStep,
  ProductReview,
  ProductReviewSummary,
  PromoCode,
  PublicOrderTracking,
  SavedAddress,
} from './src/types/store.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

declare global {
  namespace Express {
    interface Request {
      admin?: SessionPayload;
      rawBody?: Buffer;
    }
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  if (IS_PROD && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.trim().length < 16)) {
    console.warn('WARNING: SESSION_SECRET is unset or shorter than 16 chars; local admin sessions will reset on restart.');
  }

  // Serve product & editorial photography at clean, stable URLs used by SSR, sitemap & DB
  app.use('/media', express.static(path.resolve(process.cwd(), 'src/assets/images'), { maxAge: '7d' }));

  // Capture raw body for payment webhook HMAC verification
  app.use(
    express.json({
      limit: '8mb',
      verify: (req: express.Request, _res, buf) => {
        if (req.originalUrl.split('?')[0].toLowerCase().startsWith('/api/webhooks/')) {
          req.rawBody = Buffer.from(buf);
        }
      },
    }),
  );

  // Security headers (kept iframe-friendly for AI Studio preview)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const secureRequest = req.secure || forwardedProto === 'https';
    if (IS_PROD && !secureRequest) {
      const configuredUrl = process.env.APP_URL?.trim();
      const secureOrigin =
        configuredUrl && /^https:\/\//i.test(configuredUrl)
          ? configuredUrl.replace(/\/+$/, '')
          : sanitizeOriginParts('https', (req.headers['x-forwarded-host'] as string) || req.get('host'), PORT);
      res.redirect(308, new URL(req.originalUrl, secureOrigin).toString());
      return;
    }
    if (IS_PROD && secureRequest) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    }
    next();
  });

  // Never cache authentication, admin, or customer account responses in intermediaries/browsers
  app.use(['/api/auth', '/api/admin', '/api/customer'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  const newsletterLimiter = rateLimit({
    windowMs: 60 * 60_000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many newsletter requests. Please try again later.' },
  });
  const contactFormLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many contact requests. Please try again in 15 minutes.' },
  });

  // Rate limiters
  const apiLimiter = rateLimit({
    windowMs: 60_000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
  });
  // Keep login traffic isolated by purpose. The previous shared 25/15m bucket
  // caused customer retries, admin retries, callbacks and signup requests to
  // block one another on shared IPs (e.g. office/mobile carrier/NAT).
  const customerAuthLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many account requests from this network. Please pause briefly and try again.' },
  });
  const customerEmailSendLimiter = rateLimit({
    windowMs: 60 * 60_000,
    max: 8,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many verification or recovery emails requested from this network. Please try again later.' },
  });
  const customerVerifyLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many verification attempts. Please pause briefly and try again.' },
  });
  const adminLoginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many admin password attempts. Please wait 15 minutes before trying again.' },
  });
  const adminSetupLimiter = rateLimit({
    windowMs: 60 * 60_000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many admin setup attempts. Please try again later.' },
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
    max: 8,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many order lookup attempts. Please try again in 15 minutes.' },
  });

  // Separate generous limiter for real-time tracking-ID polling without weakening order-lookup protection.
  const trackingLookupLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many live tracking refresh requests. Please pause briefly and try again.' },
  });

  const reviewSubmitLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many review submissions. Please try again shortly.' },
  });

  const reviewPhotoUploadLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 24,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many review photo uploads. Please try again shortly.' },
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

    // 1. Check HMAC session token issued by our server (must still match authorized admin email)
    const session = verifySessionToken(token);
    if (session) {
      if (!isAuthorizedAdminEmail(session.email)) {
        res.status(403).json({
          error: 'Administrator access is restricted to the authorized store administrator account.',
        });
        return;
      }
      req.admin = session;
      next();
      return;
    }

    // 2. If Supabase Auth is configured, verify Supabase JWT, verified email, UID, and allowlist
    if (isSupabaseConfigured() || isSupabaseAuthConfigured()) {
      try {
        const sbVerifier = getSupabaseAdmin() ?? createSupabaseAuthClient();
        if (!sbVerifier) {
          res.status(503).json({ error: 'Administrator authentication is not configured.' });
          return;
        }
        const { data, error } = await sbVerifier.auth.getUser(token);
        if (!error && data.user?.id) {
          const email = data.user.email?.trim().toLowerCase() ?? '';
          const emailVerified = Boolean(data.user.email_confirmed_at);

          // Fail fast with 403 for any authenticated non-admin or unverified email
          const preCheck = evaluateSupabaseAdminAccess({
            userId: data.user.id,
            email,
            emailVerified,
            requireAllowlistRow: false,
          });
          if (!preCheck.allowed) {
            res.status(preCheck.status).json({ error: preCheck.reason });
            return;
          }

          if (isSupabaseConfigured()) {
            const sbAdmin = getSupabaseAdmin()!;
            const { data: adminByUid, error: uidErr } = await sbAdmin
              .from('admins')
              .select('id, user_id, email, full_name, is_active')
              .eq('user_id', data.user.id)
              .eq('is_active', true)
              .maybeSingle();
            if (uidErr) {
              console.error('Admin allowlist lookup error (user_id):', uidErr.message);
              res.status(500).json({ error: 'Unable to verify administrator access.' });
              return;
            }
            let adminRow = adminByUid;
            if (!adminRow) {
              const { data: adminByEmail, error: emailErr } = await sbAdmin
                .from('admins')
                .select('id, user_id, email, full_name, is_active')
                .eq('email', AUTHORIZED_ADMIN_EMAIL)
                .eq('is_active', true)
                .maybeSingle();
              if (emailErr) {
                console.error('Admin allowlist lookup error (email):', emailErr.message);
                res.status(500).json({ error: 'Unable to verify administrator access.' });
                return;
              }
              adminRow = adminByEmail;
            }
            const allowlistCheck = evaluateSupabaseAdminAccess({
              userId: data.user.id,
              email,
              emailVerified,
              adminRow: adminRow
                ? {
                    id: String(adminRow.id),
                    user_id: (adminRow.user_id as string | null) ?? null,
                    email: String(adminRow.email),
                    is_active: Boolean(adminRow.is_active),
                  }
                : null,
              requireAllowlistRow: true,
            });
            if (!allowlistCheck.allowed) {
              res.status(allowlistCheck.status).json({ error: allowlistCheck.reason });
              return;
            }
            req.admin = {
              sub: data.user.id,
              email: AUTHORIZED_ADMIN_EMAIL,
              name: (adminRow!.full_name as string) || 'Store Administrator',
              role: 'admin',
              exp: Math.floor(Date.now() / 1000) + 3600,
            };
            next();
            return;
          }

          req.admin = {
            sub: data.user.id,
            email: AUTHORIZED_ADMIN_EMAIL,
            name:
              typeof data.user.user_metadata?.full_name === 'string' &&
              data.user.user_metadata.full_name.trim()
                ? data.user.user_metadata.full_name.trim()
                : 'Store Administrator',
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
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    return sanitizeOriginParts(proto, host, PORT);
  }

  async function consumeOrderPromoIfNewlyPaid(
    result: Awaited<ReturnType<typeof finalizePaidOrder>>,
  ): Promise<void> {
    if (result.status !== 'paid' || result.alreadyProcessed || !result.order?.notes) {
      return;
    }
    const match = result.order.notes.match(/\[Promo Code:\s*([A-Z0-9_-]{3,32})\b/);
    if (match?.[1]) {
      await incrementPromoCodeUse(match[1]);
    }
  }

  // ---------------- Health & Readiness Probe ----------------

  app.get('/api/health', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const state = await readStore();
      res.json({
        ok: true,
        status: 'healthy',
        storageMode: getStorageMode(),
        supabaseConfigured: isSupabaseConfigured(),
        productsCount: state.products.length,
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        ok: false,
        status: 'degraded',
        storageMode: getStorageMode(),
        supabaseConfigured: isSupabaseConfigured(),
        timestamp: new Date().toISOString(),
      });
    }
  });

  // ---------------- SEO Routes (Never geo-blocked) ----------------

  app.get('/robots.txt', (req, res) => {
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.type('text/plain').send(buildRobotsTxt(host, proto));
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const state = await readStore();
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.type('application/xml').send(buildSitemapXml(state, host, proto));
    } catch {
      res.status(500).type('text/plain').send('Failed to generate sitemap');
    }
  });

  app.get('/:keyFile', (req, res, next) => {
    const keyFile = String(req.params.keyFile || '');
    if (!/^[a-zA-Z0-9-]{8,128}\.txt$/.test(keyFile)) {
      next();
      return;
    }
    const configuredKey = getValidatedIndexNowKey();
    if (configuredKey && safeCompareStrings(keyFile, `${configuredKey}.txt`)) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.type('text/plain').send(configuredKey);
      return;
    }
    next();
  });

  async function loadSeoTemplateHtml(): Promise<string | undefined> {
    const candidatePath = IS_PROD
      ? path.resolve(process.cwd(), 'dist', 'index.html')
      : path.resolve(process.cwd(), 'index.html');
    try {
      return await fs.readFile(candidatePath, 'utf8');
    } catch {
      return undefined;
    }
  }

  // ---------------- Permanent 301 Redirects for Legacy Collection Slugs ----------------
  app.get('/collections/:slug', (req, res, next) => {
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    const targetSlug = LEGACY_COLLECTION_REDIRECTS[rawSlug];
    if (targetSlug) {
      const qsIndex = req.originalUrl.indexOf('?');
      const qs = qsIndex >= 0 ? req.originalUrl.slice(qsIndex) : '';
      res.redirect(301, `/collections/${encodeURIComponent(targetSlug)}${qs}`);
      return;
    }
    next();
  });

  // ---------------- Geo & Market Status (Open Browsing; US SEO & Shipping Focus) ----------------

  app.get('/api/geo-status', async (req, res) => {
    const detected = detectVisitorCountry(req.headers);
    res.json({
      allowed: true,
      country: detected || 'US',
      enforced: false,
      market: 'US',
      currency: 'USD',
      targetAudience: 'en-US',
    });
  });

  // ---------------- Public Storefront Catalog API ----------------

  app.get('/api/storefront/catalog', async (_req, res) => {
    try {
      const state = await readStore();
      const now = new Date();
      const activeRegion = state.store_settings.active_season_region || 'US';
      const regionalCalendars = state.store_settings.regional_calendars ?? [];
      const activeCalendar =
        regionalCalendars.find((c) => c.region === activeRegion) ??
        regionalCalendars[0] ?? {
          region: 'US',
          label: 'United States (Northern Hemisphere)',
          seasons: {
            spring: [3, 4, 5],
            summer: [6, 7, 8],
            fall: [9, 10, 11],
            winter: [12, 1, 2],
          },
          defaultCampaigns: ['back-to-school', 'halloween', 'christmas', 'valentines-day'],
        };

      const currentSeason = getCurrentSeasonSlug(activeCalendar.seasons, now);
      const { salesByProductId, hasOrderSalesData } = computeRealProductSales(
        state.orders,
        state.order_items,
      );

      const publishedCategories = state.categories
        .filter((c) => c.status === 'published')
        .sort((a, b) => a.sort_order - b.sort_order);
      const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
      const storageMode = getStorageMode();
      const databaseConnected = storageMode === 'supabase';
      const excludedDemoCount = state.products.filter(
        (p) => p.status === 'published' && isExplicitDemoProduct(p),
      ).length;
      const publishedProducts = state.products.filter((p) =>
        isCustomerFacingProduct(p, publishedCategoryIds),
      );

      const products = publishedProducts.map((p) =>
        hydrateProduct(
          p,
          state.product_images,
          state.product_variants,
          state.inventory,
          state.discount_rules,
          state.categories,
          salesByProductId,
          state.product_reviews,
        ),
      );
      const categories = publishedCategories.map((c) =>
        hydrateCategory(c, publishedProducts, state.categories, now, activeRegion),
      );

      const hc = state.home_content;
      const homeContent = hc
        ? {
            heroEyebrow: hc.hero_eyebrow,
            heroTitle: hc.hero_title,
            heroSubtitle: hc.hero_subtitle,
            heroPrimaryCta: hc.hero_primary_cta,
            heroPrimaryRoute: hc.hero_primary_route,
            heroSecondaryCta: hc.hero_secondary_cta,
            heroSecondaryRoute: hc.hero_secondary_route,
            heroNote: hc.hero_note,
            brandIntroEyebrow: hc.brand_intro_eyebrow,
            brandIntroTitle: hc.brand_intro_title,
            brandIntroText: hc.brand_intro_text,
            podInfoEyebrow: hc.pod_info_eyebrow,
            podInfoTitle: hc.pod_info_title,
            podInfoText: hc.pod_info_text,
            btsFeatureEyebrow: hc.bts_feature_eyebrow,
            btsFeatureTitle: hc.bts_feature_title,
            btsFeatureText: hc.bts_feature_text,
            btsFeatureCta: hc.bts_feature_cta,
            showSeasonalSection: Boolean(hc.show_seasonal_section),
            showBtsSection: Boolean(hc.show_bts_section),
            showNewArrivals: Boolean(hc.show_new_arrivals),
            showAestheticsSection: Boolean(hc.show_aesthetics_section),
            showOccasionSection: Boolean(hc.show_occasion_section),
          }
        : undefined;

      const btsMatrix = (state.bts_matrix ?? []).map((item) => ({
        code: item.code,
        productType: item.product_type,
        title: item.title,
        theme: item.theme,
        targetAudience: item.target_audience,
        provider: item.provider,
        printMethod: item.print_method,
        designStatus: item.design_status,
        availabilityStatus: item.availability_status,
        launchPriority: item.launch_priority,
        mappedProductSlug: item.mapped_product_slug,
        notes: item.notes,
      }));

      res.json({
        products,
        categories,
        homeContent,
        btsMatrix,
        hasOrderSalesData,
        currentSeason,
        activeSeasonRegion: activeRegion,
        regionalCalendars,
        storageMode,
        databaseConnected,
        excludedDemoCount,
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
        (p) => p.slug === req.params.slug && isCustomerFacingProduct(p, publishedCategoryIds),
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
          undefined,
          state.product_reviews,
        ),
      });
    } catch (err) {
      console.error('Product read error:', err);
      res.status(500).json({ error: 'Unable to load product.' });
    }
  });

  // Public Newsletter & Contact
  app.post('/api/storefront/newsletter', newsletterLimiter, async (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().max(180),
      website: z.string().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (parsed.data.website.trim()) {
      res.status(202).json({ ok: true });
      return;
    }
    try {
      await saveNewsletterSubscriber(parsed.data.email.toLowerCase());
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to subscribe right now.' });
    }
  });

  app.post('/api/storefront/contact', contactFormLimiter, async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(180),
      subject: z.string().trim().max(200).optional().default(''),
      message: z.string().trim().min(3).max(4000),
      website: z.string().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required fields.' });
      return;
    }
    if (parsed.data.website.trim()) {
      res.status(202).json({ ok: true });
      return;
    }
    try {
      const { website: _website, ...contactMessage } = parsed.data;
      await saveContactMessage(contactMessage);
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
    promoCode: z.string().trim().max(32).optional().default(''),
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
      const [state, promos] = await Promise.all([readStore(), getPromoCodes()]);
      const { quote, error } = buildServerQuote(
        state,
        parsed.data.items,
        stateCode,
        getPaymentProviderConfig(),
        parsed.data.promoCode,
        promos,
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
    promoCode: z.string().trim().max(32).optional().default(''),
    saveAddress: z.boolean().optional().default(false),
    addressLabel: z.string().trim().max(40).optional().default('Home'),
  });

  app.post('/api/checkout/create-order', checkoutLimiter, async (req, res) => {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Please check your US shipping information.';
      res.status(400).json({ error: msg });
      return;
    }

    const { items, customer, paymentMethod, notes, promoCode, saveAddress, addressLabel } = parsed.data;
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

    try {
      // Load catalog & promos (checkout validates US shipping address & USD without IP-blocking visitors)
      const [state, promos] = await Promise.all([readStore(), getPromoCodes()]);

      const { quote, error: quoteErr } = buildServerQuote(
        state,
        items,
        stateCode,
        getPaymentProviderConfig(),
        promoCode,
        promos,
      );
      if (quoteErr || !quote) {
        res.status(409).json({ error: quoteErr || 'Inventory check failed.' });
        return;
      }
      if (promoCode.trim() && quote.promoError) {
        res.status(400).json({ error: quote.promoError });
        return;
      }

      let customerUserId: string | null = null;
      const authHeader = req.headers.authorization;
      if (isSupabaseConfigured() && authHeader?.startsWith('Bearer ')) {
        try {
          const sb = getSupabaseAdmin()!;
          const { data } = await sb.auth.getUser(authHeader.slice(7).trim());
          if (data.user?.id) customerUserId = data.user.id;
        } catch {
          // guest checkout continues normally
        }
      }

      const now = new Date().toISOString();
      const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      // 128 bits of cryptographically secure entropy prevents predictable order-number enumeration.
      const orderNumber = `ZC-${new Date().getFullYear().toString().slice(-2)}-${randomBytes(16).toString('hex').toUpperCase()}`;

      const cleanCustomerNotes = notes.replace(/\[Promo Code:[^\]]*\]/gi, '').trim();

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
        notes: quote.appliedPromoCode
          ? `${cleanCustomerNotes ? `${cleanCustomerNotes}\n` : ''}[Promo Code: ${quote.appliedPromoCode} (−$${(quote.promoDiscountAmount ?? 0).toFixed(2)})]`
          : cleanCustomerNotes,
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

      if (customerUserId && saveAddress) {
        try {
          await saveCustomerAddress(customerUserId, {
            label: addressLabel || 'Home',
            full_name: customer.fullName,
            phone: customer.phone,
            address: customer.address,
            city: customer.city,
            state: stateCode,
            zip: customer.zip,
            is_default: false,
          });
        } catch {
          // Non-fatal: never block order payment initiation if optional address save fails
        }
      }

      const origin = resolveAppOrigin(req);
      const confirmationUrl = `${origin}/order-confirmation?order=${encodeURIComponent(savedOrder.order_number)}`;
      const cancelUrl = `${origin}/checkout?cancelled=1`;

      try {
        if (paymentMethod === 'paypal') {
          const pp = await createPayPalOrder(savedOrder, confirmationUrl, cancelUrl);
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
          const stripeSuccessUrl = `${confirmationUrl}&provider=stripe&session_id={CHECKOUT_SESSION_ID}`;
          const session = await createStripeCheckoutSession(savedOrder, stripeSuccessUrl, cancelUrl);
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
        await updateOrderRecord(savedOrder.id, { payment_reference_id: pn.longId });
        res.status(201).json({
          orderId: savedOrder.id,
          orderNumber: savedOrder.order_number,
          totalAmount: savedOrder.total_amount,
          paymentMethod: 'payoneer',
          providerConfigured: true,
          redirectUrl: pn.redirectUrl,
        });
      } catch (providerErr) {
        await updateOrderRecord(savedOrder.id, {
          payment_status: 'failed',
          order_status: 'Cancelled',
        }).catch(() => undefined);
        throw providerErr;
      }
    } catch (err) {
      console.error('Checkout creation error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to start payment session.' });
    }
  });

  // Server-side PayPal capture endpoint (strictly validates order reference, provider, currency & amount)
  app.post('/api/payments/paypal/capture', checkoutLimiter, async (req, res) => {
    const schema = z
      .object({
        orderId: z.string().trim().min(1).max(160).optional(),
        orderNumber: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9-]+$/).optional(),
        paypalOrderId: z.string().trim().min(1).max(160),
      })
      .refine((v) => Boolean(v.orderId || v.orderNumber), {
        message: 'Order reference is required.',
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
      const order = state.orders.find((o) =>
        parsed.data.orderId
          ? o.id === parsed.data.orderId
          : o.order_number.toUpperCase() === parsed.data.orderNumber!.toUpperCase(),
      );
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
      if (result.insufficientStock) {
        res.status(409).json({ error: result.insufficientStock });
        return;
      }
      if (result.errorReason) {
        res.status(400).json({ error: result.errorReason });
        return;
      }
      if (!result.order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      await consumeOrderPromoIfNewlyPaid(result);
      res.setHeader('Cache-Control', 'no-store');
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

  // Server-side Stripe Checkout return verification (idempotent alongside webhook)
  app.post('/api/payments/stripe/verify', checkoutLimiter, async (req, res) => {
    const schema = z.object({
      orderNumber: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9-]+$/),
      sessionId: z.string().trim().min(1).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Stripe verification request.' });
      return;
    }
    if (!isStripeConfigured()) {
      res.status(503).json({ error: 'Stripe credentials are not configured.' });
      return;
    }
    try {
      const found = await findOrderWithItemsByNumber(parsed.data.orderNumber);
      if (!found) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const order = found.order;
      if (order.payment_method !== 'stripe') {
        res.status(400).json({ error: 'This order is not configured for Stripe payment.' });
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
      if (!order.payment_reference_id || order.payment_reference_id !== parsed.data.sessionId) {
        res.status(400).json({ error: 'Stripe session does not match this order.' });
        return;
      }

      const session = await verifyStripeCheckoutSession(parsed.data.sessionId);
      if (session.paymentStatus !== 'paid') {
        res.status(400).json({ error: 'Stripe payment has not completed yet.' });
        return;
      }
      if (!session.orderId || session.orderId !== order.id) {
        res.status(400).json({ error: 'Stripe metadata order reference mismatch.' });
        return;
      }
      if (session.currency !== 'USD' || !isExactUsdAmount(session.amountTotal, order.total_amount)) {
        res.status(400).json({ error: 'Stripe payment amount mismatch.' });
        return;
      }

      const result = await finalizePaidOrder({
        orderId: order.id,
        provider: 'stripe',
        providerOrderId: session.sessionId,
        providerTransactionId: session.paymentIntentId ?? session.sessionId,
        idempotencyKey: `stripe-verify:${session.sessionId}`,
        eventType: 'checkout.session.completed',
        amount: session.amountTotal,
        currency: session.currency,
        rawPayload: session,
      });
      if (result.insufficientStock) {
        res.status(409).json({ error: result.insufficientStock });
        return;
      }
      if (result.errorReason) {
        res.status(400).json({ error: result.errorReason });
        return;
      }
      if (!result.order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      await consumeOrderPromoIfNewlyPaid(result);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        alreadyProcessed: result.alreadyProcessed,
        orderNumber: result.order.order_number,
        transactionId: session.paymentIntentId ?? session.sessionId,
      });
    } catch (err) {
      console.error('Stripe verify error:', err);
      res.status(500).json({ error: 'Unable to verify Stripe payment right now.' });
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
          if (result.errorReason) {
            console.warn('PayPal webhook rejected mismatch:', result.errorReason);
          } else {
            await consumeOrderPromoIfNewlyPaid(result);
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
          if (result.errorReason) {
            console.warn('Stripe webhook rejected mismatch:', result.errorReason);
          } else {
            await consumeOrderPromoIfNewlyPaid(result);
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
        if (result.errorReason) {
          console.warn('Payoneer webhook rejected mismatch:', result.errorReason);
        } else {
          await consumeOrderPromoIfNewlyPaid(result);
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

  // Real Carrier Tracking Webhook (EasyPost Tracker API v2)
  app.post('/api/webhooks/easypost', async (req, res) => {
    const webhookSecret = process.env.EASYPOST_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      res.status(503).json({ error: 'Webhook secret (EASYPOST_WEBHOOK_SECRET) is not configured.' });
      return;
    }
    const rawBody = (req as express.Request & { rawBody?: string }).rawBody ?? '';
    const sigHeader =
      String(
        req.headers['x-hmac-signature-v2'] ??
          req.headers['x-hmac-signature'] ??
          '',
      ).trim() || null;
    const valid = await verifyHmacSha256Hex(rawBody, sigHeader, webhookSecret);
    if (!valid) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }
    let payload: { description?: string; result?: EasyPostTrackerResponse };
    try {
      payload = JSON.parse(rawBody) as typeof payload;
    } catch {
      res.status(400).json({ error: 'Invalid JSON webhook payload.' });
      return;
    }
    if (payload.description !== 'tracker.created' && payload.description !== 'tracker.updated') {
      res.json({ ok: true, ignored: true });
      return;
    }
    const tracker = payload.result;
    if (!tracker || typeof tracker !== 'object') {
      res.json({ ok: true, ignored: true });
      return;
    }
    try {
      const order = await findOrderByProviderTrackerId(tracker.id ?? '', tracker.tracking_code);
      if (!order) {
        res.json({ ok: true, matched: false });
        return;
      }
      const snapshot = normalizeEasyPostTracker(
        tracker,
        order.tracking_carrier || tracker.carrier || 'Other',
        order.tracking_number || tracker.tracking_code || '',
      );
      await updateOrderRecord(order.id, buildTrackingSnapshotDbPatch(snapshot));
      res.json({
        ok: true,
        matched: true,
        orderNumber: order.order_number,
        trackingStatus: snapshot.status,
        eventCount: snapshot.events.length,
      });
    } catch (err) {
      console.error('EasyPost webhook error:', err);
      res.status(500).json({ error: 'Unable to process tracker webhook.' });
    }
  });

  // Public Order Status Lookup — require both the unpredictable order number and matching customer email.
  const lookupOrderSchema = z.object({
    orderNumber: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9-]+$/, 'Invalid order number format.'),
    email: z.string().trim().email().max(180),
  });

  function buildTrackingSnapshotDbPatch(snapshot: CarrierTrackingSnapshot) {
    return {
      tracking_carrier: snapshot.carrierCode,
      tracking_status: snapshot.status,
      tracking_status_detail: snapshot.statusDetail,
      tracking_events: snapshot.events,
      tracking_estimated_delivery: snapshot.estimatedDelivery,
      tracking_last_synced_at: snapshot.lastSyncedAt,
      tracking_source: snapshot.source,
      tracking_provider_id: snapshot.providerTrackerId,
      tracking_last_error: null,
    };
  }

  function safeTrackingEvents(raw: unknown): VerifiedTrackingEvent[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (ev): ev is VerifiedTrackingEvent =>
          Boolean(ev) &&
          typeof ev === 'object' &&
          typeof (ev as VerifiedTrackingEvent).description === 'string' &&
          typeof (ev as VerifiedTrackingEvent).timestamp === 'string',
      )
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  function buildOrderTrackingPayload(
    order: DbOrder,
    items: DbOrderItem[],
    supportEmail: string,
    includeFullAddress: boolean,
    syncState?: { liveTrackingAvailable: boolean; providerConfigured: boolean; trackingMessage?: string | null },
  ): OrderTrackingDetails {
    const providerConfigured = syncState?.providerConfigured ?? getTrackingProviderConfig(process.env).configured;
    const liveTrackingAvailable = syncState?.liveTrackingAvailable ?? providerConfigured;
    const hasTrackingNumber = Boolean(order.tracking_number && order.tracking_number.trim());
    const events = safeTrackingEvents(order.tracking_events);
    const latestEvent = events[0] ?? null;
    const trackingStatus = hasTrackingNumber ? deriveStoredTrackingStatus(order.tracking_status) : null;
    const trackingCarrier = order.tracking_carrier ?? null;
    const carrierLabel = getCarrierLabel(trackingCarrier);
    const trackingUrl = buildCarrierTrackingUrl(trackingCarrier, order.tracking_number);

    let trackingMessage: string | null = syncState?.trackingMessage ?? null;
    if (!trackingMessage) {
      if (!hasTrackingNumber) {
        trackingMessage = TRACKING_PENDING_ASSIGNMENT_MESSAGE;
      } else if (!providerConfigured && events.length === 0) {
        trackingMessage = TRACKING_UNAVAILABLE_MESSAGE;
      } else if (!liveTrackingAvailable && events.length === 0) {
        trackingMessage = TRACKING_UNAVAILABLE_MESSAGE;
      } else if (events.length === 0) {
        trackingMessage = TRACKING_NO_SCANS_MESSAGE;
      }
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
      carrier:
        hasTrackingNumber && (carrierLabel || trackingUrl)
          ? {
              code: trackingCarrier ?? undefined,
              name: carrierLabel || 'Carrier',
              trackingUrl,
            }
          : null,
      trackingCarrier,
      trackingCarrierLabel: carrierLabel,
      trackingStatus,
      trackingStatusLabel: trackingStatus ? getTrackingStatusLabel(trackingStatus) : null,
      trackingStatusDetail: order.tracking_status_detail ?? null,
      trackingEvents: events,
      trackingLatestEvent: latestEvent,
      trackingEstimatedDelivery: order.tracking_estimated_delivery ?? null,
      trackingLastSyncedAt: order.tracking_last_synced_at ?? null,
      trackingSource: order.tracking_source ?? null,
      liveTrackingAvailable,
      trackingMessage,
      estimatedWindow: order.tracking_estimated_delivery ?? '',
      destination: includeFullAddress
        ? {
            city: order.shipping_city,
            state: order.shipping_state,
            country: 'US',
            name: order.customer_name,
            address: order.shipping_address,
            zip: order.shipping_zip,
          }
        : {
            city: order.shipping_city,
            state: order.shipping_state,
            country: 'US',
          },
      items: items.map((item) => ({
        id: item.id,
        orderId: item.order_id,
        productId: item.product_id,
        variantId: item.variant_id,
        productTitle: item.product_title,
        productImage: item.product_image,
        sku: item.sku,
        size: item.size,
        color: item.color,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unit_price),
        discountAmount: Number(item.discount_amount),
        lineTotal: Number(item.line_total),
      })),
      timeline: [],
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      supportEmail,
      refreshedAt: new Date().toISOString(),
    };
  }

  function buildPublicOrderTrackingPayload(
    trackingQuery: string,
    order: DbOrder,
    items: DbOrderItem[],
    supportEmail: string,
    syncState?: { liveTrackingAvailable: boolean; providerConfigured: boolean; trackingMessage?: string | null },
  ): PublicOrderTracking {
    const full = buildOrderTrackingPayload(order, items, supportEmail, false, syncState);
    return {
      trackingQuery,
      orderNumber: full.orderNumber,
      orderStatus: full.orderStatus,
      paymentStatus: full.paymentStatus,
      trackingNumber: full.trackingNumber,
      carrier: full.carrier,
      trackingCarrier: full.trackingCarrier,
      trackingCarrierLabel: full.trackingCarrierLabel,
      trackingStatus: full.trackingStatus,
      trackingStatusLabel: full.trackingStatusLabel,
      trackingStatusDetail: full.trackingStatusDetail,
      trackingEvents: full.trackingEvents,
      trackingLatestEvent: full.trackingLatestEvent,
      trackingEstimatedDelivery: full.trackingEstimatedDelivery,
      trackingLastSyncedAt: full.trackingLastSyncedAt,
      trackingSource: full.trackingSource,
      liveTrackingAvailable: full.liveTrackingAvailable,
      trackingMessage: full.trackingMessage,
      estimatedWindow: full.estimatedWindow,
      destination: {
        city: order.shipping_city,
        state: order.shipping_state,
        country: 'US',
      },
      itemCount: items.reduce((sum, item) => sum + Number(item.quantity), 0),
      timeline: [],
      createdAt: full.createdAt,
      updatedAt: full.updatedAt,
      supportEmail: full.supportEmail,
      refreshedAt: full.refreshedAt,
    };
  }

  async function refreshOrderTrackingIfStale(order: DbOrder): Promise<{
    order: DbOrder;
    liveTrackingAvailable: boolean;
    providerConfigured: boolean;
    trackingMessage: string | null;
  }> {
    const providerConfig = getTrackingProviderConfig(process.env);
    if (!order.tracking_number || !order.tracking_number.trim()) {
      return {
        order,
        liveTrackingAvailable: providerConfig.configured,
        providerConfigured: providerConfig.configured,
        trackingMessage: TRACKING_PENDING_ASSIGNMENT_MESSAGE,
      };
    }
    if (!providerConfig.configured) {
      return {
        order,
        liveTrackingAvailable: false,
        providerConfigured: false,
        trackingMessage: TRACKING_UNAVAILABLE_MESSAGE,
      };
    }
    if (!shouldSyncTrackingNow(order.tracking_last_synced_at, order.tracking_status, false)) {
      return {
        order,
        liveTrackingAvailable: true,
        providerConfigured: true,
        trackingMessage: null,
      };
    }
    const syncResult = await fetchOrRegisterEasyPostTracker({
      trackingNumber: order.tracking_number,
      carrierCode: order.tracking_carrier || 'Other',
      existingProviderTrackerId: order.tracking_provider_id,
      env: process.env,
    });
    if (syncResult.ok) {
      const patch = buildTrackingSnapshotDbPatch(syncResult.snapshot);
      const updated = await updateOrderRecord(order.id, patch).catch(() => null);
      return {
        order: updated ?? { ...order, ...patch },
        liveTrackingAvailable: true,
        providerConfigured: true,
        trackingMessage: null,
      };
    }
    return {
      order,
      liveTrackingAvailable: false,
      providerConfigured: true,
      trackingMessage: TRACKING_UNAVAILABLE_MESSAGE,
    };
  }

  const trackingIdOnlySchema = z.object({
    trackingId: z
      .string()
      .trim()
      .min(6, 'Please enter a valid tracking number or order ID.')
      .max(80)
      .regex(/^[A-Za-z0-9-\s]+$/, 'Tracking ID can only contain letters, numbers, and hyphens.'),
  });

  app.post('/api/orders/track-by-id', trackingLookupLimiter, async (req, res) => {
    const parsed = trackingIdOnlySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter a valid Tracking ID.' });
      return;
    }
    const cleanQuery = normalizeTrackingNumberInput(parsed.data.trackingId);
    try {
      const found = await findOrderWithItemsByTrackingOrNumber(cleanQuery);
      if (!found) {
        res.status(404).json({
          error: 'No shipment matched that Tracking ID. Please double-check the ID and try again.',
        });
        return;
      }
      const synced = await refreshOrderTrackingIfStale(found.order);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        tracking: buildPublicOrderTrackingPayload(
          cleanQuery,
          synced.order,
          found.items,
          found.supportEmail,
          {
            liveTrackingAvailable: synced.liveTrackingAvailable,
            providerConfigured: synced.providerConfigured,
            trackingMessage: synced.trackingMessage,
          },
        ),
      });
    } catch (err) {
      console.error('Public track-by-id POST error:', err);
      res.status(500).json({ error: TRACKING_UNAVAILABLE_MESSAGE });
    }
  });

  app.get('/api/orders/track-by-id/:trackingId', trackingLookupLimiter, async (req, res) => {
    const rawId = String(req.params.trackingId ?? '').trim();
    const parsed = trackingIdOnlySchema.safeParse({ trackingId: rawId });
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter a valid Tracking ID.' });
      return;
    }
    const cleanQuery = normalizeTrackingNumberInput(parsed.data.trackingId);
    try {
      const found = await findOrderWithItemsByTrackingOrNumber(cleanQuery);
      if (!found) {
        res.status(404).json({
          error: 'No shipment matched that Tracking ID. Please double-check the ID and try again.',
        });
        return;
      }
      const synced = await refreshOrderTrackingIfStale(found.order);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        tracking: buildPublicOrderTrackingPayload(
          cleanQuery,
          synced.order,
          found.items,
          found.supportEmail,
          {
            liveTrackingAvailable: synced.liveTrackingAvailable,
            providerConfigured: synced.providerConfigured,
            trackingMessage: synced.trackingMessage,
          },
        ),
      });
    } catch (err) {
      console.error('Public track-by-id GET error:', err);
      res.status(500).json({ error: TRACKING_UNAVAILABLE_MESSAGE });
    }
  });

  // POST keeps the customer's email out of URL history, referrer headers, and routine URL logs.
  app.post('/api/orders/lookup', orderLookupLimiter, async (req, res) => {
    const parsed = lookupOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter both order number and email.' });
      return;
    }
    try {
      const found = await findOrderWithItemsByNumber(parsed.data.orderNumber);
      const expectedEmail = parsed.data.email.toLowerCase();
      if (!found || !safeCompareStrings(found.order.customer_email.toLowerCase(), expectedEmail)) {
        res.status(404).json({ error: 'We could not find an order matching that order number and email.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        tracking: buildOrderTrackingPayload(found.order, found.items, found.supportEmail, false),
      });
    } catch (err) {
      console.error('Order lookup error:', err);
      res.status(500).json({ error: 'Unable to look up order status right now.' });
    }
  });

  // Backwards-compatible GET lookup — strictly enforces BOTH orderNumber AND email match
  app.get('/api/orders/lookup', orderLookupLimiter, async (req, res) => {
    const orderNumber = String(req.query.orderNumber ?? '').trim().toUpperCase();
    const email = String(req.query.email ?? '').trim().toLowerCase();
    if (!orderNumber || !email || !/^[A-Z0-9-]+$/.test(orderNumber)) {
      res.status(400).json({ error: 'Valid order number and email address are required.' });
      return;
    }
    try {
      const found = await findOrderWithItemsByNumber(orderNumber);
      if (!found || !safeCompareStrings(found.order.customer_email.toLowerCase(), email)) {
        res.status(404).json({ error: 'We could not find an order matching that order number and email.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        orderNumber: found.order.order_number,
        paymentStatus: found.order.payment_status,
        orderStatus: found.order.order_status,
        totalAmount: found.order.total_amount,
        currency: found.order.currency,
        paymentMethod: found.order.payment_method,
        createdAt: found.order.created_at,
        updatedAt: found.order.updated_at,
      });
    } catch (err) {
      console.error('Order lookup GET error:', err);
      res.status(500).json({ error: 'Unable to look up order status right now.' });
    }
  });

  // ---------------- Customer Supabase Email Auth & Own Orders ----------------

  app.post('/api/auth/customer/signup', customerAuthLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({
        error:
          'Supabase Email Auth is not yet connected in this environment. Add SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) in environment secrets.',
      });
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
    try {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      const redirectTo = `${resolveBaseUrl(host, proto)}/login`;
      const sbAuth = createSupabaseAuthClient()!;
      const { data, error } = await sbAuth.auth.signUp({
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
        options: {
          data: { full_name: parsed.data.fullName },
          emailRedirectTo: redirectTo,
        },
      });
      if (error) {
        if (error.status === 429 || error.message.toLowerCase().includes('rate limit')) {
          res.status(429).json({
            error:
              'Email sending limit reached in Supabase. Please wait about an hour and try again, or configure Custom SMTP in your Supabase Auth settings.',
          });
          return;
        }
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(201).json({
        user: data.user
          ? {
              id: data.user.id,
              email: data.user.email ?? parsed.data.email.toLowerCase(),
              fullName:
                typeof data.user.user_metadata?.full_name === 'string'
                  ? data.user.user_metadata.full_name
                  : parsed.data.fullName,
              emailVerified: Boolean(data.user.email_confirmed_at),
            }
          : null,
        token: data.session?.access_token ?? null,
        confirmationRequired: !data.session,
      });
    } catch (err) {
      console.error('Customer signup error:', err);
      res.status(500).json({ error: 'Unable to create your account right now.' });
    }
  });

  app.post('/api/auth/customer/login', customerAuthLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({
        error:
          'Supabase Email Auth is not yet connected in this environment. Add SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) in environment secrets.',
      });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(180),
      password: z.string().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }
    try {
      const sbAuth = createSupabaseAuthClient()!;
      const { data, error } = await sbAuth.auth.signInWithPassword({
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
      });
      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes('email not confirmed') || lower.includes('not verified')) {
          res.status(403).json({
            error: 'Please verify your email address before signing in. You can resend the confirmation email below.',
            code: 'email_not_confirmed',
          });
          return;
        }
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (!data.session || !data.user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      res.json({
        token: data.session.access_token,
        user: {
          id: data.user.id,
          email: data.user.email ?? parsed.data.email.toLowerCase(),
          fullName:
            typeof data.user.user_metadata?.full_name === 'string'
              ? data.user.user_metadata.full_name
              : undefined,
          emailVerified: Boolean(data.user.email_confirmed_at),
        },
      });
    } catch (err) {
      console.error('Customer login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/customer/google', customerAuthLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({
        error: 'Google sign-in is not available right now. Please try again shortly.',
      });
      return;
    }
    try {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      const redirectTo = `${resolveBaseUrl(host, proto)}/login`;
      const sbAuth = createSupabaseAuthClient()!;
      const { data, error } = await sbAuth.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
        },
      });
      if (error || !data?.url || !/^https?:\/\//i.test(data.url) || !isSafeUrl(data.url)) {
        res.status(400).json({
          error: error?.message || 'Google sign-in is not enabled yet.',
        });
        return;
      }
      res.json({ url: data.url });
    } catch (err) {
      console.error('Customer Google OAuth error:', err);
      res.status(500).json({ error: 'Unable to start Google sign-in right now.' });
    }
  });

  app.post('/api/auth/customer/magic-link', customerEmailSendLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({
        error:
          'Supabase Email Auth is not yet connected in this environment. Add SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) in environment secrets.',
      });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(180),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    try {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      const redirectTo = `${resolveBaseUrl(host, proto)}/auth/callback`;
      const sbAuth = createSupabaseAuthClient()!;
      const { error } = await sbAuth.auth.signInWithOtp({
        email: parsed.data.email.toLowerCase(),
        options: {
          emailRedirectTo: redirectTo,
          shouldCreateUser: true,
        },
      });
      if (error) {
        if (error.status === 429 || error.message.toLowerCase().includes('rate limit')) {
          res.status(429).json({
            error:
              'Email sending limit reached in Supabase. Please wait about an hour and try again, or configure Custom SMTP in your Supabase Auth settings.',
          });
          return;
        }
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({
        ok: true,
        message: 'We sent a secure magic sign-in link to your email address.',
      });
    } catch (err) {
      console.error('Customer magic link error:', err);
      res.status(500).json({ error: 'Unable to send sign-in email right now.' });
    }
  });

  app.post('/api/auth/customer/verify-otp', customerVerifyLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({ error: 'Supabase Email Auth is not yet configured.' });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(180),
      token: z.string().trim().regex(/^\d{6,8}$/, 'Enter the 6-digit verification code from your email.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification code.' });
      return;
    }
    try {
      const sbAuth = createSupabaseAuthClient()!;
      const { data, error } = await sbAuth.auth.verifyOtp({
        email: parsed.data.email.toLowerCase(),
        token: parsed.data.token,
        type: 'email',
      });
      if (error || !data.session || !data.user) {
        res.status(401).json({ error: 'Invalid or expired verification code.' });
        return;
      }
      res.json({
        token: data.session.access_token,
        user: {
          id: data.user.id,
          email: data.user.email ?? parsed.data.email.toLowerCase(),
          fullName:
            typeof data.user.user_metadata?.full_name === 'string'
              ? data.user.user_metadata.full_name
              : undefined,
          emailVerified: Boolean(data.user.email_confirmed_at),
        },
      });
    } catch (err) {
      console.error('Customer OTP verify error:', err);
      res.status(500).json({ error: 'Unable to verify code right now.' });
    }
  });

  app.post('/api/auth/customer/callback', customerVerifyLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({ error: 'Supabase Email Auth is not yet configured.' });
      return;
    }
    const schema = z.object({
      code: z.string().trim().optional(),
      token_hash: z.string().trim().optional(),
      type: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.code && !parsed.data.token_hash)) {
      res.status(400).json({ error: 'Invalid authentication callback payload.' });
      return;
    }
    try {
      const sbAuth = createSupabaseAuthClient()!;
      let authResult: {
        data: { session: any; user: any };
        error: any;
      } | null = null;

      if (parsed.data.code) {
        authResult = await sbAuth.auth.exchangeCodeForSession(parsed.data.code);
      } else if (parsed.data.token_hash) {
        const otpType = (parsed.data.type || 'magiclink') as
          | 'magiclink'
          | 'email'
          | 'recovery'
          | 'signup'
          | 'invite';
        authResult = await sbAuth.auth.verifyOtp({
          token_hash: parsed.data.token_hash,
          type: otpType,
        });
      }

      if (authResult?.error || !authResult?.data?.session?.access_token || !authResult?.data?.user) {
        const errMsg = authResult?.error?.message?.toLowerCase() || '';
        if (errMsg.includes('expired') || errMsg.includes('invalid') || errMsg.includes('used')) {
          res.status(401).json({
            error: 'This magic sign-in link has expired or has already been used. Please request a new one.',
            code: 'link_expired',
          });
          return;
        }
        res.status(400).json({ error: authResult?.error?.message || 'Authentication failed.' });
        return;
      }

      const session = authResult.data.session;
      const user = authResult.data.user;

      res.json({
        token: session.access_token,
        user: {
          id: user.id,
          email: user.email ?? '',
          fullName:
            typeof user.user_metadata?.full_name === 'string'
              ? user.user_metadata.full_name
              : undefined,
          emailVerified: Boolean(user.email_confirmed_at),
        },
      });
    } catch (err) {
      console.error('Customer callback error:', err);
      res.status(500).json({ error: 'Unable to complete sign-in right now.' });
    }
  });

  app.post('/api/auth/customer/forgot-password', customerEmailSendLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({
        error:
          'Supabase Email Auth is not yet connected in this environment. Add SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) in environment secrets.',
      });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(180),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    try {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      const redirectTo = `${resolveBaseUrl(host, proto)}/reset-password`;
      const sbAuth = createSupabaseAuthClient()!;
      const { error } = await sbAuth.auth.resetPasswordForEmail(parsed.data.email.toLowerCase(), {
        redirectTo,
      });
      if (error && (error.status === 429 || error.message.toLowerCase().includes('rate limit'))) {
        res.status(429).json({
          error:
            'Supabase is temporarily limiting password reset emails. Please try again later, or configure Custom SMTP in your Supabase Auth settings.',
        });
        return;
      }
      res.json({
        ok: true,
        message: 'If an account matches that email, we sent a password reset link.',
      });
    } catch (err) {
      console.error('Customer forgot password error:', err);
      res.status(500).json({ error: 'Unable to send reset email right now.' });
    }
  });

  app.post('/api/auth/customer/resend-verification', customerEmailSendLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({ error: 'Supabase Email Auth is not yet configured.' });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email().max(180),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    try {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      const redirectTo = `${resolveBaseUrl(host, proto)}/login`;
      const sbAuth = createSupabaseAuthClient()!;
      const { error } = await sbAuth.auth.resend({
        type: 'signup',
        email: parsed.data.email.toLowerCase(),
        options: { emailRedirectTo: redirectTo },
      });
      if (error && (error.status === 429 || error.message.toLowerCase().includes('rate limit'))) {
        res.status(429).json({
          error:
            'Email sending limit reached in Supabase. Please wait about an hour and try again, or configure Custom SMTP in your Supabase Auth settings.',
        });
        return;
      }
      res.json({
        ok: true,
        message: 'If that email is pending verification, a new confirmation link has been sent.',
      });
    } catch (err) {
      console.error('Resend verification error:', err);
      res.status(500).json({ error: 'Unable to resend verification email right now.' });
    }
  });

  app.post('/api/auth/customer/update-password', customerAuthLimiter, async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({ error: 'Supabase Email Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Please open the password reset link from your email first.' });
      return;
    }
    const schema = z.object({
      password: z.string().min(8, 'New password must be at least 8 characters.').max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    try {
      const sbAuth = createSupabaseAuthClient()!;
      const { data: userData, error: userErr } = await sbAuth.auth.getUser(token);
      if (userErr || !userData.user?.id) {
        res.status(401).json({ error: 'Your reset link has expired. Request a new password reset email.' });
        return;
      }
      const sbAdmin = getSupabaseAdmin();
      if (sbAdmin) {
        const { error: updErr } = await sbAdmin.auth.admin.updateUserById(userData.user.id, {
          password: parsed.data.password,
        });
        if (updErr) {
          res.status(400).json({ error: updErr.message });
          return;
        }
      } else {
        // Fallback when only SUPABASE_ANON_KEY is configured: scoped per-request client
        const scopedClient = createSupabaseAuthClient()!;
        const { error: sessErr } = await scopedClient.auth.setSession({
          access_token: token,
          refresh_token: token,
        });
        if (sessErr) {
          res.status(400).json({
            error: 'Add SUPABASE_SERVICE_ROLE_KEY or sign in again to complete password update.',
          });
          return;
        }
        const { error: updErr } = await scopedClient.auth.updateUser({
          password: parsed.data.password,
        });
        if (updErr) {
          res.status(400).json({ error: updErr.message });
          return;
        }
      }
      res.json({ ok: true, message: 'Your password has been updated.' });
    } catch (err) {
      console.error('Customer update password error:', err);
      res.status(500).json({ error: 'Unable to update your password right now.' });
    }
  });

  app.post('/api/auth/customer/logout', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/customer/me', async (req, res) => {
    if (!isSupabaseAuthConfigured()) {
      res.status(503).json({ error: 'Supabase Email Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const sbAuth = createSupabaseAuthClient()!;
      const { data, error } = await sbAuth.auth.getUser(authHeader.slice(7).trim());
      if (error || !data.user?.id) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      res.json({
        user: {
          id: data.user.id,
          email: data.user.email ?? '',
          fullName:
            typeof data.user.user_metadata?.full_name === 'string'
              ? data.user.user_metadata.full_name
              : undefined,
          emailVerified: Boolean(data.user.email_confirmed_at),
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to verify customer session.' });
    }
  });

  app.patch('/api/auth/customer/profile', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Please enter at least 2 characters.').max(120).optional(),
      phone: z.string().trim().max(30).optional(),
      preferredPaymentMethod: z.enum(['paypal', 'stripe', 'payoneer']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (
      !parsed.success ||
      (!parsed.data.fullName &&
        parsed.data.phone === undefined &&
        !parsed.data.preferredPaymentMethod)
    ) {
      res.status(400).json({
        error: parsed.success ? 'No profile changes supplied.' : parsed.error.issues[0]?.message || 'Invalid profile fields.',
      });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
      if (error || !data.user?.id || !data.user.email) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      await updateCustomerProfileName(
        data.user.id,
        data.user.email,
        parsed.data.fullName,
        parsed.data.phone,
        parsed.data.preferredPaymentMethod,
      );
      const existingName =
        typeof data.user.user_metadata?.full_name === 'string'
          ? data.user.user_metadata.full_name
          : undefined;
      const existingPhone =
        typeof data.user.user_metadata?.phone === 'string'
          ? data.user.user_metadata.phone
          : undefined;
      const existingPay = data.user.user_metadata?.preferred_payment_method;
      const resolvedPay =
        parsed.data.preferredPaymentMethod ||
        (existingPay === 'paypal' || existingPay === 'stripe' || existingPay === 'payoneer'
          ? existingPay
          : undefined);
      res.json({
        user: {
          id: data.user.id,
          email: data.user.email,
          fullName: parsed.data.fullName ?? existingName,
          phone: parsed.data.phone !== undefined ? parsed.data.phone : existingPhone,
          preferredPaymentMethod: resolvedPay,
          emailVerified: Boolean(data.user.email_confirmed_at),
        },
      });
    } catch (err) {
      console.error('Customer profile update error:', err);
      res.status(500).json({ error: 'Unable to update your profile right now.' });
    }
  });

  app.get('/api/customer/orders', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
      if (error || !data.user?.id) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      const verifiedEmail =
        data.user.email_confirmed_at && data.user.email ? data.user.email.toLowerCase() : null;
      const rawOrders = await getOrdersForCustomer(data.user.id, verifiedEmail);
      const providerConfigured = getTrackingProviderConfig(process.env).configured;
      const orders: CustomerOrderSummary[] = rawOrders.map((order) => {
        const hasTracking = Boolean(order.tracking_number && order.tracking_number.trim());
        const events = safeTrackingEvents(order.tracking_events);
        const trackingStatus = hasTracking ? deriveStoredTrackingStatus(order.tracking_status) : null;
        const trackingCarrier = order.tracking_carrier ?? null;
        let trackingUnavailableReason: string | null = null;
        if (!hasTracking) {
          trackingUnavailableReason = TRACKING_PENDING_ASSIGNMENT_MESSAGE;
        } else if (!providerConfigured && events.length === 0) {
          trackingUnavailableReason = TRACKING_UNAVAILABLE_MESSAGE;
        } else if (events.length === 0 && order.tracking_last_error) {
          trackingUnavailableReason = TRACKING_UNAVAILABLE_MESSAGE;
        } else if (events.length === 0) {
          trackingUnavailableReason = TRACKING_NO_SCANS_MESSAGE;
        }
        return {
          id: order.id,
          orderNumber: order.order_number,
          orderStatus: order.order_status,
          paymentStatus: order.payment_status,
          paymentMethod: order.payment_method,
          totalAmount: Number(order.total_amount),
          currency: 'USD',
          itemCount: order.items.reduce((sum, item) => sum + Number(item.quantity), 0),
          trackingNumber: order.tracking_number,
          trackingAvailable: hasTracking,
          trackingCarrier,
          trackingCarrierLabel: getCarrierLabel(trackingCarrier),
          trackingStatus,
          trackingStatusLabel: trackingStatus ? getTrackingStatusLabel(trackingStatus) : null,
          trackingLatestEvent: events[0] ?? null,
          trackingLastSyncedAt: order.tracking_last_synced_at ?? null,
          trackingSource: order.tracking_source ?? null,
          trackingUnavailableReason,
          destinationCity: order.shipping_city,
          destinationState: order.shipping_state,
          createdAt: order.created_at,
          updatedAt: order.updated_at,
          previewImage: order.items[0]?.product_image || null,
          previewTitle: order.items[0]?.product_title || 'Zebra Creation Order',
          items: order.items.map((item): CustomerOrderItemSummary => ({
            id: item.id,
            productId: item.product_id,
            variantId: item.variant_id,
            productTitle: item.product_title,
            productImage: item.product_image,
            sku: item.sku,
            size: item.size,
            color: item.color,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unit_price),
            lineTotal: Number(item.line_total),
          })),
        };
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ orders });
    } catch (err) {
      console.error('Customer orders lookup error:', err);
      res.status(500).json({ error: 'Unable to load customer orders.' });
    }
  });

  app.get('/api/customer/orders/:orderNumber/track', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
      if (error || !data.user?.id) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
      if (!orderNumber || !/^[A-Z0-9-]+$/.test(orderNumber)) {
        res.status(400).json({ error: 'Valid order number is required.' });
        return;
      }
      const found = await findOrderWithItemsByNumber(orderNumber);
      const emailVerified = Boolean(data.user.email_confirmed_at && data.user.email);
      const ownsOrder =
        Boolean(found) &&
        (found!.order.user_id === data.user.id ||
          (emailVerified &&
            found!.order.customer_email.toLowerCase() === data.user.email!.toLowerCase()));
      if (!found || !ownsOrder) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const synced = await refreshOrderTrackingIfStale(found.order);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        tracking: buildOrderTrackingPayload(synced.order, found.items, found.supportEmail, true, {
          liveTrackingAvailable: synced.liveTrackingAvailable,
          providerConfigured: synced.providerConfigured,
          trackingMessage: synced.trackingMessage,
        }),
      });
    } catch (err) {
      console.error('Customer order track error:', err);
      res.status(500).json({ error: 'Unable to load tracking details right now.' });
    }
  });

  // ---------------- Customer Saved US Shipping Addresses ----------------

  function mapSavedAddress(row: DbCustomerAddress): SavedAddress {
    return {
      id: row.id,
      label: row.label,
      fullName: row.full_name,
      phone: row.phone,
      address: row.address,
      city: row.city,
      state: row.state,
      zip: row.zip,
      isDefault: Boolean(row.is_default),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  const savedAddressSchema = z.object({
    id: z.string().trim().max(120).optional(),
    label: z.string().trim().min(1, 'Please add an address label (e.g., Home or School).').max(40),
    fullName: z.string().trim().min(2, 'Full name is required.').max(100),
    phone: z.string().trim().max(30).optional().default(''),
    address: z.string().trim().min(4, 'Street address is required.').max(200),
    city: z.string().trim().min(2, 'City is required.').max(80),
    state: z.string().trim().length(2, 'Please select a valid 2-letter US state.'),
    zip: z.string().trim().regex(US_ZIP_REGEX, 'Please enter a valid US ZIP code (e.g., 10001).'),
    isDefault: z.boolean().optional().default(false),
  });

  app.get('/api/customer/addresses', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
      if (error || !data.user?.id) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      const rows = await getCustomerAddresses(data.user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ addresses: rows.map(mapSavedAddress) });
    } catch (err) {
      console.error('Customer addresses GET error:', err);
      res.status(500).json({ error: 'Unable to load saved addresses right now.' });
    }
  });

  app.post('/api/customer/addresses', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = savedAddressSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please check your shipping address details.' });
      return;
    }
    const stateCode = parsed.data.state.toUpperCase();
    if (!US_STATE_CODES.has(stateCode)) {
      res.status(400).json({ error: 'We currently ship exclusively to the 50 US states and DC.' });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
      if (error || !data.user?.id) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      const saved = await saveCustomerAddress(data.user.id, {
        id: parsed.data.id,
        label: stripControlChars(parsed.data.label),
        full_name: stripControlChars(parsed.data.fullName),
        phone: stripControlChars(parsed.data.phone),
        address: stripControlChars(parsed.data.address),
        city: stripControlChars(parsed.data.city),
        state: stateCode,
        zip: parsed.data.zip.trim(),
        is_default: parsed.data.isDefault,
      });
      const rows = await getCustomerAddresses(data.user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        address: mapSavedAddress(saved),
        addresses: rows.map(mapSavedAddress),
      });
    } catch (err) {
      console.error('Customer addresses POST error:', err);
      const msg = err instanceof Error ? err.message : 'Unable to save shipping address.';
      const status = msg.includes('table missing') ? 503 : msg.includes('up to 10') ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.patch('/api/customer/addresses/:id/default', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const addressId = String(req.params.id ?? '').trim();
    if (!addressId) {
      res.status(400).json({ error: 'Address ID is required.' });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
      if (error || !data.user?.id) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      const updated = await setDefaultCustomerAddress(data.user.id, addressId);
      if (!updated) {
        res.status(404).json({ error: 'Saved address not found.' });
        return;
      }
      const rows = await getCustomerAddresses(data.user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ addresses: rows.map(mapSavedAddress) });
    } catch (err) {
      console.error('Customer address PATCH default error:', err);
      res.status(500).json({ error: 'Unable to update default shipping address.' });
    }
  });

  app.delete('/api/customer/addresses/:id', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({ error: 'Supabase Auth is not yet configured.' });
      return;
    }
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const addressId = String(req.params.id ?? '').trim();
    if (!addressId) {
      res.status(400).json({ error: 'Address ID is required.' });
      return;
    }
    try {
      const sb = getSupabaseAdmin()!;
      const { data, error } = await sb.auth.getUser(authHeader.slice(7).trim());
      if (error || !data.user?.id) {
        res.status(401).json({ error: 'Invalid or expired session.' });
        return;
      }
      const deleted = await deleteCustomerAddress(data.user.id, addressId);
      if (!deleted) {
        res.status(404).json({ error: 'Saved address not found.' });
        return;
      }
      const rows = await getCustomerAddresses(data.user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ addresses: rows.map(mapSavedAddress) });
    } catch (err) {
      console.error('Customer address DELETE error:', err);
      res.status(500).json({ error: 'Unable to delete saved address.' });
    }
  });

  // ---------------- Product Reviews & Rating Breakdown ----------------

  function stripControlChars(value: string): string {
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  }

  function isSafeReviewPhotoUrl(rawUrl: string): boolean {
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 500) return false;
    if (trimmed.startsWith('/media/uploads/')) {
      return !trimmed.includes('..') && !/\s/.test(trimmed);
    }
    const supaUrl = process.env.SUPABASE_URL?.trim();
    if (supaUrl) {
      try {
        const expected = new URL(supaUrl);
        const candidate = new URL(trimmed);
        return (
          candidate.protocol === 'https:' &&
          candidate.hostname === expected.hostname &&
          candidate.pathname.startsWith('/storage/v1/object/public/product-media/')
        );
      } catch {
        return false;
      }
    }
    return false;
  }

  function mapPublicReview(row: DbProductReview): ProductReview {
    const rawPhotos = Array.isArray(row.photo_urls) ? row.photo_urls : [];
    return {
      id: row.id,
      productId: row.product_id,
      reviewerName: row.reviewer_name,
      educatorRole: row.educator_role,
      rating: Number(row.rating),
      fitFeedback: row.fit_feedback,
      title: row.title,
      comment: row.comment,
      photoUrls: rawPhotos.filter((u) => typeof u === 'string' && u.trim().length > 0).slice(0, 4),
      verifiedPurchase: Boolean(row.verified_purchase),
      createdAt: row.created_at,
    };
  }

  function buildReviewSummary(reviews: ProductReview[]): ProductReviewSummary {
    const totalReviews = reviews.length;
    const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingSum = 0;
    let photoCount = 0;
    let runsSmall = 0;
    let trueToSize = 0;
    let runsLarge = 0;

    for (const review of reviews) {
      const clamped = Math.min(5, Math.max(1, Math.round(review.rating))) as 1 | 2 | 3 | 4 | 5;
      counts[clamped] += 1;
      ratingSum += clamped;
      if (review.photoUrls.length > 0) photoCount += 1;
      if (review.fitFeedback === 'runs_small') runsSmall += 1;
      else if (review.fitFeedback === 'true_to_size') trueToSize += 1;
      else if (review.fitFeedback === 'runs_large') runsLarge += 1;
    }

    const breakdown: ProductReviewSummary['breakdown'] = ([5, 4, 3, 2, 1] as const).map((stars) => ({
      stars,
      count: counts[stars],
      percentage: totalReviews > 0 ? Math.round((counts[stars] / totalReviews) * 100) : 0,
    }));

    return {
      totalReviews,
      averageRating: totalReviews > 0 ? Math.round((ratingSum / totalReviews) * 10) / 10 : 0,
      photoCount,
      breakdown,
      fitSummary: {
        runsSmall,
        trueToSize,
        runsLarge,
        total: runsSmall + trueToSize + runsLarge,
      },
    };
  }

  const createReviewSchema = z.object({
    reviewerName: z.string().trim().min(2, 'Please enter your name (at least 2 characters).').max(80),
    educatorRole: z.string().trim().max(80).optional().default(''),
    rating: z.number().int().min(1, 'Please select a star rating.').max(5),
    fitFeedback: z.enum(['runs_small', 'true_to_size', 'runs_large']).nullable().optional().default(null),
    title: z.string().trim().min(3, 'Please add a short review headline.').max(120),
    comment: z.string().trim().min(10, 'Please share at least a sentence about your experience.').max(1500),
    photoUrls: z.array(z.string().trim().max(500)).max(4, 'You can attach up to 4 photos per review.').optional().default([]),
  });

  app.get('/api/products/:productId/reviews', async (req, res) => {
    const productId = String(req.params.productId || '').trim();
    if (!productId || productId.length > 120) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    try {
      const product = await findPublishedProductById(productId);
      if (!product) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      const rows = await getProductReviews(product.id);
      const reviews = rows.map(mapPublicReview);
      res.json({
        summary: buildReviewSummary(reviews),
        reviews,
      });
    } catch (err) {
      console.error('Product reviews GET error:', err);
      res.status(500).json({ error: 'Unable to load customer reviews right now.' });
    }
  });

  app.post('/api/products/:productId/reviews', reviewSubmitLimiter, async (req, res) => {
    const productId = String(req.params.productId || '').trim();
    if (!productId || productId.length > 120) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const parsed = createReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please complete all required review fields.',
      });
      return;
    }
    const validPhotos = parsed.data.photoUrls.filter(Boolean);
    if (validPhotos.some((u) => !isSafeReviewPhotoUrl(u))) {
      res.status(400).json({ error: 'Review photos must be uploaded directly through the review photo uploader.' });
      return;
    }
    try {
      const product = await findPublishedProductById(productId);
      if (!product) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }

      // Compute verified purchase status strictly on the server if caller provides a valid session token
      let verifiedPurchase = false;
      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith('Bearer ') && isSupabaseConfigured()) {
        try {
          const sb = getSupabaseAdmin()!;
          const { data } = await sb.auth.getUser(authHeader.slice(7).trim());
          if (data.user?.id) {
            verifiedPurchase = await hasVerifiedPurchaseForProduct(data.user.id, product.id);
          }
        } catch {
          verifiedPurchase = false;
        }
      }

      const created = await createProductReview({
        product_id: product.id,
        reviewer_name: stripControlChars(parsed.data.reviewerName),
        educator_role: stripControlChars(parsed.data.educatorRole),
        rating: parsed.data.rating,
        fit_feedback: parsed.data.fitFeedback ?? null,
        title: stripControlChars(parsed.data.title),
        comment: stripControlChars(parsed.data.comment),
        photo_urls: validPhotos,
        verified_purchase: verifiedPurchase,
      });

      const allRows = await getProductReviews(product.id);
      const reviews = allRows.map(mapPublicReview);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        review: mapPublicReview(created),
        summary: buildReviewSummary(reviews),
        reviews,
      });
    } catch (err) {
      console.error('Product review POST error:', err);
      const msg = err instanceof Error && err.message.includes('table missing')
        ? 'Reviews storage is not yet initialized in Supabase.'
        : 'Unable to save your review right now.';
      res.status(err instanceof Error && err.message.includes('table missing') ? 503 : 500).json({ error: msg });
    }
  });

  // ---------------- Admin Authentication ----------------

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const hasEnvEmail = Boolean(process.env.ADMIN_EMAIL?.trim());
      const hasEnvPassword = Boolean(process.env.ADMIN_PASSWORD?.trim());
      const hasSessionSecret = Boolean(process.env.SESSION_SECRET?.trim());
      const envConfigured = hasEnvEmail && hasEnvPassword;
      const missingSecrets: string[] = [];
      if (hasEnvPassword && !hasEnvEmail) missingSecrets.push('ADMIN_EMAIL');
      if (hasEnvEmail && !hasEnvPassword) missingSecrets.push('ADMIN_PASSWORD');
      if ((hasEnvEmail || hasEnvPassword) && !hasSessionSecret) missingSecrets.push('SESSION_SECRET');
      const hasClaimedAdmin = isSupabaseConfigured() ? false : await hasActiveAdminWithPassword();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        needsSetup: !hasEnvPassword && !hasClaimedAdmin && !isSupabaseAuthConfigured(),
        supabaseConfigured: isSupabaseConfigured(),
        supabaseAuthConfigured: isSupabaseAuthConfigured(),
        storageMode: getStorageMode(),
        envAdminConfigured: envConfigured || hasEnvPassword,
        sessionSecretConfigured: hasSessionSecret,
        ...(missingSecrets.length > 0 ? { missingSecrets } : {}),
      });
    } catch (err) {
      console.error('Auth status read error:', err);
      res.status(500).json({ error: 'Unable to verify store status.' });
    }
  });

  app.post('/api/auth/setup-admin', adminSetupLimiter, async (req, res) => {
    if (isSupabaseConfigured() || isSupabaseAuthConfigured()) {
      res.status(403).json({
        error: 'Admin accounts are managed through Supabase Auth and the authorized administrator allowlist.',
      });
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
    const normalizedEmail = parsed.data.email.toLowerCase();
    if (!isAuthorizedAdminEmail(normalizedEmail)) {
      res.status(403).json({
        error: 'Only the authorized store administrator email may claim admin access.',
      });
      return;
    }
    const admin = {
      id: `adm-${Date.now()}`,
      email: AUTHORIZED_ADMIN_EMAIL,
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

  app.post('/api/auth/login', adminLoginLimiter, async (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().max(180),
      password: z.string().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    // 1. Environment-configured admin always takes precedence (strictly locked to AUTHORIZED_ADMIN_EMAIL)
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    const envEmailRaw = process.env.ADMIN_EMAIL?.trim();
    if (envPass) {
      const envEmail = (envEmailRaw || AUTHORIZED_ADMIN_EMAIL).toLowerCase();
      if (!isAuthorizedAdminEmail(envEmail)) {
        res.status(503).json({
          error: 'Server administrator email configuration does not match the authorized administrator account.',
          code: 'unauthorized_env_email',
        });
        return;
      }
      if (!isAuthorizedAdminEmail(email)) {
        res.status(403).json({
          error: 'Administrator access is restricted to the authorized store administrator account.',
          code: 'unauthorized_email',
        });
        return;
      }
      if (safeCompareStrings(email, envEmail) && safeCompareStrings(password, envPass)) {
        const token = signSessionToken({
          sub: 'env-admin',
          email: AUTHORIZED_ADMIN_EMAIL,
          name: 'Store Administrator',
          role: 'admin',
        });
        res.setHeader('Cache-Control', 'no-store');
        res.json({ token, admin: { email: AUTHORIZED_ADMIN_EMAIL, name: 'Store Administrator' } });
        return;
      }
      res.status(401).json({
        error: 'Invalid administrator password. Please check your credentials and try again.',
        code: 'invalid_credentials',
      });
      return;
    }

    // 2. Supabase Auth sign-in when configured (strictly enforces verified AUTHORIZED_ADMIN_EMAIL & allowlist)
    if (isSupabaseConfigured() || isSupabaseAuthConfigured()) {
      const sbAuth = createSupabaseAuthClient();
      if (!sbAuth) {
        res.status(503).json({ error: 'Supabase Auth is not configured.' });
        return;
      }
      const { data, error } = await sbAuth.auth.signInWithPassword({ email, password });
      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes('email not confirmed') || lower.includes('not verified')) {
          res.status(403).json({
            error: 'Please verify your email address before signing in.',
          });
          return;
        }
        res.status(401).json({ error: 'Invalid admin email or password.' });
        return;
      }
      if (!data.session || !data.user?.id) {
        res.status(401).json({ error: 'Invalid admin email or password.' });
        return;
      }

      const userEmail = data.user.email?.trim().toLowerCase() ?? '';
      const emailVerified = Boolean(data.user.email_confirmed_at);

      const preCheck = evaluateSupabaseAdminAccess({
        userId: data.user.id,
        email: userEmail,
        emailVerified,
        requireAllowlistRow: false,
      });
      if (!preCheck.allowed) {
        res.status(preCheck.status).json({ error: preCheck.reason });
        return;
      }

      if (isSupabaseConfigured()) {
        const sbAdmin = getSupabaseAdmin()!;
        const { data: adminByUid, error: uidErr } = await sbAdmin
          .from('admins')
          .select('id, user_id, email, full_name, is_active')
          .eq('user_id', data.user.id)
          .eq('is_active', true)
          .maybeSingle();
        if (uidErr) {
          console.error('Admin allowlist check error (user_id):', uidErr.message);
          res.status(500).json({ error: 'Unable to verify administrator access.' });
          return;
        }
        let adminRow = adminByUid;
        if (!adminRow) {
          const { data: adminByEmail, error: emailErr } = await sbAdmin
            .from('admins')
            .select('id, user_id, email, full_name, is_active')
            .eq('email', AUTHORIZED_ADMIN_EMAIL)
            .eq('is_active', true)
            .maybeSingle();
          if (emailErr) {
            console.error('Admin allowlist check error (email):', emailErr.message);
            res.status(500).json({ error: 'Unable to verify administrator access.' });
            return;
          }
          adminRow = adminByEmail;
        }
        const allowlistCheck = evaluateSupabaseAdminAccess({
          userId: data.user.id,
          email: userEmail,
          emailVerified,
          adminRow: adminRow
            ? {
                id: String(adminRow.id),
                user_id: (adminRow.user_id as string | null) ?? null,
                email: String(adminRow.email),
                is_active: Boolean(adminRow.is_active),
              }
            : null,
          requireAllowlistRow: true,
        });
        if (!allowlistCheck.allowed) {
          res.status(allowlistCheck.status).json({ error: allowlistCheck.reason });
          return;
        }
        // Bind the verified Supabase auth user_id to the allowlist row once on first sign-in
        if (!adminRow!.user_id) {
          await sbAdmin
            .from('admins')
            .update({ user_id: data.user.id })
            .eq('id', adminRow!.id)
            .is('user_id', null);
        }
        res.json({
          token: data.session.access_token,
          admin: {
            email: AUTHORIZED_ADMIN_EMAIL,
            name: (adminRow!.full_name as string) || 'Store Administrator',
          },
        });
        return;
      }

      res.json({
        token: data.session.access_token,
        admin: {
          email: AUTHORIZED_ADMIN_EMAIL,
          name:
            typeof data.user.user_metadata?.full_name === 'string' &&
            data.user.user_metadata.full_name.trim()
              ? data.user.user_metadata.full_name.trim()
              : 'Store Administrator',
        },
      });
      return;
    }

    // 3. Local claimed scrypt-hashed admin record (strictly locked to AUTHORIZED_ADMIN_EMAIL)
    const state = await readStore();
    const matched = state.admins.find((a) => a.is_active && a.email.toLowerCase() === email);
    if (!matched || !matched.password_hash || !verifyPassword(password, matched.password_hash)) {
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }
    if (!isAuthorizedAdminEmail(matched.email)) {
      res.status(403).json({
        error: 'Administrator access is restricted to the authorized store administrator account.',
      });
      return;
    }
    const token = signSessionToken({
      sub: matched.id,
      email: AUTHORIZED_ADMIN_EMAIL,
      name: matched.full_name,
      role: 'admin',
    });
    res.json({ token, admin: { email: AUTHORIZED_ADMIN_EMAIL, name: matched.full_name } });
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

  // Admin Products CRUD
  app.get('/api/admin/products', requireAdmin, async (req, res) => {
    const state = await readStore();
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const seedIds = getSeedProductIds();
    const storageMode = getStorageMode();
    const databaseConnected = storageMode === 'supabase';
    let explicitDemoCount = 0;
    let unflaggedSeedMatchCount = 0;
    let genuineProductCount = 0;

    const products = state.products.map((p) => {
      const explicitDemo = isExplicitDemoProduct(p);
      const seedAuditMatch = !explicitDemo && seedIds.has(p.id);
      if (explicitDemo) explicitDemoCount += 1;
      else if (seedAuditMatch) unflaggedSeedMatchCount += 1;
      else genuineProductCount += 1;

      const hydrated = hydrateProduct(
        p,
        state.product_images,
        state.product_variants,
        state.inventory,
        state.discount_rules,
        state.categories,
      );
      return {
        ...hydrated,
        isDemo: explicitDemo,
        dataSource: p.data_source,
        seedAuditMatch,
        crawlReadiness: evaluateProductCrawlReadiness(p, state, host, proto),
      };
    });
    res.json({
      products,
      storageMode,
      databaseConnected,
      demoSummary: {
        explicitDemoCount,
        unflaggedSeedMatchCount,
        genuineProductCount,
      },
    });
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
    department: z.string().trim().max(80).optional(),
    podProvider: z.string().trim().max(80).optional(),
    productType: z.string().trim().max(80).optional(),
    printMethod: z.string().trim().max(80).optional(),
    designStatus: z.enum(['ready', 'in_design', 'planned', 'hold']).optional(),
    availabilityStatus: z
      .enum(['verified_available', 'alternative_available', 'unavailable', 'awaiting_verification'])
      .optional(),
    targetAudience: z.array(z.string().trim().max(80)).optional(),
    nicheTags: z.array(z.string().trim().max(80)).optional(),
    aestheticTags: z.array(z.string().trim().max(80)).optional(),
    seasonTags: z.array(z.string().trim().max(80)).optional(),
    campaignTags: z.array(z.string().trim().max(80)).optional(),
    occasionTags: z.array(z.string().trim().max(80)).optional(),
    sleeveLength: z.string().trim().max(80).optional(),
    dressLength: z.string().trim().max(80).optional(),
    silhouette: z.string().trim().max(80).optional(),
    fitStyle: z.string().trim().max(80).optional(),
    neckline: z.string().trim().max(80).optional(),
    skirtStyle: z.string().trim().max(80).optional(),
    patternTheme: z.string().trim().max(120).optional(),
    careInfo: z.string().trim().max(400).optional(),
    btsSkuCode: z.string().trim().max(40).optional(),
    launchPriority: z.enum(['P1', 'P2', 'P3']).optional(),
    demandPriority: z.enum(['High', 'Medium-High', 'Medium', 'Low']).optional(),
    designTheme: z.string().trim().max(200).optional(),
    isDemo: z.boolean().optional(),
    dataSource: z.enum(['seed', 'admin', 'provider', 'database']).optional(),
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
    const slug = sanitizeSlug(data.slug || data.title) || sanitizeSlug(data.sku) || sanitizeSlug(id) || `product-${Date.now()}`;
    const cat = state.categories.find((c) => c.id === data.categoryId);
    if (!cat) {
      res.status(400).json({ error: 'Selected category does not exist.' });
      return;
    }
    const existingProd = state.products.find((p) => p.id === id);
    const existingCollections = new Set(data.collections ?? existingProd?.collections ?? ['all']);
    existingCollections.add('all');
    existingCollections.add(cat.slug);
    if (cat.parent_id) {
      const parentCat = state.categories.find((c) => c.id === cat.parent_id);
      if (parentCat?.slug) {
        existingCollections.add(parentCat.slug);
      }
    }
    if (data.department?.trim()) {
      existingCollections.add(sanitizeSlug(data.department));
    }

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
      department: data.department ?? existingProd?.department,
      pod_provider: data.podProvider ?? existingProd?.pod_provider,
      product_type: data.productType ?? existingProd?.product_type,
      print_method: data.printMethod ?? existingProd?.print_method,
      design_status: data.designStatus ?? existingProd?.design_status,
      availability_status: data.availabilityStatus ?? existingProd?.availability_status,
      target_audience: data.targetAudience ?? existingProd?.target_audience ?? [],
      niche_tags: data.nicheTags ?? existingProd?.niche_tags ?? [],
      aesthetic_tags: data.aestheticTags ?? existingProd?.aesthetic_tags ?? [],
      season_tags: data.seasonTags ?? existingProd?.season_tags ?? [],
      campaign_tags: data.campaignTags ?? existingProd?.campaign_tags ?? [],
      occasion_tags: data.occasionTags ?? existingProd?.occasion_tags ?? [],
      sleeve_length: data.sleeveLength ?? existingProd?.sleeve_length,
      dress_length: data.dressLength ?? existingProd?.dress_length,
      silhouette: data.silhouette ?? existingProd?.silhouette,
      fit_style: data.fitStyle ?? existingProd?.fit_style,
      neckline: data.neckline ?? existingProd?.neckline,
      skirt_style: data.skirtStyle ?? existingProd?.skirt_style,
      pattern_theme: data.patternTheme ?? existingProd?.pattern_theme,
      care_info: data.careInfo ?? existingProd?.care_info,
      bts_sku_code: data.btsSkuCode ?? existingProd?.bts_sku_code,
      launch_priority: data.launchPriority ?? existingProd?.launch_priority,
      demand_priority: data.demandPriority ?? existingProd?.demand_priority,
      design_theme: data.designTheme ?? existingProd?.design_theme,
      is_demo: data.isDemo ?? (existingProd ? Boolean(existingProd.is_demo) : false),
      data_source:
        data.dataSource ??
        (existingProd
          ? existingProd.data_source
          : 'admin'),
      published_at:
        data.status === 'published'
          ? (existingProd?.published_at || now)
          : existingProd?.published_at,
      created_at: existingProd?.created_at ?? now,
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
        low_stock_threshold: v.lowStockThreshold ?? 5,
        updated_at: now,
      });
    }

    try {
      await upsertProductBundle({ product: dbProduct, images, variants, inventory });
      const freshState = await readStore();
      const savedProd = freshState.products.find((p) => p.id === id) ?? dbProduct;
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      const templateHtml = await loadSeoTemplateHtml();
      const crawlReadiness = await verifyAndTriggerProductIndexing(savedProd, freshState, {
        reqHost: host,
        proto,
        templateHtml,
        sendExternalPing: dbProduct.status === 'published',
      });
      res.status(data.id ? 200 : 201).json({ id, slug, status: dbProduct.status, crawlReadiness });
    } catch (err) {
      console.error('Save product error:', err);
      res.status(500).json({ error: 'Unable to save product.' });
    }
  });

  const preflightSeoSchema = z.object({
    id: z.string().trim().max(120).optional(),
    title: z.string().trim().max(220).optional().default(''),
    slug: z.string().trim().max(220).optional().default(''),
    sku: z.string().trim().max(120).optional().default(''),
    categoryId: z.string().trim().max(120).optional().default(''),
    status: z.enum(['draft', 'published']).optional().default('published'),
    regularPrice: z.number().min(0).max(100000).optional().default(0),
    shortDescription: z.string().trim().max(500).optional().default(''),
    description: z.string().trim().max(8000).optional().default(''),
    seoTitle: z.string().trim().max(220).optional().default(''),
    metaDescription: z.string().trim().max(400).optional().default(''),
    imageAlt: z.string().trim().max(260).optional().default(''),
    imageUrls: z.array(z.string().trim().max(1000)).max(20).optional().default([]),
    activeVariantCount: z.number().int().min(0).max(200).optional().default(0),
    isDemo: z.boolean().optional().default(false),
  });

  app.post('/api/admin/products/seo-preflight', requireAdmin, async (req, res) => {
    const parsed = preflightSeoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid preflight payload.' });
      return;
    }
    try {
      const state = await readStore();
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
      const existing = parsed.data.id
        ? state.products.find((p) => p.id === parsed.data.id)
        : undefined;
      const preflight = preflightProductSeo(
        {
          ...parsed.data,
          isDemo: existing ? Boolean(existing.is_demo) : parsed.data.isDemo,
        },
        state,
        host,
        proto,
      );
      res.json({ preflight });
    } catch {
      res.status(500).json({ error: 'Unable to run SEO preflight check.' });
    }
  });

  app.get('/api/admin/products/:id/seo-check', requireAdmin, async (req, res) => {
    const state = await readStore();
    const prod = state.products.find((p) => p.id === String(req.params.id));
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const templateHtml = await loadSeoTemplateHtml();
    const crawlReadiness = await verifyAndTriggerProductIndexing(prod, state, {
      reqHost: host,
      proto,
      templateHtml,
      sendExternalPing: false,
    });
    res.json({ crawlReadiness });
  });

  app.post('/api/admin/products/:id/index-ping', requireAdmin, async (req, res) => {
    const state = await readStore();
    const prod = state.products.find((p) => p.id === String(req.params.id));
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const templateHtml = await loadSeoTemplateHtml();
    const crawlReadiness = await verifyAndTriggerProductIndexing(prod, state, {
      reqHost: host,
      proto,
      templateHtml,
      sendExternalPing: true,
    });
    res.json({ crawlReadiness });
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
    const freshState = await readStore();
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const templateHtml = await loadSeoTemplateHtml();
    const crawlReadiness = await verifyAndTriggerProductIndexing(updated, freshState, {
      reqHost: host,
      proto,
      templateHtml,
      sendExternalPing: parsed.data.status === 'published',
    });
    res.json({ ok: true, status: updated.status, crawlReadiness });
  });

  app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
    await deleteProductById(String(req.params.id));
    res.json({ ok: true });
  });

  // Admin Categories CRUD
  app.get('/api/admin/categories', requireAdmin, async (_req, res) => {
    const state = await readStore();
    const now = new Date();
    const activeRegion = state.store_settings.active_season_region || 'US';
    const categories = [...state.categories]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => hydrateCategory(c, state.products.filter((p) => p.status === 'published'), state.categories, now, activeRegion));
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
    kind: z
      .enum(['department', 'product_type', 'style', 'audience', 'season', 'campaign', 'occasion'])
      .optional(),
    parentId: z.string().trim().nullable().optional(),
    h1Heading: z.string().trim().max(200).optional(),
    longSeoDescription: z.string().trim().max(5000).optional(),
    featuredProductIds: z.array(z.string().trim().max(120)).optional(),
    relatedCollections: z.array(z.string().trim().max(120)).optional(),
    relatedDepartments: z.array(z.string().trim().max(120)).optional(),
    faqs: z
      .array(
        z.object({
          question: z.string().trim().min(3).max(300),
          answer: z.string().trim().min(3).max(1200),
        }),
      )
      .optional(),
    indexable: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    scheduleStart: z.string().trim().nullable().optional(),
    scheduleEnd: z.string().trim().nullable().optional(),
    region: z.string().trim().max(20).optional(),
    seasonMonths: z.array(z.number().int().min(1).max(12)).optional(),
    campaignType: z.enum(['evergreen_season', 'temporary_campaign']).optional(),
    filterTags: z.array(z.string().trim().max(80)).optional(),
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
    const existingCat = state.categories.find((c) => c.id === id);
    const slug = sanitizeSlug(d.slug || d.name) || sanitizeSlug(id) || `category-${Date.now()}`;
    const dupCatSlug = state.categories.find((c) => c.slug === slug && c.id !== id);
    if (dupCatSlug) {
      res.status(409).json({ error: `Category URL slug "${slug}" is already used by "${dupCatSlug.name}".` });
      return;
    }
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
      kind: d.kind ?? existingCat?.kind ?? 'style',
      parent_id: d.parentId !== undefined ? d.parentId : (existingCat?.parent_id ?? null),
      h1_heading: d.h1Heading ?? existingCat?.h1_heading ?? d.name,
      long_seo_description: d.longSeoDescription ?? existingCat?.long_seo_description ?? '',
      featured_product_ids: d.featuredProductIds ?? existingCat?.featured_product_ids ?? [],
      related_collections: d.relatedCollections ?? existingCat?.related_collections ?? [],
      related_departments: d.relatedDepartments ?? existingCat?.related_departments ?? [],
      faqs: d.faqs ?? existingCat?.faqs ?? [],
      indexable: d.indexable !== undefined ? d.indexable : (existingCat?.indexable ?? true),
      is_featured: d.isFeatured !== undefined ? d.isFeatured : (existingCat?.is_featured ?? false),
      schedule_start: d.scheduleStart !== undefined ? (d.scheduleStart || null) : (existingCat?.schedule_start ?? null),
      schedule_end: d.scheduleEnd !== undefined ? (d.scheduleEnd || null) : (existingCat?.schedule_end ?? null),
      region: d.region ?? existingCat?.region ?? 'US',
      season_months: d.seasonMonths ?? existingCat?.season_months,
      campaign_type: d.campaignType ?? existingCat?.campaign_type,
      filter_tags: d.filterTags ?? existingCat?.filter_tags ?? [],
      created_at: existingCat?.created_at ?? now,
      updated_at: now,
    });
    res.status(d.id ? 200 : 201).json({ category: saved });
  });

  app.delete('/api/admin/categories/:id', requireAdmin, async (req, res) => {
    await deleteCategoryById(String(req.params.id));
    res.json({ ok: true });
  });

  // Admin Homepage Content CMS
  const homeContentSchema = z.object({
    heroEyebrow: z.string().trim().max(120),
    heroTitle: z.string().trim().min(2).max(200),
    heroSubtitle: z.string().trim().max(400),
    heroPrimaryCta: z.string().trim().max(80),
    heroPrimaryRoute: z.string().trim().max(160),
    heroSecondaryCta: z.string().trim().max(80),
    heroSecondaryRoute: z.string().trim().max(160),
    heroNote: z.string().trim().max(240),
    brandIntroEyebrow: z.string().trim().max(120),
    brandIntroTitle: z.string().trim().max(200),
    brandIntroText: z.string().trim().max(1000),
    podInfoEyebrow: z.string().trim().max(120),
    podInfoTitle: z.string().trim().max(200),
    podInfoText: z.string().trim().max(1200),
    btsFeatureEyebrow: z.string().trim().max(120),
    btsFeatureTitle: z.string().trim().max(200),
    btsFeatureText: z.string().trim().max(1000),
    btsFeatureCta: z.string().trim().max(80),
    showSeasonalSection: z.boolean(),
    showBtsSection: z.boolean(),
    showNewArrivals: z.boolean(),
    showAestheticsSection: z.boolean(),
    showOccasionSection: z.boolean(),
  });

  app.put('/api/admin/home-content', requireAdmin, async (req, res) => {
    const parsed = homeContentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid homepage content.' });
      return;
    }
    const c = parsed.data;
    const saved = await saveHomeContent({
      hero_eyebrow: c.heroEyebrow,
      hero_title: c.heroTitle,
      hero_subtitle: c.heroSubtitle,
      hero_primary_cta: c.heroPrimaryCta,
      hero_primary_route: c.heroPrimaryRoute,
      hero_secondary_cta: c.heroSecondaryCta,
      hero_secondary_route: c.heroSecondaryRoute,
      hero_note: c.heroNote,
      brand_intro_eyebrow: c.brandIntroEyebrow,
      brand_intro_title: c.brandIntroTitle,
      brand_intro_text: c.brandIntroText,
      pod_info_eyebrow: c.podInfoEyebrow,
      pod_info_title: c.podInfoTitle,
      pod_info_text: c.podInfoText,
      bts_feature_eyebrow: c.btsFeatureEyebrow,
      bts_feature_title: c.btsFeatureTitle,
      bts_feature_text: c.btsFeatureText,
      bts_feature_cta: c.btsFeatureCta,
      show_seasonal_section: c.showSeasonalSection,
      show_bts_section: c.showBtsSection,
      show_new_arrivals: c.showNewArrivals,
      show_aesthetics_section: c.showAestheticsSection,
      show_occasion_section: c.showOccasionSection,
      updated_at: new Date().toISOString(),
    });
    res.json({ ok: true, homeContent: c, updatedAt: saved.updated_at });
  });

  // Admin Back-to-School Matrix Status Editor
  const btsPatchSchema = z.object({
    designStatus: z.enum(['ready', 'in_design', 'planned', 'hold']).optional(),
    availabilityStatus: z
      .enum(['verified_available', 'alternative_available', 'unavailable', 'awaiting_verification'])
      .optional(),
    launchPriority: z.enum(['P1', 'P2', 'P3']).optional(),
    provider: z.string().trim().max(80).optional(),
    printMethod: z.string().trim().max(80).optional(),
    mappedProductSlug: z.string().trim().max(180).nullable().optional(),
    notes: z.string().trim().max(600).optional(),
  });

  app.patch('/api/admin/bts-matrix/:code', requireAdmin, async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const parsed = btsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid BTS matrix update.' });
      return;
    }
    const patch = parsed.data;
    const updated = await updateBtsMatrixItem(code, {
      ...(patch.designStatus !== undefined ? { design_status: patch.designStatus } : {}),
      ...(patch.availabilityStatus !== undefined ? { availability_status: patch.availabilityStatus } : {}),
      ...(patch.launchPriority !== undefined ? { launch_priority: patch.launchPriority } : {}),
      ...(patch.provider !== undefined ? { provider: patch.provider } : {}),
      ...(patch.printMethod !== undefined ? { print_method: patch.printMethod } : {}),
      ...(patch.mappedProductSlug !== undefined ? { mapped_product_slug: patch.mappedProductSlug } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    });
    if (!updated) {
      res.status(404).json({ error: 'BTS SKU matrix row not found.' });
      return;
    }
    res.json({
      ok: true,
      item: {
        code: updated.code,
        productType: updated.product_type,
        title: updated.title,
        theme: updated.theme,
        targetAudience: updated.target_audience,
        provider: updated.provider,
        printMethod: updated.print_method,
        designStatus: updated.design_status,
        availabilityStatus: updated.availability_status,
        launchPriority: updated.launch_priority,
        mappedProductSlug: updated.mapped_product_slug,
        notes: updated.notes,
      },
    });
  });

  // Admin Inventory Manual Update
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
    const updated = await setVariantInventory(
      String(req.params.variantId),
      parsed.data.quantity,
      parsed.data.lowStockThreshold,
    );
    if (!updated) {
      res.status(404).json({ error: 'Variant inventory record not found.' });
      return;
    }
    res.json({ ok: true, quantity: updated.quantity_available });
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

  // Admin Checkout Promo Codes
  function mapPromo(p: Awaited<ReturnType<typeof getPromoCodes>>[number]): PromoCode {
    return {
      id: p.id,
      code: p.code,
      description: p.description,
      discountType: p.discount_type,
      value: Number(p.value),
      minOrderAmount: Number(p.min_order_amount ?? 0),
      maxUses: p.max_uses,
      usesCount: Number(p.uses_count ?? 0),
      startsAt: p.starts_at,
      expiresAt: p.expires_at,
      isEnabled: Boolean(p.is_enabled),
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    };
  }

  const promoSchema = z.object({
    id: z.string().optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(3, 'Promo code must be at least 3 characters.')
      .max(32)
      .regex(/^[A-Z0-9_-]+$/, 'Use only letters, numbers, hyphens, or underscores.'),
    description: z.string().trim().max(200).optional().default(''),
    discountType: z.enum(['percentage', 'fixed']),
    value: z.number().positive('Discount value must be greater than zero.').max(1000),
    minOrderAmount: z.number().min(0).max(10000).optional().default(0),
    maxUses: z.number().int().positive().max(1_000_000).nullable().optional().default(null),
    startsAt: z.string().nullable().optional().default(null),
    expiresAt: z.string().nullable().optional().default(null),
    isEnabled: z.boolean().default(true),
  });

  app.get('/api/admin/promos', requireAdmin, async (_req, res) => {
    try {
      const list = await getPromoCodes();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ promos: list.map(mapPromo) });
    } catch (err) {
      console.error('Admin promos GET error:', err);
      res.status(500).json({ error: 'Unable to load promo codes.' });
    }
  });

  app.post('/api/admin/promos', requireAdmin, async (req, res) => {
    const parsed = promoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid promo code.' });
      return;
    }
    const p = parsed.data;
    if (p.discountType === 'percentage' && p.value > 95) {
      res.status(400).json({ error: 'Percentage discount cannot exceed 95%.' });
      return;
    }
    try {
      const existingList = await getPromoCodes();
      const duplicate = existingList.find(
        (x) => x.code.toUpperCase() === p.code && x.id !== p.id,
      );
      if (duplicate) {
        res.status(409).json({ error: `Promo code "${p.code}" already exists.` });
        return;
      }
      const existing = p.id ? existingList.find((x) => x.id === p.id) : undefined;
      const now = new Date().toISOString();
      const saved = await upsertPromoCode({
        id: existing?.id ?? `promo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: p.code,
        description: p.description,
        discount_type: p.discountType,
        value: p.value,
        min_order_amount: p.minOrderAmount,
        max_uses: p.maxUses ?? null,
        uses_count: existing?.uses_count ?? 0,
        starts_at: p.startsAt || null,
        expires_at: p.expiresAt || null,
        is_enabled: p.isEnabled,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(existing ? 200 : 201).json({ promo: mapPromo(saved) });
    } catch (err) {
      console.error('Admin promo save error:', err);
      const msg = err instanceof Error && err.message.includes('table missing')
        ? 'Promo codes table is not yet initialized in Supabase.'
        : 'Unable to save promo code.';
      res.status(err instanceof Error && err.message.includes('table missing') ? 503 : 500).json({ error: msg });
    }
  });

  app.delete('/api/admin/promos/:id', requireAdmin, async (req, res) => {
    try {
      await deletePromoCodeById(String(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin promo delete error:', err);
      res.status(500).json({ error: 'Unable to delete promo code.' });
    }
  });

  // Admin Product Review Moderation
  app.get('/api/admin/reviews', requireAdmin, async (_req, res) => {
    try {
      const [rows, state] = await Promise.all([getAllProductReviews(), readStore()]);
      const productMap = new Map(state.products.map((p) => [p.id, p]));
      const reviews: AdminReviewRecord[] = rows.map((row) => {
        const prod = productMap.get(row.product_id);
        return {
          ...mapPublicReview(row),
          productTitle: prod?.title ?? row.product_id,
          productHandle: prod?.slug ?? '',
        };
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ reviews });
    } catch (err) {
      console.error('Admin reviews GET error:', err);
      res.status(500).json({ error: 'Unable to load product reviews.' });
    }
  });

  app.delete('/api/admin/reviews/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Review ID is required.' });
        return;
      }
      await deleteProductReviewById(id);
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin review DELETE error:', err);
      res.status(500).json({ error: 'Unable to delete review.' });
    }
  });

  // Admin Contact Messages Inbox
  app.get('/api/admin/messages', requireAdmin, async (_req, res) => {
    try {
      const state = await readStore();
      const messages: ContactMessageRecord[] = [...state.contact_messages]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          subject: m.subject,
          message: m.message,
          createdAt: m.created_at,
        }));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ messages });
    } catch (err) {
      console.error('Admin messages GET error:', err);
      res.status(500).json({ error: 'Unable to load contact messages.' });
    }
  });

  app.delete('/api/admin/messages/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Message ID is required.' });
        return;
      }
      await deleteContactMessageById(id);
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin message DELETE error:', err);
      res.status(500).json({ error: 'Unable to delete contact message.' });
    }
  });

  // Admin Media Upload (Supabase Storage `product-media` bucket or local `/media/uploads/`)
  const mediaUploadSchema = z.object({
    fileName: z.string().trim().min(1).max(160),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
    dataBase64: z.string().min(16).max(7_500_000),
  });

  function matchesImageSignature(
    buf: Buffer,
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif',
  ): boolean {
    if (buf.length < 12) return false;
    if (mimeType === 'image/jpeg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    if (mimeType === 'image/webp') {
      return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    if (mimeType === 'image/avif') {
      return buf.subarray(4, 8).toString('ascii') === 'ftyp';
    }
    return false;
  }

  app.post('/api/admin/media/upload', requireAdmin, async (req, res) => {
    const parsed = mediaUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please upload a valid JPEG, PNG, WebP, or AVIF image.' });
      return;
    }
    try {
      const cleanedB64 = parsed.data.dataBase64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '').trim();
      const buffer = Buffer.from(cleanedB64, 'base64');
      if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Image size must be under 5 MB.' });
        return;
      }
      if (!matchesImageSignature(buffer, parsed.data.mimeType)) {
        res.status(400).json({ error: 'Uploaded file signature does not match the declared image type.' });
        return;
      }
      const uploaded = await uploadMediaAsset({
        buffer,
        mimeType: parsed.data.mimeType,
        fileName: parsed.data.fileName,
      });
      res.status(201).json(uploaded);
    } catch (err) {
      console.error('Admin media upload error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to upload image.' });
    }
  });

  app.post('/api/reviews/media', reviewPhotoUploadLimiter, async (req, res) => {
    const parsed = mediaUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please upload a valid JPEG, PNG, WebP, or AVIF photo.' });
      return;
    }
    try {
      const cleanedB64 = parsed.data.dataBase64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '').trim();
      const buffer = Buffer.from(cleanedB64, 'base64');
      if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Photo size must be under 5 MB.' });
        return;
      }
      if (!matchesImageSignature(buffer, parsed.data.mimeType)) {
        res.status(400).json({ error: 'Uploaded file signature does not match the declared image format.' });
        return;
      }
      const uploaded = await uploadMediaAsset({
        buffer,
        mimeType: parsed.data.mimeType,
        fileName: parsed.data.fileName,
        folder: 'reviews',
      });
      res.status(201).json(uploaded);
    } catch (err) {
      console.error('Customer review media upload error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to upload review photo.' });
    }
  });

  // Admin Customers & Newsletter Subscribers
  app.get('/api/admin/customers', requireAdmin, async (_req, res) => {
    try {
      const state = await readStore();
      const statsByEmail = new Map<string, { count: number; totalSpent: number; lastOrderAt: string | null }>();
      for (const order of state.orders) {
        const key = order.customer_email.toLowerCase();
        const current = statsByEmail.get(key) ?? { count: 0, totalSpent: 0, lastOrderAt: null };
        current.count += 1;
        if (order.payment_status === 'paid') {
          current.totalSpent = Math.round((current.totalSpent + Number(order.total_amount)) * 100) / 100;
        }
        if (!current.lastOrderAt || new Date(order.created_at) > new Date(current.lastOrderAt)) {
          current.lastOrderAt = order.created_at;
        }
        statsByEmail.set(key, current);
      }

      const customers: AdminCustomerRecord[] = [...state.customers]
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
        .map((c) => {
          const stats = statsByEmail.get(c.email.toLowerCase()) ?? {
            count: 0,
            totalSpent: 0,
            lastOrderAt: null,
          };
          return {
            id: c.id,
            fullName: c.full_name,
            email: c.email,
            phone: c.phone || '',
            hasAccount: Boolean(c.user_id),
            orderCount: stats.count,
            totalSpent: stats.totalSpent,
            lastOrderAt: stats.lastOrderAt,
            createdAt: c.created_at,
          };
        });

      const subscribers: NewsletterSubscriberRecord[] = [...state.newsletter_subscribers]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .map((s) => ({
          id: s.id,
          email: s.email,
          createdAt: s.created_at,
        }));

      res.json({ customers, subscribers });
    } catch (err) {
      console.error('Admin customers GET error:', err);
      res.status(500).json({ error: 'Unable to load customer records.' });
    }
  });

  app.delete('/api/admin/subscribers/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Subscriber ID is required.' });
        return;
      }
      await deleteNewsletterSubscriberById(id);
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin subscriber DELETE error:', err);
      res.status(500).json({ error: 'Unable to remove subscriber.' });
    }
  });

  // Admin Orders Management
  app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
    const state = await readStore();
    const orders = state.orders.map((o) => {
      const events = safeTrackingEvents(o.tracking_events);
      const trackingStatus = o.tracking_number ? deriveStoredTrackingStatus(o.tracking_status) : null;
      const trackingCarrier = o.tracking_carrier ?? null;
      return {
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
        trackingCarrier,
        trackingCarrierLabel: getCarrierLabel(trackingCarrier),
        trackingStatus,
        trackingStatusLabel: trackingStatus ? getTrackingStatusLabel(trackingStatus) : null,
        trackingStatusDetail: o.tracking_status_detail ?? null,
        trackingLatestEvent: events[0] ?? null,
        trackingEvents: events,
        trackingEstimatedDelivery: o.tracking_estimated_delivery ?? null,
        trackingLastSyncedAt: o.tracking_last_synced_at ?? null,
        trackingSource: o.tracking_source ?? null,
        trackingError: o.tracking_last_error ?? null,
        trackingUrl: buildCarrierTrackingUrl(trackingCarrier, o.tracking_number),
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
      };
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ orders, trackingProvider: getTrackingProviderConfig(process.env) });
  });

  app.patch('/api/admin/orders/:id', requireAdmin, async (req, res) => {
    const schema = z.object({
      orderStatus: z
        .enum(['Pending', 'Paid', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Refunded'])
        .optional(),
      trackingNumber: z.string().trim().max(120).nullable().optional(),
      trackingCarrier: z.string().trim().max(80).nullable().optional(),
      notes: z.string().trim().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid order update.' });
      return;
    }

    const orderId = String(req.params.id);
    const existing = await findOrderById(orderId);
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const patch: Parameters<typeof updateOrderRecord>[1] = {};
    if (parsed.data.orderStatus) {
      patch.order_status = parsed.data.orderStatus;
      if (parsed.data.orderStatus === 'Refunded') {
        patch.payment_status = 'refunded';
      }
    }
    if (parsed.data.notes !== undefined) patch.notes = parsed.data.notes;

    let normalizedTrackingNumber: string | null | undefined;
    let normalizedCarrierCode: string | null | undefined;

    if (parsed.data.trackingNumber !== undefined) {
      if (parsed.data.trackingNumber === null || parsed.data.trackingNumber === '') {
        normalizedTrackingNumber = null;
      } else {
        const cleaned = normalizeTrackingNumberInput(parsed.data.trackingNumber);
        if (!isValidTrackingNumber(cleaned)) {
          res.status(400).json({
            error: 'Please enter a valid tracking number (6–80 letters, numbers, or hyphens).',
          });
          return;
        }
        normalizedTrackingNumber = cleaned;
      }
    }

    if (parsed.data.trackingCarrier !== undefined) {
      if (parsed.data.trackingCarrier === null || parsed.data.trackingCarrier === '') {
        normalizedCarrierCode = null;
      } else {
        const resolved = resolveCarrierOption(parsed.data.trackingCarrier);
        if (!resolved) {
          res.status(400).json({
            error: `Please select a supported shipping carrier (${SUPPORTED_CARRIERS.map((c) => c.label).join(', ')}).`,
          });
          return;
        }
        normalizedCarrierCode = resolved.code;
      }
    }

    const finalTrackingNumber =
      normalizedTrackingNumber !== undefined ? normalizedTrackingNumber : existing.tracking_number;
    const finalCarrierCode =
      normalizedCarrierCode !== undefined ? normalizedCarrierCode : existing.tracking_carrier ?? null;

    if (normalizedTrackingNumber && !finalCarrierCode) {
      res.status(400).json({ error: 'Please select a shipping carrier for this tracking number.' });
      return;
    }

    const trackingChanged =
      normalizedTrackingNumber !== undefined && normalizedTrackingNumber !== existing.tracking_number;
    const carrierChanged =
      normalizedCarrierCode !== undefined &&
      normalizedCarrierCode !== (existing.tracking_carrier ?? null);

    if (normalizedTrackingNumber !== undefined) patch.tracking_number = normalizedTrackingNumber;
    if (normalizedCarrierCode !== undefined) patch.tracking_carrier = normalizedCarrierCode;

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
    const providerConfig = getTrackingProviderConfig(process.env);

    // Never auto-mark order_status as Shipped/Delivered when saving a tracking number.
    if (finalTrackingNumber && finalCarrierCode && (trackingChanged || carrierChanged)) {
      if (!providerConfig.configured) {
        syncStatus = 'unavailable';
        syncMessage = 'Tracking ID saved. Live tracking sync requires EASYPOST_API_KEY.';
        patch.tracking_last_error = syncMessage;
      } else {
        const result = await fetchOrRegisterEasyPostTracker({
          trackingNumber: finalTrackingNumber,
          carrierCode: finalCarrierCode,
          env: process.env,
        });
        if (result.ok) {
          Object.assign(patch, buildTrackingSnapshotDbPatch(result.snapshot));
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

    const updated = await updateOrderRecord(orderId, patch);
    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({
      ok: true,
      orderStatus: updated.order_status,
      paymentStatus: updated.payment_status,
      trackingNumber: updated.tracking_number,
      trackingCarrier: updated.tracking_carrier ?? finalCarrierCode ?? null,
      trackingCarrierLabel: getCarrierLabel(updated.tracking_carrier ?? finalCarrierCode ?? null),
      trackingStatus: updated.tracking_status ?? null,
      trackingStatusLabel: updated.tracking_status
        ? getTrackingStatusLabel(deriveStoredTrackingStatus(updated.tracking_status))
        : null,
      trackingLastSyncedAt: updated.tracking_last_synced_at ?? null,
      trackingSource: updated.tracking_source ?? null,
      trackingError: updated.tracking_last_error ?? null,
      syncStatus,
      syncMessage,
    });
  });

  app.post('/api/admin/orders/:id/tracking-sync', requireAdmin, async (req, res) => {
    const providerConfig = getTrackingProviderConfig(process.env);
    if (!providerConfig.configured) {
      res.status(503).json({
        error: 'Live carrier tracking is not configured. Missing EASYPOST_API_KEY secret.',
        code: 'tracking_not_configured',
        missingSecrets: providerConfig.missingSecrets,
      });
      return;
    }
    const orderId = String(req.params.id);
    const existing = await findOrderById(orderId);
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!existing.tracking_number || !existing.tracking_number.trim()) {
      res.status(400).json({ error: 'Assign a shipping carrier and tracking number before syncing.' });
      return;
    }
    if (!shouldSyncTrackingNow(existing.tracking_last_synced_at, existing.tracking_status, false, 30_000)) {
      res.json({
        ok: true,
        cached: true,
        message: 'Tracking was recently synced. Please wait a moment before refreshing again.',
        trackingStatus: existing.tracking_status ?? 'pending',
        trackingLastSyncedAt: existing.tracking_last_synced_at ?? null,
      });
      return;
    }
    const result = await fetchOrRegisterEasyPostTracker({
      trackingNumber: existing.tracking_number,
      carrierCode: existing.tracking_carrier || 'Other',
      existingProviderTrackerId: existing.tracking_provider_id,
      env: process.env,
    });
    if (!result.ok) {
      await updateOrderRecord(orderId, { tracking_last_error: result.adminMessage }).catch(() => undefined);
      res.status(result.code === 'rate_limited' ? 429 : 502).json({
        error: result.adminMessage,
        code: result.code,
      });
      return;
    }
    await updateOrderRecord(orderId, buildTrackingSnapshotDbPatch(result.snapshot));
    res.json({
      ok: true,
      cached: false,
      trackingNumber: existing.tracking_number,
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
        enforceUsGeoRestriction: false,
        supportEmail: s.support_email,
        activeSeasonRegion: s.active_season_region || 'US',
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
      enforceUsGeoRestriction: z.boolean().optional(),
      supportEmail: z.string().trim().email().max(180),
      activeSeasonRegion: z.enum(['US', 'EU', 'AU']).optional(),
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
      enforce_us_geo_restriction: false,
      support_email: parsed.data.supportEmail,
      active_season_region: parsed.data.activeSeasonRegion ?? current.active_season_region ?? 'US',
      updated_at: new Date().toISOString(),
    });
    res.json({ ok: true, settings: saved });
  });

  // Return JSON (never HTML) for unexpected errors inside /api routes
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  // ---------------- Frontend Serving + SSR SEO Injection ----------------

  if (!IS_PROD) {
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
        const rendered = renderSeoHtml(transformed, req.path, state, host, proto);
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.status(rendered.statusCode).type('html').send(rendered.html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '365d',
        immutable: true,
      }),
    );
    app.use(express.static(distDir, { index: false, maxAge: '1d' }));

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
        const rendered = renderSeoHtml(rawTemplate, req.path, state, host, proto);
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.status(rendered.statusCode).type('html').send(rendered.html);
      } catch {
        res.status(500).send('Application unavailable.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zebra Creation US Storefront server running on http://0.0.0.0:${PORT} (storage: ${getStorageMode()})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
