import { type NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";

// UI routes that require session auth
const protectedRoutes = ["/dashboard"];

// Auth pages
const authRoutes = ["/login", "/signup", "/reset"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = request.headers.get("host") || "";

  // Restrict api.mailzeno.dev
  if (host.startsWith("api.mailzeno.dev")) {
    // Allow only /v1 routes
    if (pathname.startsWith("/v1")) {
      return NextResponse.next();
    }

    // Block everything else on API subdomain
    return NextResponse.json(
      {
        name: "MailZeno API",
        version: "v1",
        status: "ok",
        message: "Use /v1/* endpoints",
        docs: "https://mailzeno.dev/docs",
      },
      { status: 404 },
    );
  }

  const isProtected = protectedRoutes.some((route) =>
    pathname.startsWith(route),
  );
  const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route));

  if (!isProtected && !isAuthRoute) {
    return NextResponse.next();
  }

  const user = await getSessionUser(request.headers);
  const isAuthenticated = !!user;

  // Protect dashboard routes
  if (isProtected && !isAuthenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Auth pages -> redirect if already logged in. The password reset
  // completion page stays reachable so an emailed reset link works
  // even with an existing session.
  if (
    isAuthRoute &&
    isAuthenticated &&
    !pathname.startsWith("/reset/update-password")
  ) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon\\.svg|apple-icon\\.png).*)",
  ],
};
