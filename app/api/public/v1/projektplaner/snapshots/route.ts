// app/api/public/v1/projektplaner/snapshots/route.ts
//
// REST mirror for projektplaner_create_snapshot (POST).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Body (JSON):
//   { projectId: string (UUID), reportDate?: string (ISO YYYY-MM-DD) }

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
  return restToolCall(req, "projektplaner_create_snapshot", body);
}
