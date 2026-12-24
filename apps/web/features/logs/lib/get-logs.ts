import { query, queryOne } from "@/lib/db/pool";

export interface EmailLog {
  id: string;
  to_email: string;
  subject: string;
  html: string | null;
  error: string | null;
  status: string;
  created_at: string;
}

export async function getLogs(userId: string, page = 1, status?: string) {
  const PAGE_SIZE = 20;
  const offset = (page - 1) * PAGE_SIZE;
  const hasStatus = Boolean(status && status !== "all");

  const logs = await query<EmailLog>(
    `select id, to_email, subject, html, error, status, created_at
     from public.emails_log
     where user_id = $1
       ${hasStatus ? "and status = $4" : ""}
     order by created_at desc
     limit $2 offset $3`,
    hasStatus ? [userId, PAGE_SIZE, offset, status] : [userId, PAGE_SIZE, offset],
  );

  const totalRow = await queryOne<{ count: string }>(
    `select count(*)::text as count
     from public.emails_log
     where user_id = $1
       ${hasStatus ? "and status = $2" : ""}`,
    hasStatus ? [userId, status] : [userId],
  );

  return {
    logs,
    total: Number(totalRow?.count ?? 0),
    pageSize: PAGE_SIZE,
  };
}
