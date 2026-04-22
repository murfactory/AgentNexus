// app/api/feedback-worker/jobs/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listJobs } from "@/features/feedback-worker/lib/db-client";
import type { FeedbackJobStatus } from "@/features/feedback-worker/lib/types";

export const runtime = "nodejs";

const ALLOWED_STATUS: FeedbackJobStatus[] = ["running", "done", "escalated", "failed"];

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const currentUser = await getUserByEmail(session.user.email);
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const limitRaw = url.searchParams.get("limit");
  const statusRaw = url.searchParams.get("status");
  const from = url.searchParams.get("from") ?? undefined;

  const limit = limitRaw ? Math.min(Math.max(parseInt(limitRaw, 10) || 50, 1), 200) : 50;
  const status = statusRaw && ALLOWED_STATUS.includes(statusRaw as FeedbackJobStatus)
    ? (statusRaw as FeedbackJobStatus)
    : undefined;

  try {
    const jobs = await listJobs({ limit, status, from });
    return NextResponse.json({ jobs });
  } catch (err) {
    console.error("[feedback-worker/jobs] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
