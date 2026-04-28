// app/api/notifications/[id]/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { lookupUserIdByEmail } from "@/shared/lib/db/feedback-reports-client";
import { markNotificationRead } from "@/shared/lib/db/notifications-client";

export const runtime = "nodejs";

export async function PATCH(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = await lookupUserIdByEmail(email);
  if (userId == null) return NextResponse.json({ error: "User unknown" }, { status: 404 });

  const { id } = await ctx.params;
  const ok = await markNotificationRead(id, userId);
  if (!ok) return NextResponse.json({ error: "Not found or already read" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
