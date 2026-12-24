import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  GOOGLE_LOGIN_COOKIE,
  getAppUrl,
  googleLoginCookieOptions,
  safeRedirectPath,
} from "@/lib/auth/google-login";

export const runtime = "nodejs";

// Starts the custom Google login flow. Uses MailZeno's own OAuth client
// (GOOGLE_LOGIN_CLIENT_ID), so Google's consent screen shows "MailZeno"
// instead of the Supabase project domain.
export async function GET(req: NextRequest) {
  const clientId = process.env.GOOGLE_LOGIN_CLIENT_ID;
  if (!clientId) {
    return NextResponse.redirect(
      new URL("/login?error=google_oauth_not_configured", req.url),
    );
  }

  const redirectTo = safeRedirectPath(
    req.nextUrl.searchParams.get("redirect"),
  );

  const state = crypto.randomBytes(24).toString("hex");
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const cookieStore = await cookies();
  cookieStore.set(
    GOOGLE_LOGIN_COOKIE,
    JSON.stringify({
      state,
      codeVerifier,
      redirectTo,
      createdAt: Date.now(),
    }),
    googleLoginCookieOptions(10 * 60),
  );

  const redirectUri = `${getAppUrl(req)}/api/auth/google/callback`;

  const googleUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleUrl.searchParams.set("client_id", clientId);
  googleUrl.searchParams.set("redirect_uri", redirectUri);
  googleUrl.searchParams.set("response_type", "code");
  googleUrl.searchParams.set("scope", "openid email profile");
  googleUrl.searchParams.set("state", state);
  googleUrl.searchParams.set("prompt", "select_account");
  googleUrl.searchParams.set("code_challenge", codeChallenge);
  googleUrl.searchParams.set("code_challenge_method", "S256");

  return NextResponse.redirect(googleUrl);
}
