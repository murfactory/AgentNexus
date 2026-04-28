// app/api/notifications/mark-all-read/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { lookupUserIdByEmail } from "@/shared/lib/db/feedback-reports-client";
import { markAllNotificationsRead } from "@/shared/lib/db/notifications-client";

export const runtime = "nodejs";

export async function POST() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = await lookupUserIdByEmail(email);
  if (userId == null) return NextResponse.json({ error: "User unknown" }, { status: 404 });

  const updated = await markAllNotificationsRead(userId);
  return NextResponse.json({ ok: true, updated });
}
