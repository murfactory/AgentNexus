-- Migration 027: Resource Planner
-- Creates ResourceAllocations (half-day granularity, weekly, with assignment grouping for range-entries).
-- Seeds WorkspaceTilePermissions for the new 'resource-planner' tile (admin/manager default visible+enabled).
-- FK to Projects is added conditionally: only when Migration 024 from Projektplaner session has been applied.

SET DATEFIRST 1; -- Monday = 1, not session-dependent via DATEDIFF-based CK anyway, but explicit for local runs
GO

IF OBJECT_ID('dbo.ResourceAllocations', 'U') IS NULL
BEGIN
    CREATE TABLE ResourceAllocations (
        id                  UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id             INT NOT NULL,
        project_id          UNIQUEIDENTIFIER NULL,
        allocation_type     NVARCHAR(32) NOT NULL DEFAULT 'project',
        week_start          DATE NOT NULL,
        days                DECIMAL(3,1) NOT NULL,
        assignment_group_id UNIQUEIDENTIFIER NULL,
        note                NVARCHAR(500) NULL,
        created_by          INT NOT NULL,
        created_at          DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at          DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_Alloc_User    FOREIGN KEY (user_id)    REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
        CONSTRAINT FK_Alloc_Creator FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_Alloc_Days       CHECK (days >= 0.5 AND days <= 5.0),
        CONSTRAINT CK_Alloc_DaysHalf   CHECK (days * 2 = FLOOR(days * 2)),
        CONSTRAINT CK_Alloc_Monday     CHECK (DATEDIFF(day, '2000-01-03', week_start) % 7 = 0),
        CONSTRAINT CK_Alloc_Type       CHECK (allocation_type IN ('project','vacation','sick','holiday','training','internal')),
        CONSTRAINT CK_Alloc_ProjectId  CHECK (
            (allocation_type = 'project' AND project_id IS NOT NULL) OR
            (allocation_type <> 'project' AND project_id IS NULL)
        )
    );
    PRINT 'Created ResourceAllocations';
END
ELSE
BEGIN
    PRINT 'ResourceAllocations already exists — skipped';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Alloc_UserWeek')
    CREATE INDEX IX_Alloc_UserWeek ON ResourceAllocations(user_id, week_start);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Alloc_ProjectWeek')
    CREATE INDEX IX_Alloc_ProjectWeek ON ResourceAllocations(project_id, week_start) WHERE project_id IS NOT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Alloc_Group')
    CREATE INDEX IX_Alloc_Group ON ResourceAllocations(assignment_group_id) WHERE assignment_group_id IS NOT NULL;
GO

-- Conditional FK to Projects: only if Migration 024 (Projektplaner) has landed.
IF OBJECT_ID('dbo.Projects', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Alloc_Project')
BEGIN
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT FK_Alloc_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE;
    PRINT 'Added FK_Alloc_Project (Projects table present).';
END
ELSE IF OBJECT_ID('dbo.Projects', 'U') IS NULL
BEGIN
    PRINT 'Projects table not present yet — FK_Alloc_Project will be added when Migration 024 runs or a re-run of 027 after.';
END
GO

-- Seed tile permissions for resource-planner.
-- MERGE so re-runs are idempotent and new users added later default to enabled/visible = 0.
MERGE WorkspaceTilePermissions AS t
USING (
    SELECT u.id AS user_id,
           CASE WHEN u.role IN ('admin','manager') THEN 1 ELSE 0 END AS enabled
    FROM WorkspaceUsers u
) AS s
ON (t.user_id = s.user_id AND t.tile_key = 'resource-planner')
WHEN NOT MATCHED THEN
    INSERT (user_id, tile_key, is_enabled, is_visible)
    VALUES (s.user_id, 'resource-planner', s.enabled, s.enabled);
GO

PRINT 'Migration 027 complete.';
GO
