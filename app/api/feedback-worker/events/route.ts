// app/api/feedback-worker/events/route.ts
import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedWorker } from "@/shared/lib/feedback-worker-auth";
import { ingestEvent } from "@/features/feedback-worker/lib/db-client";
import type { WorkerEventIngestRequest } from "@/features/feedback-worker/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: WorkerEventIngestRequest;
  try {
    body = (await req.json()) as WorkerEventIngestRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.workerId || !body.issueNumber || !body.issueTitle || !body.event || !body.timestamp) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  try {
    const jobId = await ingestEvent(body);
    return NextResponse.json({ ok: true, jobId });
  } catch (err: unknown) {
    console.error("[feedback-worker/events] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
