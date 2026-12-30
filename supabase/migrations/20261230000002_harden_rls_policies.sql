-- =============================================================================
-- Zebra Creation — Hardened Row Level Security (RLS) & Function Privileges
-- Forward-only migration: safe to run on an already-migrated Supabase project.
-- Guarantees anonymous (`anon`) visitors can ONLY read published catalog data
-- and have ZERO access to drafts, private tables, internal settings, or RPCs.
-- =============================================================================

-- 1. Lock down SECURITY DEFINER functions & trigger helpers
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.admins a
      WHERE a.is_active = TRUE
        AND (
          a.user_id = auth.uid()
          OR (
            lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
            AND coalesce((auth.jwt() ->> 'email_verified')::boolean, FALSE) = TRUE
          )
        )
    );
$$;

-- Prevent anon/authenticated users from draining inventory via direct RPC calls
REVOKE ALL ON FUNCTION public.decrement_variant_stock(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_variant_stock(TEXT, INTEGER) TO service_role;

-- Prevent direct RPC invocation of auth trigger function
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 2. Revoke all direct table writes from anon (server uses service_role; admins use RLS)
--    and revoke all direct access on private/non-catalog tables from anon
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON TABLE
  public.profiles,
  public.admins,
  public.customers,
  public.orders,
  public.order_items,
  public.payment_transactions,
  public.store_settings,
  public.newsletter_subscribers,
  public.contact_messages
FROM anon;

-- 3. Ensure RLS is enabled on every table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

-- 4. Catalog tables: anon reads PUBLISHED records ONLY; admins manage all
DROP POLICY IF EXISTS "Public reads published categories" ON public.categories;
DROP POLICY IF EXISTS "Anon reads published categories" ON public.categories;
DROP POLICY IF EXISTS "Admins manage categories" ON public.categories;
CREATE POLICY "Anon reads published categories" ON public.categories
  FOR SELECT TO anon, authenticated
  USING (status = 'published' OR public.is_admin());
CREATE POLICY "Admins manage categories" ON public.categories
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Public reads published products" ON public.products;
DROP POLICY IF EXISTS "Anon reads published products" ON public.products;
DROP POLICY IF EXISTS "Admins manage products" ON public.products;
CREATE POLICY "Anon reads published products" ON public.products
  FOR SELECT TO anon, authenticated
  USING (
    (
      status = 'published'
      AND (
        category_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.categories c
          WHERE c.id = category_id AND c.status = 'published'
        )
      )
    )
    OR public.is_admin()
  );
CREATE POLICY "Admins manage products" ON public.products
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Public reads published product images" ON public.product_images;
DROP POLICY IF EXISTS "Anon reads published product images" ON public.product_images;
DROP POLICY IF EXISTS "Admins manage product images" ON public.product_images;
CREATE POLICY "Anon reads published product images" ON public.product_images
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_id
        AND (
          (
            p.status = 'published'
            AND (
              p.category_id IS NULL
              OR EXISTS (
                SELECT 1 FROM public.categories c
                WHERE c.id = p.category_id AND c.status = 'published'
              )
            )
          )
          OR public.is_admin()
        )
    )
  );
CREATE POLICY "Admins manage product images" ON public.product_images
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Public reads active variants of published products" ON public.product_variants;
DROP POLICY IF EXISTS "Anon reads active variants of published products" ON public.product_variants;
DROP POLICY IF EXISTS "Admins manage product variants" ON public.product_variants;
CREATE POLICY "Anon reads active variants of published products" ON public.product_variants
  FOR SELECT TO anon, authenticated
  USING (
    (
      is_active = TRUE
      AND EXISTS (
        SELECT 1 FROM public.products p
        WHERE p.id = product_id
          AND p.status = 'published'
          AND (
            p.category_id IS NULL
            OR EXISTS (
              SELECT 1 FROM public.categories c
              WHERE c.id = p.category_id AND c.status = 'published'
            )
          )
      )
    )
    OR public.is_admin()
  );
