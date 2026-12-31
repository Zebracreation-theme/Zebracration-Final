-- Non-destructive additive migration: explicit demo/seed & data_source flags on products.
-- Never deletes or modifies existing genuine product rows.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS data_source TEXT
  CHECK (data_source IS NULL OR data_source IN ('seed', 'admin', 'provider', 'database'));

CREATE INDEX IF NOT EXISTS idx_products_is_demo_status
  ON public.products (is_demo, status);
