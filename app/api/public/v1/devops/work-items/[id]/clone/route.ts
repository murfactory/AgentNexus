// app/api/public/v1/devops/work-items/[id]/clone/route.ts
//
// REST mirror for devops_clone_work_item.
//
//   POST → devops_clone_work_item

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json();
  return restToolCall(req, "devops_clone_work_item", { id: Number(id), ...body });
}
