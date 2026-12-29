import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  escapeHtml,
  sendSystemNotification,
  validateFeedbackText,
} from "@/lib/services/system-email.service";


// Basic per-user guard against accidental double-sends and spam.
// In-memory is fine here: feedback volume is low and a restart only
// resets the window.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 5;
const recentByUser = new Map<string, number[]>();

function rateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (recentByUser.get(userId) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  if (recent.length >= RATE_LIMIT_MAX) {
    recentByUser.set(userId, recent);
    return true;
  }
  recent.push(now);
  recentByUser.set(userId, recent);
  return false;
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const recipient = process.env.FEEDBACK_EMAIL?.trim();
  if (!recipient) {
    return NextResponse.json(
      { message: "Feedback is not configured" },
      { status: 503 },
    );
  }

  const body = await req.json().catch(() => null);
  const validation = validateFeedbackText(body?.feedback);
  if (!validation.ok) {
    return NextResponse.json(
      { message: validation.message },
      { status: 400 },
    );
  }

  if (rateLimited(user.id)) {
    return NextResponse.json(
      { message: "Too many feedback messages. Please wait a minute." },
      { status: 429 },
    );
  }

  const name =
    (typeof user.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name) ||
    (typeof user.user_metadata?.name === "string" && user.user_metadata.name) ||
    user.email?.split("@")[0] ||
    "MailZeno user";
  const email = user.email ?? "unknown";
  const sentAt = new Date().toISOString();
  const feedback = validation.feedback;

  const text = [
    "New feedback from the MailZeno dashboard.",
    "",
    feedback,
    "",
    `From: ${name} <${email}>`,
    `User ID: ${user.id}`,
    `Sent at: ${sentAt}`,
  ].join("\n");

  const html = [
    "<p>New feedback from the MailZeno dashboard.</p>",
    `<blockquote style="border-left:3px solid #287a53;margin:16px 0;padding:4px 16px;white-space:pre-wrap;">${escapeHtml(feedback)}</blockquote>`,
    `<p>From: ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;<br>`,
    `User ID: ${escapeHtml(user.id)}<br>`,
    `Sent at: ${escapeHtml(sentAt)}</p>`,
  ].join("\n");

  const result = await sendSystemNotification({
    to: recipient,
    subject: `New MailZeno feedback from ${name}`,
    html,
    text,
    replyTo: user.email ?? undefined,
  });

  if (!result.sent) {
    return NextResponse.json(
      { message: "Feedback could not be sent right now. Please try again." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
