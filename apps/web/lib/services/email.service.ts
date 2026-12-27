import { sendEmail, SMTPConfig } from "@mailzeno/core";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createEncryptionService } from "@/lib/encryption";
import { PLAN_CONFIG } from "@/lib/plans";
import { scheduleWebhookEvent } from "@/lib/services/webhook.service";
import {
  limitWarningDue,
  sendUsageLimitWarning,
} from "@/lib/services/system-email.service";
import {
  applyTrackingToHtml,
  generateTrackingToken,
  hashTrackingToken,
  normalizeTracking,
  type TrackingInput,
} from "@/lib/services/tracking.service";

interface SendEmailInput {
  userId: string;
  smtpId?: string;
  from: string;
  to: string | string[];
  subject?: string;
  plan: "free" | "pro";
  html?: string;
  text?: string;
  templateId?: string;
  templateKey?: string;
  variables?: Record<string, string>;
  attachments?: EmailAttachment[];
  /** Open/click tracking for HTML email. On by default; pass false to opt out. */
  tracking?: TrackingInput;
}

export interface EmailAttachment {
  filename: string;
  /** Base64-encoded file content */
  content: string;
  contentType?: string;
}

export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_TOTAL_BYTES = 3 * 1024 * 1024;

const BLOCKED_EXTENSIONS = new Set([
  "exe", "bat", "cmd", "sh", "js", "mjs", "jar", "msi", "scr", "vbs",
  "ps1", "com", "pif", "hta", "cpl", "reg", "wsf", "wsh", "gadget",
]);

export function validateAttachments(
  attachments?: EmailAttachment[],
): string | null {
  if (!attachments) return null;
  if (!Array.isArray(attachments)) return "attachments must be an array";
  if (attachments.length > MAX_ATTACHMENTS)
    return `Maximum ${MAX_ATTACHMENTS} attachments allowed`;
  let total = 0;
  for (const a of attachments) {
    if (!a?.filename || typeof a.filename !== "string")
      return "Each attachment needs a filename";
    if (!a.content || typeof a.content !== "string")
      return `Attachment ${a.filename} is missing base64 content`;
    const ext = a.filename.split(".").pop()?.toLowerCase() ?? "";
    if (BLOCKED_EXTENSIONS.has(ext))
      return `File type .${ext} is not allowed as an attachment`;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(a.content.replace(/\s/g, "")))
      return `Attachment ${a.filename} content is not valid base64`;
    total += Math.floor((a.content.length * 3) / 4);
  }
  if (total > MAX_ATTACHMENT_TOTAL_BYTES)
    return `Attachments exceed the ${MAX_ATTACHMENT_TOTAL_BYTES / (1024 * 1024)} MB total limit`;
  return null;
}

