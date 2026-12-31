-- Admin-managed checkout promo codes (e.g. seasonal US teacher discount codes)
CREATE TABLE IF NOT EXISTS public.promo_codes (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (char_length(code) BETWEEN 3 AND 32),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 200),
  discount_type text NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  value numeric(10, 2) NOT NULL CHECK (value > 0),
  min_order_amount numeric(10, 2) NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  uses_count integer NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  starts_at timestamptz,
  expires_at timestamptz,
  is_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promo_codes_code_lower
  ON public.promo_codes (lower(code));

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

-- All promo code reads and mutations go exclusively through the Express server (service_role).
DROP POLICY IF EXISTS "Deny direct public promo reads" ON public.promo_codes;
CREATE POLICY "Deny direct public promo reads"
  ON public.promo_codes
  FOR SELECT
  TO anon, authenticated
  USING (false);
