import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isSystemTemplateSlug } from "@/lib/templates/starter-templates";

function extractVariables(text: string) {
  return [...new Set([...text.matchAll(/{{(.*?)}}/g)].map((m) => m[1].trim()))];
}

/** Copy a starter template (by slug/id) or one of the user's own
 *  templates into the user's library. */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const { id } = await req.json().catch(() => ({}));
  if (!id || typeof id !== "string") {
    return NextResponse.json({ message: "id is required" }, { status: 400 });
  }

  let source: { name: string; subject: string; body: string; category?: string | null } | null = null;

  // System email templates are internal and can never be copied into
  // a user's library, whether addressed by slug or by id.
  if (!isSystemTemplateSlug(id)) {
    const { data: starter } = await supabaseAdmin
      .from("system_templates")
      .select("slug, name, subject, body, category")
      .or(`slug.eq.${id},id.eq.${id}`)
      .eq("is_active", true)
      .maybeSingle();
    if (starter && !isSystemTemplateSlug(starter.slug)) source = starter;
  }

  if (!source) {
    const { data: own } = await supabase
      .from("templates")
      .select("name, subject, body, category")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (own) source = own;
  }
  if (!source) {
    return NextResponse.json({ message: "Template not found" }, { status: 404 });
  }

  const name = `${source.name} (Copy)`;
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const { data, error } = await supabase
    .from("templates")
    .insert([{
      user_id: user.id,
      name,
      slug,
      template_key: slug,
      subject: source.subject,
      body: source.body,
      category: source.category ?? null,
      variables: extractVariables(source.subject + " " + source.body),
    }])
    .select()
    .single();
  if (error) {
    return NextResponse.json({ message: error.message }, { status: 400 });
  }
  return NextResponse.json(data, { status: 201 });
}
