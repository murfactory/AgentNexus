// app/api/public/v1/workspace/todos/route.ts
//
// REST mirror for workspace_list_todos (GET) and workspace_create_todo (POST).
// Auth + tile-gate + rate-limit are handled by restToolCall → dispatchTool.

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const args = {
    status: url.searchParams.get("status") ?? undefined,
    projectId: url.searchParams.get("projectId") ?? undefined,
    range:
      url.searchParams.get("from") || url.searchParams.get("to")
        ? {
            from: url.searchParams.get("from") ?? undefined,
            to: url.searchParams.get("to") ?? undefined,
          }
        : undefined,
  };
  return restToolCall(req, "workspace_list_todos", args);
}

export async function POST(req: Request) {
  return restToolCall(req, "workspace_create_todo", await req.json());
}
