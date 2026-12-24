import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { query } from "@/lib/db/pool";

function clampLimit(value: string | null) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 200;
  return Math.min(1000, Math.max(1, Math.floor(parsed)));
}

function resolveRangeStart(range: string | null) {
  const now = new Date();

  if (range === "1d") {
    return new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  }

  if (range === "7d") {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  }

  if (range === "30d") {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  }

  if (range === "90d") {
    return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  }

  return null;
}

interface FormSummary {
  id: string;
  name: string;
  slug: string;
}

interface SubmissionRow {
  id: string;
  form_id: string;
  data: unknown;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
}

export async function GET(req: Request) {
  try {
    const user = await getSessionUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(req.url);
    const formIdParam = (url.searchParams.get("formId") || "").trim();
    const rangeParam = (url.searchParams.get("range") || "all").trim();
    const limit = clampLimit(url.searchParams.get("limit"));
    const rangeStartIso = resolveRangeStart(rangeParam);

    // Only the session user's forms are visible; submissions are then
    // scoped to those form ids.
    const formList = await query<FormSummary>(
      `select id, name, slug
       from public.forms
       where user_id = $1
         ${formIdParam ? "and id = $2" : ""}
       order by created_at desc`,
      formIdParam ? [user.id, formIdParam] : [user.id],
    );

    const formIds = formList.map((form) => form.id).filter(Boolean);

    if (formIds.length === 0) {
      return NextResponse.json({ submissions: [], forms: formList });
    }

    const submissions = await query<SubmissionRow>(
      `select id, form_id, data, ip, user_agent, created_at
       from public.form_submissions
       where form_id = any($1::uuid[])
         ${rangeStartIso ? "and created_at >= $3" : ""}
       order by created_at desc
       limit $2`,
      rangeStartIso ? [formIds, limit, rangeStartIso] : [formIds, limit],
    );

    const formsById = new Map(formList.map((form) => [form.id, form]));

    const normalizedSubmissions = submissions.map((submission) => {
      const form = formsById.get(submission.form_id);

      return {
        id: submission.id,
        form_id: submission.form_id,
        form_name: form?.name || "Unknown form",
        form_slug: form?.slug || "",
        created_at: submission.created_at,
        ip: submission.ip,
        user_agent: submission.user_agent,
        data:
          submission.data && typeof submission.data === "object"
            ? submission.data
            : {},
      };
    });

    return NextResponse.json({
      submissions: normalizedSubmissions,
      forms: formList,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch submissions" },
      { status: 500 },
    );
  }
}
