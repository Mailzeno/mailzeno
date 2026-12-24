"use client";

import { createAuthClient as createManagedAuthClient } from "@aws-amplifygen3/auth-js/react";
import { createAuthClient as createSelfHostedAuthClient } from "better-auth/react";

/**
 * Browser authentication client.
 *
 * Two deployment modes share this module, mirroring the server-side
 * session access in lib/auth/session.ts:
 *
 * - Managed backend: NEXT_PUBLIC_AMPLIFY_BACKEND_URL and
 *   NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY point at the managed
 *   authentication service. The session is kept in a first-party cookie
 *   so server components and the proxy can read it on the app host.
 * - Self-hosted: the in-process authentication handler mounted at
 *   /api/auth serves the same flows against the operator's database.
 *
 * Both clients expose the same Better Auth idiom (signIn.email,
 * signIn.social, signUp.email, useSession, ...), so components use the
 * helpers below and stay deployment agnostic.
 */

const managedBackendUrl = process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_URL;
const managedPublishableKey =
  process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY;

export const isManagedBackend = Boolean(
  managedBackendUrl && managedPublishableKey,
);

const managedClient = isManagedBackend
  ? createManagedAuthClient({
      baseURL: `${managedBackendUrl}/auth`,
      headers: { apikey: managedPublishableKey as string },
      sessionStore: "cookie",
    })
  : null;

const selfHostedClient = isManagedBackend
  ? null
  : createSelfHostedAuthClient({
      // Same-origin by default: the handler is mounted at /api/auth on
      // this host. NEXT_PUBLIC_APP_URL may point at the production
      // domain while the app is served from a preview host, which would
      // send auth requests to the wrong deployment.
      baseURL:
        typeof window !== "undefined" ? window.location.origin : undefined,
    });

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

export interface AuthResult {
  error: { message: string } | null;
}

function toAuthUser(user: unknown): AuthUser | null {
  if (!user || typeof user !== "object") return null;
  const record = user as Record<string, unknown>;
  if (typeof record.id !== "string") return null;
  return {
    id: record.id,
    email: typeof record.email === "string" ? record.email : "",
    name: typeof record.name === "string" ? record.name : null,
    image: typeof record.image === "string" ? record.image : null,
  };
}

function toError(error: unknown): { message: string } | null {
  if (!error) return null;
  if (typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return { message };
  }
  return { message: "Authentication request failed" };
}

/** Reactive session for client components. */
export function useAuthSession(): { user: AuthUser | null; isPending: boolean } {
  // The deployment mode is fixed at build time, so exactly one of these
  // hooks runs for the lifetime of the bundle.
  const managed = managedClient?.useSession();
  const selfHosted = selfHostedClient?.useSession();
  const session = managed ?? selfHosted;
  return {
    user: toAuthUser(session?.data?.user),
    isPending: session?.isPending ?? false,
  };
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<AuthResult & { user: AuthUser | null }> {
  if (managedClient) {
    const { data, error } = await managedClient.signIn.email({
      email,
      password,
    });
    return { user: toAuthUser(data?.user), error: toError(error) };
  }
  const { data, error } = await selfHostedClient!.signIn.email({
    email,
    password,
  });
  return { user: toAuthUser(data?.user), error: toError(error) };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  name?: string,
): Promise<AuthResult> {
  const displayName = name?.trim() || email.split("@")[0];
  if (managedClient) {
    const { error } = await managedClient.signUp.email({
      email,
      password,
      name: displayName,
    });
    return { error: toError(error) };
  }
  const { error } = await selfHostedClient!.signUp.email({
    email,
    password,
    name: displayName,
  });
  return { error: toError(error) };
}

/**
 * Social sign-in (Google, GitHub). The provider authorization URL is
 * returned by the auth service; the browser follows it and lands back
 * on callbackURL with an established session.
 */
export async function signInWithSocial(
  provider: "google" | "github",
  callbackURL: string,
): Promise<AuthResult> {
  const client = managedClient ?? selfHostedClient!;
  try {
    const { data, error } = await client.signIn.social({
      provider,
      callbackURL,
    });
    if (error) return { error: toError(error) };
    if (data?.url) {
      window.location.href = data.url;
      return { error: null };
    }
    return {
      error: {
        message: "Sign-in could not be started. Please try again.",
      },
    };
  } catch (error) {
    return { error: toError(error) };
  }
}

export async function signOut(): Promise<void> {
  if (managedClient) {
    await managedClient.signOut();
  } else {
    await selfHostedClient!.signOut();
  }
}

export async function requestPasswordReset(
  email: string,
  redirectTo: string,
): Promise<AuthResult> {
  if (managedClient) {
    const { error } = await managedClient.requestPasswordReset({
      email,
      redirectTo,
    });
    return { error: toError(error) };
  }
  const { error } = await selfHostedClient!.requestPasswordReset({
    email,
    redirectTo,
  });
  return { error: toError(error) };
}

export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<AuthResult> {
  if (managedClient) {
    const { error } = await managedClient.resetPassword({
      token,
      newPassword,
    });
    return { error: toError(error) };
  }
  const { error } = await selfHostedClient!.resetPassword({
    token,
    newPassword,
  });
  return { error: toError(error) };
}
