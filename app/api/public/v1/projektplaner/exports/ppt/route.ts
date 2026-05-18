// app/api/public/v1/projektplaner/exports/ppt/route.ts
//
// REST mirror for projektplaner_export_ppt (POST).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Body (JSON):
//   { projectId: string (UUID), snapshotId?: number }
//
// Returns immediately:
//   { jobId, status: "pending", pollIntervalSec: 5, snapshotId, projectId, message }
//
// Poll result via: GET /api/public/v1/jobs/<jobId>

export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  return restToolCall(req, "projektplaner_export_ppt", body);
}
