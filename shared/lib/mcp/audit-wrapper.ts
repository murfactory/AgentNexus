// shared/lib/mcp/audit-wrapper.ts
import { createHash } from "node:crypto";
import { writeAuditLog } from "@/shared/lib/db/audit-log-client";
import type { McpContext } from "./auth/context";

export interface ToolInvocationArgs {
  slug?: string;
  query?: string;
}

export async function withAudit<T>(
  ctx: McpContext,
  toolName: string,
  args: ToolInvocationArgs,
  fn: () => Promise<T>,
  extractResultCount?: (result: T) => number | null,
): Promise<T> {
  const start = Date.now();
  let result: T | undefined;
  let status: "ok" | "error" | "denied" | "rate_limit" = "ok";
  let errorMessage: string | null = null;
  try {
    result = await fn();
    return result;
  } catch (e: any) {
    if (e?.code === "rate_limit") status = "rate_limit";
    else if (e?.code === "denied") status = "denied";
    else status = "error";
    errorMessage = (e?.message ?? String(e)).slice(0, 500);
    throw e;
  } finally {
    const queryHash = args.query
      ? createHash("sha256").update(args.query).digest("hex")
      : null;
    await writeAuditLog({
      userId: ctx.userId,
      userEmail: ctx.userEmail,
      transport: ctx.transport,
      toolName,
      customerSlug: args.slug ?? null,
      queryHash,
      resultCount: result !== undefined && extractResultCount ? extractResultCount(result) : null,
      latencyMs: Date.now() - start,
      status,
      errorMessage,
    });
  }
}
