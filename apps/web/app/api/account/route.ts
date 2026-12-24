import { getSessionUser } from "@/lib/auth/session";
import { changeEmail, updateAuthUserName } from "@/lib/auth/server-api";
import { ensureProfile, query, queryOne } from "@/lib/db/pool";

export async function GET() {
  const user = await getSessionUser();

  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  await ensureProfile(user.id, user.name);

  const profile = await queryOne<{
    full_name: string | null;
    created_at: string;
  }>(
    `select full_name, created_at from public.profiles where id = $1`,
    [user.id],
  );

  return Response.json({
    id: user.id,
    email: user.email,
    full_name: profile?.full_name || user.name || "",
    created_at: profile?.created_at ?? null,
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();

  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { fullName, email } = await req.json();

  // Update name
  if (fullName) {
    await ensureProfile(user.id, fullName);
    await query(
      `update public.profiles
       set full_name = $1, updated_at = now()
       where id = $2`,
      [fullName, user.id],
    );
    await updateAuthUserName(fullName);
  }

  // Update email (confirmation is sent by the authentication service)
  if (email && email !== user.email) {
    const { error } = await changeEmail(email);
    if (error) {
      return new Response(error.message, { status: 400 });
    }
  }

  return Response.json({ success: true });
}

export async function DELETE() {
  const user = await getSessionUser();

  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    // Application tables reference the auth user with ON DELETE CASCADE,
    // so removing the auth record removes the account and its data.
    await query(`delete from auth."user" where id = $1`, [user.id]);
  } catch (err) {
    console.error("[ACCOUNT DELETE ERROR]", err);
    return new Response("Failed to delete account", { status: 400 });
  }

  return Response.json({ success: true });
}
