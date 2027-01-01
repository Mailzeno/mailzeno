import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  SYSTEM_TEMPLATE_SLUGS,
  excludeSystemTemplates,
} from "@/lib/templates/starter-templates";

/**
 * Starter template catalogue. Content lives in the system_templates
 * table (maintained outside the codebase) and is read with the
 * service-role client; the table itself is not publicly readable.
 * The platform's own system email templates share that table and are
 * excluded here so they never reach the dashboard.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("system_templates")
    .select("id, slug, name, subject, body, category, variables")
    .eq("is_active", true)
    .not("slug", "in", `(${SYSTEM_TEMPLATE_SLUGS.join(",")})`)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    // Catalogue not provisioned yet: dashboard simply shows no starters.
    return NextResponse.json({ data: [] });
  }
  return NextResponse.json({ data: excludeSystemTemplates(data ?? []) });
}
