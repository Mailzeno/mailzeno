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
 * Optional system mailer for authentication emails (password reset):
 * - SYSTEM_SMTP_HOST / SYSTEM_SMTP_PORT / SYSTEM_SMTP_USER /
 *   SYSTEM_SMTP_PASSWORD / SYSTEM_SMTP_FROM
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
    sendResetPassword: async ({ user, url }) => {
      const host = process.env.SYSTEM_SMTP_HOST;
      if (!host) {
        console.warn(
          "Password reset requested but SYSTEM_SMTP_HOST is not configured; " +
            "reset email was not sent.",
        );
        return;
      }
      const nodemailer = await import("nodemailer");
      const transporter = nodemailer.createTransport({
        host,
        port: Number(process.env.SYSTEM_SMTP_PORT || 587),
        secure: Number(process.env.SYSTEM_SMTP_PORT || 587) === 465,
        auth:
          process.env.SYSTEM_SMTP_USER && process.env.SYSTEM_SMTP_PASSWORD
            ? {
                user: process.env.SYSTEM_SMTP_USER,
                pass: process.env.SYSTEM_SMTP_PASSWORD,
              }
            : undefined,
      });
      await transporter.sendMail({
        from: process.env.SYSTEM_SMTP_FROM || "MailZeno <no-reply@localhost>",
        to: user.email,
        subject: "Reset your MailZeno password",
        text: `Reset your MailZeno password using this link: ${url}`,
      });
    },
  },
  socialProviders,
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google", "github"],
    },
  },
});
