
/**
 * System (platform) email: welcome, password reset, usage alerts and
 * similar account messages.
 *
 * Content is rendered from the system_templates table so copy and
 * design can be updated without a deploy. Delivery goes through the
 * configured transactional email provider using a server-only API key
 * (SYSTEM_EMAIL_API_KEY / SYSTEM_EMAIL_FROM). When the provider or a
 * template is not configured, sends are skipped gracefully and callers
 * can fall back to their previous behaviour.
 */

export function renderSystemTemplate(
  content: string,
  variables: Record<string, string> = {},
): string {
  return content.replace(/{{(.*?)}}/g, (_, key) => variables[key.trim()] ?? "");
}

export function limitWarningDue(count: number, dailyLimit: number): boolean {
  if (dailyLimit <= 0) return false;
  return count >= Math.ceil(dailyLimit * 0.8);
}

export type SystemEmailResult =
  | { sent: true }
  | { sent: false; reason: "not_configured" | "template_missing" | "duplicate" | "provider_error" };

interface SendSystemEmailInput {
  to: string;
  templateSlug: string;
  variables?: Record<string, string>;
  /** When set, the same key is only ever delivered once. */
  dedupeKey?: string;
  event: string;
  userId?: string;
}

export async function sendSystemEmail(
  input: SendSystemEmailInput,
): Promise<SystemEmailResult> {
  const apiKey = process.env.SYSTEM_EMAIL_API_KEY;
  const from = process.env.SYSTEM_EMAIL_FROM;
  if (!apiKey || !from) return { sent: false, reason: "not_configured" };

  try {
    const { supabaseAdmin } = await import("@/lib/supabase/admin");
    if (input.dedupeKey) {
      const { error } = await supabaseAdmin.from("email_trigger_log").insert({
        user_id: input.userId ?? null,
        event: input.event,
        recipient: input.to,
        dedupe_key: input.dedupeKey,
        status: "pending",
      });
      if (error) {
        // Unique violation (already sent) or table not provisioned yet.
        if (error.code === "23505") return { sent: false, reason: "duplicate" };
        if (error.code !== "42P01" && error.code !== "PGRST205") {
          console.error("[SYSTEM EMAIL LOG]", error.message);
        }
      }
    }

    const { data: template } = await supabaseAdmin
      .from("system_templates")
      .select("subject, body")
      .eq("slug", input.templateSlug)
      .eq("is_active", true)
      .maybeSingle();
    if (!template) return { sent: false, reason: "template_missing" };

    const subject = renderSystemTemplate(template.subject, input.variables);
    const html = renderSystemTemplate(template.body, input.variables);

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [input.to], subject, html }),
    });

    const ok = res.ok;
    if (input.dedupeKey) {
      await supabaseAdmin
        .from("email_trigger_log")
        .update({ status: ok ? "sent" : "failed" })
        .eq("dedupe_key", input.dedupeKey);
    }
    if (!ok) {
      console.error("[SYSTEM EMAIL]", res.status, await res.text().catch(() => ""));
      return { sent: false, reason: "provider_error" };
    }
    return { sent: true };
  } catch (err) {
    console.error("[SYSTEM EMAIL]", err);
    return { sent: false, reason: "provider_error" };
  }
}

const APP_URL = () =>
  process.env.NEXT_PUBLIC_APP_URL || "https://mailzeno.dev";

export async function sendWelcomeEmail(user: {
  id?: string;
  email: string;
  name?: string | null;
}): Promise<SystemEmailResult> {
  return sendSystemEmail({
    to: user.email,
    templateSlug: "welcome",
    event: "user.welcome",
    userId: user.id,
    dedupeKey: `welcome:${user.email.toLowerCase()}`,
    variables: {
      name: user.name || user.email.split("@")[0],
      company: "MailZeno",
      cta_url: `${APP_URL()}/dashboard`,
    },
  });
}

export async function sendUsageLimitWarning(input: {
  userId: string;
  email: string;
  name?: string | null;
  used: number;
  dailyLimit: number;
}): Promise<SystemEmailResult> {
  const day = new Date().toISOString().slice(0, 10);
  return sendSystemEmail({
    to: input.email,
    templateSlug: "usage-limit-warning",
    event: "usage.limit_warning",
    userId: input.userId,
    dedupeKey: `limit-warning:${input.userId}:${day}`,
    variables: {
      name: input.name || input.email.split("@")[0],
      company: "MailZeno",
      used: String(input.used),
      limit: String(input.dailyLimit),
      percent: String(Math.min(100, Math.round((input.used / input.dailyLimit) * 100))),
      cta_url: `${APP_URL()}/dashboard`,
    },
  });
}
