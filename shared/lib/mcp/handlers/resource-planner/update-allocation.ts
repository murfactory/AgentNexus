// shared/lib/mcp/handlers/resource-planner/update-allocation.ts
//
// Handler for resource_planner_update_allocation.
//
// DB schema (verified via migrations 027, 031):
//   ResourceAllocations: id UNIQUEIDENTIFIER PK, user_id INT FK → WorkspaceUsers(id),
//                        hours DECIMAL(5,2), note NVARCHAR(500) NULL, updated_at DATETIME2
//   WorkspaceUsers: id INT, email NVARCHAR(255)
//
// Ownership check: join ResourceAllocations → WorkspaceUsers to compare user email.
// Non-owners get McpError("resource_not_owned"); admins bypass the check.
//
// Constraint: CK_Alloc_HoursQtr enforces 0.25 raster — validate in handler
//   to surface a readable error before the DB rejects it.
//
// No RLS → bare getPool().

import sql from "mssql";
import { z } from "zod";
import { getPool } from "@/shared/lib/db/sql-client";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  allocationId: z.string().uuid(),
  hours: z.number().positive().max(60),
  note: z.string().max(500).nullable().optional(),
}).strict();

export async function updateAllocation(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  // Validate quarter-hour raster before hitting DB
  if (Math.round(input.hours * 4) !== input.hours * 4) {
    throw new McpError(
      "validation_failed",
      "hours must be in 0.25 increments (quarter-hour raster).",
    );
  }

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
      "You do not own this allocation. Only the owner or an admin may update it.",
    );
  }

  // Build SET clause dynamically (hours always present; note is optional)
  const fields: string[] = ["hours = @hours", "updated_at = GETUTCDATE()"];
  const req = pool
    .request()
    .input("id", sql.UniqueIdentifier, input.allocationId)
    .input("hours", sql.Decimal(5, 2), input.hours);

  if ("note" in input) {
    fields.push("note = @note");
    req.input("note", sql.NVarChar, input.note ?? null);
  }

  await req.query(`UPDATE ResourceAllocations SET ${fields.join(", ")} WHERE id = @id`);

  return { id: input.allocationId, status: "updated" };
}
