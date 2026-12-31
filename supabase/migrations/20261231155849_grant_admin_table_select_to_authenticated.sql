-- Restore the table privilege required for the existing admin-only SELECT RLS policy.
-- RLS remains enabled and continues to restrict visible rows to public.is_admin().
GRANT SELECT ON TABLE public.admins TO authenticated;
