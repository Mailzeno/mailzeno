import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  buildWebhookPayload,
  deliverToWebhook,
  isMissingWebhooksTable,
  WEBHOOKS_NOT_READY_ERROR,
  type WebhookRecord,
} from "@/lib/services/webhook.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/* POST send a signed webhook.test ping to one of the user's webhooks */

export async function POST(_req: Request, context: Context) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: webhook, error } = await supabase
    .from("webhooks")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    if (isMissingWebhooksTable(error)) {
      return NextResponse.json(
        { error: WEBHOOKS_NOT_READY_ERROR },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!webhook) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }

  const payload = buildWebhookPayload("webhook.test", {
    message: "This is a test event from MailZeno.",
  });
  const result = await deliverToWebhook(webhook as WebhookRecord, payload);

  return NextResponse.json({
    data: {
      event: payload.type,
      status: result.status,
      responseStatus: result.responseStatus,
      attempts: result.attempts,
      error: result.error,
    },
  });
}
