import crypto from "crypto";

/**
 * Email open and click tracking.
 *
 * Opens are recorded with a 1x1 tracking pixel injected into HTML email.
 * Clicks are recorded by rewriting http(s) links through a signed redirect
 * endpoint. Only aggregate engagement (first/last timestamps and counts) is
 * stored — no IP addresses or user agents are recorded.
 *
 * Open tracking is inherently approximate: some mail clients and privacy
 * proxies (for example Apple Mail Privacy Protection and the Gmail image
 * proxy) prefetch images, which can register an open before the recipient
 * reads the message, and clients that block images never register one.
 */

export interface TrackingOptions {
  opens: boolean;
  clicks: boolean;
}

export type TrackingInput =
  | boolean
  | { opens?: boolean; clicks?: boolean }
  | undefined
  | null;

/** Tracking is on by default for HTML email; callers can opt out per send. */
export function normalizeTracking(input: TrackingInput): TrackingOptions {
  if (input === false) return { opens: false, clicks: false };
  if (input && typeof input === "object") {
    return {
      opens: input.opens !== false,
      clicks: input.clicks !== false,
    };
  }
  return { opens: true, clicks: true };
}

export function validateTrackingInput(input: unknown): string | null {
  if (input === undefined || input === null || typeof input === "boolean") {
    return null;
  }
  if (typeof input === "object" && !Array.isArray(input)) {
    const { opens, clicks } = input as Record<string, unknown>;
    if (opens !== undefined && typeof opens !== "boolean") {
      return "tracking.opens must be a boolean";
    }
    if (clicks !== undefined && typeof clicks !== "boolean") {
      return "tracking.clicks must be a boolean";
    }
    return null;
  }
  return "tracking must be a boolean or an object with opens/clicks booleans";
}

/** Public base URL used in pixel and redirect links. */
export function trackingBaseUrl(): string {
  const fromEnv =
    process.env.TRACKING_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL;
  return (fromEnv || "https://mailzeno.dev").replace(/\/+$/, "");
}

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

/** Unguessable per-email token. Only its SHA-256 hash is stored. */
export function generateTrackingToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function hashTrackingToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function signingKey(): string | null {
  return process.env.TRACKING_SECRET || process.env.ENCRYPTION_KEY || null;
}

/**
 * Sign a click target so the redirect endpoint only ever forwards to URLs
 * MailZeno itself rewrote (no open-redirect abuse).
 */
export function signClickUrl(token: string, url: string, key?: string): string | null {
  const secret = key ?? signingKey();
  if (!secret) return null;
  return crypto
    .createHmac("sha256", secret)
    .update(`${token}.${url}`)
    .digest("base64url");
}

