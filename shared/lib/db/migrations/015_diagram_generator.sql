-- =============================================
-- 015: Diagram Generator - Sessions & Messages
-- AI-chat sessions that produce Mermaid diagrams,
-- persisted per user.
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DiagramSessions') AND type = 'U')
BEGIN
    CREATE TABLE DiagramSessions (
        id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id INT NOT NULL,
        title NVARCHAR(500) NOT NULL,
        diagram_type NVARCHAR(50) NOT NULL DEFAULT 'other',
        current_code NVARCHAR(MAX) NOT NULL DEFAULT '',
        model NVARCHAR(100) NOT NULL DEFAULT 'azure-openai',
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_DiagramSessions_User FOREIGN KEY (user_id) REFERENCES WorkspaceUsers(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DiagramSessions_UserUpdated' AND object_id = OBJECT_ID('DiagramSessions'))
BEGIN
    CREATE INDEX IX_DiagramSessions_UserUpdated ON DiagramSessions(user_id, updated_at DESC);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DiagramMessages') AND type = 'U')
BEGIN
    CREATE TABLE DiagramMessages (
        id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        session_id UNIQUEIDENTIFIER NOT NULL,
        role NVARCHAR(20) NOT NULL,
        content NVARCHAR(MAX) NOT NULL,
        mermaid_code NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_DiagramMessages_Session FOREIGN KEY (session_id) REFERENCES DiagramSessions(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DiagramMessages_SessionCreated' AND object_id = OBJECT_ID('DiagramMessages'))
BEGIN
    CREATE INDEX IX_DiagramMessages_SessionCreated ON DiagramMessages(session_id, created_at ASC);
END
GO

-- Backfill default tile permission for existing non-admin users
IF EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceTilePermissions') AND type = 'U')
BEGIN
    INSERT INTO WorkspaceTilePermissions (user_id, tile_key, is_enabled)
    SELECT u.id, 'diagram-generator', 1
    FROM WorkspaceUsers u
    WHERE NOT EXISTS (
        SELECT 1 FROM WorkspaceTilePermissions p
        WHERE p.user_id = u.id AND p.tile_key = 'diagram-generator'
    );
END
GO
