// app/api/public/v1/projektplaner/projects/[id]/phases/route.ts
//
// REST mirror for projektplaner_list_phases (GET).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return restToolCall(req, "projektplaner_list_phases", { projectId: id });
}
