import { isMcpEnabled } from "@/shared/lib/mcp/mcp-user-settings";
import type { McpContext } from "./context";

export type McpOptInResult =
  | { ok: true }
  | { ok: false; httpStatus: number; body: { error: string; code: string } };

export async function requireMcpEnabled(ctx: McpContext): Promise<McpOptInResult> {
  if (await isMcpEnabled(ctx.userEmail)) return { ok: true };
  return {
    ok: false,
    httpStatus: 403,
    body: {
      error: "MCP access not enabled for this user. Enable it in /settings.",
      code: "mcp_opt_in_required",
    },
  };
}
