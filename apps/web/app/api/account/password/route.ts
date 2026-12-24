import { getSessionUser } from "@/lib/auth/session";
import { changePassword } from "@/lib/auth/server-api";

export async function POST(req: Request) {
  const user = await getSessionUser();

  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { currentPassword, newPassword } = await req.json();

  if (!currentPassword || !newPassword || newPassword.length < 6) {
    return new Response("Invalid password", { status: 400 });
  }

  // The authentication service verifies the current password before
  // applying the change and revokes other sessions.
  const { error } = await changePassword(currentPassword, newPassword);

  if (error) {
    return new Response("Current password incorrect", { status: 400 });
  }

  return Response.json({ success: true });
}
