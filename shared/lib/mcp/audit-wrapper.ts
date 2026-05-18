// shared/lib/mcp/audit-wrapper.ts
//
// Wraps a tool handler invocation with pre/post audit logging.
// V1: logs tool_name, status, latency, query_hash, customer_slug.
// V2 (migration 051): also logs mutation_class, resource_type, resource_id_hash.
//
// The V1 columns are always populated. V2 columns are populated when
// migration 051 has been applied (the INSERT uses KnowledgeApiAuditLog view
// which resolves to McpAuditLog after the rename; the view includes V2 cols).
//
// Called automatically by dispatchTool — handlers do NOT call this directly.

import { createHash } from "node:crypto";
import { writeAuditLog } from "@/shared/lib/db/audit-log-client";
import type { McpContext } from "./auth/context";
import type { MutationClass } from "./types";

export interface ToolInvocationArgs {
  slug?: string;
  query?: string;
  // Any additional fields from the tool input used for resource_id_hash derivation
  [key: string]: unknown;
}

/**
 * Derive the feature prefix from a tool name for resource_type.
 * Examples:
 *   workspace_list_todos        → workspace
 *   devops_get_work_item        → devops
 *   resource_planner_allocate   → resource_planner
 *   projektplaner_list_projects → projektplaner
 *   diagram_generator_create    → diagram_generator
 *   list_customers              → knowledge
 *   mcp_get_job                 → generic
 */
function deriveResourceType(toolName: string): string {
  // Multi-segment prefixes that we want to preserve as a compound type
  if (toolName.startsWith("resource_planner_")) return "resource_planner";
  if (toolName.startsWith("diagram_generator_")) return "diagram_generator";
  if (toolName.startsWith("workspace_")) return "workspace";
  if (toolName.startsWith("devops_")) return "devops";
  if (toolName.startsWith("projektplaner_")) return "projektplaner";
  if (toolName.startsWith("mcp_")) return "generic";
  // Knowledge tools have no prefix (list_customers, search, ask, etc.)
  return "knowledge";
}

/**
 * Hash any id/slug/jobId field in the tool input using SHA-256.
 * Returns hex string (64 chars) or null if no identifiable resource field.
 */
function deriveResourceIdHash(args: ToolInvocationArgs): string | null {
  // Priority order: explicit id fields
  const candidates = [
    args.id,
    args.slug,
    args.jobId,
    args.allocationId,
    args.projectId,
    args.sessionId,
    args.todoId,
    args.workPackageId,
    args.snapshotId,
  ];

  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null) {
      return createHash("sha256")
        .update(String(candidate))
        .digest("hex");
    }
  }
  return null;
}

export async function withAudit<T>(
  ctx: McpContext,
  toolName: string,
  args: ToolInvocationArgs,
  fn: () => Promise<T>,
  extractResultCount?: (result: T) => number | null,
  mutationClass?: MutationClass,
): Promise<T> {
  const start = Date.now();
  let result: T | undefined;
  let status: "ok" | "error" | "denied" | "rate_limit" = "ok";
  let errorMessage: string | null = null;
  try {
    result = await fn();
    return result;
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string };
    if (err?.code === "rate_limit") status = "rate_limit";
    else if (err?.code === "denied") status = "denied";
    else status = "error";
    errorMessage = (err?.message ?? String(e)).slice(0, 500);
    throw e;
  } finally {
    // V1 fields
    const queryHash = args.query
      ? createHash("sha256").update(String(args.query)).digest("hex")
      : null;

    // V2 fields
    const resourceType = deriveResourceType(toolName);
    const resourceIdHash = deriveResourceIdHash(args);

    await writeAuditLog({
      // V1 columns (always populated)
      userId: ctx.userId,
      userEmail: ctx.userEmail,
      transport: ctx.transport,
      toolName,
      customerSlug: (args.slug as string | undefined) ?? null,
      queryHash,
      resultCount:
        result !== undefined && extractResultCount
          ? extractResultCount(result)
          : null,
      latencyMs: Date.now() - start,
      status,
      errorMessage,
      // V2 columns (migration 051)
      mutationClass: mutationClass ?? null,
      resourceType,
      resourceIdHash,
    });
  }
}
