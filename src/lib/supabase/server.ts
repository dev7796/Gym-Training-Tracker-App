/**
 * Supabase clients for the server.
 *
 *   createClient()        the signed-in user's client (cookie session).
 *                         Every query runs under that user's RLS policies.
 *   createBearerClient()  same, but for a native app that sends
 *                         "Authorization: Bearer <access token>".
 *
 * Session cookies are HTTP-only: page JavaScript can never read the
 * refresh token. The browser gets a short-lived access token for Realtime
 * from /api/v1/realtime-token instead.
 */
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { assertPublicEnv, publicEnv } from "@/lib/env";
import { AUTH_COOKIE_OPTIONS } from "./cookies";

export async function createClient(): Promise<SupabaseClient> {
  assertPublicEnv();
  const cookieStore = await cookies();

  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, { ...options, ...AUTH_COOKIE_OPTIONS });
          }
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The middleware refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

/** For API calls from a native shell. The token is verified by the caller with auth.getUser(). */
export function createBearerClient(accessToken: string): SupabaseClient {
  assertPublicEnv();
  return createSupabaseClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/** No session at all. Used for the public trainer directory before sign-up. */
export function createAnonClient(): SupabaseClient {
  assertPublicEnv();
  return createSupabaseClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
