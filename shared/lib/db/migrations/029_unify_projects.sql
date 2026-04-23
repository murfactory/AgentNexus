-- Migration 029: Unify Projects
-- Scrap WorkspaceProjects entirely. Make the Projects UUID table the single
-- source of truth for Workspace, Projektplaner, and Resource Planner.
--
-- Steps:
--   1. Add `description` and `is_internal` columns to Projects (Workspace-UI compat).
--   2. For the 5 dependent tables (WorkspaceWorkPackages, WorkspaceTodos,
--      WorkspaceFeatures, WorkspaceNotes, WorkspaceCapacityPlans):
--        a. Drop the existing INT FK to WorkspaceProjects
--        b. Drop the INT project_id column
--        c. Add a new UNIQUEIDENTIFIER project_id column (NULL)
--        d. Add FK to Projects(id) with matching CASCADE/SET NULL semantics
--   3. Drop the WorkspaceProjects table itself.
--
-- Old rows in dependent tables lose their project association (project_id = NULL).
-- User explicitly approved: "wir haben das Problem nicht, dass wir irgendwelche
-- festen Daten da schon drin haben" — no backfill needed.
--
-- Idempotency: every step is guarded so running the migration twice is a no-op.

SET DATEFIRST 1;
GO

-- ============================================================
-- 1. Extend Projects with Workspace-UI columns
-- ============================================================
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Projects') AND name = 'description')
BEGIN
    ALTER TABLE Projects ADD description NVARCHAR(1000) NULL;
    PRINT 'Added Projects.description';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Projects') AND name = 'is_internal')
BEGIN
    ALTER TABLE Projects ADD is_internal BIT NOT NULL CONSTRAINT DF_Projects_IsInternal DEFAULT 0;
    PRINT 'Added Projects.is_internal';
END
GO

-- ============================================================
-- 2a. WorkspaceWorkPackages — FK_WP_Project (ON DELETE CASCADE)
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WP_Project')
BEGIN
    ALTER TABLE WorkspaceWorkPackages DROP CONSTRAINT FK_WP_Project;
    PRINT 'Dropped FK_WP_Project';
END
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceWorkPackages') AND name = 'project_id' AND system_type_id = TYPE_ID('int'))
BEGIN
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_WorkPackages_ProjectId' AND object_id = OBJECT_ID('dbo.WorkspaceWorkPackages'))
        DROP INDEX IX_WorkPackages_ProjectId ON WorkspaceWorkPackages;
    ALTER TABLE WorkspaceWorkPackages DROP COLUMN project_id;
    PRINT 'Dropped WorkspaceWorkPackages.project_id (INT)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceWorkPackages') AND name = 'project_id')
BEGIN
    ALTER TABLE WorkspaceWorkPackages ADD project_id UNIQUEIDENTIFIER NULL;
    PRINT 'Added WorkspaceWorkPackages.project_id (UUID)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_WP_Project')
BEGIN
    ALTER TABLE WorkspaceWorkPackages
        ADD CONSTRAINT FK_WP_Project
        FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE;
    PRINT 'Added FK_WP_Project -> Projects(id)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_WorkPackages_ProjectId' AND object_id = OBJECT_ID('dbo.WorkspaceWorkPackages'))
    CREATE INDEX IX_WorkPackages_ProjectId ON WorkspaceWorkPackages(project_id);
GO

-- ============================================================
-- 2b. WorkspaceTodos — FK_Todo_Project (ON DELETE SET NULL)
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Todo_Project')
BEGIN
    ALTER TABLE WorkspaceTodos DROP CONSTRAINT FK_Todo_Project;
    PRINT 'Dropped FK_Todo_Project';
END
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceTodos') AND name = 'project_id' AND system_type_id = TYPE_ID('int'))
BEGIN
    ALTER TABLE WorkspaceTodos DROP COLUMN project_id;
    PRINT 'Dropped WorkspaceTodos.project_id (INT)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceTodos') AND name = 'project_id')
BEGIN
    ALTER TABLE WorkspaceTodos ADD project_id UNIQUEIDENTIFIER NULL;
    PRINT 'Added WorkspaceTodos.project_id (UUID)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Todo_Project')
BEGIN
    ALTER TABLE WorkspaceTodos
        ADD CONSTRAINT FK_Todo_Project
        FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE SET NULL;
    PRINT 'Added FK_Todo_Project -> Projects(id)';
END
GO

-- ============================================================
-- 2c. WorkspaceFeatures — FK_Features_Project (ON DELETE CASCADE)
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Features_Project')
BEGIN
    ALTER TABLE WorkspaceFeatures DROP CONSTRAINT FK_Features_Project;
    PRINT 'Dropped FK_Features_Project';
