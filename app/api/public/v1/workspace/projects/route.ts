// app/api/public/v1/workspace/projects/route.ts
//
// REST mirror for workspace_list_projects (GET).
// Auth + tile-gate + rate-limit are handled by restToolCall → dispatchTool.
//
// Query params:
//   ?filter=all|over_budget|internal|external   (default: all)

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  return restToolCall(req, "workspace_list_projects", {
    filter: url.searchParams.get("filter") ?? undefined,
  });
}
