import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getSessionUser } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";
import { normalizeFormSchema } from "@/lib/forms/normalize-schema";

function generateShortCode(length = 7) {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = randomBytes(length);
  let result = "";

  for (let i = 0; i < length; i += 1) {
    result += alphabet[bytes[i] % alphabet.length];
  }

  return result;
}

function slugifyName(input: string) {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "form"
  );
}

function randomSlugSuffix(length = 4) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = randomBytes(length);
  let result = "";

  for (let i = 0; i < length; i += 1) {
    result += alphabet[bytes[i] % alphabet.length];
  }

  return result;
}

async function generateUniqueSlug(baseSlug: string) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffixLength = attempt < 4 ? 4 : 6;
    const candidate = `${baseSlug}-${randomSlugSuffix(suffixLength)}`;

    const existing = await queryOne<{ id: string }>(
      `select id from public.forms where slug = $1 limit 1`,
      [candidate],
    );

    if (!existing) {
      return candidate;
    }
  }

  return `${baseSlug}-${randomBytes(6).toString("hex")}`;
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const name = body?.name?.trim();

    if (!name) {
      return NextResponse.json({ error: "Form name required" }, { status: 400 });
    }

    const baseSlug = slugifyName(name);
    const slug = await generateUniqueSlug(baseSlug);

    const rawSettings = body?.settings ?? {};
    const successMessage =
      typeof rawSettings?.success_message === "string"
        ? rawSettings.success_message
        : typeof rawSettings?.successMessage === "string"
          ? rawSettings.successMessage
          : "Thanks! Your response has been submitted.";

    const emailEnabled = Boolean(
      rawSettings?.email_enabled ?? rawSettings?.notify ?? false,
    );

    const notifyEmail =
      typeof rawSettings?.notify_email === "string"
        ? rawSettings.notify_email.trim()
        : "";

    const schemaMode = rawSettings?.schema_mode === "strict" ? "strict" : "flexible";

    const publicApiKey = `fpk_${randomBytes(18).toString("base64url")}`;

    let shortCode = "";
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const candidate = generateShortCode(7);
      const existing = await queryOne<{ id: string }>(
        `select id from public.forms
         where settings->>'short_code' = $1
         limit 1`,
        [candidate],
      );

      if (!existing) {
        shortCode = candidate;
        break;
      }
    }

    if (!shortCode) {
      shortCode = generateShortCode(9);
    }

    const allowedOrigins = Array.isArray(rawSettings?.allowed_origins)
      ? rawSettings.allowed_origins
          .map((origin: unknown) =>
            typeof origin === "string" ? origin.trim() : "",
          )
          .filter(Boolean)
      : [];

    const settings = {
      success_message: successMessage,
      email_enabled: emailEnabled,
      schema_mode: schemaMode,
      public_api_key: publicApiKey,
      short_code: shortCode,
      allowed_origins: allowedOrigins,
      ...(notifyEmail || (emailEnabled && user.email)
        ? { notify_email: notifyEmail || user.email }
        : {}),
    };

    const normalizedSchema = normalizeFormSchema(
      body?.fields ?? body?.schema ?? [],
    );

    const form = await queryOne(
      `insert into public.forms
         (user_id, name, slug, schema, settings, is_active)
       values ($1, $2, $3, $4::jsonb, $5::jsonb, true)
       returning *`,
      [
        user.id,
        name,
        slug,
        JSON.stringify(normalizedSchema),
        JSON.stringify(settings),
      ],
    );

    return NextResponse.json({ form }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to create form" },
      { status: 500 },
    );
  }
}

interface FormListRow {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  settings: unknown;
  is_active: boolean;
}

export async function GET() {
  try {
    const user = await getSessionUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = await query<FormListRow>(
      `select id, name, slug, created_at, settings, is_active
       from public.forms
       where user_id = $1
       order by created_at desc`,
      [user.id],
    );

    const formIds = data.map((form) => form.id);
    let submissionsByForm: Record<string, number> = {};

    if (formIds.length > 0) {
      const submissions = await query<{ form_id: string; count: string }>(
        `select form_id, count(*)::text as count
         from public.form_submissions
         where form_id = any($1::uuid[])
         group by form_id`,
        [formIds],
      );

      submissionsByForm = submissions.reduce<Record<string, number>>(
        (acc, row) => {
          acc[row.form_id] = Number(row.count);
          return acc;
        },
        {},
      );
    }

    const forms = data.map((form) => ({
      ...form,
      submissions_count: submissionsByForm[form.id] ?? 0,
    }));

    return NextResponse.json({ forms });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to fetch forms" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getSessionUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json({ error: "Form id required" }, { status: 400 });
    }

    await query(
      `delete from public.forms where id = $1 and user_id = $2`,
      [id, user.id],
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to delete form" },
      { status: 500 },
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await getSessionUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const action =
      typeof body?.action === "string" ? body.action.trim() : "";

    if (!id) {
      return NextResponse.json({ error: "Form id required" }, { status: 400 });
    }

    if (action !== "regenerate_public_api_key") {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const existingForm = await queryOne<{
      id: string;
      settings: unknown;
    }>(
      `select id, settings from public.forms
       where id = $1 and user_id = $2`,
      [id, user.id],
    );

    if (!existingForm) {
      return NextResponse.json({ error: "Form not found" }, { status: 404 });
    }

    let settings: Record<string, unknown> = {};
    if (existingForm.settings && typeof existingForm.settings === "object") {
      settings = existingForm.settings as Record<string, unknown>;
    } else if (typeof existingForm.settings === "string") {
      try {
        const parsed = JSON.parse(existingForm.settings);
        if (parsed && typeof parsed === "object") {
          settings = parsed as Record<string, unknown>;
        }
      } catch {
        settings = {};
      }
    }

    const publicApiKey = `fpk_${randomBytes(18).toString("base64url")}`;

    const nextSettings = {
      ...settings,
      public_api_key: publicApiKey,
    };

    await query(
      `update public.forms
       set settings = $1::jsonb, updated_at = now()
       where id = $2 and user_id = $3`,
      [JSON.stringify(nextSettings), existingForm.id, user.id],
    );

    return NextResponse.json({
      ok: true,
      public_api_key: publicApiKey,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to update form" },
      { status: 500 },
    );
  }
}
