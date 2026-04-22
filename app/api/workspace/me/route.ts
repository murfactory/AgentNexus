import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";

/**
 * GET /api/workspace/me — current user identity (id, email, display_name, role).
 * Used by client components that need to resolve the session's user_id without
 * exposing internal DB shape on the NextAuth session.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({
    id: me.id,
    email: me.email,
    display_name: me.display_name,
    role: me.role,
  });
}
