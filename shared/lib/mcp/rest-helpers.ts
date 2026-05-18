// shared/lib/mcp/rest-helpers.ts
//
// Thin REST wrapper used by every /api/public/v1/<feature>/* route to forward
// an HTTP request through the same auth + tile-gate + rate-limit + dispatch
// pipeline as the Streamable-HTTP MCP endpoint.
//
// Usage:
//   export async function GET(req: Request) {
//     return restToolCall(req, "workspace_list_todos", { status: "open" });
//   }

import { NextResponse } from "next/server";
import { authenticateAndBuildContext, AuthError } from "./auth/context";
import { dispatchTool } from "./dispatch";

function errorStatus(code: string): number {
  switch (code) {
    case "unauthorized":
      return 401;
    case "tile_forbidden":
    case "mcp_opt_in_required":
    case "resource_not_owned":
    case "admin_required":
      return 403;
    case "not_found":
      return 404;
    case "validation_failed":
      return 422;
    case "rate_limited":
      return 429;
    default:
      return 500;
  }
}

/**
 * Authenticate the caller from the Authorization header, then route the call
 * through dispatchTool (opt-in → tile gate → rate-limit → Zod validate →
 * handler). Returns a NextResponse with the handler result on success or a
 * structured JSON error on failure.
 */
export async function restToolCall(
  req: Request,
  toolName: string,
  args: unknown,
): Promise<NextResponse> {
  let ctx;
  try {
    ctx = await authenticateAndBuildContext(
      req.headers.get("authorization"),
      "rest",
    );
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "Authentication failed" }, { status: 500 });
  }

  const r = await dispatchTool(toolName, args, ctx);

  if (r.isError) {
    return NextResponse.json(
      { error: r.errorMessage, code: r.errorCode },
      { status: errorStatus(r.errorCode) },
    );
  }

  return NextResponse.json(r.result);
}
