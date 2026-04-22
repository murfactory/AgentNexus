-- =============================================
-- 024: Diagram Generator - Folders
-- Group sessions into folders; share folders with
-- other workspace users (read-only).
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DiagramFolders') AND type = 'U')
BEGIN
    CREATE TABLE DiagramFolders (
        id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        owner_user_id INT NOT NULL,
        name NVARCHAR(500) NOT NULL,
        description NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        -- NO ACTION on owner delete — CASCADE would create multiple paths
        -- via WorkspaceUsers -> DiagramFolders -> DiagramSessions.folder_id
        -- (SET NULL) while WorkspaceUsers -> DiagramSessions.user_id is
        -- already CASCADE from migration 019. Orphan folders from a deleted
        -- user are acceptable for now.
        CONSTRAINT FK_DiagramFolders_Owner FOREIGN KEY (owner_user_id) REFERENCES WorkspaceUsers(id) ON DELETE NO ACTION
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DiagramFolders_Owner' AND object_id = OBJECT_ID('DiagramFolders'))
BEGIN
    CREATE INDEX IX_DiagramFolders_Owner ON DiagramFolders(owner_user_id, updated_at DESC);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DiagramFolderMembers') AND type = 'U')
BEGIN
    CREATE TABLE DiagramFolderMembers (
        folder_id UNIQUEIDENTIFIER NOT NULL,
        user_id INT NOT NULL,
        added_by INT NOT NULL,
        added_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT PK_DiagramFolderMembers PRIMARY KEY (folder_id, user_id),
        -- Cascade on folder delete, but NO ACTION on user delete — otherwise
        -- SQL Server complains about multiple cascade paths (user -> folder
        -- -> folder_member AND user -> folder_member directly). If a user is
        -- ever hard-deleted, their membership rows stay until manually
        -- cleaned (rare; normal flow is to just deactivate users).
        CONSTRAINT FK_DiagramFolderMembers_Folder FOREIGN KEY (folder_id) REFERENCES DiagramFolders(id) ON DELETE CASCADE,
        CONSTRAINT FK_DiagramFolderMembers_User FOREIGN KEY (user_id) REFERENCES WorkspaceUsers(id) ON DELETE NO ACTION
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DiagramFolderMembers_User' AND object_id = OBJECT_ID('DiagramFolderMembers'))
BEGIN
    CREATE INDEX IX_DiagramFolderMembers_User ON DiagramFolderMembers(user_id);
END
GO

-- Add folder_id to sessions. SET NULL on folder delete so sessions survive
-- as "private" (unfoldered, owned by original user).
IF COL_LENGTH('DiagramSessions', 'folder_id') IS NULL
BEGIN
    ALTER TABLE DiagramSessions ADD folder_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT * FROM sys.foreign_keys WHERE name = 'FK_DiagramSessions_Folder')
BEGIN
    ALTER TABLE DiagramSessions
        ADD CONSTRAINT FK_DiagramSessions_Folder
        FOREIGN KEY (folder_id) REFERENCES DiagramFolders(id) ON DELETE SET NULL;
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DiagramSessions_Folder' AND object_id = OBJECT_ID('DiagramSessions'))
BEGIN
    -- Unfiltered index (filtered WHERE folder_id IS NOT NULL needs specific
    -- SET options which the migrate endpoint doesn't guarantee).
    CREATE INDEX IX_DiagramSessions_Folder ON DiagramSessions(folder_id, updated_at DESC);
END
GO
