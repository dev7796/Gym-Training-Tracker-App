/**
 * Landing point for the links in Supabase emails (verify email, reset
 * password). It trades the one-time token for a session cookie, then
 * sends the user on.
 *
 * Works with both link styles:
 *   ?token_hash=...&type=email|recovery   (recommended, works on any device)
 *   ?code=...                             (PKCE, same browser only)
 */
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { homeFor } from "@/lib/auth";
import { sameHostUrl } from "@/lib/request-url";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/types";

const OTP_TYPES = new Set<EmailOtpType>(["signup", "email", "recovery", "invite", "magiclink", "email_change"]);

/** Only same-site paths. Blocks open redirects such as ?next=//evil.example */
function safeNext(value: string | null): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  return value;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  const supabase = await createClient();
  let failed = true;

  if (tokenHash && type && OTP_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    failed = Boolean(error);
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failed = Boolean(error);
  }

  // Stay on the host the visitor used, so the new session cookie comes along.
  if (failed) return NextResponse.redirect(sameHostUrl(request, "/login", "?error=link"));
  if (next) return NextResponse.redirect(sameHostUrl(request, next));

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
    : { data: null };
  return NextResponse.redirect(sameHostUrl(request, homeFor((profile?.role as UserRole | undefined) ?? "trainee")));
}
