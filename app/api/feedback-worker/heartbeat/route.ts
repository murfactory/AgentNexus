// app/api/feedback-worker/heartbeat/route.ts
import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedWorker } from "@/shared/lib/feedback-worker-auth";
import { upsertWorker } from "@/features/feedback-worker/lib/db-client";
import type { HeartbeatRequest } from "@/features/feedback-worker/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: HeartbeatRequest;
  try {
    body = (await req.json()) as HeartbeatRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.workerId || !body.hostname || !body.status) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  try {
    await upsertWorker(body);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("[feedback-worker/heartbeat] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
