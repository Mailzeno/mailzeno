import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";

/* util */

function extractVariables(text: string) {
  const regex = /{{(.*?)}}/g;
  const matches = [...text.matchAll(regex)];
  return [...new Set(matches.map((m) => m[1].trim()))];
}

/* get by id */

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const data = await queryOne(
    `select * from public.templates
     where id = $1 and user_id = $2`,
    [id, user.id],
  );

  if (!data) {
    return NextResponse.json({ message: "Template not found" }, { status: 400 });
  }

  return NextResponse.json({ data });
}

/* Update */

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { name, subject, body } = await req.json();

  if (!name || !subject || !body) {
    return NextResponse.json(
      { message: "All fields are required" },
      { status: 400 },
    );
  }

  const variables = extractVariables(subject + " " + body);

  try {
    const data = await queryOne(
      `update public.templates
       set name = $1, subject = $2, body = $3, variables = $4,
           updated_at = now()
       where id = $5 and user_id = $6
       returning *`,
      [name, subject, body, variables, id, user.id],
    );

    if (!data) {
      return NextResponse.json(
        { message: "Template not found" },
        { status: 400 },
      );
    }

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to update template" },
      { status: 400 },
    );
  }
}

/* Delete */

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const data = await query(
    `delete from public.templates
     where id = $1 and user_id = $2
     returning id`,
    [id, user.id],
  );

  if (data.length === 0) {
    return NextResponse.json(
      { message: "Template not found" },
      { status: 404 },
    );
  }

  return NextResponse.json({ success: true });
}
