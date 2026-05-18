-- 049_mcp_user_settings.sql
-- Per-user opt-in flag for MCP access. Idempotent.
--
-- NOTE: WorkspaceTilePermissions uses user_id (INT FK to WorkspaceUsers.id),
-- not user_email directly. The backfill joins through WorkspaceUsers to resolve
-- the email for each user that has the 'knowledge' tile assigned.

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'McpUserSettings')
BEGIN
  CREATE TABLE dbo.McpUserSettings (
    user_email   NVARCHAR(255) NOT NULL PRIMARY KEY,
    mcp_enabled  BIT           NOT NULL DEFAULT 0,
    updated_at   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
  );
END;

-- Backfill: anyone with the knowledge tile (V1 user) is opted-in to preserve V1 access.
-- WorkspaceTilePermissions(user_id, tile_key) + WorkspaceUsers(id, email) resolve to email.
MERGE dbo.McpUserSettings AS target
USING (
  SELECT DISTINCT u.email AS user_email
  FROM dbo.WorkspaceTilePermissions wtp
  INNER JOIN dbo.WorkspaceUsers u ON u.id = wtp.user_id
  WHERE wtp.tile_key = 'knowledge'
) AS source
ON target.user_email = source.user_email
WHEN NOT MATCHED THEN
  INSERT (user_email, mcp_enabled) VALUES (source.user_email, 1);
