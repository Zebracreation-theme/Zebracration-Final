-- =============================================================================
-- Zebra Creation — Real Carrier Order Tracking Columns (Forward-Only Migration)
-- Adds only the minimum fields needed on existing public.orders to store
-- verified carrier tracking state and event history from EasyPost.
-- Does NOT alter existing RLS policies, ownership rules, or customer tables.
-- =============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS tracking_carrier TEXT,
  ADD COLUMN IF NOT EXISTS tracking_status TEXT,
  ADD COLUMN IF NOT EXISTS tracking_status_detail TEXT,
  ADD COLUMN IF NOT EXISTS tracking_events JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS tracking_estimated_delivery TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tracking_last_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tracking_source TEXT,
  ADD COLUMN IF NOT EXISTS tracking_provider_id TEXT,
  ADD COLUMN IF NOT EXISTS tracking_last_error TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_tracking_number_norm
  ON public.orders (lower(btrim(tracking_number)))
  WHERE tracking_number IS NOT NULL AND btrim(tracking_number) <> '';

CREATE INDEX IF NOT EXISTS idx_orders_tracking_provider_id
  ON public.orders (tracking_provider_id)
  WHERE tracking_provider_id IS NOT NULL AND btrim(tracking_provider_id) <> '';
