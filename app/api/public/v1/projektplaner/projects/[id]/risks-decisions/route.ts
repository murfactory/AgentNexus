// app/api/public/v1/projektplaner/projects/[id]/risks-decisions/route.ts
//
// REST mirror for projektplaner_list_risks_decisions (GET).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Query params:
//   ?includeClosedMitigated=true   (optional, default: false)

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = new URL(req.url);
  const includeClosedMitigated =
    url.searchParams.get("includeClosedMitigated") === "true" ? true : undefined;
  return restToolCall(req, "projektplaner_list_risks_decisions", {
    projectId: id,
    includeClosedMitigated,
  });
}
