import "server-only";
import { betterAuth } from "better-auth";
import { Pool } from "pg";

/**
 * Self-hosted authentication.
 *
 * Managed deployments use the platform authentication service and never
 * load this module. Docker/self-hosted deployments run Better Auth
 * in-process against the operator's PostgreSQL database, with the same
 * providers and account-linking behaviour as the managed configuration
 * in amplify.jsonc.
 *
 * Required environment:
 * - DATABASE_URL
 * - BETTER_AUTH_SECRET
 * - NEXT_PUBLIC_APP_URL
 * Optional social providers:
 * - GOOGLE_LOGIN_CLIENT_ID / GOOGLE_LOGIN_CLIENT_SECRET
 * - GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET
 */

const socialProviders: Record<string, { clientId: string; clientSecret: string }> =
  {};

if (process.env.GOOGLE_LOGIN_CLIENT_ID && process.env.GOOGLE_LOGIN_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: process.env.GOOGLE_LOGIN_CLIENT_ID,
    clientSecret: process.env.GOOGLE_LOGIN_CLIENT_SECRET,
  };
}

if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  socialProviders.github = {
    clientId: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
  };
}

export const auth = betterAuth({
  appName: "MailZeno",
  database: new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
  }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.NEXT_PUBLIC_APP_URL,
  emailAndPassword: {
    enabled: true,
  },
  socialProviders,
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google", "github"],
    },
  },
});
