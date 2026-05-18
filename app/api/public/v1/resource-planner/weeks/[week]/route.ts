// app/api/public/v1/resource-planner/weeks/[week]/route.ts
//
// REST mirror for resource_planner_get_week (GET).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Path param:
//   [week]  — ISO week string, e.g. "2026-W20"
//
// Query params:
//   ?userEmail=<email>   (optional; requires admin to query another user)
//
// Next.js 15: params is a Promise — must be awaited.

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ week: string }> },
) {
  const { week } = await ctx.params;
  const url = new URL(req.url);
  return restToolCall(req, "resource_planner_get_week", {
    week,
    userEmail: url.searchParams.get("userEmail") ?? undefined,
  });
}
