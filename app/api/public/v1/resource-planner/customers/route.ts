// app/api/public/v1/resource-planner/customers/route.ts
//
// REST mirror for resource_planner_list_customers_for_user (GET).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Query params:
//   ?userEmail=<email>   (optional; requires admin to query another user)

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  return restToolCall(req, "resource_planner_list_customers_for_user", {
    userEmail: url.searchParams.get("userEmail") ?? undefined,
  });
}
