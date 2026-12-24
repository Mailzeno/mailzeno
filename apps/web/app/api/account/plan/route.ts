import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { ensureProfile, queryOne } from "@/lib/db/pool";

export async function GET() {
  const user = await getSessionUser();

  if (!user) {
    return NextResponse.json({ plan: null }, { status: 401 });
  }

  await ensureProfile(user.id, user.name);

  const profile = await queryOne<{
    plan: string;
    pro_expires_at: string | null;
  }>(
    `select plan, pro_expires_at from public.profiles where id = $1`,
    [user.id],
  );

  const isPro =
    profile?.plan === "pro" &&
    (!profile.pro_expires_at ||
      new Date(profile.pro_expires_at) > new Date());

  return NextResponse.json({ plan: isPro ? "pro" : "free" });
}
