-- =============================================================================
-- Zebra Creation — Guard inventory administration against active reservations.
-- Physical on-hand stock cannot be set below the quantity already reserved for
-- active checkouts. The server uses this service_role-only RPC for admin edits.
-- =============================================================================

DO $$
BEGIN
  ALTER TABLE public.inventory
    ADD CONSTRAINT inventory_reserved_not_above_on_hand
    CHECK (quantity_reserved <= quantity_available);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_variant_inventory(
  p_variant_id TEXT,
  p_quantity_available INTEGER,
  p_low_stock_threshold INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inventory public.inventory;
BEGIN
  IF NULLIF(btrim(COALESCE(p_variant_id, '')), '') IS NULL
     OR p_quantity_available IS NULL
     OR p_quantity_available < 0
     OR p_quantity_available > 100000 THEN
    RAISE EXCEPTION 'Invalid inventory update';
  END IF;

  IF p_low_stock_threshold IS NOT NULL
     AND (p_low_stock_threshold < 0 OR p_low_stock_threshold > 10000) THEN
    RAISE EXCEPTION 'Invalid low-stock threshold';
  END IF;

  SELECT * INTO v_inventory
  FROM public.inventory
  WHERE variant_id = p_variant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF p_quantity_available < v_inventory.quantity_reserved THEN
    RETURN jsonb_build_object(
      'status', 'reserved_conflict',
      'message', format(
        'At least %s units are reserved by active checkouts. Release or let them expire before reducing physical stock below this quantity.',
        v_inventory.quantity_reserved
      ),
      'quantity_reserved', v_inventory.quantity_reserved
    );
  END IF;

  UPDATE public.inventory
  SET quantity_available = p_quantity_available,
      low_stock_threshold = COALESCE(p_low_stock_threshold, low_stock_threshold),
      updated_at = NOW()
  WHERE variant_id = p_variant_id
  RETURNING * INTO v_inventory;

  RETURN jsonb_build_object('status', 'updated', 'inventory', to_jsonb(v_inventory));
END;
$$;

REVOKE ALL ON FUNCTION public.set_variant_inventory(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_variant_inventory(TEXT, INTEGER, INTEGER) TO service_role;
