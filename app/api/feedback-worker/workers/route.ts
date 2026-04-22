// app/api/feedback-worker/workers/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listWorkers } from "@/features/feedback-worker/lib/db-client";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const currentUser = await getUserByEmail(session.user.email);
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const workers = await listWorkers();
    return NextResponse.json({ workers });
  } catch (err) {
    console.error("[feedback-worker/workers] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
