import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { queryOne } from "@/lib/db/pool";

export async function POST(req: Request) {
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, name, subject, body } = await req.json();

  if (id) {
    const updated = await queryOne<{ id: string }>(
      `update public.templates
       set name = $1, subject = $2, body = $3, updated_at = now()
       where id = $4 and user_id = $5
       returning id`,
      [name, subject, body, id, user.id],
    );

    if (!updated) {
      return NextResponse.json(
        { error: "Template not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({ id: updated.id });
  }

  const created = await queryOne<{ id: string }>(
    `insert into public.templates (user_id, name, subject, body)
     values ($1, $2, $3, $4)
     returning id`,
    [user.id, name, subject, body],
  );

  return NextResponse.json({ id: created?.id });
}
