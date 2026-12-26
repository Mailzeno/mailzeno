import { NextRequest, NextResponse } from "next/server";
import {
  recordTrackingEvent,
  TRACKING_PIXEL_GIF,
} from "@/lib/services/tracking.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Open-tracking pixel. Always returns the 1x1 GIF — including for unknown
 * tokens — so the endpoint reveals nothing and never breaks an email.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (token) {
    await recordTrackingEvent({ token, type: "open" });
  }
  return new NextResponse(new Uint8Array(TRACKING_PIXEL_GIF), {
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(TRACKING_PIXEL_GIF.length),
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}
