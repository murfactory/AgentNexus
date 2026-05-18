// shared/lib/mcp/scope/assert-read-access.ts
//
// Read-access guard: allows own rows OR rows marked visibility = 'shared'.
// Used by M1+ handlers — not wired into any call-site yet.

import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { McpError } from "./errors";

/**
 * Assert the caller can READ the row: either owns it or the row is shared.
 * Throws McpError("not_found")         if the row doesn't exist.
 * Throws McpError("resource_not_owned") if the caller has no access.
 */
export async function assertReadAccess(
  ctx: McpContext,
  table: string,
  id: string | number,
  opts?: {
    idColumn?: string;
    userEmailColumn?: string;
    visibilityColumn?: string;
  },
): Promise<void> {
  const idCol = opts?.idColumn ?? "id";
  const emailCol = opts?.userEmailColumn ?? "user_email";
  const visCol = opts?.visibilityColumn ?? "visibility";

  const pool = await getPool();
  const result = await pool
    .request()
    .input("id", typeof id === "number" ? sql.Int : sql.NVarChar, id)
    .query<{ owner: string; visibility: string }>(
      // Table and column names are developer-supplied constants (never user data).
      // Only the row id is parameterised.
      `SELECT TOP 1 ${emailCol} AS owner, ${visCol} AS visibility FROM dbo.${table} WHERE ${idCol} = @id`,
    );

  const row = result.recordset[0];
  if (!row) {
    throw new McpError("not_found", `Row not found in ${table}.`);
  }
  if (row.owner !== ctx.userEmail && row.visibility !== "shared") {
    throw new McpError("resource_not_owned", `You do not have read access to this ${table} row.`);
  }
}
