import { createClient } from "@/lib/supabase/server";

const BASE_COLUMNS = "id, to_email, subject, html, error, status, created_at";
const TRACKING_COLUMNS =
  "tracking_enabled, opened_at, last_opened_at, open_count, clicked_at, last_clicked_at, click_count";

export async function getLogs(userId: string, page = 1, status?: string) {
  const supabase = await createClient();

  const PAGE_SIZE = 20;
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const runQuery = (columns: string) => {
    let query = supabase
      .from("emails_log")
      .select(columns, { count: "exact" })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(from, to);
    if (status && status !== "all") {
      query = query.eq("status", status);
    }
    return query;
  };

  // Tracking columns arrive with migration 0003; fall back gracefully
  // until it has been applied.
  let { data, count, error } = await runQuery(
    `${BASE_COLUMNS}, ${TRACKING_COLUMNS}`,
  );
  if (error) {
    ({ data, count } = await runQuery(BASE_COLUMNS));
  }

  return {
    logs: data ?? [],
    total: count ?? 0,
    pageSize: PAGE_SIZE,
  };
}
