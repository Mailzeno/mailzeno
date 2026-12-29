import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Email link confirmation. Verifies the token hash from an account email
 * (for example a password reset) on the server so the session is stored in
 * cookies, then redirects to the requested in-app page.
 */

const ALLOWED_TYPES: EmailOtpType[] = [
  "recovery",
  "signup",
  "invite",
  "magiclink",
  "email",
  "email_change",
];

function safeNext(next: string | null): string {
  if (!next) return "/dashboard";
  // Only allow relative in-app paths to prevent open redirects.
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return "/dashboard";
  }
  return next;
}

export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeNext(searchParams.get("next"));

  if (tokenHash && type && ALLOWED_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  const failurePath =
    type === "recovery"
      ? "/reset?error=invalid_or_expired_link"
      : "/login?error=invalid_or_expired_link";
  return NextResponse.redirect(`${origin}${failurePath}`);
}
