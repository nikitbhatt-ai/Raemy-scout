import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { requireEnv } from './env';

let client: SupabaseClient | null = null;

/**
 * Server-side Supabase client using the service-role key.
 * Never import this into client components — the service-role key must stay server-side.
 */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  client = createClient(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false } },
  );
  return client;
}
