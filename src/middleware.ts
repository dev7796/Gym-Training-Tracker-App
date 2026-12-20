/**
 * Runs before every page and API request.
 *
 *   1. Forces HTTPS in production.
 *   2. Sets a strict Content-Security-Policy with a fresh nonce per request.
 *   3. Refreshes the Supabase session and rewrites its cookies as HTTP-only.
 *   4. Sends signed-out visitors away from /trainer and /trainee.
 *
 * Role checks (trainer vs trainee) are done in the page layouts and again
 * in every server action, API route and RLS policy. This file only checks
 * "signed in or not".
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { sameHostUrl } from "@/lib/request-url";
import { AUTH_COOKIE_OPTIONS } from "@/lib/supabase/cookies";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const IS_PRODUCTION = process.env.NODE_ENV === "production";

const PROTECTED_PREFIXES = ["/trainer", "/trainee", "/dashboard"];
const SIGNED_OUT_ONLY = ["/login", "/signup"];

function buildCsp(nonce: string): string {
  let supabaseHttp = "";
  let supabaseWs = "";
  try {
    const url = new URL(SUPABASE_URL);
    supabaseHttp = url.origin;
    supabaseWs = `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`;
  } catch {
    // Supabase not configured yet: leave it out.
  }

  return [
    "default-src 'self'",
    // Next.js adds this nonce to its own scripts. 'strict-dynamic' lets those load the rest.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${IS_PRODUCTION ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:", // trainers can link an https picture for a custom exercise
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseHttp} ${supabaseWs} https://challenges.cloudflare.com`.replace(/\s+/g, " "),
    "frame-src https://challenges.cloudflare.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(IS_PRODUCTION ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export async function middleware(request: NextRequest) {
  // 1. HTTPS only. (Vercel sets x-forwarded-proto.) A production build run
  //    on your own machine with `npm start` is left alone.
  const isLocalhost = ["localhost", "127.0.0.1", "[::1]"].includes(request.nextUrl.hostname);
  if (IS_PRODUCTION && !isLocalhost && request.headers.get("x-forwarded-proto") === "http") {
    const secureUrl = request.nextUrl.clone();
    secureUrl.protocol = "https:";
    return NextResponse.redirect(secureUrl, 308);
  }

  // 2. CSP with a per-request nonce.
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return response;

  // 3. Refresh the session. Cookies are re-written HTTP-only.
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, cacheHeaders) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request: { headers: requestHeaders } });
        response.headers.set("Content-Security-Policy", csp);
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, { ...options, ...AUTH_COOKIE_OPTIONS });
        }
        // Stops a CDN from caching a response that carries someone's session.
        // The library sends these headers with the first cookie write only, so
        // set a safe default every time and let its own values win when present.
        response.headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0");
        for (const [key, headerValue] of Object.entries(cacheHeaders ?? {})) {
          response.headers.set(key, headerValue);
        }
      },
    },
  });

  // getUser() verifies the token with Supabase. Do not replace it with getSession().
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 4. Signed in or not.
  const path = request.nextUrl.pathname;
  const redirectTo = (pathname: string, search = "") => {
    const redirect = NextResponse.redirect(sameHostUrl(request, pathname, search));
    // Keep any refreshed session cookies on the redirect.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  if (!user && PROTECTED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
    return redirectTo("/login", `?next=${encodeURIComponent(path)}`);
  }
  if (user && SIGNED_OUT_ONLY.includes(path)) {
    return redirectTo("/dashboard");
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static files, images and the PWA files.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|offline.html|manifest.webmanifest|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt)$).*)",
  ],
};
