-- =============================================================================
-- Zebra Creation — Additive Migration: Transactional RPCs & Profile Security
-- Safe for production: does NOT drop tables or delete existing business records.
-- Does NOT modify previously applied migrations (000001 / 000002).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Atomic Product Bundle Upsert RPC
--    Handles product, images (pruning obsolete), variants (deactivating any
--    removed variant referenced by past orders), and inventory in ONE transaction.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_product_bundle(
  p_product JSONB,
  p_images JSONB DEFAULT '[]'::JSONB,
  p_variants JSONB DEFAULT '[]'::JSONB,
  p_inventory JSONB DEFAULT '[]'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product_id TEXT;
  v_keep_image_ids TEXT[] := ARRAY[]::TEXT[];
  v_keep_variant_ids TEXT[] := ARRAY[]::TEXT[];
  v_deactivated_count INTEGER := 0;
  v_images_count INTEGER := 0;
  v_variants_count INTEGER := 0;
  v_inventory_count INTEGER := 0;
BEGIN
  v_product_id := NULLIF(btrim(COALESCE(p_product->>'id', '')), '');
  IF v_product_id IS NULL THEN
    RAISE EXCEPTION 'Product id is required';
  END IF;
  IF NULLIF(btrim(COALESCE(p_product->>'slug', '')), '') IS NULL THEN
    RAISE EXCEPTION 'Product slug is required';
  END IF;
  IF NULLIF(btrim(COALESCE(p_product->>'sku', '')), '') IS NULL THEN
    RAISE EXCEPTION 'Product SKU is required';
  END IF;
  IF NULLIF(btrim(COALESCE(p_product->>'title', '')), '') IS NULL THEN
    RAISE EXCEPTION 'Product title is required';
  END IF;

  IF jsonb_typeof(COALESCE(p_images, '[]'::JSONB)) <> 'array' THEN
    RAISE EXCEPTION 'p_images must be a JSON array';
  END IF;
  IF jsonb_typeof(COALESCE(p_variants, '[]'::JSONB)) <> 'array' THEN
    RAISE EXCEPTION 'p_variants must be a JSON array';
  END IF;
  IF jsonb_typeof(COALESCE(p_inventory, '[]'::JSONB)) <> 'array' THEN
    RAISE EXCEPTION 'p_inventory must be a JSON array';
  END IF;

  -- Upsert product row
  INSERT INTO public.products (
    id,
    slug,
    title,
    sku,
    category_id,
    collections,
    subject,
    short_description,
    description,
    regular_price,
    sale_price,
    badge,
    fabric,
    fit_notes,
    colors,
    sizes,
    status,
    seo_title,
    meta_description,
    image_alt,
    created_at,
    updated_at
  )
  VALUES (
    v_product_id,
    p_product->>'slug',
    p_product->>'title',
    p_product->>'sku',
    NULLIF(p_product->>'category_id', ''),
    COALESCE(
      (SELECT array_agg(elem) FROM jsonb_array_elements_text(COALESCE(p_product->'collections', '["all"]'::JSONB)) AS elem),
      ARRAY['all']::TEXT[]
    ),
    COALESCE(NULLIF(p_product->>'subject', ''), 'Teacher Edit'),
    COALESCE(p_product->>'short_description', ''),
    COALESCE(p_product->>'description', ''),
    (p_product->>'regular_price')::NUMERIC(10, 2),
    CASE WHEN NULLIF(p_product->>'sale_price', '') IS NOT NULL THEN (p_product->>'sale_price')::NUMERIC(10, 2) ELSE NULL END,
    NULLIF(p_product->>'badge', ''),
    COALESCE(p_product->>'fabric', ''),
    COALESCE(p_product->>'fit_notes', ''),
    COALESCE(
      (SELECT array_agg(elem) FROM jsonb_array_elements_text(COALESCE(p_product->'colors', '[]'::JSONB)) AS elem),
      ARRAY[]::TEXT[]
    ),
    COALESCE(
      (SELECT array_agg(elem) FROM jsonb_array_elements_text(COALESCE(p_product->'sizes', '[]'::JSONB)) AS elem),
      ARRAY[]::TEXT[]
    ),
    COALESCE(NULLIF(p_product->>'status', ''), 'draft'),
    p_product->>'seo_title',
    p_product->>'meta_description',
    p_product->>'image_alt',
    COALESCE(NULLIF(p_product->>'created_at', '')::TIMESTAMPTZ, NOW()),
    COALESCE(NULLIF(p_product->>'updated_at', '')::TIMESTAMPTZ, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET
    slug = EXCLUDED.slug,
    title = EXCLUDED.title,
    sku = EXCLUDED.sku,
    category_id = EXCLUDED.category_id,
    collections = EXCLUDED.collections,
    subject = EXCLUDED.subject,
    short_description = EXCLUDED.short_description,
    description = EXCLUDED.description,
    regular_price = EXCLUDED.regular_price,
    sale_price = EXCLUDED.sale_price,
    badge = EXCLUDED.badge,
    fabric = EXCLUDED.fabric,
    fit_notes = EXCLUDED.fit_notes,
    colors = EXCLUDED.colors,
    sizes = EXCLUDED.sizes,
    status = EXCLUDED.status,
    seo_title = EXCLUDED.seo_title,
    meta_description = EXCLUDED.meta_description,
    image_alt = EXCLUDED.image_alt,
    updated_at = NOW();

  -- Collect image IDs to retain and prune obsolete images atomically
  SELECT COALESCE(array_agg(elem->>'id'), ARRAY[]::TEXT[])
    INTO v_keep_image_ids
  FROM jsonb_array_elements(COALESCE(p_images, '[]'::JSONB)) AS elem
  WHERE NULLIF(elem->>'id', '') IS NOT NULL;

  DELETE FROM public.product_images
  WHERE product_id = v_product_id
    AND NOT (id = ANY(v_keep_image_ids));

  -- Upsert product images
  INSERT INTO public.product_images (id, product_id, url, alt_text, is_primary, sort_order)
  SELECT
    elem->>'id',
    v_product_id,
    elem->>'url',
    COALESCE(elem->>'alt_text', ''),
    COALESCE((elem->>'is_primary')::BOOLEAN, FALSE),
    COALESCE((elem->>'sort_order')::INTEGER, 0)
  FROM jsonb_array_elements(COALESCE(p_images, '[]'::JSONB)) AS elem
  ON CONFLICT (id) DO UPDATE SET
    url = EXCLUDED.url,
    alt_text = EXCLUDED.alt_text,
    is_primary = EXCLUDED.is_primary,
    sort_order = EXCLUDED.sort_order;

  GET DIAGNOSTICS v_images_count = ROW_COUNT;

  -- Safely handle removed variants:
  --   * If referenced by any order_items row -> mark inactive (preserves order history)
  --   * If unreferenced -> delete (cascades unused inventory row and frees SKU/size/color)
  SELECT COALESCE(array_agg(elem->>'id'), ARRAY[]::TEXT[])
    INTO v_keep_variant_ids
  FROM jsonb_array_elements(COALESCE(p_variants, '[]'::JSONB)) AS elem
  WHERE NULLIF(elem->>'id', '') IS NOT NULL;

  UPDATE public.product_variants pv
  SET is_active = FALSE,
      updated_at = NOW()
  WHERE pv.product_id = v_product_id
    AND NOT (pv.id = ANY(v_keep_variant_ids))
    AND EXISTS (
      SELECT 1 FROM public.order_items oi WHERE oi.variant_id = pv.id
    );
  GET DIAGNOSTICS v_deactivated_count = ROW_COUNT;

  DELETE FROM public.product_variants pv
  WHERE pv.product_id = v_product_id
    AND NOT (pv.id = ANY(v_keep_variant_ids))
    AND NOT EXISTS (
      SELECT 1 FROM public.order_items oi WHERE oi.variant_id = pv.id
    );

  -- Upsert product variants
  INSERT INTO public.product_variants (
    id,
    product_id,
    sku,
    size,
    color,
    regular_price,
    sale_price,
    is_active,
    updated_at
  )
  SELECT
    elem->>'id',
    v_product_id,
    elem->>'sku',
    elem->>'size',
    COALESCE(NULLIF(elem->>'color', ''), 'Default'),
    (elem->>'regular_price')::NUMERIC(10, 2),
    CASE WHEN NULLIF(elem->>'sale_price', '') IS NOT NULL THEN (elem->>'sale_price')::NUMERIC(10, 2) ELSE NULL END,
    COALESCE((elem->>'is_active')::BOOLEAN, TRUE),
    NOW()
  FROM jsonb_array_elements(COALESCE(p_variants, '[]'::JSONB)) AS elem
  ON CONFLICT (id) DO UPDATE SET
    sku = EXCLUDED.sku,
    size = EXCLUDED.size,
    color = EXCLUDED.color,
    regular_price = EXCLUDED.regular_price,
    sale_price = EXCLUDED.sale_price,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

  GET DIAGNOSTICS v_variants_count = ROW_COUNT;

  -- Upsert inventory records (unique on variant_id)
  INSERT INTO public.inventory (
    id,
    variant_id,
    quantity_available,
    low_stock_threshold,
    updated_at
  )
  SELECT
    elem->>'id',
    elem->>'variant_id',
    GREATEST(0, COALESCE((elem->>'quantity_available')::INTEGER, 0)),
    GREATEST(0, COALESCE((elem->>'low_stock_threshold')::INTEGER, 5)),
    NOW()
  FROM jsonb_array_elements(COALESCE(p_inventory, '[]'::JSONB)) AS elem
  ON CONFLICT (variant_id) DO UPDATE SET
    quantity_available = EXCLUDED.quantity_available,
    low_stock_threshold = EXCLUDED.low_stock_threshold,
    updated_at = NOW();

  GET DIAGNOSTICS v_inventory_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'product_id', v_product_id,
    'images_count', v_images_count,
    'variants_count', v_variants_count,
    'inventory_count', v_inventory_count,
    'deactivated_variants', v_deactivated_count
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Atomic Order Creation RPC (customer upsert + order + order_items)
--    Preserves existing authenticated user_id on customers row.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_order_with_items(
  p_customer JSONB,
  p_order JSONB,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id TEXT;
  v_customer_user_id UUID;
  v_order_user_id UUID;
  v_order_row public.orders;
BEGIN
  IF jsonb_typeof(COALESCE(p_items, '[]'::JSONB)) <> 'array'
     OR jsonb_array_length(COALESCE(p_items, '[]'::JSONB)) = 0 THEN
    RAISE EXCEPTION 'Order must include at least one item';
  END IF;

  v_customer_user_id := CASE
    WHEN NULLIF(p_customer->>'user_id', '') IS NOT NULL THEN (p_customer->>'user_id')::UUID
    ELSE NULL
  END;

  v_order_user_id := CASE
    WHEN NULLIF(p_order->>'user_id', '') IS NOT NULL THEN (p_order->>'user_id')::UUID
    ELSE NULL
  END;

  -- Upsert customer by email while preserving any previously linked user_id
  INSERT INTO public.customers (
    id,
    user_id,
    full_name,
    email,
    phone,
    created_at,
    updated_at
  )
  VALUES (
    p_customer->>'id',
    v_customer_user_id,
    p_customer->>'full_name',
    lower(p_customer->>'email'),
    NULLIF(p_customer->>'phone', ''),
    COALESCE(NULLIF(p_customer->>'created_at', '')::TIMESTAMPTZ, NOW()),
    COALESCE(NULLIF(p_customer->>'updated_at', '')::TIMESTAMPTZ, NOW())
  )
  ON CONFLICT (email) DO UPDATE SET
    user_id = COALESCE(EXCLUDED.user_id, public.customers.user_id),
    full_name = EXCLUDED.full_name,
    phone = COALESCE(EXCLUDED.phone, public.customers.phone),
    updated_at = NOW()
  RETURNING id INTO v_customer_id;

  -- Insert order referencing canonical customer id and authenticated user_id (if present)
  INSERT INTO public.orders (
    id,
    order_number,
    customer_id,
    user_id,
    customer_name,
    customer_email,
    customer_phone,
    shipping_address,
    shipping_city,
    shipping_state,
    shipping_zip,
    shipping_country,
    subtotal,
    discount_total,
    shipping_amount,
    tax_amount,
    total_amount,
    currency,
    payment_method,
    payment_status,
    order_status,
    payment_reference_id,
    tracking_number,
    notes,
    created_at,
    updated_at
  )
  VALUES (
    p_order->>'id',
    p_order->>'order_number',
    v_customer_id,
    v_order_user_id,
    p_order->>'customer_name',
    lower(p_order->>'customer_email'),
    COALESCE(p_order->>'customer_phone', ''),
    p_order->>'shipping_address',
    p_order->>'shipping_city',
    upper(p_order->>'shipping_state'),
    p_order->>'shipping_zip',
    COALESCE(NULLIF(p_order->>'shipping_country', ''), 'US'),
    (p_order->>'subtotal')::NUMERIC(10, 2),
    COALESCE((p_order->>'discount_total')::NUMERIC(10, 2), 0),
    COALESCE((p_order->>'shipping_amount')::NUMERIC(10, 2), 0),
    COALESCE((p_order->>'tax_amount')::NUMERIC(10, 2), 0),
    (p_order->>'total_amount')::NUMERIC(10, 2),
    COALESCE(NULLIF(p_order->>'currency', ''), 'USD'),
    p_order->>'payment_method',
    'pending',
    'Pending',
    NULLIF(p_order->>'payment_reference_id', ''),
    NULLIF(p_order->>'tracking_number', ''),
    COALESCE(p_order->>'notes', ''),
    COALESCE(NULLIF(p_order->>'created_at', '')::TIMESTAMPTZ, NOW()),
    COALESCE(NULLIF(p_order->>'updated_at', '')::TIMESTAMPTZ, NOW())
  )
  RETURNING * INTO v_order_row;

  -- Insert all order line items atomically
  INSERT INTO public.order_items (
    id,
    order_id,
    product_id,
    variant_id,
    product_title,
    product_image,
    sku,
    size,
    color,
    quantity,
    unit_price,
    discount_amount,
    line_total
  )
  SELECT
    elem->>'id',
    v_order_row.id,
    NULLIF(elem->>'product_id', ''),
    NULLIF(elem->>'variant_id', ''),
    elem->>'product_title',
    COALESCE(elem->>'product_image', ''),
    elem->>'sku',
    elem->>'size',
    COALESCE(NULLIF(elem->>'color', ''), 'Default'),
    (elem->>'quantity')::INTEGER,
    (elem->>'unit_price')::NUMERIC(10, 2),
    COALESCE((elem->>'discount_amount')::NUMERIC(10, 2), 0),
    (elem->>'line_total')::NUMERIC(10, 2)
  FROM jsonb_array_elements(p_items) AS elem;

  RETURN to_jsonb(v_order_row);
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Atomic Payment Finalization & Inventory Deduction RPC
--    Locks order row, verifies provider/reference/currency/amount/idempotency,
--    locks inventory rows in deterministic order, checks all stock before any
--    deduction, records payment transaction, and marks order paid atomically.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalize_paid_order(
  p_order_id TEXT,
  p_provider TEXT,
  p_provider_order_id TEXT,
  p_provider_transaction_id TEXT,
  p_idempotency_key TEXT,
  p_event_type TEXT,
  p_amount NUMERIC,
  p_currency TEXT DEFAULT 'USD',
  p_raw_payload JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_updated_order public.orders;
  v_existing_tx_id TEXT;
  v_req RECORD;
  v_inv_qty INTEGER;
  v_tx_id TEXT;
  v_provider TEXT := lower(btrim(COALESCE(p_provider, '')));
  v_currency TEXT := upper(btrim(COALESCE(p_currency, '')));
  v_ref_order_id TEXT := NULLIF(btrim(COALESCE(p_provider_order_id, '')), '');
  v_ref_tx_id TEXT := NULLIF(btrim(COALESCE(p_provider_transaction_id, '')), '');
BEGIN
  IF NULLIF(btrim(COALESCE(p_order_id, '')), '') IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF NULLIF(btrim(COALESCE(p_idempotency_key, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Idempotency key is required';
  END IF;

  -- 1. Lock the order row first so concurrent captures/webhooks serialize cleanly
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  -- 2. Check payment idempotency (existing transaction key or already paid order)
  SELECT id INTO v_existing_tx_id
  FROM public.payment_transactions
  WHERE idempotency_key = p_idempotency_key
  LIMIT 1;

  IF v_existing_tx_id IS NOT NULL OR v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object(
      'status', 'already_processed',
      'order', to_jsonb(v_order)
    );
  END IF;

  -- 3. Validate provider matches order's chosen payment method
  IF v_provider <> lower(v_order.payment_method) THEN
    RETURN jsonb_build_object(
      'status', 'provider_mismatch',
      'message', format('Expected payment provider %s, received %s', v_order.payment_method, v_provider),
      'order', to_jsonb(v_order)
    );
  END IF;

  -- 4. Validate stored provider checkout reference matches when present
  IF NULLIF(btrim(COALESCE(v_order.payment_reference_id, '')), '') IS NOT NULL THEN
    IF v_ref_order_id IS NULL OR v_ref_order_id <> v_order.payment_reference_id THEN
      RETURN jsonb_build_object(
        'status', 'reference_mismatch',
        'message', 'Payment reference does not match stored order reference',
        'order', to_jsonb(v_order)
      );
    END IF;
  END IF;

  -- 5. Validate currency (USD only) and exact captured amount
  IF v_currency <> 'USD' OR v_order.currency <> 'USD' THEN
    RETURN jsonb_build_object(
      'status', 'currency_mismatch',
      'message', format('Expected USD currency, received %s', COALESCE(NULLIF(v_currency, ''), 'empty')),
      'order', to_jsonb(v_order)
    );
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR abs(p_amount - v_order.total_amount) > 0.01 THEN
    RETURN jsonb_build_object(
      'status', 'amount_mismatch',
      'message', format('Expected amount %s USD, received %s USD', v_order.total_amount, COALESCE(p_amount, 0)),
      'order', to_jsonb(v_order)
    );
  END IF;

  -- 6. Lock all purchased inventory rows in deterministic ascending order
  --    and verify every variant has sufficient stock BEFORE deducting any row.
  FOR v_req IN
    SELECT
      oi.variant_id,
      SUM(oi.quantity)::INTEGER AS total_qty,
      MIN(oi.sku) AS sample_sku
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.variant_id IS NOT NULL
    GROUP BY oi.variant_id
    ORDER BY oi.variant_id ASC
  LOOP
    SELECT quantity_available INTO v_inv_qty
    FROM public.inventory
    WHERE variant_id = v_req.variant_id
    FOR UPDATE;

    IF NOT FOUND OR v_inv_qty < v_req.total_qty THEN
      RETURN jsonb_build_object(
        'status', 'insufficient_stock',
        'message', format('Insufficient inventory for %s', v_req.sample_sku),
        'order', to_jsonb(v_order)
      );
    END IF;
  END LOOP;

  -- 7. Deduct inventory for every purchased variant within the same transaction
  FOR v_req IN
    SELECT
      oi.variant_id,
      SUM(oi.quantity)::INTEGER AS total_qty
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.variant_id IS NOT NULL
    GROUP BY oi.variant_id
    ORDER BY oi.variant_id ASC
  LOOP
    UPDATE public.inventory
    SET quantity_available = quantity_available - v_req.total_qty,
        updated_at = NOW()
    WHERE variant_id = v_req.variant_id;
  END LOOP;

  -- 8. Record verified payment transaction (unique idempotency_key enforces dedup)
  v_tx_id := 'tx-' || (extract(epoch FROM clock_timestamp()) * 1000)::BIGINT::TEXT || '-' || substr(md5(random()::TEXT), 1, 6);

  INSERT INTO public.payment_transactions (
    id,
    order_id,
    provider,
    provider_order_id,
    provider_transaction_id,
    idempotency_key,
    event_type,
    amount,
    currency,
    status,
    raw_payload,
    created_at
  )
  VALUES (
    v_tx_id,
    p_order_id,
    v_provider,
    v_ref_order_id,
    v_ref_tx_id,
    p_idempotency_key,
    COALESCE(NULLIF(p_event_type, ''), 'PAYMENT_VERIFIED'),
    round(p_amount, 2),
    'USD',
    'paid',
    COALESCE(p_raw_payload, '{}'::JSONB),
    NOW()
  );

  -- 9. Update order status to Paid
  UPDATE public.orders
  SET payment_status = 'paid',
      order_status = 'Paid',
      payment_reference_id = COALESCE(v_ref_tx_id, v_ref_order_id, payment_reference_id),
      updated_at = NOW()
  WHERE id = p_order_id
  RETURNING * INTO v_updated_order;

  RETURN jsonb_build_object(
    'status', 'paid',
    'order', to_jsonb(v_updated_order)
  );
EXCEPTION
  WHEN unique_violation THEN
    -- Concurrent duplicate payment transaction key
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    RETURN jsonb_build_object(
      'status', 'already_processed',
      'order', to_jsonb(v_order)
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Lock down ALL privileged RPCs strictly to service_role
--    (preserves existing decrement_variant_stock & handle_new_user restrictions)
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.upsert_product_bundle(JSONB, JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_product_bundle(JSONB, JSONB, JSONB, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.create_order_with_items(JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_items(JSONB, JSONB, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_paid_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_paid_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.decrement_variant_stock(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_variant_stock(TEXT, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Hardened profiles update protection (Phase 4)
--    Customers may ONLY update safe columns (full_name, phone, updated_at).
--    Prevents changing role or email via three independent layers:
--      1. Column-level GRANTs for authenticated role
--      2. RLS WITH CHECK policy verifying role & email stay unchanged
--      3. BEFORE UPDATE trigger rejecting unauthorized role/email changes
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.email IS DISTINCT FROM OLD.email)
     AND current_setting('role', TRUE) NOT IN ('service_role', 'postgres')
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized modification of protected profile fields';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_protect_role ON public.profiles;
CREATE TRIGGER trg_profiles_protect_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone, updated_at) ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
    AND email = (SELECT p.email FROM public.profiles p WHERE p.id = auth.uid())
  );
