// app/api/public/v1/diagram-generator/diagrams/route.ts
//
// REST mirrors for diagram-generator MCP tools:
//
//   GET  /api/public/v1/diagram-generator/diagrams
//        → diagram_generator_list_recent
//        Query params: limit (number, default 10, max 50)
//
//   POST /api/public/v1/diagram-generator/diagrams
//        → diagram_generator_create
//        Body (JSON): { description: string, type?: string }
//
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.

export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const limitRaw = url.searchParams.get("limit");
  const limit = limitRaw ? parseInt(limitRaw, 10) : 10;
  return restToolCall(req, "diagram_generator_list_recent", { limit });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  return restToolCall(req, "diagram_generator_create", body);
}
