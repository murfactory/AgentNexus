// app/api/public/v1/devops/work-items/[id]/route.ts
//
// REST mirrors for single DevOps work-item operations.
//
//   GET   → devops_get_work_item
//   PATCH → devops_update_work_item

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return restToolCall(req, "devops_get_work_item", { id: Number(id) });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json();
  return restToolCall(req, "devops_update_work_item", { id: Number(id), ...body });
}
