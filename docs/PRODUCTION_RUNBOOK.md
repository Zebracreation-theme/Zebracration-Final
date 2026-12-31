# Zebra Creation Production Runbook

This repository is prepared for a controlled production release. Do not enable live payments until every gate below is complete.

## 1. Build and CI

1. Open PR #2 and confirm the latest commit has a successful GitHub Actions run.
2. CI must pass dependency installation, frontend type-check, server type-check, and production build.
3. Review the PR diff and migration files before merging.
4. Build with `bun install --frozen-lockfile && bun run build`.
5. Start the Node-compatible Express server with `NODE_ENV=production bun run start`. The production path serves `dist/` and must not load Vite.

## 2. Supabase migrations and catalog bootstrap

Apply migrations in order using the Supabase CLI or reviewed SQL Editor execution:

- `20261230000001_initial_ecommerce_schema.sql`
- `20261230000002_harden_rls_policies.sql`
- `20261230000003_transactional_rpcs_and_profile_security.sql`
- `20261230000004_exact_payment_reconciliation.sql`
- `20261231000005_inventory_reservations.sql`
- `20261231000006_inventory_admin_safety.sql`
- `20261231000007_durable_payment_reconciliation.sql`
- `20261231000008_product_media_storage.sql`

Then run `supabase/seed.sql` once against the intended production project. It is written with conflict-safe inserts and seeds store settings, categories, products, product images, variants, stock, and discount data. Verify the resulting counts and confirm the storefront catalog is not empty.

Do not run migrations or seed data against production until the release owner has reviewed the SQL and approved the change.

## 3. Bootstrap the first administrator

1. In Supabase Auth, create the intended administrator user.
2. Verify that user's email address.
3. Confirm the user's UUID and exact email in `auth.users`.
4. Insert that exact user into the `public.admins` allowlist:

```sql
INSERT INTO public.admins (user_id, email, full_name, is_active)
SELECT id, lower(email), 'Store Administrator', TRUE
FROM auth.users
WHERE lower(email) = lower('YOUR_ADMIN_EMAIL')
  AND email_confirmed_at IS NOT NULL
ON CONFLICT (user_id) DO UPDATE
SET email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    is_active = TRUE;
```

5. Sign in through `/admin`. Admin access requires both a verified Supabase Auth user and a matching active allowlist row. Do not use the local `ADMIN_PASSWORD` fallback with Supabase enabled.

## 4. Required server environment

Set these as server-side secrets only. Never expose `SUPABASE_SERVICE_ROLE_KEY` or payment secrets to browser variables.

- `NODE_ENV=production`
- `APP_URL=https://YOUR_PRODUCTION_DOMAIN`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `PAYPAL_MODE=sandbox` initially, plus `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`
- `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`
- `PAYONEER_MODE=sandbox` initially, plus `PAYONEER_API_USERNAME`, `PAYONEER_API_TOKEN`, `PAYONEER_PROGRAM_ID`, `PAYONEER_WEBHOOK_SECRET`
- `ENFORCE_US_GEO_RESTRICTION=true` only when the production proxy reliably supplies country headers.

Configure provider webhooks to the exact production endpoints:

- `/api/webhooks/paypal`
- `/api/webhooks/stripe`
- `/api/webhooks/payoneer`

Use sandbox credentials and provider test events first. Confirm signatures, duplicate-event handling, exact USD amount checks, and order status transitions before switching any provider to live mode.

## 5. Product media

Migration 8 creates the public `product-media` bucket with JPEG, PNG, and WebP allowlisting and a 5 MB Storage cap. The admin upload API additionally limits files to 1.4 MB and validates file signatures. Uploads are available in the admin product editor after migration 8 is applied.

## 6. Release verification

Before accepting real orders, verify all of the following:

- CI is green on the exact release commit.
- All eight migrations are recorded as applied.
- Seed catalog, store settings, variants, and inventory are present.
- One verified admin can sign in; a non-admin verified user cannot access admin routes.
- Anonymous users can read published catalog data but cannot read private order, customer, admin, or payment data.
- Product image upload works for an administrator; anonymous uploads and deletes are denied.
- Test orders cover insufficient stock, expired reservations, duplicate provider events, amount mismatch, provider mismatch, and successful payment.
- Expired/insufficient-stock captures create a durable reconciliation case visible in the admin Payment Reviews tab.
- Test refunds and fulfilment updates are reconciled with provider dashboards.
- Production logs, backups, uptime monitoring, and alerting are configured.

## 7. Safety boundary

A green CI run is not proof of payment-provider readiness. Live credentials, webhook configuration, admin bootstrap, migrations, catalog seeding, sandbox end-to-end tests, and hosting configuration must all be verified independently. Do not merge, apply production migrations, switch live payment credentials, or deploy without explicit release approval.
