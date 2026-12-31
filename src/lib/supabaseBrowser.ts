import { createClient } from '@supabase/supabase-js';

// These are public browser credentials only. Never expose a service-role key here.
const projectUrl =
  import.meta.env.VITE_SUPABASE_URL?.trim() ||
  'https://kiuonxjohzoecafcpdnt.supabase.co';
const publishableKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ||
  'sb_publishable_2R4p_tm7HDJxLSsjRbogsQ_nVE4KPqZ';

export function getCustomerAuthRedirectUrl(): string {
  const configured = import.meta.env.VITE_AUTH_REDIRECT_URL?.trim();
  if (configured) return configured;
  if (typeof window === 'undefined') return 'https://zebracreation.store/auth/callback';
  return new URL('/auth/callback', window.location.origin).toString();
}

/**
 * Customer sign-in runs directly against Supabase Auth so passwordless and
 * Google login continue to work when the storefront is served as static assets.
 * PKCE callback handling is performed explicitly by App.tsx.
 */
export const supabaseBrowser = createClient(projectUrl, publishableKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
});
