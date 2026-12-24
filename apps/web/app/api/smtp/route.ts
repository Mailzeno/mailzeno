import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";
import { createEncryptionService } from "@/lib/encryption";

export const runtime = "nodejs";

// GET SMTP Accounts (User-scoped)
export async function GET() {
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await query(
      `select id, name, host, port, username, from_email, from_name,
              is_active, is_default, created_at
       from public.smtp_accounts
       where user_id = $1
       order by created_at desc`,
      [user.id],
    );

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch SMTP accounts" },
      { status: 500 },
    );
  }
}

// Create SMTP
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  const encryption = createEncryptionService();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();

  const {
    name,
    host,
    port,
    username,
    password,
    from_email,
    from_name,
    secure,
  } = body;

  if (!name || !host || !port || !username || !password) {
    return NextResponse.json(
      { error: "Missing required SMTP fields" },
      { status: 400 },
    );
  }

  const encryptedPassword = encryption.encrypt(password);

  try {
    const countRow = await queryOne<{ count: string }>(
      `select count(*)::text as count
       from public.smtp_accounts
       where user_id = $1`,
      [user.id],
    );

    const isDefault = Number(countRow?.count ?? 0) === 0;

    const data = await queryOne(
      `insert into public.smtp_accounts
         (user_id, name, host, port, username, password_encrypted,
          from_email, from_name, secure, is_active, is_default)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10)
       returning *`,
      [
        user.id,
        name,
        host,
        Number(port),
        username,
        encryptedPassword,
        from_email,
        from_name ?? null,
        secure ?? true,
        isDefault,
      ],
    );

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create SMTP account" },
      { status: 500 },
    );
  }
}
