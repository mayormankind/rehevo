import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { EmailOtpType } from "@supabase/supabase-js";

/**
 * Landing route for OAuth (Google) and emailed action links.
 * - ?code=...        → PKCE exchange (OAuth)
 * - ?token_hash=...  → direct OTP verification (branded email links)
 * - ?next=...        → explicit post-auth redirect target
 *
 * When no `next` is given (OAuth sign-ins), new users are routed to
 * /onboarding if they haven't picked a practice category yet.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next");

  const supabase = await createClient();

  const authed = code
    ? !(await supabase.auth.exchangeCodeForSession(code)).error
    : tokenHash && type
      ? !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error
      : false;

  if (!authed) {
    return NextResponse.redirect(`${origin}/login?error=auth_callback`);
  }

  let target = next ?? "/dashboard";
  if (!next) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("primary_category")
        .eq("id", user.id)
        .single();
      if (!profile?.primary_category) {
        target = "/onboarding";
      }
    }
  }

  return NextResponse.redirect(`${origin}${target}`);
}
