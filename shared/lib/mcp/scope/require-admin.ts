// shared/lib/mcp/scope/require-admin.ts
//
// Admin-role guard for privileged write tools.
// Used by M1+ handlers — not wired into any call-site yet.

import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { McpError } from "./errors";

/**
 * Assert the caller has the admin role.
 * Throws McpError("admin_required") otherwise.
 */
export function requireAdmin(ctx: McpContext): void {
  if (ctx.role !== "admin") {
    throw new McpError("admin_required", "This operation requires admin role.");
  }
}
