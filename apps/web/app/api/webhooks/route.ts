import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createEncryptionService } from "@/lib/encryption";
import {
  generateWebhookSecret,
  isMissingWebhooksTable,
  MAX_WEBHOOKS_PER_USER,
  validateWebhookEvents,
  validateWebhookUrl,
  WEBHOOKS_NOT_READY_ERROR,
} from "@/lib/services/webhook.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLIC_COLUMNS = "id, url, events, enabled, created_at, updated_at";

/* GET the current user's webhooks (secrets are never returned) */

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("webhooks")
    .select(PUBLIC_COLUMNS)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingWebhooksTable(error)) {
      return NextResponse.json(
        { error: WEBHOOKS_NOT_READY_ERROR },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data: data ?? [] });
}

/* POST create a webhook; the signing secret is returned only here, once */

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { url?: unknown; events?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const urlError = validateWebhookUrl(body.url);
  if (urlError) {
    return NextResponse.json({ error: urlError }, { status: 400 });
  }
  const eventsError = validateWebhookEvents(body.events);
  if (eventsError) {
    return NextResponse.json({ error: eventsError }, { status: 400 });
  }

  const { count, error: countError } = await supabase
    .from("webhooks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);
  if (countError) {
    if (isMissingWebhooksTable(countError)) {
      return NextResponse.json(
        { error: WEBHOOKS_NOT_READY_ERROR },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: countError.message }, { status: 500 });
  }
  if ((count ?? 0) >= MAX_WEBHOOKS_PER_USER) {
    return NextResponse.json(
      { error: `You can create up to ${MAX_WEBHOOKS_PER_USER} webhooks` },
      { status: 400 },
    );
  }

  const secret = generateWebhookSecret();
  let secretEncrypted: string;
  try {
    secretEncrypted = createEncryptionService().encrypt(secret);
  } catch {
    return NextResponse.json(
      { error: "Webhooks are not configured on this deployment" },
      { status: 503 },
    );
  }

  const { data, error } = await supabase
    .from("webhooks")
    .insert({
      user_id: user.id,
      url: (body.url as string).trim(),
      secret_encrypted: secretEncrypted,
      events: [...new Set(body.events as string[])],
      enabled: true,
    })
    .select(PUBLIC_COLUMNS)
    .single();

  if (error) {
    if (isMissingWebhooksTable(error)) {
      return NextResponse.json(
        { error: WEBHOOKS_NOT_READY_ERROR },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data: { ...data, secret } }, { status: 201 });
}
