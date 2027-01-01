-- 1. Add customer photo review support on product_reviews
ALTER TABLE public.product_reviews
  ADD COLUMN IF NOT EXISTS photo_urls text[] NOT NULL DEFAULT '{}';

-- 2. Saved US shipping addresses for authenticated customer accounts
CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Home' CHECK (char_length(btrim(label)) BETWEEN 1 AND 40),
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 100),
  phone text NOT NULL DEFAULT '' CHECK (char_length(phone) <= 30),
  address text NOT NULL CHECK (char_length(btrim(address)) BETWEEN 4 AND 200),
  city text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 2 AND 80),
  state text NOT NULL CHECK (char_length(btrim(state)) = 2),
  zip text NOT NULL CHECK (zip ~ '^\d{5}(-\d{4})?$'),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_addresses_user_id
  ON public.customer_addresses (user_id, is_default DESC, updated_at DESC);

DROP TRIGGER IF EXISTS trg_customer_addresses_updated ON public.customer_addresses;
CREATE TRIGGER trg_customer_addresses_updated
  BEFORE UPDATE ON public.customer_addresses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.customer_addresses FROM anon;

DROP POLICY IF EXISTS "Users read own saved addresses" ON public.customer_addresses;
CREATE POLICY "Users read own saved addresses"
  ON public.customer_addresses
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Users insert own saved addresses" ON public.customer_addresses;
CREATE POLICY "Users insert own saved addresses"
  ON public.customer_addresses
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own saved addresses" ON public.customer_addresses;
CREATE POLICY "Users update own saved addresses"
  ON public.customer_addresses
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own saved addresses" ON public.customer_addresses;
CREATE POLICY "Users delete own saved addresses"
  ON public.customer_addresses
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());
