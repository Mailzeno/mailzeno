import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const runQuery = (columns: string) =>
      supabase
        .from("emails_log")
        .select(columns)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);

    // Tracking columns arrive with migration 0003; fall back until applied.
    let { data, error } = await runQuery(
      "id, to_email, subject, status, created_at, tracking_enabled, opened_at, open_count, clicked_at, click_count",
    );
    if (error) {
      ({ data, error } = await runQuery(
        "id, to_email, subject, status, created_at",
      ));
    }

    if (error) {
      return NextResponse.json(
        { error: "Failed to fetch logs" },
        { status: 500 }
      );
    }

    return NextResponse.json({ logs: data });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
