-- 053_chat_tile_admin_registries.sql
-- Admin-curated registries for the Chat-Tile:
--   - ChatExternalMcpServers: external MCP servers selectable per chat thread
--   - ChatKnownRepos: code repositories selectable as chat sources
--   - ChatThreadMcpServers: per-thread MCP server opt-in (join table)

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ChatExternalMcpServers')
BEGIN
    CREATE TABLE dbo.ChatExternalMcpServers (
        id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        [key] NVARCHAR(50) NOT NULL,
        name NVARCHAR(200) NOT NULL,
        transport NVARCHAR(30) NOT NULL,
        url NVARCHAR(500) NOT NULL,
        auth_type NVARCHAR(20) NOT NULL,
        auth_secret_ref NVARCHAR(200) NULL,
        is_enabled BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ChatExternalMcpServers_Key UNIQUE ([key]),
        CONSTRAINT CK_ChatExternalMcpServers_Transport CHECK (transport IN ('streamable-http','sse','stdio')),
        CONSTRAINT CK_ChatExternalMcpServers_Auth CHECK (auth_type IN ('bearer','api-key','none'))
    );
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ChatKnownRepos')
BEGIN
    CREATE TABLE dbo.ChatKnownRepos (
        id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        [key] NVARCHAR(50) NOT NULL,
        name NVARCHAR(200) NOT NULL,
        source NVARCHAR(20) NOT NULL,
        owner NVARCHAR(200) NOT NULL,
        repo_name NVARCHAR(200) NOT NULL,
        default_branch NVARCHAR(100) NOT NULL DEFAULT 'main',
        kind NVARCHAR(30) NOT NULL,
        is_enabled BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ChatKnownRepos_Key UNIQUE ([key]),
        CONSTRAINT CK_ChatKnownRepos_Source CHECK (source IN ('github','devops')),
        CONSTRAINT CK_ChatKnownRepos_Kind CHECK (kind IN ('customer-app','bc-extension'))
    );
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ChatThreadMcpServers')
BEGIN
    CREATE TABLE dbo.ChatThreadMcpServers (
        thread_id UNIQUEIDENTIFIER NOT NULL,
        mcp_server_id UNIQUEIDENTIFIER NOT NULL,
        added_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_ChatThreadMcpServers PRIMARY KEY (thread_id, mcp_server_id),
        CONSTRAINT FK_ChatThreadMcpServers_Thread FOREIGN KEY (thread_id) REFERENCES dbo.ChatThreads(id) ON DELETE CASCADE,
        CONSTRAINT FK_ChatThreadMcpServers_Server FOREIGN KEY (mcp_server_id) REFERENCES dbo.ChatExternalMcpServers(id) ON DELETE CASCADE
    );
END;
