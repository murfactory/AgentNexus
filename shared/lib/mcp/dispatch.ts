// shared/lib/mcp/dispatch.ts
//
// Central dispatcher for all MCP tool calls. Used by both the Streamable HTTP
// route (/api/mcp) and — in future — REST wrappers once they are unified.
//
// Pipeline per call:
//   opt-in check → tile gate → rate-limit → Zod-validate → handler → audit
//
// Audit is centralized HERE (not in individual handlers). withAudit wraps every
// handler call so all 39 tools produce exactly one audit row per invocation.
//
// Returning a typed DispatchResult instead of throwing keeps the caller code
// flat: a single `if (dispatch.isError)` covers all failure modes.
//
// tile: "*" (wildcard) — used by generic tools like mcp_get_job. Caller passes
// the tile gate if they have access to AT LEAST ONE of the pilot tiles.

import { TOOLS_BY_NAME } from "./tools";
import type { McpContext } from "./auth/context";
import { checkRateLimit } from "./rate-limit";
import { McpError } from "./scope/errors";
import { withAudit, type ToolInvocationArgs } from "./audit-wrapper";

// Pilot tiles: any user with access to at least one of these passes the wildcard gate.
const PILOT_TILES = ["knowledge", "workspace", "devops", "resource-planner", "projektplaner"] as const;

function hasAnyPilotTileInContext(tileAccess: Record<string, boolean>): boolean {
  return PILOT_TILES.some((tile) => tileAccess[tile] === true);
}

export type DispatchResult =
  | { isError: true; errorCode: string; errorMessage: string }
  | { isError: false; result: unknown };

/**
 * Single entry point used by /api/mcp (and future /api/public/v1/* once
 * tools are per-route uniform).
 *
 * Runs: opt-in check → tile gate → rate-limit → Zod-validate → handler.
 * Audit is centralized here via withAudit — handlers must NOT call withAudit
 * themselves to avoid duplicate rows.
 */
export async function dispatchTool(
  toolName: string,
  rawInput: unknown,
  ctx: McpContext,
): Promise<DispatchResult> {
  const tool = TOOLS_BY_NAME[toolName];
  if (!tool) {
    return {
      isError: true,
      errorCode: "not_found",
      errorMessage: `Unknown tool: ${toolName}`,
    };
  }

  // Use cached mcpEnabled from context (populated by authenticateAndBuildContext).
  if (!ctx.mcpEnabled) {
    return {
      isError: true,
      errorCode: "mcp_opt_in_required",
      errorMessage: "MCP access not enabled for this user. Enable it in /settings.",
    };
  }

  // tile: "*" = wildcard — caller must have at least one pilot tile.
  // Any specific tile key is looked up in the cached tileAccess map.
  const tileAllowed =
    tool.tile === "*"
      ? hasAnyPilotTileInContext(ctx.tileAccess)
      : ctx.tileAccess[tool.tile] === true;

  if (!tileAllowed) {
    return {
      isError: true,
      errorCode: "tile_forbidden",
      errorMessage:
        tool.tile === "*"
          ? "No MCP pilot tile access found."
          : `Tile '${tool.tile}' required.`,
    };
  }

  const limit = checkRateLimit(ctx.userEmail, tool.mutationClass);
  if (!limit.ok) {
    return {
      isError: true,
      errorCode: "rate_limited",
      errorMessage: `Retry after ${limit.retryAfterSec}s.`,
    };
  }

  const parsed = tool.inputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      isError: true,
      errorCode: "validation_failed",
      errorMessage: parsed.error.message,
    };
  }

  try {
    const auditArgs: ToolInvocationArgs = tool.auditArgs
      ? tool.auditArgs(parsed.data)
      : (parsed.data as Record<string, unknown>);

    const result = await withAudit(
      ctx,
      toolName,
      auditArgs,
      () => tool.handler(parsed.data, ctx),
      tool.extractResultCount,
      tool.mutationClass,
    );
    return { isError: false, result };
  } catch (e) {
    if (e instanceof McpError) {
      return { isError: true, errorCode: e.code, errorMessage: e.message };
    }
    // Generic error: log full details server-side, return generic message to client
    console.error(`[mcp] internal error in tool '${toolName}':`, e);
    return {
      isError: true,
      errorCode: "internal_error",
      errorMessage: "Internal error. Contact admin if persistent.",
    };
  }
}
