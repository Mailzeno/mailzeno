import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db/pool";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    // Secret header protection
    const authHeader = req.headers.get("authorization");

    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await query(
      `delete from public.emails_log
       where retention_expires_at < now()`,
    );

    return NextResponse.json({
      success: true,
      message: "Expired emails cleaned",
    });
  } catch (err) {
    console.error("[CLEANUP FATAL ERROR]", err);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
