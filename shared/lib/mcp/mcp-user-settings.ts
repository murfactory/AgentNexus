import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";

// mssql returns BIT columns as number (0 | 1), not boolean.
// Use !! / Boolean() to coerce consistently (same pattern as workspace-client.ts).

export async function isMcpEnabled(userEmail: string): Promise<boolean> {
  const pool = await getPool();
  const result = await pool
    .request()
    .input("user_email", sql.NVarChar, userEmail)
    .query<{ mcp_enabled: number | boolean }>(
      "SELECT mcp_enabled FROM dbo.McpUserSettings WHERE user_email = @user_email"
    );
  return Boolean(result.recordset[0]?.mcp_enabled ?? false);
}

export async function setMcpEnabled(
  userEmail: string,
  enabled: boolean
): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("user_email", sql.NVarChar, userEmail)
    .input("enabled", sql.Bit, enabled ? 1 : 0)
    .query(`
      MERGE dbo.McpUserSettings AS target
      USING (SELECT @user_email AS user_email) AS source
        ON target.user_email = source.user_email
      WHEN MATCHED THEN
        UPDATE SET mcp_enabled = @enabled, updated_at = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (user_email, mcp_enabled) VALUES (@user_email, @enabled);
    `);
}
