-- Public product image delivery with administrator-only object writes.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-media',
  'product-media',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::TEXT[]
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = TRUE,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public reads product media" ON storage.objects;
CREATE POLICY "Public reads product media"
ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id = 'product-media');

DROP POLICY IF EXISTS "Admins upload product media" ON storage.objects;
CREATE POLICY "Admins upload product media"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'product-media' AND public.is_admin());

DROP POLICY IF EXISTS "Admins update product media" ON storage.objects;
CREATE POLICY "Admins update product media"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'product-media' AND public.is_admin())
WITH CHECK (bucket_id = 'product-media' AND public.is_admin());

DROP POLICY IF EXISTS "Admins delete product media" ON storage.objects;
CREATE POLICY "Admins delete product media"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'product-media' AND public.is_admin());
