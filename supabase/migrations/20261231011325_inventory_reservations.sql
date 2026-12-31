-- =============================================================================
-- Zebra Creation — Atomic inventory reservations
-- Inventory quantity_available is physical on-hand stock.
-- quantity_reserved is the sum of active checkout holds.
-- Sellable stock is quantity_available - quantity_reserved.
-- All mutations are service_role-only SECURITY DEFINER RPCs with a fixed path.
-- =============================================================================

ALTER TABLE public.inventory
  ADD COLUMN IF NOT EXISTS quantity_reserved INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  ALTER TABLE public.inventory
    ADD CONSTRAINT inventory_quantity_reserved_nonnegative
    CHECK (quantity_reserved >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

CREATE TABLE IF NOT EXISTS public.order_inventory_reservations (
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'consumed', 'released', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (order_id, variant_id)
);

CREATE INDEX IF NOT EXISTS idx_order_inventory_reservations_expiry
  ON public.order_inventory_reservations (expires_at, order_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_order_inventory_reservations_variant_status
  ON public.order_inventory_reservations (variant_id, status);

ALTER TABLE public.order_inventory_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.order_inventory_reservations FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.order_inventory_reservations TO service_role;

-- Expiry always locks orders first, then reservation rows, then inventory rows.
-- That lock order matches reserve/release/finalize and avoids avoidable deadlocks.
CREATE OR REPLACE FUNCTION public.expire_order_inventory_reservations()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id TEXT;
  v_res RECORD;
  v_released INTEGER := 0;
BEGIN
  FOR v_order_id IN
    SELECT DISTINCT r.order_id
    FROM public.order_inventory_reservations r
    WHERE r.status = 'active'
      AND r.expires_at <= NOW()
    ORDER BY r.order_id
  LOOP
    PERFORM 1
    FROM public.orders o
    WHERE o.id = v_order_id
    FOR UPDATE;

    FOR v_res IN
      SELECT r.variant_id, r.quantity
      FROM public.order_inventory_reservations r
      WHERE r.order_id = v_order_id
        AND r.status = 'active'
        AND r.expires_at <= NOW()
      ORDER BY r.variant_id
      FOR UPDATE
    LOOP
      UPDATE public.inventory
      SET quantity_reserved = GREATEST(0, quantity_reserved - v_res.quantity),
          updated_at = NOW()
      WHERE variant_id = v_res.variant_id;

      UPDATE public.order_inventory_reservations
      SET status = 'expired',
          updated_at = NOW()
      WHERE order_id = v_order_id
        AND variant_id = v_res.variant_id
        AND status = 'active';

      v_released := v_released + 1;
    END LOOP;

    UPDATE public.orders
    SET payment_status = 'failed',
        order_status = 'Cancelled',
        updated_at = NOW()
    WHERE id = v_order_id
      AND payment_status = 'pending'
      AND order_status = 'Pending';
  END LOOP;

  RETURN v_released;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_order_inventory(
  p_order_id TEXT,
  p_ttl_minutes INTEGER DEFAULT 120
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_req RECORD;
  v_on_hand INTEGER;
  v_reserved INTEGER;
  v_item_count INTEGER := 0;
  v_expires_at TIMESTAMPTZ;
BEGIN
  IF p_ttl_minutes IS NULL OR p_ttl_minutes < 5 OR p_ttl_minutes > 240 THEN
    RAISE EXCEPTION 'Reservation TTL must be between 5 and 240 minutes';
  END IF;

  PERFORM public.expire_order_inventory_reservations();

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_order.payment_status = 'paid' OR v_order.order_status IN ('Paid', 'Processing', 'Shipped', 'Delivered') THEN
    RETURN jsonb_build_object('status', 'already_processed');
  END IF;

  IF v_order.payment_status <> 'pending' OR v_order.order_status <> 'Pending' THEN
    RETURN jsonb_build_object('status', 'not_reservable');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_inventory_reservations r
    WHERE r.order_id = p_order_id
      AND r.status = 'consumed'
  ) THEN
    RETURN jsonb_build_object('status', 'already_processed');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_inventory_reservations r
    WHERE r.order_id = p_order_id
      AND r.status = 'active'
      AND r.expires_at > NOW()
  ) THEN
    SELECT MAX(r.expires_at) INTO v_expires_at
    FROM public.order_inventory_reservations r
    WHERE r.order_id = p_order_id
      AND r.status = 'active';
    RETURN jsonb_build_object('status', 'already_reserved', 'expires_at', v_expires_at);
  END IF;

  -- First pass locks every inventory row in stable variant order and validates
  -- the whole cart before increasing any reservation count.
  FOR v_req IN
    SELECT
      oi.variant_id,
      SUM(oi.quantity)::INTEGER AS total_qty,
      MIN(oi.sku) AS sample_sku
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.variant_id IS NOT NULL
    GROUP BY oi.variant_id
    ORDER BY oi.variant_id
  LOOP
    v_item_count := v_item_count + 1;

    SELECT i.quantity_available, i.quantity_reserved
    INTO v_on_hand, v_reserved
    FROM public.inventory i
    WHERE i.variant_id = v_req.variant_id
    FOR UPDATE;

    IF NOT FOUND OR (v_on_hand - v_reserved) < v_req.total_qty THEN
      RETURN jsonb_build_object(
        'status', 'insufficient_stock',
        'sku', v_req.sample_sku,
        'message', format(
          'Insufficient available stock for %s. Please update your cart.',
          v_req.sample_sku
        )
      );
    END IF;
  END LOOP;

  IF v_item_count = 0 THEN
    RETURN jsonb_build_object('status', 'invalid_order_items');
  END IF;

  v_expires_at := NOW() + make_interval(mins => p_ttl_minutes);

  -- Second pass mutates inventory and reservation rows. The locks from the
  -- validation pass remain held until this transaction commits.
  FOR v_req IN
    SELECT
      oi.variant_id,
      SUM(oi.quantity)::INTEGER AS total_qty
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.variant_id IS NOT NULL
    GROUP BY oi.variant_id
    ORDER BY oi.variant_id
  LOOP
    UPDATE public.inventory
    SET quantity_reserved = quantity_reserved + v_req.total_qty,
        updated_at = NOW()
    WHERE variant_id = v_req.variant_id;

    INSERT INTO public.order_inventory_reservations (
      order_id, variant_id, quantity, status, expires_at, created_at, updated_at
    )
    VALUES (
      p_order_id, v_req.variant_id, v_req.total_qty, 'active', v_expires_at, NOW(), NOW()
    )
    ON CONFLICT (order_id, variant_id) DO UPDATE
    SET quantity = EXCLUDED.quantity,
        status = 'active',
        expires_at = EXCLUDED.expires_at,
        updated_at = NOW();
  END LOOP;

  RETURN jsonb_build_object('status', 'reserved', 'expires_at', v_expires_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_order_inventory(
  p_order_id TEXT,
  p_status TEXT DEFAULT 'released'
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res RECORD;
  v_released INTEGER := 0;
BEGIN
  IF p_status NOT IN ('released', 'expired') THEN
    RAISE EXCEPTION 'Reservation release status must be released or expired';
  END IF;

  PERFORM 1
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR UPDATE;

  FOR v_res IN
    SELECT r.variant_id, r.quantity
    FROM public.order_inventory_reservations r
    WHERE r.order_id = p_order_id
      AND r.status = 'active'
    ORDER BY r.variant_id
    FOR UPDATE
  LOOP
    UPDATE public.inventory
    SET quantity_reserved = GREATEST(0, quantity_reserved - v_res.quantity),
        updated_at = NOW()
    WHERE variant_id = v_res.variant_id;

    UPDATE public.order_inventory_reservations
    SET status = p_status,
        updated_at = NOW()
    WHERE order_id = p_order_id
      AND variant_id = v_res.variant_id
      AND status = 'active';

    v_released := v_released + 1;
  END LOOP;

  RETURN v_released;
END;
$$;

-- Payment finalization now requires a valid reservation. Payment amount,
-- provider, transaction reference, and idempotency checks remain enforced.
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
  v_reservation public.order_inventory_reservations;
  v_on_hand INTEGER;
  v_reserved INTEGER;
  v_tx_id TEXT;
  v_item_count INTEGER := 0;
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

  PERFORM public.expire_order_inventory_reservations();

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT id INTO v_existing_tx_id
  FROM public.payment_transactions
  WHERE idempotency_key = p_idempotency_key
     OR (
       v_ref_tx_id IS NOT NULL
       AND provider = v_provider
       AND provider_transaction_id = v_ref_tx_id
     )
  LIMIT 1;

  IF v_existing_tx_id IS NOT NULL
     OR v_order.payment_status IN ('paid', 'refunded') THEN
    RETURN jsonb_build_object(
      'status', 'already_processed',
      'order', to_jsonb(v_order)
    );
  END IF;

  IF v_order.payment_status <> 'pending' OR v_order.order_status <> 'Pending' THEN
    RETURN jsonb_build_object(
      'status', 'reservation_expired',
      'message', 'The checkout stock reservation expired or the order is no longer payable.',
      'order', to_jsonb(v_order)
    );
  END IF;

  IF v_provider <> lower(v_order.payment_method) THEN
    RETURN jsonb_build_object(
      'status', 'provider_mismatch',
      'message', format('Expected payment provider %s, received %s', v_order.payment_method, v_provider),
      'order', to_jsonb(v_order)
    );
  END IF;

  IF NULLIF(btrim(COALESCE(v_order.payment_reference_id, '')), '') IS NOT NULL THEN
    IF v_ref_order_id IS NULL OR v_ref_order_id <> v_order.payment_reference_id THEN
      RETURN jsonb_build_object(
        'status', 'reference_mismatch',
        'message', 'Payment reference does not match stored order reference',
        'order', to_jsonb(v_order)
      );
    END IF;
  END IF;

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

  -- Verify and lock each active reservation and inventory row in stable order.
  FOR v_req IN
    SELECT
      oi.variant_id,
      SUM(oi.quantity)::INTEGER AS total_qty,
      MIN(oi.sku) AS sample_sku
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.variant_id IS NOT NULL
    GROUP BY oi.variant_id
    ORDER BY oi.variant_id
  LOOP
    v_item_count := v_item_count + 1;

    SELECT r.* INTO v_reservation
    FROM public.order_inventory_reservations r
    WHERE r.order_id = p_order_id
      AND r.variant_id = v_req.variant_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_reservation.status <> 'active'
       OR v_reservation.expires_at <= NOW()
       OR v_reservation.quantity <> v_req.total_qty THEN
      RETURN jsonb_build_object(
        'status', 'reservation_expired',
        'message', format('The inventory reservation for %s is no longer valid.', v_req.sample_sku),
        'order', to_jsonb(v_order)
      );
    END IF;

    SELECT i.quantity_available, i.quantity_reserved
    INTO v_on_hand, v_reserved
    FROM public.inventory i
    WHERE i.variant_id = v_req.variant_id
    FOR UPDATE;

    IF NOT FOUND OR v_on_hand < v_req.total_qty OR v_reserved < v_req.total_qty THEN
      RETURN jsonb_build_object(
        'status', 'insufficient_stock',
        'message', format('Reserved stock is unavailable for %s.', v_req.sample_sku),
        'order', to_jsonb(v_order)
      );
    END IF;
  END LOOP;

  IF v_item_count = 0 THEN
    RETURN jsonb_build_object(
      'status', 'reservation_expired',
      'message', 'No inventory reservation was found for this order.',
      'order', to_jsonb(v_order)
    );
  END IF;

  -- Consume all holds and decrement physical on-hand stock atomically.
  FOR v_req IN
    SELECT
      oi.variant_id,
      SUM(oi.quantity)::INTEGER AS total_qty
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
      AND oi.variant_id IS NOT NULL
    GROUP BY oi.variant_id
    ORDER BY oi.variant_id
  LOOP
    UPDATE public.inventory
    SET quantity_available = quantity_available - v_req.total_qty,
        quantity_reserved = quantity_reserved - v_req.total_qty,
        updated_at = NOW()
    WHERE variant_id = v_req.variant_id;

    UPDATE public.order_inventory_reservations
    SET status = 'consumed',
        updated_at = NOW()
    WHERE order_id = p_order_id
      AND variant_id = v_req.variant_id
      AND status = 'active';
  END LOOP;

  v_tx_id := 'tx-' || (extract(epoch FROM clock_timestamp()) * 1000)::BIGINT::TEXT || '-' || substr(md5(random()::TEXT), 1, 6);

  INSERT INTO public.payment_transactions (
    id, order_id, provider, provider_order_id, provider_transaction_id,
    idempotency_key, event_type, amount, currency, status, raw_payload, created_at
  )
  VALUES (
    v_tx_id, p_order_id, v_provider, v_ref_order_id, v_ref_tx_id,
    p_idempotency_key, COALESCE(NULLIF(p_event_type, ''), 'PAYMENT_VERIFIED'),
    round(p_amount, 2), 'USD', 'paid', COALESCE(p_raw_payload, '{}'::JSONB), NOW()
  );

  UPDATE public.orders
  SET payment_status = 'paid',
      order_status = 'Paid',
      payment_reference_id = COALESCE(v_ref_tx_id, v_ref_order_id, payment_reference_id),
      updated_at = NOW()
  WHERE id = p_order_id
  RETURNING * INTO v_updated_order;

  RETURN jsonb_build_object('status', 'paid', 'order', to_jsonb(v_updated_order));
EXCEPTION
  WHEN unique_violation THEN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    RETURN jsonb_build_object('status', 'already_processed', 'order', to_jsonb(v_order));
END;
$$;

REVOKE ALL ON FUNCTION public.expire_order_inventory_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_order_inventory_reservations() TO service_role;

REVOKE ALL ON FUNCTION public.reserve_order_inventory(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_order_inventory(TEXT, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.release_order_inventory(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_order_inventory(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_paid_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_paid_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB) TO service_role;
