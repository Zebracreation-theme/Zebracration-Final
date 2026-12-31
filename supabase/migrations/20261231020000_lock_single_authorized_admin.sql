-- =============================================================================
-- Zebra Creation — Single Authorized Admin Enforcement (Forward-Only Hardening)
-- Locks RLS admin authorization strictly to verified creatixstudio9@gmail.com
-- and prevents unauthorized accounts from inserting or modifying admin rows.
-- No existing tables or customer flows are altered.
-- =============================================================================

-- 1. Tighten public.is_admin() to verify authenticated UID, verified email,
--    exact authorized admin email, and active public.admins allowlist entry.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'creatixstudio9@gmail.com'
    AND coalesce((auth.jwt() ->> 'email_verified')::boolean, FALSE) = TRUE
    AND EXISTS (
      SELECT 1
      FROM public.admins a
      WHERE a.is_active = TRUE
        AND lower(a.email) = 'creatixstudio9@gmail.com'
        AND (a.user_id = auth.uid() OR a.user_id IS NULL)
    );
$$;

-- 2. Prevent any email other than creatixstudio9@gmail.com from being granted
--    active admin status, and block direct mutations outside service_role/postgres.
CREATE OR REPLACE FUNCTION public.enforce_authorized_admin_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', TRUE) NOT IN ('service_role', 'postgres') THEN
    RAISE EXCEPTION 'Unauthorized modification of administrator records';
  END IF;

  IF NEW.is_active = TRUE AND lower(btrim(NEW.email)) <> 'creatixstudio9@gmail.com' THEN
    RAISE EXCEPTION 'Only the authorized administrator email may be active';
  END IF;

  NEW.email := lower(btrim(NEW.email));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_authorized_admin_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_admins_enforce_authorized_email ON public.admins;
CREATE TRIGGER trg_admins_enforce_authorized_email
  BEFORE INSERT OR UPDATE ON public.admins
  FOR EACH ROW EXECUTE FUNCTION public.enforce_authorized_admin_email();

-- 3. Lock down direct table writes on public.admins from anon and authenticated roles.
--    Server-side admin checks use service_role; RLS reads evaluate public.is_admin().
REVOKE ALL ON TABLE public.admins FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.admins FROM authenticated;

DROP POLICY IF EXISTS "Admins manage admins" ON public.admins;
DROP POLICY IF EXISTS "Authorized admin reads admins" ON public.admins;
CREATE POLICY "Authorized admin reads admins" ON public.admins
  FOR SELECT TO authenticated
  USING (public.is_admin());
