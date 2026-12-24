import "server-only";
import { headers } from "next/headers";

/**
 * Server-side account operations against the authentication service.
 *
 * Managed backend deployments call the managed authentication service
 * with the incoming session cookie. Self-hosted deployments call the
 * in-process authentication library. Both paths return the same shape.
 */

export interface AuthOperationResult {
  error: { message: string } | null;
}

function isManagedBackend(): boolean {
  return Boolean(
    process.env.AMPLIFY_BACKEND_URL &&
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  );
}

async function callManagedAuth(
  path: string,
  body: Record<string, unknown>,
): Promise<AuthOperationResult> {
  const requestHeaders = await headers();
  const response = await fetch(
    `${process.env.AMPLIFY_BACKEND_URL}/auth/${path}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string,
        cookie: requestHeaders.get("cookie") ?? "",
      },
      body: JSON.stringify(body),
    },
  );

  if (response.ok) return { error: null };

  let message = "Authentication request failed";
  try {
    const data = (await response.json()) as { message?: string };
    if (data.message) message = data.message;
  } catch {
    // Keep the generic message.
  }
  return { error: { message } };
}

async function callSelfHostedAuth(
  method: "changePassword" | "changeEmail" | "updateUser",
  body: Record<string, unknown>,
): Promise<AuthOperationResult> {
  const { auth } = await import("./self-hosted");
  try {
    const endpoint = auth.api[method] as (options: {
      headers: Headers;
      body: Record<string, unknown>;
    }) => Promise<unknown>;
    await endpoint({
      headers: await headers(),
      // The auth library validates the body shape per endpoint.
      body,
    });
    return { error: null };
  } catch (err) {
    return {
      error: {
        message:
          err instanceof Error ? err.message : "Authentication request failed",
      },
    };
  }
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<AuthOperationResult> {
  const body = { currentPassword, newPassword, revokeOtherSessions: true };
  return isManagedBackend()
    ? callManagedAuth("change-password", body)
    : callSelfHostedAuth("changePassword", body);
}

export async function changeEmail(
  newEmail: string,
): Promise<AuthOperationResult> {
  const body = { newEmail };
  return isManagedBackend()
    ? callManagedAuth("change-email", body)
    : callSelfHostedAuth("changeEmail", body);
}

export async function updateAuthUserName(
  name: string,
): Promise<AuthOperationResult> {
  const body = { name };
  return isManagedBackend()
    ? callManagedAuth("update-user", body)
    : callSelfHostedAuth("updateUser", body);
}
