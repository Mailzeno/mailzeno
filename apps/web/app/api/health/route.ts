import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db/pool";

export const runtime = "nodejs";

export async function GET() {
  try {
    // Simple DB check
    await queryOne("select 1 as ok");

    return NextResponse.json(
      {
        status: "ok",
        service: "mailzeno-api",
        timestamp: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        message: err instanceof Error ? err.message : "Database unreachable",
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
}
