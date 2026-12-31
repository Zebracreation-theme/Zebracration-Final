-- Customer product reviews & rating breakdown
CREATE TABLE IF NOT EXISTS public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  reviewer_name text NOT NULL CHECK (char_length(btrim(reviewer_name)) BETWEEN 2 AND 80),
  educator_role text NOT NULL DEFAULT '' CHECK (char_length(educator_role) <= 80),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  fit_feedback text CHECK (fit_feedback IS NULL OR fit_feedback IN ('runs_small', 'true_to_size', 'runs_large')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  comment text NOT NULL CHECK (char_length(btrim(comment)) BETWEEN 10 AND 1500),
  verified_purchase boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_reviews_product_created
  ON public.product_reviews (product_id, created_at DESC);

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;

-- Public storefront can read published reviews; writes go strictly through the validated Express API (service_role).
DROP POLICY IF EXISTS "Public read product reviews" ON public.product_reviews;
CREATE POLICY "Public read product reviews"
  ON public.product_reviews
  FOR SELECT
  TO anon, authenticated
  USING (true);
