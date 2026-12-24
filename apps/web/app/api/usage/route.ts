import { getSessionUser } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";

interface EmailStat {
  day: string;
  count: string;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const range = searchParams.get("range");

  const user = await getSessionUser();

  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Range mode: per-day counts for the analytics chart. The stats
  // function is scoped to the session user explicitly.
  if (range === "7" || range === "30") {
    const days = Number(range);

    const daily = await query<EmailStat>(
      "select day, count from public.get_email_stats($1, $2)",
      [user.id, days],
    );

    return Response.json({
      daily: daily.map((row) => ({
        day: row.day,
        count: Number(row.count),
      })),
    });
  }

  // Overview mode
  const todayISO = new Date().toISOString().split("T")[0];

  const firstDay = new Date();
  firstDay.setDate(1);

  const [todayRow, monthRow, profile] = await Promise.all([
    queryOne<{ count: string }>(
      `select count(*)::text as count from public.emails_log
       where user_id = $1 and created_at >= $2`,
      [user.id, todayISO],
    ),
    queryOne<{ count: string }>(
      `select count(*)::text as count from public.emails_log
       where user_id = $1 and created_at >= $2`,
      [user.id, firstDay.toISOString()],
    ),
    queryOne<{ plan: string; pro_expires_at: string | null }>(
      `select plan, pro_expires_at from public.profiles where id = $1`,
      [user.id],
    ),
  ]);

  const plan = profile?.plan || "free";
  let limit: number | null = 100;

  if (
    plan === "pro" &&
    profile?.pro_expires_at &&
    new Date(profile.pro_expires_at) > new Date()
  ) {
    limit = 10000;
  }

  return Response.json({
    today: Number(todayRow?.count ?? 0),
    month: Number(monthRow?.count ?? 0),
    plan,
    limit,
  });
}
