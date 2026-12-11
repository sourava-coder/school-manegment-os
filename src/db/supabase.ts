import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedSupabaseClient: SupabaseClient | null = null;

/**
 * Returns a server-side Supabase client initialized from environment secrets.
 * Credentials are strictly read from process.env and never exposed to browsers.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  if (cachedSupabaseClient) return cachedSupabaseClient;

  const url = process.env['SUPABASE_URL']?.trim();
  const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY']?.trim();

  if (
    !url ||
    !serviceKey ||
    url.includes('YOUR_PROJECT_REF') ||
    serviceKey.includes('YOUR_SUPABASE_SERVICE_ROLE_KEY')
  ) {
    return null;
  }

  cachedSupabaseClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedSupabaseClient;
}
