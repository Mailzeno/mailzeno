import { NextRequest, NextResponse } from "next/server";
import {
  decodeClickTarget,
  recordTrackingEvent,
  verifyClickUrl,
} from "@/lib/services/tracking.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Click-tracking redirect. Only URLs MailZeno signed at send time are
 * forwarded, so this endpoint cannot be used as an open redirect.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const encoded = req.nextUrl.searchParams.get("u") ?? "";
  const signature = req.nextUrl.searchParams.get("s") ?? "";
  const url = encoded ? decodeClickTarget(encoded) : null;

  if (!token || !url || !verifyClickUrl(token, url, signature)) {
    return new NextResponse("Invalid tracking link", { status: 400 });
  }

  await recordTrackingEvent({ token, type: "click", url });
  return NextResponse.redirect(url, {
    status: 302,
    headers: { "Cache-Control": "no-store, private" },
  });
}
