import { createClient } from '@supabase/supabase-js';

type BrowserBuildEnv = {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_AUTH_REDIRECT_URL?: string;
};

// import.meta.env is injected by Vite in production builds and may be absent in
// Node-based tests. Only public Supabase URL/publishable-key values belong here.
const buildEnv = (import.meta as ImportMeta & { env?: BrowserBuildEnv }).env;
const projectUrl =
  buildEnv?.VITE_SUPABASE_URL?.trim() ||
  'https://kiuonxjohzoecafcpdnt.supabase.co';
const publishableKey =
  buildEnv?.VITE_SUPABASE_ANON_KEY?.trim() ||
  'sb_publishable_2R4p_tm7HDJxLSsjRbogsQ_nVE4KPqZ';

export function getCustomerAuthRedirectUrl(): string {
  const configured = buildEnv?.VITE_AUTH_REDIRECT_URL?.trim();
  if (configured) return configured;
  // Supabase logs confirm the canonical site root is an allowed production redirect.
  // App.tsx processes the PKCE code from the query string on any route, including "/".
  return 'https://zebracreation.store/';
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
