-- =============================================
-- Migration 040 — Swarm V3 MCP-Connections: 2 System-Seeds
-- =============================================
-- Seeds two MCP-Connection rows that are useful out-of-the-box for the
-- Lead-Coordinator role: GitHub-MCP (Repo/Issue/PR/Workflow ops) and
-- Microsoft-Learn-MCP (live BC/Azure/M365 doc lookup).
--
-- Each INSERT is guarded by IF NOT EXISTS — re-runs are no-ops.
--
-- Operator-Setup für github-mcp-token (nach Merge):
--   az keyvault secret set --vault-name kv-rsm-solution-nexus \
--       --name github-mcp-token --value <PAT>
--   (PAT scopes: repo, workflow, read:org)
--
-- App-Service Managed Identity braucht get + list im Vault — siehe Plan.
-- =============================================

-- ── Microsoft-Learn-MCP (öffentlich, keine Auth) ──────────────
IF NOT EXISTS (SELECT 1 FROM SwarmMcpConnections WHERE name = 'mslearn')
BEGIN
    INSERT INTO SwarmMcpConnections
        (name, description, transport, endpoint,
         auth_type, icon_emoji, is_enabled, is_system)
    VALUES (
        'mslearn',
        N'Microsoft Learn MCP — Live-Lookup von BC/Azure/M365-Docs.',
        'http',
        'https://learn.microsoft.com/api/mcp',
        'none',
        N'📚',
        1,
        1
    );
END
GO

-- ── GitHub-MCP (Auth via Bearer-Token aus Key Vault) ─────────
IF NOT EXISTS (SELECT 1 FROM SwarmMcpConnections WHERE name = 'github')
BEGIN
    INSERT INTO SwarmMcpConnections
        (name, description, transport, endpoint,
         auth_type, auth_secret_ref, icon_emoji, is_enabled, is_system)
    VALUES (
        'github',
        N'GitHub MCP — Repos lesen, Issues/PRs/Files anlegen+pushen, Workflows triggern.',
        'http',
        'https://api.githubcopilot.com/mcp/',
        'bearer',
        'kv-rsm-solution-nexus/github-mcp-token',
        N'🐙',
        1,
        1
    );
END
GO

-- ── Lead-Coordinator-Role: opt-in zu beiden MCPs ─────────────
-- We build the JSON-array `["uuid","uuid"]` manually via two scalar SELECTs
-- to ensure a clean array shape (FOR JSON AUTO produces `[{"id":"…"}]`,
-- which the existing mcp_connection_ids parser does NOT accept).
DECLARE @msId NVARCHAR(36);
DECLARE @ghId NVARCHAR(36);

SELECT @msId = LOWER(CONVERT(NVARCHAR(36), id))
  FROM SwarmMcpConnections
 WHERE name = 'mslearn';

SELECT @ghId = LOWER(CONVERT(NVARCHAR(36), id))
  FROM SwarmMcpConnections
 WHERE name = 'github';

IF @msId IS NOT NULL AND @ghId IS NOT NULL
BEGIN
    UPDATE SwarmAgentRoles
       SET mcp_connection_ids = N'["' + @msId + N'","' + @ghId + N'"]'
     WHERE is_system = 1 AND name = 'Lead-Coordinator';
END
GO
