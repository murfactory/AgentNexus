// app/api/feedback-worker/jobs/[id]/events/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getJob, listEventsForJob } from "@/features/feedback-worker/lib/db-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const currentUser = await getUserByEmail(session.user.email);
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await ctx.params;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid job id" }, { status: 400 });
  }
  const url = new URL(req.url);
  const sinceIdRaw = url.searchParams.get("sinceId");
  const sinceId = sinceIdRaw ? parseInt(sinceIdRaw, 10) : undefined;

  try {
    const job = await getJob(id);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    const events = await listEventsForJob(id, { sinceId: Number.isFinite(sinceId) ? sinceId : undefined });
    return NextResponse.json({ job, events });
  } catch (err) {
    console.error("[feedback-worker/jobs/:id/events] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