CREATE POLICY "Admins manage product variants" ON public.product_variants
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Public reads inventory for published products" ON public.inventory;
DROP POLICY IF EXISTS "Anon reads inventory for active published variants" ON public.inventory;
DROP POLICY IF EXISTS "Admins manage inventory" ON public.inventory;
CREATE POLICY "Anon reads inventory for active published variants" ON public.inventory
  FOR SELECT TO anon, authenticated
  USING (
    (
      EXISTS (
        SELECT 1 FROM public.product_variants v
        JOIN public.products p ON p.id = v.product_id
        WHERE v.id = variant_id
          AND v.is_active = TRUE
          AND p.status = 'published'
          AND (
            p.category_id IS NULL
            OR EXISTS (
              SELECT 1 FROM public.categories c
              WHERE c.id = p.category_id AND c.status = 'published'
            )
          )
      )
    )
    OR public.is_admin()
  );
CREATE POLICY "Admins manage inventory" ON public.inventory
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Discount rules: anon sees ONLY enabled, currently active rules for published targets
DROP POLICY IF EXISTS "Public reads enabled discount rules" ON public.discount_rules;
DROP POLICY IF EXISTS "Anon reads active published discount rules" ON public.discount_rules;
DROP POLICY IF EXISTS "Admins manage discount rules" ON public.discount_rules;
CREATE POLICY "Anon reads active published discount rules" ON public.discount_rules
  FOR SELECT TO anon, authenticated
  USING (
    (
      is_enabled = TRUE
      AND (starts_at IS NULL OR starts_at <= NOW())
      AND (expires_at IS NULL OR expires_at >= NOW())
      AND (
        (scope = 'product' AND EXISTS (
          SELECT 1 FROM public.products p WHERE p.id = target_id AND p.status = 'published'
        ))
        OR (scope = 'category' AND EXISTS (
          SELECT 1 FROM public.categories c WHERE c.id = target_id AND c.status = 'published'
        ))
      )
    )
    OR public.is_admin()
  );
CREATE POLICY "Admins manage discount rules" ON public.discount_rules
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 5. Store settings: restrict direct table access to admins (server API exposes safe public subset)
DROP POLICY IF EXISTS "Public reads store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins manage store settings" ON public.store_settings;
CREATE POLICY "Admins manage store settings" ON public.store_settings
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 6. Private / PII / Account tables: strictly authenticated owners or admins ONLY (zero anon access)
DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.is_admin());
CREATE POLICY "Users update own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

DROP POLICY IF EXISTS "Admins manage admins" ON public.admins;
CREATE POLICY "Admins manage admins" ON public.admins
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own customer record" ON public.customers;
DROP POLICY IF EXISTS "Admins manage customers" ON public.customers;
CREATE POLICY "Users read own customer record" ON public.customers
  FOR SELECT TO authenticated
  USING ((auth.uid() IS NOT NULL AND auth.uid() = user_id) OR public.is_admin());
CREATE POLICY "Admins manage customers" ON public.customers
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own orders" ON public.orders;
DROP POLICY IF EXISTS "Admins manage orders" ON public.orders;
CREATE POLICY "Users read own orders" ON public.orders
  FOR SELECT TO authenticated
  USING ((auth.uid() IS NOT NULL AND auth.uid() = user_id) OR public.is_admin());
CREATE POLICY "Admins manage orders" ON public.orders
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own order items" ON public.order_items;
DROP POLICY IF EXISTS "Admins manage order items" ON public.order_items;
CREATE POLICY "Users read own order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id
        AND ((auth.uid() IS NOT NULL AND o.user_id = auth.uid()) OR public.is_admin())
    )
  );
CREATE POLICY "Admins manage order items" ON public.order_items
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins read payment transactions" ON public.payment_transactions;
DROP POLICY IF EXISTS "Admins manage payment transactions" ON public.payment_transactions;
CREATE POLICY "Admins read payment transactions" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins read newsletter subscribers" ON public.newsletter_subscribers;
CREATE POLICY "Admins read newsletter subscribers" ON public.newsletter_subscribers
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins read contact messages" ON public.contact_messages;
CREATE POLICY "Admins read contact messages" ON public.contact_messages
  FOR SELECT TO authenticated
  USING (public.is_admin());
