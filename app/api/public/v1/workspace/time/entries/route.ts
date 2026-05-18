// app/api/public/v1/workspace/time/entries/route.ts
//
// REST mirror for workspace_log_time.
// POST body: { workPackageId (INT), description, durationMinutes, date? }
// Auth + tile-gate + rate-limit are handled by restToolCall → dispatchTool.

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function POST(req: Request) {
  return restToolCall(req, "workspace_log_time", await req.json());
}
