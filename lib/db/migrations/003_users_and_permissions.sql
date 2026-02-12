-- =============================================
-- 003: Users & Tile Permissions
-- Role-based access + admin-configurable dashboard tiles
-- =============================================

-- Users table (synced from Azure AD on login)
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceUsers') AND type = 'U')
BEGIN
    CREATE TABLE WorkspaceUsers (
        id INT IDENTITY(1,1) PRIMARY KEY,
        email NVARCHAR(255) NOT NULL UNIQUE,
        display_name NVARCHAR(255),
        role NVARCHAR(50) DEFAULT 'employee',  -- admin | manager | employee
        is_active BIT DEFAULT 1,
        last_login DATETIME2,
        created_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- Tile Permissions (admin assigns tiles to users)
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceTilePermissions') AND type = 'U')
BEGIN
    CREATE TABLE WorkspaceTilePermissions (
        id INT IDENTITY(1,1) PRIMARY KEY,
        user_id INT NOT NULL,
        tile_key NVARCHAR(100) NOT NULL,       -- workspace, chat, devops, factory, knowledge, agents, settings
        is_enabled BIT DEFAULT 1,
        CONSTRAINT FK_Perm_User FOREIGN KEY (user_id) REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
        CONSTRAINT UQ_User_Tile UNIQUE (user_id, tile_key)
    );
END
GO

-- Indexes
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Users_Email')
    CREATE INDEX IX_Users_Email ON WorkspaceUsers(email);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_TilePerms_UserId')
    CREATE INDEX IX_TilePerms_UserId ON WorkspaceTilePermissions(user_id);
GO
