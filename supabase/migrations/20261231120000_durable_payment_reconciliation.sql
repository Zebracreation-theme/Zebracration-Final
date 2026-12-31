-- Durable record for provider-confirmed payments that cannot be fulfilled automatically.
-- This is additive: it does not change order or inventory state and never auto-refunds.
CREATE TABLE IF NOT EXISTS public.payment_reconciliation_cases (
  id TEXT PRIMARY KEY DEFAULT ('prc-' || gen_random_uuid()::text),
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL CHECK (provider IN ('paypal', 'stripe', 'payoneer')),
  provider_order_id TEXT,
  provider_transaction_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (status IN ('needs_review', 'resolved_fulfilled', 'refund_required', 'refunded', 'dismissed')),
  raw_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  resolution_notes TEXT,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_reconciliation_status_created
  ON public.payment_reconciliation_cases(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_reconciliation_order
  ON public.payment_reconciliation_cases(order_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_reconciliation_provider_tx
  ON public.payment_reconciliation_cases(provider, provider_transaction_id)
  WHERE provider_transaction_id IS NOT NULL;

ALTER TABLE public.payment_reconciliation_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_reconciliation_cases FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.payment_reconciliation_cases TO service_role;

CREATE OR REPLACE FUNCTION public.record_payment_reconciliation_case(
  p_order_id TEXT,
  p_provider TEXT,
  p_provider_order_id TEXT,
  p_provider_transaction_id TEXT,
  p_idempotency_key TEXT,
  p_event_type TEXT,
  p_amount NUMERIC,
  p_currency TEXT,
  p_reason TEXT,
  p_raw_payload JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_provider TEXT := lower(btrim(COALESCE(p_provider, '')));
  v_currency TEXT := upper(btrim(COALESCE(p_currency, '')));
  v_existing public.payment_reconciliation_cases;
  v_case public.payment_reconciliation_cases;
BEGIN
  IF NULLIF(btrim(COALESCE(p_order_id, '')), '') IS NULL
     OR NULLIF(btrim(COALESCE(p_idempotency_key, '')), '') IS NULL
     OR NULLIF(btrim(COALESCE(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Order, idempotency key and review reason are required';
  END IF;
  IF v_provider NOT IN ('paypal', 'stripe', 'payoneer') THEN
    RAISE EXCEPTION 'Unsupported payment provider';
  END IF;
  IF v_currency <> 'USD' OR p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid reconciliation currency or amount';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;
  IF lower(v_order.payment_method) <> v_provider
     OR v_order.currency <> 'USD'
     OR round(v_order.total_amount * 100) <> round(p_amount * 100) THEN
    RAISE EXCEPTION 'Provider, currency or amount does not match the stored order';
  END IF;
  IF NULLIF(btrim(COALESCE(v_order.payment_reference_id, '')), '') IS NOT NULL
     AND NULLIF(btrim(COALESCE(p_provider_order_id, '')), '') IS DISTINCT FROM v_order.payment_reference_id THEN
    RAISE EXCEPTION 'Provider order reference does not match the stored order';
  END IF;

  SELECT * INTO v_existing
  FROM public.payment_reconciliation_cases
  WHERE idempotency_key = p_idempotency_key
     OR (
       p_provider_transaction_id IS NOT NULL
       AND provider = v_provider
       AND provider_transaction_id = p_provider_transaction_id
     )
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.order_id <> p_order_id OR v_existing.provider <> v_provider
       OR round(v_existing.amount * 100) <> round(p_amount * 100) THEN
      RAISE EXCEPTION 'Reconciliation idempotency collision';
    END IF;
    RETURN jsonb_build_object('status', 'already_recorded', 'case', to_jsonb(v_existing));
  END IF;

  INSERT INTO public.payment_reconciliation_cases (
    order_id, provider, provider_order_id, provider_transaction_id,
    idempotency_key, event_type, amount, currency, reason, raw_payload
  ) VALUES (
    p_order_id, v_provider, NULLIF(btrim(COALESCE(p_provider_order_id, '')), ''),
    NULLIF(btrim(COALESCE(p_provider_transaction_id, '')), ''),
    p_idempotency_key, COALESCE(NULLIF(p_event_type, ''), 'PAYMENT_CONFIRMED'),
    round(p_amount, 2), 'USD', p_reason, COALESCE(p_raw_payload, '{}'::JSONB)
  )
  RETURNING * INTO v_case;

  -- Keep the customer-facing order pending instead of showing it as cancelled
  -- after a provider has positively confirmed the charge. Inventory remains unreserved.
  UPDATE public.orders
  SET payment_status = 'authorized',
      order_status = 'Pending',
      updated_at = NOW()
  WHERE id = p_order_id
    AND payment_status NOT IN ('paid', 'refunded');

  RETURN jsonb_build_object('status', 'recorded', 'case', to_jsonb(v_case));
EXCEPTION
  WHEN unique_violation THEN
    SELECT * INTO v_existing
    FROM public.payment_reconciliation_cases
    WHERE idempotency_key = p_idempotency_key
       OR (
         p_provider_transaction_id IS NOT NULL
         AND provider = v_provider
         AND provider_transaction_id = p_provider_transaction_id
       )
    LIMIT 1;
    IF FOUND AND v_existing.order_id = p_order_id AND v_existing.provider = v_provider THEN
      RETURN jsonb_build_object('status', 'already_recorded', 'case', to_jsonb(v_existing));
    END IF;
    RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.record_payment_reconciliation_case(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment_reconciliation_case(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, JSONB)
  TO service_role;


CREATE OR REPLACE FUNCTION public.resolve_payment_reconciliation_case(
  p_case_id TEXT,
  p_status TEXT,
  p_resolution_notes TEXT,
  p_resolved_by UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_case public.payment_reconciliation_cases;
BEGIN
  IF NULLIF(btrim(COALESCE(p_case_id, '')), '') IS NULL
     OR NULLIF(btrim(COALESCE(p_resolution_notes, '')), '') IS NULL
     OR char_length(btrim(p_resolution_notes)) < 3 THEN
    RAISE EXCEPTION 'Case ID and resolution notes are required';
  END IF;
  IF p_status NOT IN ('resolved_fulfilled', 'refund_required', 'refunded', 'dismissed') THEN
    RAISE EXCEPTION 'Invalid reconciliation resolution';
  END IF;

  SELECT * INTO v_case
  FROM public.payment_reconciliation_cases
  WHERE id = p_case_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;
  IF v_case.status <> 'needs_review' THEN
    RETURN jsonb_build_object('status', 'already_resolved', 'case', to_jsonb(v_case));
  END IF;

  UPDATE public.payment_reconciliation_cases
  SET status = p_status,
      resolution_notes = btrim(p_resolution_notes),
      resolved_by = p_resolved_by,
      resolved_at = NOW(),
      updated_at = NOW()
  WHERE id = p_case_id
  RETURNING * INTO v_case;

  IF p_status = 'resolved_fulfilled' THEN
    UPDATE public.orders
    SET payment_status = 'paid',
        order_status = 'Processing',
        updated_at = NOW()
    WHERE id = v_case.order_id
      AND payment_status <> 'refunded';
  ELSIF p_status = 'refunded' THEN
    UPDATE public.orders
    SET payment_status = 'refunded',
        order_status = 'Refunded',
        updated_at = NOW()
    WHERE id = v_case.order_id;
  ELSIF p_status = 'refund_required' THEN
    UPDATE public.orders
    SET payment_status = 'authorized',
        order_status = 'Pending',
        updated_at = NOW()
    WHERE id = v_case.order_id
      AND payment_status NOT IN ('paid', 'refunded');
  END IF;

  RETURN jsonb_build_object('status', 'resolved', 'case', to_jsonb(v_case));
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_payment_reconciliation_case(TEXT, TEXT, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_payment_reconciliation_case(TEXT, TEXT, TEXT, UUID)
  TO service_role;
