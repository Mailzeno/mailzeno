import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendSystemEmail } from "@/lib/services/system-email.service";

/**
 * Password reset email. Generates a recovery link and delivers it with
 * the system password-reset template; if system email is not
 * configured, falls back to the auth provider's own reset email.
 * Always responds the same way so accounts cannot be enumerated.
 */
export async function POST(req: Request) {
  const { email } = await req.json().catch(() => ({}));
  const address = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    return NextResponse.json({ ok: true });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
  const redirectTo = `${appUrl}/reset/update-password`;

  try {
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: address,
      options: { redirectTo },
    });
    const hashedToken = data?.properties?.hashed_token;
    if (!error && hashedToken) {
      // Link to our own confirmation route, which verifies the token hash
      // server-side and stores the recovery session in cookies. The raw
      // action link instead returns tokens in the URL hash fragment, which
      // the cookie-based browser client never picks up.
      const resetLink =
        `${appUrl}/auth/confirm?token_hash=${encodeURIComponent(hashedToken)}` +
        `&type=recovery&next=${encodeURIComponent("/reset/update-password")}`;
      const result = await sendSystemEmail({
        to: address,
        templateSlug: "password-reset",
        event: "user.password_reset",
        variables: {
          name: address.split("@")[0],
          company: "MailZeno",
          reset_link: resetLink,
        },
      });
      if (result.sent) return NextResponse.json({ ok: true });
    }
  } catch (err) {
    console.error("[RESET EMAIL]", err);
  }

  // Fallback: auth provider sends its own reset email.
  try {
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(address, { redirectTo });
  } catch (err) {
    console.error("[RESET EMAIL FALLBACK]", err);
  }
  return NextResponse.json({ ok: true });
}
