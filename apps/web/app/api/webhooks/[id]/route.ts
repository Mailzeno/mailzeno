import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  isMissingWebhooksTable,
  validateWebhookEvents,
  validateWebhookUrl,
  WEBHOOKS_NOT_READY_ERROR,
} from "@/lib/services/webhook.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLIC_COLUMNS = "id, url, events, enabled, created_at, updated_at";

type Context = { params: Promise<{ id: string }> };

/* PATCH update url, events and/or enabled for one of the user's webhooks */

export async function PATCH(req: Request, context: Context) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { url?: unknown; events?: unknown; enabled?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.url !== undefined) {
    const urlError = validateWebhookUrl(body.url);
    if (urlError) {
      return NextResponse.json({ error: urlError }, { status: 400 });
    }
    update.url = (body.url as string).trim();
  }
  if (body.events !== undefined) {
    const eventsError = validateWebhookEvents(body.events);
    if (eventsError) {
      return NextResponse.json({ error: eventsError }, { status: 400 });
    }
    update.events = [...new Set(body.events as string[])];
  }
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { error: "enabled must be a boolean" },
        { status: 400 },
      );
    }
    update.enabled = body.enabled;
  }
  if (Object.keys(update).length === 1) {
    return NextResponse.json(
      { error: "Nothing to update" },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from("webhooks")
    .update(update)
    .eq("id", id)
    .eq("user_id", user.id)
    .select(PUBLIC_COLUMNS)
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
  if (!data) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }

  return NextResponse.json({ data });
}

/* DELETE one of the user's webhooks */

export async function DELETE(_req: Request, context: Context) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("webhooks")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id")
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
  if (!data) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }

  return NextResponse.json({ data: { id: data.id, deleted: true } });
}
