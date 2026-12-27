import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendWelcomeEmail } from "@/lib/services/system-email.service";

/** Sends the one-time welcome email for the signed-in user.
 *  Safe to call on every sign-in: delivery is de-duplicated. */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const result = await sendWelcomeEmail({
    id: user.id,
    email: user.email,
    name:
      (user.user_metadata?.full_name as string | undefined) ||
      (user.user_metadata?.name as string | undefined),
  });
  return NextResponse.json({ sent: result.sent });
}
