import crypto from "crypto";
import { lookup } from "dns/promises";
import { isIP } from "net";

/**
 * Webhook delivery for email events.
 *
 * Emitted events are `email.sent` and `email.failed`, observed directly
 * when sending through a user's SMTP account or connected Gmail account,
 * plus `email.opened` and `email.clicked` from open/click tracking (see
 * tracking.service.ts). Delivery, bounce and complaint signals are not
 * available from SMTP/Gmail sending and are not emitted.
 *
 * Dispatch is best-effort: a webhook failure must never fail an email send.
 */

export const WEBHOOK_EVENTS = [
  "email.sent",
  "email.failed",
  "email.opened",
  "email.clicked",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
export type WebhookEventType = WebhookEvent | "webhook.test";

export const MAX_WEBHOOKS_PER_USER = 10;

const DELIVERY_TIMEOUT_MS = 3_000;
const MAX_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = [500, 1_500];

export interface WebhookRecord {
  id: string;
  user_id: string;
  url: string;
  secret_encrypted: string;
  events: string[];
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface WebhookPayload {
  id: string;
  type: WebhookEventType;
  created_at: string;
  data: Record<string, unknown>;
}

/* ------------------------------------------------------------------ */
/* Secrets and signatures                                              */
/* ------------------------------------------------------------------ */

export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(32).toString("hex")}`;
}

/**
 * Stripe-style signature header value: `t=<unix seconds>,v1=<hex hmac>`,
 * where the HMAC-SHA256 is computed over `${timestamp}.${body}`.
 */
export function signWebhookPayload(
  secret: string,
  body: string,
  timestampSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const signature = crypto
    .createHmac("sha256", secret)
    .update(`${timestampSeconds}.${body}`)
    .digest("hex");
  return `t=${timestampSeconds},v1=${signature}`;
}

export function verifyWebhookSignature(
  secret: string,
  body: string,
  header: string,
  toleranceSeconds = 300,
): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const [key, ...rest] = part.trim().split("=");
      return [key, rest.join("=")];
    }),
  );
  const timestamp = Number(parts.t);
  if (!Number.isFinite(timestamp) || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - timestamp) > toleranceSeconds) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(parts.v1, "hex");
  } catch {
    return false;
  }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export function validateWebhookEvents(events: unknown): string | null {
  if (!Array.isArray(events) || events.length === 0) {
    return "Select at least one event";
  }
  for (const event of events) {
    if (!WEBHOOK_EVENTS.includes(event as WebhookEvent)) {
      return `Unsupported event: ${String(event)}`;
    }
  }
  return null;
}

function isPrivateIpv4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isPrivateIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized.startsWith("::ffff:")) {
      const mapped = normalized.slice("::ffff:".length);
      return isIP(mapped) === 4 ? isPrivateIpv4(mapped) : true;
    }
    return (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb") ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("ff")
    );
  }
  return true;
}

/**
 * Synchronous URL shape check used when a webhook is created or updated.
 * DNS is re-checked at delivery time (see assertPublicHost).
 */
export function validateWebhookUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return "Webhook URL is required";
  }
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return "Webhook URL is not a valid URL";
  }
  if (url.protocol !== "https:") {
    return "Webhook URL must use https";
  }
  if (url.username || url.password) {
    return "Webhook URL must not contain credentials";
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home") ||
    host.endsWith(".lan")
  ) {
    return "Webhook URL must point to a public host";
  }
  if (isIP(host) && isPrivateIp(host)) {
    return "Webhook URL must point to a public host";
  }
  return null;
}

/** Resolve the host and reject if any address is non-public (SSRF guard). */
async function assertPublicHost(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Webhook host is not public");
    return;
  }
  const addresses = await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateIp(a.address))) {
    throw new Error("Webhook host is not public");
  }
}

/* ------------------------------------------------------------------ */
/* Delivery                                                            */
/* ------------------------------------------------------------------ */

export interface DeliveryResult {
  status: "succeeded" | "failed";
  responseStatus: number | null;
  attempts: number;
  error: string | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * POST a signed payload to one webhook endpoint with retries on network
 * errors and 5xx responses. 4xx responses are not retried.
 */
export async function deliverWebhook(params: {
  url: string;
  secret: string;
  payload: WebhookPayload;
  deliveryId: string;
  /** Test hook: skip the DNS SSRF check for local receivers. */
  skipHostCheck?: boolean;
}): Promise<DeliveryResult> {
  const body = JSON.stringify(params.payload);
  let lastError: string | null = null;
  let responseStatus: number | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const url = new URL(params.url);
      if (!params.skipHostCheck) {
        const urlError = validateWebhookUrl(params.url);
        if (urlError) throw new Error(urlError);
        await assertPublicHost(url.hostname);
      }
      const response = await fetch(params.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "MailZeno-Webhooks/1.0",
          "X-MailZeno-Event": params.payload.type,
          "X-MailZeno-Delivery": params.deliveryId,
          "X-MailZeno-Signature": signWebhookPayload(params.secret, body),
        },
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      });
      responseStatus = response.status;
      // Drain the body so the connection can be released.
      await response.text().catch(() => "");
      if (response.status >= 200 && response.status < 300) {
        return { status: "succeeded", responseStatus, attempts: attempt, error: null };
      }
      lastError = `Endpoint responded with ${response.status}`;
      if (response.status < 500) {
        return { status: "failed", responseStatus, attempts: attempt, error: lastError };
      }
    } catch (err) {
      responseStatus = null;
      lastError = err instanceof Error ? err.message : "Delivery failed";
      // A blocked/invalid host will not become valid on retry.
      if (/not public|public host|must use https|not a valid URL|credentials/.test(lastError)) {
        return { status: "failed", responseStatus, attempts: attempt, error: lastError };
      }
    }
    if (attempt < MAX_ATTEMPTS) {
      await sleep(RETRY_BACKOFF_MS[attempt - 1] ?? 1_500);
    }
  }

  return { status: "failed", responseStatus, attempts: MAX_ATTEMPTS, error: lastError };
}

export function buildWebhookPayload(
  type: WebhookEventType,
  data: Record<string, unknown>,
): WebhookPayload {
  return {
    id: `evt_${crypto.randomBytes(16).toString("hex")}`,
    type,
    created_at: new Date().toISOString(),
    data,
  };
}

/**
 * Deliver one payload to a stored webhook and record the delivery.
 * Never throws.
 */
export async function deliverToWebhook(
  webhook: WebhookRecord,
  payload: WebhookPayload,
): Promise<DeliveryResult> {
  const deliveryId = crypto.randomUUID();
  let result: DeliveryResult;
  try {
    const { createEncryptionService } = await import("@/lib/encryption");
    const secret = createEncryptionService().decrypt(webhook.secret_encrypted);
    result = await deliverWebhook({
      url: webhook.url,
      secret,
      payload,
      deliveryId,
    });
  } catch (err) {
    result = {
      status: "failed",
      responseStatus: null,
      attempts: 0,
      error: err instanceof Error ? err.message : "Delivery failed",
    };
  }

  try {
    const { supabaseAdmin } = await import("@/lib/supabase/admin");
    await supabaseAdmin.from("webhook_deliveries").insert({
      id: deliveryId,
      webhook_id: webhook.id,
      user_id: webhook.user_id,
      event: payload.type,
      payload,
      status: result.status,
      response_status: result.responseStatus,
      attempts: result.attempts,
      error: result.error,
    });
  } catch {
    // Delivery logging is best-effort (e.g. migration not applied yet).
  }
  return result;
}

/**
 * Fan an email event out to all of the user's enabled webhooks subscribed
 * to it. Best-effort and silent when the webhooks table does not exist yet.
 * Never throws.
 */
export async function dispatchWebhookEvent(params: {
  userId: string;
  type: WebhookEvent;
  data: Record<string, unknown>;
}): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/lib/supabase/admin");
    const { data: webhooks, error } = await supabaseAdmin
      .from("webhooks")
      .select("*")
      .eq("user_id", params.userId)
      .eq("enabled", true)
      .contains("events", [params.type]);
    if (error || !webhooks?.length) return;

    const payload = buildWebhookPayload(params.type, params.data);
    await Promise.allSettled(
      (webhooks as WebhookRecord[]).map((webhook) =>
        deliverToWebhook(webhook, payload),
      ),
    );
  } catch {
    // Webhooks must never affect email sending.
  }
}

/**
 * Schedule dispatch after the response when running inside a Next.js
 * request; fall back to fire-and-forget otherwise. Never throws.
 */
export function scheduleWebhookEvent(params: {
  userId: string;
  type: WebhookEvent;
  data: Record<string, unknown>;
}): void {
  void (async () => {
    try {
      const { after } = await import("next/server");
      after(async () => {
        await dispatchWebhookEvent(params);
      });
    } catch {
      void dispatchWebhookEvent(params);
    }
  })();
}

/** True when a Supabase error means the webhooks migration is not applied. */
export function isMissingWebhooksTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /webhooks|webhook_deliveries/.test(error.message ?? "") &&
      /does not exist|not find|schema cache/i.test(error.message ?? "")
  );
}

export const WEBHOOKS_NOT_READY_ERROR =
  "Webhooks are not available yet. Please try again later.";
