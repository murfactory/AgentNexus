// shared/lib/mcp/scope/assert-ownership.ts
//
// Ownership guard for write tools.
// Used by M1+ handlers — not wired into any call-site yet.

import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { McpError } from "./errors";

/**
 * Assert the caller owns the row identified by (table, idColumn, id).
 * `userEmailColumn` defaults to `user_email`.
 * Throws McpError("not_found")         if the row doesn't exist.
 * Throws McpError("resource_not_owned") if the owner email doesn't match.
 */
export async function assertOwnership(
  ctx: McpContext,
  table: string,
  id: string | number,
  opts?: { idColumn?: string; userEmailColumn?: string },
): Promise<void> {
  const idCol = opts?.idColumn ?? "id";
  const emailCol = opts?.userEmailColumn ?? "user_email";

  const pool = await getPool();
  const result = await pool
    .request()
    .input("id", typeof id === "number" ? sql.Int : sql.NVarChar, id)
    .query<{ owner: string }>(
      // Table and column names are developer-supplied constants (never user data).
      // Only the row id is parameterised.
      `SELECT TOP 1 ${emailCol} AS owner FROM dbo.${table} WHERE ${idCol} = @id`,
    );

  const row = result.recordset[0];
  if (!row) {
    throw new McpError("not_found", `Row not found in ${table}.`);
  }
  if (row.owner !== ctx.userEmail) {
    throw new McpError("resource_not_owned", `You do not own this ${table} row.`);
  }
}