function safeFilename(name: string): string {
  return name.replace(/[\\/\r\n"]/g, "_").slice(0, 200) || "attachment";
}

const MAX_HTML_SIZE = PLAN_CONFIG.pro.maxHtmlSize;
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type GoogleOAuthSecret = {
  type: "google_oauth";
  refreshToken: string;
  createdAt: string;
};

// Utility functions and validations

function validateRecipients(to: string | string[]) {
  const emails = Array.isArray(to) ? to : [to];

  for (const email of emails) {
    if (!emailRegex.test(email)) {
      throw new Error("Invalid recipient email");
    }
  }
}

function renderTemplate(
  content: string,
  variables: Record<string, string> = {},
) {
  return content.replace(/{{(.*?)}}/g, (_, key) => {
    return variables[key.trim()] ?? "";
  });
}

function parseGoogleOAuthSecret(value: string): GoogleOAuthSecret | null {
  try {
    const parsed = JSON.parse(value) as GoogleOAuthSecret;

    if (
      parsed?.type === "google_oauth" &&
      typeof parsed?.refreshToken === "string" &&
      parsed.refreshToken.trim().length > 0
    ) {
      return parsed;
    }

    return null;
  } catch {
    return null;
  }
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function buildMimeMessage(params: {
  from: string;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  attachments?: EmailAttachment[];
}): string {
  if (params.attachments?.length) {
    const boundary = `mailzeno_mixed_${Date.now()}`;
    const body = buildMimeMessage({ ...params, attachments: undefined });
    const bodyPart = body.split("\r\n\r\n").slice(1).join("\r\n\r\n");
    const bodyType = body.match(/Content-Type: ([^\r\n]+)/)?.[1] ??
      'text/plain; charset="UTF-8"';
    const toHeader = Array.isArray(params.to) ? params.to.join(", ") : params.to;
    const parts = [
      `From: ${params.from}`,
      `To: ${toHeader}`,
      `Subject: ${params.subject}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      `Content-Type: ${bodyType}`,
      "",
      bodyPart,
    ];
    for (const a of params.attachments) {
      const name = safeFilename(a.filename);
      const wrapped = a.content.replace(/\s/g, "").replace(/(.{76})/g, "$1\r\n");
      parts.push(
        `--${boundary}`,
        `Content-Type: ${a.contentType || "application/octet-stream"}; name="${name}"`,
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${name}"`,
        "",
        wrapped,
      );
    }
    parts.push(`--${boundary}--`, "");
    return parts.join("\r\n");
  }
  const toHeader = Array.isArray(params.to) ? params.to.join(", ") : params.to;
  const headers = [
    `From: ${params.from}`,
    `To: ${toHeader}`,
    `Subject: ${params.subject}`,
    "MIME-Version: 1.0",
  ];

  if (params.html && params.text) {
    const boundary = `mailzeno_${Date.now()}`;
    return [
      ...headers,
      `Content-Type: multipart/alternative; boundary=\"${boundary}\"`,
      "",
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      "",
      params.text,
      "",
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      "",
      params.html,
      "",
      `--${boundary}--`,
      "",
    ].join("\r\n");
  }

  if (params.html) {
    return [
      ...headers,
      'Content-Type: text/html; charset="UTF-8"',
      "",
      params.html,
      "",
    ].join("\r\n");
  }

  return [
    ...headers,
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    params.text || "",
    "",
  ].join("\r\n");
}

async function getGoogleAccessToken(refreshToken: string): Promise<string> {
  const clientId = process.env.GOOGLE_SMTP_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_SMTP_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Google SMTP OAuth is not configured");
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to refresh Google token: ${errorText}`);
  }

  const tokenData = (await response.json()) as { access_token?: string };

  if (!tokenData.access_token) {
    throw new Error("Google access token was not returned");
  }

  return tokenData.access_token;
}

async function sendViaGmailApi(params: {
  refreshToken: string;
  from: string;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  attachments?: EmailAttachment[];
}): Promise<{
  messageId: string;
  accepted: string[];
  rejected: string[];
  response: string;
}> {
  const accessToken = await getGoogleAccessToken(params.refreshToken);
  const raw = encodeBase64Url(
    buildMimeMessage({
      from: params.from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
      attachments: params.attachments,
    }),
  );

  const response = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gmail API send failed: ${errorText}`);
  }

  const data = (await response.json()) as { id?: string };
  const accepted = Array.isArray(params.to) ? params.to : [params.to];

  return {
    messageId: data.id || `gmail_${Date.now()}`,
    accepted,
    rejected: [],
    response: "Gmail API accepted",
  };
}

// Main service function

