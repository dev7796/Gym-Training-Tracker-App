/**
 * Options applied to every Supabase auth cookie we write.
 * Kept in its own file so the middleware (Edge runtime) can import it.
 *
 *   httpOnly  page JavaScript cannot read the session (limits XSS damage)
 *   secure    HTTPS only in production
 *   sameSite  "lax": not sent on cross-site POSTs (CSRF protection)
 */
import type { CookieOptions } from "@supabase/ssr";

export const AUTH_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
};
