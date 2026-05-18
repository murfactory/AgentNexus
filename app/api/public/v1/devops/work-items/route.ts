// app/api/public/v1/devops/work-items/route.ts
//
// REST mirrors for DevOps work-item tools.
//
//   GET  ?state=Active → devops_list_my_work_items
//   POST (body)        → devops_create_work_item

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const args = {
    state: url.searchParams.get("state") ?? undefined,
  };
  return restToolCall(req, "devops_list_my_work_items", args);
}

export async function POST(req: Request) {
  return restToolCall(req, "devops_create_work_item", await req.json());
}
