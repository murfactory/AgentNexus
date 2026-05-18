// app/api/public/v1/jobs/[id]/route.ts
//
// REST mirror for mcp_get_job.
// GET /api/public/v1/jobs/<jobId>
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return restToolCall(req, "mcp_get_job", { jobId: id });
}