END
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceFeatures') AND name = 'project_id' AND system_type_id = TYPE_ID('int'))
BEGIN
    ALTER TABLE WorkspaceFeatures DROP COLUMN project_id;
    PRINT 'Dropped WorkspaceFeatures.project_id (INT)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceFeatures') AND name = 'project_id')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD project_id UNIQUEIDENTIFIER NULL;
    PRINT 'Added WorkspaceFeatures.project_id (UUID)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Features_Project')
BEGIN
    ALTER TABLE WorkspaceFeatures
        ADD CONSTRAINT FK_Features_Project
        FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE;
    PRINT 'Added FK_Features_Project -> Projects(id)';
END
GO

-- ============================================================
-- 2d. WorkspaceNotes — FK_Notes_Project (ON DELETE SET NULL)
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Notes_Project')
BEGIN
    ALTER TABLE WorkspaceNotes DROP CONSTRAINT FK_Notes_Project;
    PRINT 'Dropped FK_Notes_Project';
END
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceNotes') AND name = 'project_id' AND system_type_id = TYPE_ID('int'))
BEGIN
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Notes_ProjectId' AND object_id = OBJECT_ID('dbo.WorkspaceNotes'))
        DROP INDEX IX_Notes_ProjectId ON WorkspaceNotes;
    ALTER TABLE WorkspaceNotes DROP COLUMN project_id;
    PRINT 'Dropped WorkspaceNotes.project_id (INT)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceNotes') AND name = 'project_id')
BEGIN
    ALTER TABLE WorkspaceNotes ADD project_id UNIQUEIDENTIFIER NULL;
    PRINT 'Added WorkspaceNotes.project_id (UUID)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Notes_Project')
BEGIN
    ALTER TABLE WorkspaceNotes
        ADD CONSTRAINT FK_Notes_Project
        FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE SET NULL;
    PRINT 'Added FK_Notes_Project -> Projects(id)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Notes_ProjectId' AND object_id = OBJECT_ID('dbo.WorkspaceNotes'))
    CREATE INDEX IX_Notes_ProjectId ON WorkspaceNotes(project_id);
GO

-- ============================================================
-- 2e. WorkspaceCapacityPlans — FK_Cap_Project (ON DELETE CASCADE)
-- Also need to handle the UQ_Cap_Member_Project_Month unique constraint
-- which includes project_id. Drop it, change type, re-add.
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_Cap_Member_Project_Month')
BEGIN
    ALTER TABLE WorkspaceCapacityPlans DROP CONSTRAINT UQ_Cap_Member_Project_Month;
    PRINT 'Dropped UQ_Cap_Member_Project_Month';
END
GO

IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Cap_Project')
BEGIN
    ALTER TABLE WorkspaceCapacityPlans DROP CONSTRAINT FK_Cap_Project;
    PRINT 'Dropped FK_Cap_Project';
END
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceCapacityPlans') AND name = 'project_id' AND system_type_id = TYPE_ID('int'))
BEGIN
    ALTER TABLE WorkspaceCapacityPlans DROP COLUMN project_id;
    PRINT 'Dropped WorkspaceCapacityPlans.project_id (INT)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.WorkspaceCapacityPlans') AND name = 'project_id')
BEGIN
    -- New column must be NULL since existing rows have no valid UUID to point at.
    -- Previous schema had project_id INT NOT NULL; we relax to NULL because orphans
    -- would otherwise block the ALTER. User approved data loss.
    ALTER TABLE WorkspaceCapacityPlans ADD project_id UNIQUEIDENTIFIER NULL;
    PRINT 'Added WorkspaceCapacityPlans.project_id (UUID)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Cap_Project')
BEGIN
    ALTER TABLE WorkspaceCapacityPlans
        ADD CONSTRAINT FK_Cap_Project
        FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE;
    PRINT 'Added FK_Cap_Project -> Projects(id)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_Cap_Member_Project_Month')
BEGIN
    ALTER TABLE WorkspaceCapacityPlans
        ADD CONSTRAINT UQ_Cap_Member_Project_Month UNIQUE (team_member_id, project_id, month);
    PRINT 'Re-added UQ_Cap_Member_Project_Month';
END
GO

-- ============================================================
-- 3. Drop WorkspaceProjects
-- ============================================================
IF OBJECT_ID('dbo.WorkspaceProjects', 'U') IS NOT NULL
BEGIN
    DROP TABLE WorkspaceProjects;
    PRINT 'Dropped WorkspaceProjects';
END
ELSE PRINT 'WorkspaceProjects already gone — skipped';
GO

PRINT 'Migration 029 complete.';
