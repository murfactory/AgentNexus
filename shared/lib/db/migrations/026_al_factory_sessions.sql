-- =============================================
-- 026: AL App Factory - Sessions & Messages
-- Persistente Factory-Sessions pro User (mit Blueprint-Snapshot,
-- Chat-History, optional geteilt via is_shared).
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('AlFactorySessions') AND type = 'U')
BEGIN
    CREATE TABLE AlFactorySessions (
        id              UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id         INT              NOT NULL,
        title           NVARCHAR(500)    NOT NULL,
        mode            NVARCHAR(16)     NOT NULL,
        target_repo     NVARCHAR(MAX)    NULL,
        blueprint       NVARCHAR(MAX)    NULL,
        base_blueprint  NVARCHAR(MAX)    NULL,
        is_shared       BIT              NOT NULL DEFAULT 0,
        last_build      NVARCHAR(MAX)    NULL,
        created_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        updated_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        archived_at     DATETIME2        NULL,
        CONSTRAINT FK_AlFactorySessions_User FOREIGN KEY (user_id) REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
        CONSTRAINT CK_AlFactorySessions_Mode CHECK (mode IN ('new','extend'))
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_AlFactorySessions_UserUpdated' AND object_id = OBJECT_ID('AlFactorySessions'))
BEGIN
    CREATE INDEX IX_AlFactorySessions_UserUpdated
        ON AlFactorySessions (user_id, archived_at, updated_at DESC);
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_AlFactorySessions_Shared' AND object_id = OBJECT_ID('AlFactorySessions'))
BEGIN
    CREATE INDEX IX_AlFactorySessions_Shared
        ON AlFactorySessions (is_shared, archived_at, updated_at DESC)
        WHERE is_shared = 1;
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('AlFactoryMessages') AND type = 'U')
BEGIN
    CREATE TABLE AlFactoryMessages (
        id          UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        session_id  UNIQUEIDENTIFIER NOT NULL,
        role        NVARCHAR(20)     NOT NULL,
        content     NVARCHAR(MAX)    NOT NULL,
        metadata    NVARCHAR(MAX)    NULL,
        created_at  DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_AlFactoryMessages_Session FOREIGN KEY (session_id) REFERENCES AlFactorySessions(id) ON DELETE CASCADE,
        CONSTRAINT CK_AlFactoryMessages_Role CHECK (role IN ('user','assistant','system'))
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_AlFactoryMessages_SessionCreated' AND object_id = OBJECT_ID('AlFactoryMessages'))
BEGIN
    CREATE INDEX IX_AlFactoryMessages_SessionCreated
        ON AlFactoryMessages (session_id, created_at ASC);
END
GO

-- Backfill default tile permission for existing non-admin users
IF EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceTilePermissions') AND type = 'U')
BEGIN
    INSERT INTO WorkspaceTilePermissions (user_id, tile_key, is_enabled)
    SELECT u.id, 'al-app-factory', 1
    FROM WorkspaceUsers u
    WHERE NOT EXISTS (
        SELECT 1 FROM WorkspaceTilePermissions p
        WHERE p.user_id = u.id AND p.tile_key = 'al-app-factory'
    );
END
GO
