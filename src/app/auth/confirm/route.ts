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

  const target = request.nextUrl.clone();
  target.search = "";

  const supabase = await createClient();
  let failed = true;

  if (tokenHash && type && OTP_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    failed = Boolean(error);
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failed = Boolean(error);
  }

  if (failed) {
    target.pathname = "/login";
    target.search = "?error=link";
    return NextResponse.redirect(target);
  }

  if (next) {
    target.pathname = next;
    return NextResponse.redirect(target);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
    : { data: null };
  target.pathname = homeFor((profile?.role as UserRole | undefined) ?? "trainee");
  return NextResponse.redirect(target);
}
