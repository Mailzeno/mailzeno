import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { query } from "@/lib/db/pool";

export async function GET() {
  try {
    const user = await getSessionUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const logs = await query(
      `select id, to_email, subject, status, created_at
       from public.emails_log
       where user_id = $1
       order by created_at desc
       limit 50`,
      [user.id],
    );

    return NextResponse.json({ logs });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
