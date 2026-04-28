// app/api/notifications/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { lookupUserIdByEmail } from "@/shared/lib/db/feedback-reports-client";
import { listUnreadForUser } from "@/shared/lib/db/notifications-client";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = await lookupUserIdByEmail(email);
  if (userId == null) return NextResponse.json({ items: [], unreadCount: 0 });

  const { items, unreadCount } = await listUnreadForUser(userId, 20);
  return NextResponse.json({
    unreadCount,
    items: items.map((it) => ({
      id: it.id,
      source: it.source,
      sourceId: it.source_id,
      title: it.title,
      body: it.body,
      linkUrl: it.link_url,
      createdAt: it.created_at,
    })),
  });
}
