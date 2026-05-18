// app/api/public/v1/workspace/notes/route.ts
//
// REST mirror for workspace_list_notes (GET) and workspace_create_note (POST).
// Auth + tile-gate + rate-limit are handled by restToolCall → dispatchTool.

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  return restToolCall(req, "workspace_list_notes", {
    visibility: url.searchParams.get("visibility") ?? undefined,
  });
}

export async function POST(req: Request) {
  return restToolCall(req, "workspace_create_note", await req.json());
}
