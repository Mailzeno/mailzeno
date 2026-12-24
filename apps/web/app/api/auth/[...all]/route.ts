import { NextResponse } from "next/server";

/**
 * Self-hosted authentication handler.
 *
 * Managed backend deployments authenticate against the managed
 * authentication service, so this route stays inactive there.
 * Self-hosted (Docker) deployments mount the in-process authentication
 * library here; the browser client in lib/auth/client.ts talks to it.
 */

function isManagedBackend(): boolean {
  return Boolean(
    process.env.AMPLIFY_BACKEND_URL &&
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  );
}

async function handler(request: Request): Promise<Response> {
  if (isManagedBackend()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const [{ auth }, { toNextJsHandler }] = await Promise.all([
    import("@/lib/auth/self-hosted"),
    import("better-auth/next-js"),
  ]);
  const handlers = toNextJsHandler(auth);
  return request.method === "GET"
    ? handlers.GET(request)
    : handlers.POST(request);
}

export const GET = handler;
export const POST = handler;
