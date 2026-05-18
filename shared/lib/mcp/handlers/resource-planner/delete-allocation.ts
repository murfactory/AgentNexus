// shared/lib/mcp/handlers/resource-planner/delete-allocation.ts
//
// Handler for resource_planner_delete_allocation.
//
// DB schema (verified via migration 027):
//   ResourceAllocations: id UNIQUEIDENTIFIER PK, user_id INT FK → WorkspaceUsers(id)
//   WorkspaceUsers: id INT, email NVARCHAR(255)
//
// Ownership check: join ResourceAllocations → WorkspaceUsers on user_id/email.
// Non-owners get McpError("resource_not_owned"); admins bypass.
// No RLS → bare getPool().

import sql from "mssql";
import { z } from "zod";
import { getPool } from "@/shared/lib/db/sql-client";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  allocationId: z.string().uuid(),
}).strict();

export async function deleteAllocation(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  const pool = await getPool();

  // Fetch allocation + owner email in one query
  const ownerResult = await pool
    .request()
    .input("id", sql.UniqueIdentifier, input.allocationId)
    .query<{ owner_email: string }>(`
      SELECT wu.email AS owner_email
      FROM ResourceAllocations ra
      JOIN WorkspaceUsers wu ON wu.id = ra.user_id
      WHERE ra.id = @id
    `);

  if (ownerResult.recordset.length === 0) {
    throw new McpError("not_found", `Allocation '${input.allocationId}' not found.`);
  }

  const { owner_email } = ownerResult.recordset[0];
  if (owner_email !== ctx.userEmail && ctx.role !== "admin") {
    throw new McpError(
      "resource_not_owned",
      "You do not own this allocation. Only the owner or an admin may delete it.",
    );
  }

  await pool
    .request()
    .input("id", sql.UniqueIdentifier, input.allocationId)
    .query(`DELETE FROM ResourceAllocations WHERE id = @id`);

  return { id: input.allocationId, status: "deleted" };
}
