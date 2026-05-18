// app/api/public/v1/resource-planner/allocations/[id]/route.ts
//
// REST mirrors for resource_planner_update_allocation (PATCH) and
// resource_planner_delete_allocation (DELETE).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Path param:
//   [id]  — Allocation UUID (UNIQUEIDENTIFIER)
//
// PATCH body (JSON):
//   hours  number            — 0.25 increments, max 60 (required)
//   note   string | null     — optional
//
// DELETE: no body required — allocationId taken from path.
//
// Next.js 15: params is a Promise — must be awaited.

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  return restToolCall(req, "resource_planner_update_allocation", {
    ...body,
    allocationId: id,
  });
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  return restToolCall(_req, "resource_planner_delete_allocation", {
    allocationId: id,
  });
}
