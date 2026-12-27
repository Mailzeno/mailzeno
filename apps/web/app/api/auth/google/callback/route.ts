import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendWelcomeEmail } from "@/lib/services/system-email.service";
import {
  GOOGLE_LOGIN_COOKIE,
  GOOGLE_LOGIN_MAX_AGE_MS,
  getAppUrl,
  googleLoginCookieOptions,
  parseGoogleLoginCookie,
} from "@/lib/auth/google-login";

export const runtime = "nodejs";

type GoogleTokenResponse = {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
};

type GoogleUserInfo = {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
};

function loginError(req: NextRequest, error: string) {
  const res = NextResponse.redirect(
    new URL(`/login?error=${error}`, req.url),
  );
  res.cookies.set(GOOGLE_LOGIN_COOKIE, "", googleLoginCookieOptions(0));
  return res;
}

function statesMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(req: NextRequest) {
  const cookieStore = await cookies();

  if (req.nextUrl.searchParams.get("error")) {
    return loginError(req, "google_login_cancelled");
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const oauthCookie = parseGoogleLoginCookie(
    cookieStore.get(GOOGLE_LOGIN_COOKIE)?.value,
  );

  if (!code || !state || !oauthCookie) {
    return loginError(req, "google_oauth_invalid_request");
  }

  if (
    !statesMatch(state, oauthCookie.state) ||
    Date.now() - oauthCookie.createdAt > GOOGLE_LOGIN_MAX_AGE_MS
  ) {
    return loginError(req, "google_oauth_state_mismatch");
  }

  const clientId = process.env.GOOGLE_LOGIN_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_LOGIN_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return loginError(req, "google_oauth_not_configured");
  }

  const redirectUri = `${getAppUrl(req)}/api/auth/google/callback`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: oauthCookie.codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    return loginError(req, "google_token_exchange_failed");
  }

  const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
  if (!tokenData.access_token) {
    return loginError(req, "google_token_exchange_failed");
  }

  const profileRes = await fetch(
    "https://openidconnect.googleapis.com/v1/userinfo",
    {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    },
  );

  if (!profileRes.ok) {
    return loginError(req, "google_userinfo_failed");
  }

  const profile = (await profileRes.json()) as GoogleUserInfo;
  const email = profile.email?.trim().toLowerCase();

  if (!email || profile.email_verified !== true) {
    return loginError(req, "google_email_not_verified");
  }

  // Create the Supabase user if this email is new. If the email already
  // exists (e.g. signed up with GitHub or password), createUser errors and
  // we simply sign that same user in below — no duplicate account.
  const { data: createdUser } = await supabaseAdmin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: {
      full_name: profile.name || email.split("@")[0],
      name: profile.name,
      avatar_url: profile.picture,
      picture: profile.picture,
      google_sub: profile.sub,
    },
  });

  if (createdUser?.user) {
    // New account: one-time welcome email (de-duplicated server-side).
    await sendWelcomeEmail({
      id: createdUser.user.id,
      email,
      name: profile.name,
    }).catch(() => {});
  }

  // Mint a one-time magic-link token for this user and redeem it
  // server-side, so the browser gets a normal Supabase session cookie
  // (same as GitHub/password login) without any email being sent.
  const { data: linkData, error: linkError } =
    await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });

  const tokenHash = linkData?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    return loginError(req, "google_session_failed");
  }

  const cookiesToSet: {
    name: string;
    value: string;
    options: CookieOptions;
  }[] = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(newCookies) {
          newCookies.forEach(({ name, value, options }) => {
            cookiesToSet.push({ name, value, options });
          });
        },
      },
    },
  );

  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: tokenHash,
  });

  if (verifyError) {
    return loginError(req, "google_session_failed");
  }

  const res = NextResponse.redirect(
    new URL(oauthCookie.redirectTo, req.url),
  );
  cookiesToSet.forEach(({ name, value, options }) =>
    res.cookies.set(name, value, options),
  );
  res.cookies.set(GOOGLE_LOGIN_COOKIE, "", googleLoginCookieOptions(0));
  return res;
}
