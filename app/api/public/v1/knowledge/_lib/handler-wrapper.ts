// app/api/public/v1/knowledge/_lib/handler-wrapper.ts
import { NextRequest, NextResponse } from "next/server";
import { authenticateAndBuildContext, AuthError } from "@/shared/lib/mcp/auth/context";
import { checkRateLimit } from "@/shared/lib/mcp/rate-limit";

export async function handleRestCall<T>(
  req: NextRequest, fn: (ctx: Awaited<ReturnType<typeof authenticateAndBuildContext>>) => Promise<T>,
): Promise<Response> {
  let ctx;
  try { ctx = await authenticateAndBuildContext(req.headers.get("authorization"), "rest"); }
  catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Auth failed" }, { status: 500 });
  }

  // Opt-in gate: use cached ctx.mcpEnabled (populated by authenticateAndBuildContext).
  if (!ctx.mcpEnabled) {
    return NextResponse.json(
      { error: "MCP access not enabled for this user. Enable it in /settings.", code: "mcp_opt_in_required" },
      { status: 403 },
    );
  }

  // All V1 REST tools are read operations.
  const limit = checkRateLimit(ctx.userEmail, "read");
  if (!limit.ok) {
    const retrySec = limit.retryAfterSec ?? 1;
    return NextResponse.json(
      { error: "rate_limit_exceeded", retry_after_seconds: retrySec },
      { status: 429, headers: { "Retry-After": String(retrySec) } },
    );
  }

  try {
    const result = await fn(ctx);
    return NextResponse.json(result);
  } catch (e: any) {
    const status = e?.code === "denied" ? 403
      : e?.code === "not_found" ? 404
      : e?.code === "bad_request" ? 400 : 500;
    return NextResponse.json({ error: e?.message ?? "internal error" }, { status });
  }
}
