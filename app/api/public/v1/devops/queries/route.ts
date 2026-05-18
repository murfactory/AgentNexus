// app/api/public/v1/devops/queries/route.ts
//
// REST mirror for devops_list_queries.
//
//   GET → devops_list_queries

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  return restToolCall(req, "devops_list_queries", {});
}
