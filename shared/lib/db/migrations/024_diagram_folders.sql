-- =============================================
-- 024: Diagram Generator - Folders
-- Group sessions into folders; share folders with
-- other workspace users (read-only).
--
-- Idempotent + self-healing: drops any partial state
-- from earlier failed runs before (re)creating fresh.
-- =============================================

-- --- cleanup any half-baked state from earlier failed attempts ---

IF EXISTS (SELECT * FROM sys.foreign_keys WHERE name = 'FK_DiagramSessions_Folder')
    ALTER TABLE DiagramSessions DROP CONSTRAINT FK_DiagramSessions_Folder;
GO

IF EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DiagramSessions_Folder' AND object_id = OBJECT_ID('DiagramSessions'))
    DROP INDEX IX_DiagramSessions_Folder ON DiagramSessions;
GO

IF COL_LENGTH('DiagramSessions', 'folder_id') IS NOT NULL
    ALTER TABLE DiagramSessions DROP COLUMN folder_id;
GO

IF OBJECT_ID('DiagramFolderMembers', 'U') IS NOT NULL DROP TABLE DiagramFolderMembers;
GO

IF OBJECT_ID('DiagramFolders', 'U') IS NOT NULL DROP TABLE DiagramFolders;
GO

-- --- create fresh ---

CREATE TABLE DiagramFolders (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    owner_user_id INT NOT NULL,
    name NVARCHAR(500) NOT NULL,
    description NVARCHAR(MAX) NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    -- NO ACTION on owner delete — CASCADE here + CASCADE from user to
    -- DiagramSessions would create multiple paths via DiagramSessions.folder_id.
    CONSTRAINT FK_DiagramFolders_Owner FOREIGN KEY (owner_user_id)
        REFERENCES WorkspaceUsers(id) ON DELETE NO ACTION
);
GO

CREATE INDEX IX_DiagramFolders_Owner ON DiagramFolders(owner_user_id, updated_at DESC);
GO

CREATE TABLE DiagramFolderMembers (
    folder_id UNIQUEIDENTIFIER NOT NULL,
    user_id INT NOT NULL,
    added_by INT NOT NULL,
    added_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT PK_DiagramFolderMembers PRIMARY KEY (folder_id, user_id),
    CONSTRAINT FK_DiagramFolderMembers_Folder FOREIGN KEY (folder_id)
        REFERENCES DiagramFolders(id) ON DELETE CASCADE,
    CONSTRAINT FK_DiagramFolderMembers_User FOREIGN KEY (user_id)
        REFERENCES WorkspaceUsers(id) ON DELETE NO ACTION
);
GO

CREATE INDEX IX_DiagramFolderMembers_User ON DiagramFolderMembers(user_id);
GO

ALTER TABLE DiagramSessions ADD folder_id UNIQUEIDENTIFIER NULL;
GO

ALTER TABLE DiagramSessions
    ADD CONSTRAINT FK_DiagramSessions_Folder
    FOREIGN KEY (folder_id) REFERENCES DiagramFolders(id) ON DELETE SET NULL;
GO

CREATE INDEX IX_DiagramSessions_Folder ON DiagramSessions(folder_id, updated_at DESC);
GO
