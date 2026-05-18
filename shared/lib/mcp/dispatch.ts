// shared/lib/mcp/dispatch.ts
//
// Central dispatcher for all MCP tool calls. Used by both the Streamable HTTP
// route (/api/mcp) and — in future — REST wrappers once they are unified.
//
// Pipeline per call:
//   opt-in check → tile gate → rate-limit → Zod-validate → handler
//
// Each handler calls withAudit internally with full tool-specific instrumentation.
// dispatch.ts must NOT wrap handler calls in a second withAudit — that would
// produce 2 audit rows per call.
//
// Returning a typed DispatchResult instead of throwing keeps the caller code
// flat: a single `if (dispatch.isError)` covers all failure modes.
//
// tile: "*" (wildcard) — used by generic tools like mcp_get_job. Caller passes
// the tile gate if they have access to AT LEAST ONE of the pilot tiles.

import { TOOLS_BY_NAME } from "./tools";
import type { McpContext } from "./auth/context";
import { isMcpEnabled } from "./mcp-user-settings";
import { hasTileAccess } from "@/shared/lib/auth/tile-access";
import { checkRateLimit } from "./rate-limit";
import { McpError } from "./scope/errors";

// Pilot tiles: any user with access to at least one of these passes the wildcard gate.
const PILOT_TILES = ["knowledge", "workspace", "devops", "resource-planner", "projektplaner"] as const;

async function hasAnyPilotTileAccess(userEmail: string): Promise<boolean> {
  for (const tile of PILOT_TILES) {
    if (await hasTileAccess(userEmail, tile)) return true;
  }
  return false;
}

export type DispatchResult =
  | { isError: true; errorCode: string; errorMessage: string }
  | { isError: false; result: unknown };

/**
 * Single entry point used by /api/mcp (and future /api/public/v1/* once
 * tools are per-route uniform).
 *
 * Runs: opt-in check → tile gate → rate-limit → Zod-validate → handler.
 * Audit is handled inside each handler via withAudit (with proper
 * extractResultCount and tool-specific args) — no second wrapper here.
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

  if (!(await isMcpEnabled(ctx.userEmail))) {
    return {
      isError: true,
      errorCode: "mcp_opt_in_required",
      errorMessage: "MCP access not enabled for this user. Enable it in /settings.",
    };
  }

  // tile: "*" = wildcard — caller must have at least one pilot tile.
  // Any specific tile key performs a direct access check.
  const tileAllowed =
    tool.tile === "*"
      ? await hasAnyPilotTileAccess(ctx.userEmail)
      : await hasTileAccess(ctx.userEmail, tool.tile);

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
    const result = await tool.handler(parsed.data, ctx);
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