export function verifyClickUrl(
  token: string,
  url: string,
  signature: string,
  key?: string,
): boolean {
  const expected = signClickUrl(token, url, key);
  if (!expected || !signature) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function encodeClickTarget(url: string): string {
  return Buffer.from(url, "utf8").toString("base64url");
}

export function decodeClickTarget(encoded: string): string | null {
  try {
    const url = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* HTML rewriting                                                      */
/* ------------------------------------------------------------------ */

const HREF_PATTERN =
  /(<a\b[^>]*?\bhref\s*=\s*)("([^"]*)"|'([^']*)'|([^\s"'`>]+))/gi;

function isTrackableUrl(raw: string): boolean {
  const url = raw.trim();
  if (!/^https?:\/\//i.test(url)) return false;
  // Never rewrite our own tracking links (avoids double-tracking).
  if (/\/api\/track\/(open|click)\//.test(url)) return false;
  try {
    new URL(url.replace(/&amp;/gi, "&"));
    return true;
  } catch {
    return false;
  }
}

/**
 * Rewrite http(s) links in HTML through the signed click redirect.
 * mailto:, tel:, in-page anchors and other schemes are left untouched.
 * Returns the original HTML unchanged when no signing key is configured.
 */
export function rewriteLinksForTracking(params: {
  html: string;
  token: string;
  baseUrl?: string;
  key?: string;
}): string {
  const baseUrl = (params.baseUrl ?? trackingBaseUrl()).replace(/\/+$/, "");
  return params.html.replace(
    HREF_PATTERN,
    (match, prefix: string, _quoted: string, dq?: string, sq?: string, bare?: string) => {
      const raw = dq ?? sq ?? bare ?? "";
      if (!isTrackableUrl(raw)) return match;
      const url = raw.replace(/&amp;/gi, "&");
      const signature = signClickUrl(params.token, url, params.key);
      if (!signature) return match;
      const tracked =
        `${baseUrl}/api/track/click/${params.token}` +
        `?u=${encodeClickTarget(url)}&s=${signature}`;
      const quote = sq !== undefined ? "'" : '"';
      return `${prefix}${quote}${tracked.replace(/&/g, "&amp;")}${quote}`;
    },
  );
}

/** Insert the 1x1 open-tracking pixel before </body>, or append it. */
export function injectTrackingPixel(params: {
  html: string;
  token: string;
  baseUrl?: string;
}): string {
  const baseUrl = (params.baseUrl ?? trackingBaseUrl()).replace(/\/+$/, "");
  const pixel =
    `<img src="${baseUrl}/api/track/open/${params.token}" ` +
    `width="1" height="1" alt="" ` +
    `style="width:1px;height:1px;border:0;display:block" />`;
  if (/<\/body\s*>/i.test(params.html)) {
    return params.html.replace(/<\/body\s*>/i, `${pixel}</body>`);
  }
  return params.html + pixel;
}

export function applyTrackingToHtml(params: {
  html: string;
  token: string;
  options: TrackingOptions;
  baseUrl?: string;
  key?: string;
}): string {
  let html = params.html;
  if (params.options.clicks) {
    html = rewriteLinksForTracking({ ...params, html });
  }
  if (params.options.opens) {
    html = injectTrackingPixel({ ...params, html });
  }
  return html;
}

/* ------------------------------------------------------------------ */
/* Recording                                                           */
/* ------------------------------------------------------------------ */

export interface TrackedEmail {
  id: string;
  user_id: string;
  to_email: string;
  subject: string;
  message_id: string | null;
  opened_at: string | null;
  open_count: number;
  clicked_at: string | null;
  click_count: number;
}

/**
 * Record an open or click for a tracking token and fire the matching
 * webhook. Returns null for unknown tokens. Never throws — tracking
 * endpoints must always serve the pixel/redirect promptly.
 */
export async function recordTrackingEvent(params: {
  token: string;
  type: "open" | "click";
  url?: string;
}): Promise<TrackedEmail | null> {
  try {
    const { supabaseAdmin } = await import("@/lib/supabase/admin");
    const { data: log, error } = await supabaseAdmin
      .from("emails_log")
      .select(
        "id, user_id, to_email, subject, message_id, opened_at, open_count, clicked_at, click_count",
      )
      .eq("tracking_token_hash", hashTrackingToken(params.token))
      .maybeSingle();
    if (error || !log) return null;

    const now = new Date().toISOString();
    const isOpen = params.type === "open";
    const update = isOpen
      ? {
          open_count: (log.open_count ?? 0) + 1,
          opened_at: log.opened_at ?? now,
          last_opened_at: now,
        }
      : {
          click_count: (log.click_count ?? 0) + 1,
          clicked_at: log.clicked_at ?? now,
          last_clicked_at: now,
        };

    const { error: updateError } = await supabaseAdmin
      .from("emails_log")
      .update(update)
      .eq("id", log.id);
    if (updateError) return null;

    const tracked = log as TrackedEmail;
    const { scheduleWebhookEvent } = await import(
      "@/lib/services/webhook.service"
    );
    scheduleWebhookEvent({
      userId: tracked.user_id,
      type: isOpen ? "email.opened" : "email.clicked",
      data: {
        message_id: tracked.message_id,
        to: tracked.to_email.split(",").map((e) => e.trim()),
        subject: tracked.subject,
        status: isOpen ? "opened" : "clicked",
        ...(isOpen
          ? { opened_at: now, open_count: update.open_count }
          : {
              clicked_at: now,
              click_count: update.click_count,
              url: params.url ?? null,
            }),
      },
    });
    return tracked;
  } catch {
    return null;
  }
}

/** 1x1 transparent GIF served by the open-tracking endpoint. */
export const TRACKING_PIXEL_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);
