/**
 * SERVICE-ROLE client. It bypasses Row-Level Security, so keep its use tiny.
 *
 * Allowed uses (search the code for createAdminClient to audit):
 *   1. Look up a trainer's email address to send them a sign-up alert.
 *   2. The daily cron job that creates measurement reminders.
 *
 * Never use it to serve a user request that names a resource id.
 */
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertPublicEnv, publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";

export function createAdminClient(): SupabaseClient {
  assertPublicEnv();
  return createClient(publicEnv.supabaseUrl, serverEnv.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