export async function sendEmailService(input: SendEmailInput) {
  const supabase = supabaseAdmin;
  // Captured for webhook payloads once known; never includes the email body.
  let webhookFrom: string | null = null;
  let webhookSubject: string | null = input.subject ?? null;
  // Set when a tracked send pre-creates its log row (see below).
  let trackingLogId: string | null = null;

  try {
    // Get SMTP config and validate ownership
    let smtp: any = null;

    if (input.smtpId) {
      // Specific SMTP requested
      const { data } = await supabase
        .from("smtp_accounts")
        .select("*")
        .eq("id", input.smtpId)
        .eq("user_id", input.userId)
        .eq("is_active", true)
        .single();

      smtp = data;

      if (!smtp) {
        return { success: false, error: "SMTP account not found or inactive" };
      }
    } else {
      // Fallback to default SMTP
      const { data } = await supabase
        .from("smtp_accounts")
        .select("*")
        .eq("user_id", input.userId)
        .eq("is_default", true)
        .eq("is_active", true)
        .maybeSingle();

      smtp = data;

      if (!smtp) {
        return {
          success: false,
          error: "No default SMTP configured. Please add one.",
        };
      }
    }

    validateRecipients(input.to);

    const attachmentError = validateAttachments(input.attachments);
    if (attachmentError) {
      return { success: false, error: attachmentError };
    }

    // Template processing

    let finalSubject = input.subject;
    let finalHtml = input.html;

    let template: { subject: string; body: string } | null = null;

    if (input.templateKey) {
      const { data } = await supabase
        .from("templates")
        .select("subject, body")
        .eq("slug", input.templateKey)
        .eq("user_id", input.userId)
        .single();

      if (!data) {
        return { success: false, error: "Template not found" };
      }

      template = data;
    } else if (input.templateId) {
      const { data } = await supabase
        .from("templates")
        .select("subject, body")
        .eq("id", input.templateId)
        .eq("user_id", input.userId)
        .single();

      if (!data) {
        return { success: false, error: "Template not found" };
      }

      template = data;
    }

    if (template) {
      finalSubject = renderTemplate(template.subject, input.variables);
      finalHtml = renderTemplate(template.body, input.variables);
    }

    if (!finalSubject || (!finalHtml && !input.text)) {
      return {
        success: false,
        error: "Provide template OR subject + html/text",
      };
    }

    // Atomic daily usage check + increment
    const plan = PLAN_CONFIG[input.plan];

    const { data: allowed, error: usageError } = await supabase.rpc(
      "increment_daily_usage_if_allowed",
      {
        p_user_id: input.userId,
        p_daily_limit: plan.dailyLimit,
      },
    );

    if (usageError) {
      console.error("[USAGE RPC ERROR]", usageError);
      return { success: false, error: "Usage check failed" };
    }

    if (!allowed) {
      return {
        success: false,
        error: "Daily email limit reached",
      };
    }

    // Usage alert once per day when crossing 80% of the daily limit.
    // Fire-and-forget: never block or fail the send itself.
    void (async () => {
      try {
        const today = new Date().toISOString().slice(0, 10);
        const { data: usage } = await supabase
          .from("daily_usage")
          .select("count")
          .eq("user_id", input.userId)
          .eq("usage_date", today)
          .maybeSingle();
        if (!usage || !limitWarningDue(usage.count, plan.dailyLimit)) return;
        const { data: userData } =
          await supabaseAdmin.auth.admin.getUserById(input.userId);
        const user = userData?.user;
        const email = user?.email;
        if (!user || !email) return;
        await sendUsageLimitWarning({
          userId: input.userId,
          email,
          name:
            (user.user_metadata?.full_name as string | undefined) ||
            (user.user_metadata?.name as string | undefined),
          used: usage.count,
          dailyLimit: plan.dailyLimit,
        });
      } catch {
        // Alerting must never affect sending.
      }
    })();

    // Decrypt SMTP password

    const encryptionService = createEncryptionService();
    const decryptedPassword = encryptionService.decrypt(
      smtp.password_encrypted,
    );

    const from = `${smtp.from_name || "MailZeno"} <${smtp.username}>`;
    webhookFrom = from;
    webhookSubject = finalSubject;
    const oauthSecret = parseGoogleOAuthSecret(decryptedPassword);

    // Open/click tracking (HTML email only; text-only sends are untouched).
    // The log row is created before sending so an immediate open/click can
    // be recorded. If the tracking columns are not available yet (migration
    // pending), the email is sent untracked rather than failing.
    const tracking = normalizeTracking(input.tracking);
    let htmlToSend = finalHtml;
    const now = new Date();
    const retentionExpiresAt = new Date(
      now.getTime() + plan.retentionDays * 24 * 60 * 60 * 1000,
    );
    const safeHtml =
      finalHtml && finalHtml.length > MAX_HTML_SIZE
        ? finalHtml.slice(0, MAX_HTML_SIZE)
        : finalHtml;

    if (finalHtml && (tracking.opens || tracking.clicks)) {
      const token = generateTrackingToken();
      const { data: logRow, error: logError } = await supabase
        .from("emails_log")
        .insert({
          user_id: input.userId,
          smtp_id: smtp.id,
          to_email: Array.isArray(input.to) ? input.to.join(",") : input.to,
          subject: finalSubject,
          // Store the original HTML, not the tracked copy, so dashboard
          // previews never fire the tracking pixel.
          html: safeHtml ?? null,
          html_size: finalHtml.length,
          status: "pending",
          error: null,
          message_id: null,
          retention_expires_at: retentionExpiresAt.toISOString(),
          tracking_token_hash: hashTrackingToken(token),
          tracking_enabled: true,
        })
        .select("id")
        .single();
      if (!logError && logRow) {
        trackingLogId = logRow.id;
        htmlToSend = applyTrackingToHtml({
          html: finalHtml,
          token,
          options: tracking,
        });
      }
    }

    let result:
      | {
          messageId: string;
          accepted: string[];
          rejected: string[];
          response: string;
        }
      | undefined;

    if (oauthSecret) {
      result = await sendViaGmailApi({
        refreshToken: oauthSecret.refreshToken,
        from,
        to: input.to,
        subject: finalSubject,
        html: htmlToSend,
        text: input.text,
        attachments: input.attachments,
      });
    } else {
      const smtpConfig: SMTPConfig = {
        id: smtp.id,
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        user: smtp.username,
        pass: decryptedPassword,
      };

      result = await sendEmail(smtpConfig, {
        type: "raw",
        from,
        to: input.to,
        subject: finalSubject,
        html: htmlToSend,
        text: input.text,
        attachments: input.attachments,
      });
    }

    // Log the email with retention policy. Tracked sends already created
    // their row before sending; update it with the final status.
    if (trackingLogId) {
      await supabase
        .from("emails_log")
        .update({ status: "sent", message_id: result.messageId })
        .eq("id", trackingLogId);
    } else {
      await supabase.from("emails_log").insert({
        user_id: input.userId,
        smtp_id: smtp.id,
        to_email: Array.isArray(input.to) ? input.to.join(",") : input.to,
        subject: finalSubject,
        html: safeHtml ?? null,
        html_size: finalHtml ? finalHtml.length : 0,
        status: "sent",
        error: null,
        message_id: result.messageId,
        retention_expires_at: retentionExpiresAt.toISOString(),
      });
    }

    scheduleWebhookEvent({
      userId: input.userId,
      type: "email.sent",
      data: {
        message_id: result.messageId,
        from,
        to: Array.isArray(input.to) ? input.to : [input.to],
        subject: finalSubject,
        status: "sent",
      },
    });

    return {
      success: true,
      data: result,
    };
  } catch (err: any) {
    console.error("[EMAIL SEND ERROR]", err);

    if (trackingLogId) {
      await supabase
        .from("emails_log")
        .update({ status: "failed", error: "Email sending failed" })
        .eq("id", trackingLogId)
        .then(undefined, () => undefined);
    }

    scheduleWebhookEvent({
      userId: input.userId,
      type: "email.failed",
      data: {
        message_id: null,
        from: webhookFrom,
        to: Array.isArray(input.to) ? input.to : [input.to],
        subject: webhookSubject,
        status: "failed",
        error: "Email sending failed",
      },
    });

    return {
      success: false,
      error: "Email sending failed",
    };
  }
}
