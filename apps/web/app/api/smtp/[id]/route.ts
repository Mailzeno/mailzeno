import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { query } from "@/lib/db/pool";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { is_active, is_default } = body;

  try {
    // Toggle active
    if (typeof is_active === "boolean") {
      await query(
        `update public.smtp_accounts
         set is_active = $1, updated_at = now()
         where id = $2 and user_id = $3`,
        [is_active, id, user.id],
      );
    }

    // Set default SMTP
    if (is_default === true) {
      await query(
        `update public.smtp_accounts
         set is_default = false, updated_at = now()
         where user_id = $1`,
        [user.id],
      );

      await query(
        `update public.smtp_accounts
         set is_default = true, updated_at = now()
         where id = $1 and user_id = $2`,
        [id, user.id],
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to update SMTP",
      },
      { status: 500 },
    );
  }
}

// Delete SMTP
export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await query(
      `delete from public.smtp_accounts
       where id = $1 and user_id = $2`,
      [id, user.id],
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to delete SMTP",
      },
      { status: 500 },
    );
  }
}
