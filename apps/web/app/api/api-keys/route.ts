import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";
import crypto from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Utils */

function generateApiKey() {
  const random = crypto.randomBytes(24).toString("hex");
  return `mz_api_${random}`;
}

function hashApiKey(rawKey: string) {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

interface ApiKeyRow {
  id: string;
  prefix: string;
  is_active: boolean;
  created_at: string;
  last_used_at: string | null;
}

/* GET Active Key */

export async function GET() {
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await queryOne<ApiKeyRow>(
      `select id, prefix, is_active, created_at, last_used_at
       from public.api_keys
       where user_id = $1 and is_active = true
       order by created_at desc
       limit 1`,
      [user.id],
    );

    return NextResponse.json({ data: data ?? null });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch API key" },
      { status: 500 },
    );
  }
}

// Create or Rotate api Key

export async function POST() {
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawKey = generateApiKey();
  const keyHash = hashApiKey(rawKey);
  const prefix = rawKey.slice(0, 14);

  try {
    // Deactivate existing active key, then insert the new one.
    await query(
      `update public.api_keys
       set is_active = false, updated_at = now()
       where user_id = $1`,
      [user.id],
    );

    await query(
      `insert into public.api_keys (user_id, key_hash, prefix, is_active)
       values ($1, $2, $3, true)`,
      [user.id, keyHash, prefix],
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create API key" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    apiKey: rawKey,
  });
}
