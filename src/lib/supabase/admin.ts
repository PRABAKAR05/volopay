import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServiceRoleKey, getSupabaseUrl } from "@/lib/env";

let adminClient: SupabaseClient | null = null;

/**
 * Server-only Supabase client using the service role.
 * NEVER import this module from a Client Component and never return its data raw.
 * Every caller must perform its own authorization check before using this client.
 */
export function createAdminClient(): SupabaseClient {
  if (!adminClient) {
    adminClient = createClient(getSupabaseUrl(), getSupabaseServiceRoleKey(), {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
      global: {
        headers: { "X-Client-Info": "quoteflow-server" },
      },
    });
  }
  return adminClient;
}
