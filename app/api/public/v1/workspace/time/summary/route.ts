// app/api/public/v1/workspace/time/summary/route.ts
//
// REST mirror for workspace_get_time_summary.
// POST body is the union input (customerSlug or projectId) + range.
// Auth + tile-gate + rate-limit are handled by restToolCall → dispatchTool.

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function POST(req: Request) {
  return restToolCall(req, "workspace_get_time_summary", await req.json());
}
