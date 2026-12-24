import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";

// Helper functions

function generateSlug(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function extractVariables(text: string) {
  const regex = /{{(.*?)}}/g;
  const matches = [...text.matchAll(regex)];
  return [...new Set(matches.map((m) => m[1].trim()))];
}

// API Routes GET /api/templates -> list templates

export async function GET() {
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await query(
      `select * from public.templates
       where user_id = $1 and is_active = true
       order by created_at desc`,
      [user.id],
    );

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to fetch templates" },
      { status: 400 },
    );
  }
}

// API Routes create template

export async function POST(req: Request) {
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

  const templateKey = generateSlug(name);
  const variables = extractVariables(subject + " " + body);

  try {
    const data = await queryOne(
      `insert into public.templates
         (user_id, name, slug, template_key, subject, body, variables)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning *`,
      [user.id, name, templateKey, templateKey, subject, body, variables],
    );

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Failed to create template" },
      { status: 400 },
    );
  }
}
