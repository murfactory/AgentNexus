-- Migration 050: Projektscoping Technical Modifications (Phase 3C).
-- Idempotent + GO-batched.

IF OBJECT_ID('dbo.ScopingProjectModifications', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ScopingProjectModifications (
        id                  INT IDENTITY(1,1) PRIMARY KEY,
        scoping_project_id  INT NOT NULL,
        name                NVARCHAR(200) NOT NULL,
        type                NVARCHAR(32) NOT NULL,
        days                DECIMAL(8,2) NOT NULL DEFAULT 0,
        description         NVARCHAR(1000) NULL,
        sort_order          INT NOT NULL DEFAULT 0,
        created_at          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ScopingProjectModifications_project FOREIGN KEY (scoping_project_id)
            REFERENCES dbo.ScopingProjects(id) ON DELETE CASCADE,
        CONSTRAINT CHK_Modification_Type CHECK (type IN ('modification','integration','customization','configuration')),
        CONSTRAINT CHK_Modification_Days CHECK (days >= 0)
    );
    CREATE INDEX IX_ScopingProjectModifications_project ON dbo.ScopingProjectModifications (scoping_project_id, sort_order);
END;
GO
