import type { NextRequest } from "next/server";

// Custom "Login with Google" flow (NOT Supabase's Google provider, so the
// Google consent screen shows MailZeno / mailzeno.dev instead of the
// Supabase project domain). Server-only: never import from client code.

export const GOOGLE_LOGIN_COOKIE = "google_login_oauth";
export const GOOGLE_LOGIN_COOKIE_PATH = "/api/auth/google";
export const GOOGLE_LOGIN_MAX_AGE_MS = 10 * 60 * 1000;

export type GoogleLoginCookiePayload = {
  state: string;
  codeVerifier: string;
  redirectTo: string;
  createdAt: number;
};

export function getAppUrl(req: NextRequest): string {
  const requestOrigin = `${req.nextUrl.protocol}//${req.nextUrl.host}`;
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  if (fromEnv) {
    const trimmed = fromEnv.trim().replace(/\/$/, "");
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }

    if (/^localhost(?::\d+)?$/i.test(trimmed)) {
      return `http://${trimmed}`;
    }

    return `https://${trimmed}`;
  }

  return requestOrigin;
}

// Only allow local paths as post-login targets (no open redirect).
export function safeRedirectPath(raw: string | null | undefined): string {
  if (!raw) return "/dashboard";
  const value = raw.trim();
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  ) {
    return "/dashboard";
  }
  return value;
}

export function parseGoogleLoginCookie(
  raw: string | undefined,
): GoogleLoginCookiePayload | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as GoogleLoginCookiePayload;
    if (
      !parsed?.state ||
      !parsed?.codeVerifier ||
      typeof parsed?.createdAt !== "number"
    ) {
      return null;
    }
    return {
      ...parsed,
      redirectTo: safeRedirectPath(parsed.redirectTo),
    };
  } catch {
    return null;
  }
}

export function googleLoginCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: GOOGLE_LOGIN_COOKIE_PATH,
    maxAge: maxAgeSeconds,
  };
}
