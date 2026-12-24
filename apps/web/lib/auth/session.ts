import "server-only";
import { cookies } from "next/headers";

/**
 * Server-side session access.
 *
 * Managed backend deployments validate the session cookie against the
 * managed authentication service. Self-hosted deployments run the same
 * authentication library in-process against the operator's database.
 * Both paths return the same shape so route handlers stay deployment
 * agnostic.
 */

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

function isManagedBackend(): boolean {
  return Boolean(
    process.env.AMPLIFY_BACKEND_URL &&
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  );
}

export async function getSessionUser(
  requestHeaders?: Headers,
): Promise<SessionUser | null> {
  if (isManagedBackend()) {
    const { createServerAuth } = await import(
      "@aws-amplifygen3/auth-js/server"
    );
    const auth = createServerAuth({
      baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth`,
      publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string,
      cookies: requestHeaders ?? (await cookies()),
    });
    const { data } = await auth.getUser();
    if (!data?.user) return null;
    return {
      id: data.user.id,
      email: data.user.email ?? "",
      name: data.user.name ?? null,
      image: data.user.image ?? null,
    };
  }

  const { auth } = await import("./self-hosted");
  const session = await auth.api.getSession({
    headers:
      requestHeaders ??
      new Headers({
        cookie: (await cookies()).toString(),
      }),
  });
  if (!session?.user) return null;
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name ?? null,
    image: session.user.image ?? null,
  };
}

/** Session user or a thrown 401-style error for API route handlers. */
export async function requireSessionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("Unauthorized");
  }
  return user;
}
