// app/api/public/v1/projektplaner/projects/route.ts
//
// REST mirror for projektplaner_list_projects (GET).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Query params:
//   ?status=active|planned|paused|done|archived   (optional)

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  return restToolCall(req, "projektplaner_list_projects", {
    status: url.searchParams.get("status") ?? undefined,
  });
}
