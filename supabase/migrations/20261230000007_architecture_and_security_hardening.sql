-- =============================================================================
-- Zebra Creation — Forward-Only Architecture & Security Hardening Migration
-- Safe to run on top of migrations 000001..000006 without losing data.
-- Fixes:
--   1. Cross-order payment transaction replay handling in finalize_paid_order()
--   2. Atomic promo code usage increment RPC (eliminates read-then-write race)
--   3. RLS & privilege parity for product_reviews and promo_codes
--   4. Case-insensitive unique promo code index & updated_at trigger
--   5. Foreign key / lookup index hygiene on customers.user_id and orders
-- =============================================================================

-- 1. Hardened indexes for common joins & case-insensitive promo code uniqueness
CREATE INDEX IF NOT EXISTS idx_customers_user_id ON public.customers (user_id);
CREATE INDEX IF NOT EXISTS idx_order_items_variant_id ON public.order_items (variant_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items (product_id);
CREATE INDEX IF NOT EXISTS idx_contact_messages_created_at ON public.contact_messages (created_at DESC);

-- Replace non-unique lowercase promo index with a strict case-insensitive unique index
DROP INDEX IF EXISTS public.idx_promo_codes_code_lower;
CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_codes_code_lower_unique
  ON public.promo_codes (lower(code));

-- Keep promo_codes.updated_at automatically maintained
DROP TRIGGER IF EXISTS trg_promo_codes_updated ON public.promo_codes;
CREATE TRIGGER trg_promo_codes_updated
  BEFORE UPDATE ON public.promo_codes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Lock down direct table privileges and align admin RLS policies on new tables
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.product_reviews, public.promo_codes FROM anon;
REVOKE SELECT ON TABLE public.promo_codes FROM anon, authenticated;

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage product reviews" ON public.product_reviews;
CREATE POLICY "Admins manage product reviews" ON public.product_reviews
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Deny direct public promo reads" ON public.promo_codes;
CREATE POLICY "Deny direct public promo reads" ON public.promo_codes
  FOR SELECT TO anon, authenticated
  USING (false);

DROP POLICY IF EXISTS "Admins manage promo codes" ON public.promo_codes;
CREATE POLICY "Admins manage promo codes" ON public.promo_codes
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 3. Atomic promo code usage increment RPC (service_role only)
CREATE OR REPLACE FUNCTION public.increment_promo_code_use(p_code TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(btrim(COALESCE(p_code, '')));
  v_uses INTEGER;
BEGIN
  IF v_code = '' THEN
    RETURN NULL;
  END IF;

  UPDATE public.promo_codes
  SET uses_count = uses_count + 1,
      updated_at = NOW()
  WHERE upper(code) = v_code
    AND (max_uses IS NULL OR uses_count < max_uses)
  RETURNING uses_count INTO v_uses;

  RETURN v_uses;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_promo_code_use(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_promo_code_use(TEXT) TO service_role;

-- 4. Reject cross-order provider transaction replays instead of returning already_processed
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
  v_existing_tx_order_id TEXT;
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

  -- 2. Check payment idempotency and reject cross-order transaction replays
  SELECT order_id INTO v_existing_tx_order_id
  FROM public.payment_transactions
  WHERE idempotency_key = p_idempotency_key
     OR (
       v_ref_tx_id IS NOT NULL
       AND provider = v_provider
       AND provider_transaction_id = v_ref_tx_id
     )
  LIMIT 1;

  IF v_existing_tx_order_id IS NOT NULL AND v_existing_tx_order_id <> p_order_id THEN
    RETURN jsonb_build_object(
      'status', 'reference_mismatch',
      'message', 'Payment transaction is already associated with a different order',
      'order', to_jsonb(v_order)
    );
  END IF;

  IF v_existing_tx_order_id IS NOT NULL OR v_order.payment_status = 'paid' THEN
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

  -- 5. Validate currency (USD only) and exact to-the-cent amount reconciliation
  IF v_currency <> 'USD' OR v_order.currency <> 'USD' THEN
    RETURN jsonb_build_object(
      'status', 'currency_mismatch',
      'message', format('Expected USD currency, received %s', COALESCE(NULLIF(v_currency, ''), 'empty')),
      'order', to_jsonb(v_order)
    );
  END IF;

  IF p_amount IS NULL
     OR p_amount <= 0
     OR round(p_amount * 100) <> round(v_order.total_amount * 100) THEN
    RETURN jsonb_build_object(
      'status', 'amount_mismatch',
      'message', format('Expected exact amount %s USD, received %s USD', v_order.total_amount, COALESCE(p_amount, 0)),
      'order', to_jsonb(v_order)
    );
  END IF;

  -- 6. Lock all purchased inventory rows in deterministic ascending order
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

  -- 8. Record verified payment transaction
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
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    RETURN jsonb_build_object(
      'status', 'already_processed',
      'order', to_jsonb(v_order)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_paid_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_paid_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB) TO service_role;
