import { getMissingAdminSecrets, jsonResponse } from '../../_lib/auth.ts';
import type { PagesContext } from '../../_lib/env.ts';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { env } = context;
  const missingSecrets = getMissingAdminSecrets(env);
  const envAdminConfigured = Boolean(env.ADMIN_EMAIL?.trim() && env.ADMIN_PASSWORD?.trim());
  const sessionSecretConfigured = Boolean(env.SESSION_SECRET?.trim());
  const supabaseConfigured = Boolean(env.SUPABASE_URL?.trim() && env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  const supabaseAuthConfigured = Boolean(
    env.SUPABASE_URL?.trim() &&
      (env.SUPABASE_ANON_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
  );

  // Never advertise first-run admin setup on Cloudflare Pages production when env secrets
  // are configured (or when running without a writable local store).
  return jsonResponse({
    needsSetup: false,
    supabaseConfigured,
    supabaseAuthConfigured,
    storageMode: supabaseConfigured ? 'supabase' : 'local',
    envAdminConfigured,
    sessionSecretConfigured,
    ...(missingSecrets.length > 0 ? { missingSecrets } : {}),
  });
}
