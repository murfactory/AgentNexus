// app/api/public/v1/diagram-generator/diagrams/png/route.ts
//
// REST mirror for diagram_generator_export_png (POST).
// Auth + tile-gate + rate-limit handled by restToolCall → dispatchTool.
//
// Body (JSON) — one of:
//   { "mermaid": "<raw mermaid code>" }
//   { "sessionId": "<uuid>" }
//
// Returns JSON: { dataUri: "data:image/png;base64,...", sizeBytes: number, mimeType: "image/png" }

export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { restToolCall } from "@/shared/lib/mcp/rest-helpers";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  return restToolCall(req, "diagram_generator_export_png", body);
}
