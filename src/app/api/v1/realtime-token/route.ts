/**
 * GET /api/v1/realtime-token
 *
 * The session cookies are HTTP-only, so the browser cannot read its own
 * token. Supabase Realtime needs one to apply Row-Level Security, so this
 * hands the page the short-lived ACCESS token (about one hour). The
 * long-lived refresh token never leaves the cookie.
 */
import { apiRoute } from "@/lib/http";
import { unauthorized } from "@/lib/errors";

export const GET = apiRoute(async ({ actor }) => {
  // The actor was already verified with auth.getUser(); this only reads the token.
  const { data } = await actor.supabase.auth.getSession();
  if (!data.session) throw unauthorized();
  return {
    accessToken: data.session.access_token,
    expiresAt: data.session.expires_at ?? null, // unix seconds
    userId: actor.userId,
  };
});
