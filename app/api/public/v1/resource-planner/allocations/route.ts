// app/api/public/v1/resource-planner/allocations/route.ts
//
// REST mirror for resource_planner_allocate (POST).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Request body (JSON):
//   week          string   — ISO week e.g. "2026-W20"  (required)
//   projectId     string   — Project UUID              (required for allocationType='project')
//   allocationType string  — 'project'|'vacation'|'sick'|'holiday'|'training'|'internal' (optional)
//   hours         number   — 0.25 increments, max 60   (required)
//   note          string   — optional note
//   userEmail     string   — target user; requires admin if different from caller

export const runtime = "nodejs";

import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return restToolCall(req, "resource_planner_allocate", body);
}
