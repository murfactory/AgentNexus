-- Migration 028: Projektplaner
-- Creates shared Projects table + six PM-specific satellite tables.
-- Seeds WorkspaceTilePermissions for tile_key = 'projektplaner'.
-- Back-fills FK_Alloc_Project on ResourceAllocations once Projects exists.

SET DATEFIRST 1;
GO

-- Projects (shared with Resource Planner)
IF OBJECT_ID('dbo.Projects', 'U') IS NULL
BEGIN
    CREATE TABLE Projects (
        id                      UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        name                    NVARCHAR(200) NOT NULL,
        customer_id             UNIQUEIDENTIFIER NULL,
        status                  NVARCHAR(32) NOT NULL DEFAULT 'active',
        manager_id              INT NULL,
        start_date              DATE NULL,
        end_date                DATE NULL,
        color                   NVARCHAR(20) NULL,
        devops_project_name     NVARCHAR(200) NULL,
        devops_area_path        NVARCHAR(400) NULL,
        budget_amount           DECIMAL(18,2) NULL,
        budget_hours            INT NULL,
        phase_template_version  NVARCHAR(20) NOT NULL DEFAULT 'erp-v1',
        created_at              DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at              DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT CK_Projects_Status CHECK (status IN ('planned','active','paused','done','archived'))
    );
    IF OBJECT_ID('dbo.Customers', 'U') IS NOT NULL
        ALTER TABLE Projects ADD CONSTRAINT FK_Projects_Customer
            FOREIGN KEY (customer_id) REFERENCES Customers(id);
    ALTER TABLE Projects ADD CONSTRAINT FK_Projects_Manager
        FOREIGN KEY (manager_id) REFERENCES WorkspaceUsers(id);
    PRINT 'Created Projects';
END
ELSE PRINT 'Projects already exists — skipped';
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Projects_Status')
    CREATE INDEX IX_Projects_Status ON Projects(status);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Projects_Manager')
    CREATE INDEX IX_Projects_Manager ON Projects(manager_id);
GO

-- ProjectTeamMembers
IF OBJECT_ID('dbo.ProjectTeamMembers', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectTeamMembers (
        id            INT IDENTITY PRIMARY KEY,
        project_id    UNIQUEIDENTIFIER NOT NULL,
        user_id       INT NOT NULL,
        project_role  NVARCHAR(32) NOT NULL,
        added_at      DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_PTM UNIQUE (project_id, user_id),
        CONSTRAINT FK_PTM_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT FK_PTM_User    FOREIGN KEY (user_id)    REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
        CONSTRAINT CK_PTM_Role CHECK (project_role IN ('pm','po','consultant','dev','tester'))
    );
    PRINT 'Created ProjectTeamMembers';
END
GO

-- ProjectPhases
IF OBJECT_ID('dbo.ProjectPhases', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectPhases (
        id            INT IDENTITY PRIMARY KEY,
        project_id    UNIQUEIDENTIFIER NOT NULL,
        phase_key     NVARCHAR(32) NOT NULL,
        start_week    DATE NOT NULL,
        end_week      DATE NOT NULL,
        CONSTRAINT UQ_PP UNIQUE (project_id, phase_key),
        CONSTRAINT FK_PP_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT CK_PP_Phase CHECK (phase_key IN ('mobilization','design','implementation','deployment','go-live')),
        CONSTRAINT CK_PP_Range CHECK (end_week >= start_week),
        CONSTRAINT CK_PP_Monday_Start CHECK (DATEDIFF(day, '2000-01-03', start_week) % 7 = 0),
        CONSTRAINT CK_PP_Monday_End   CHECK (DATEDIFF(day, '2000-01-03', end_week)   % 7 = 0)
    );
    PRINT 'Created ProjectPhases';
END
GO

-- ProjectMilestones
IF OBJECT_ID('dbo.ProjectMilestones', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectMilestones (
        id            INT IDENTITY PRIMARY KEY,
        project_id    UNIQUEIDENTIFIER NOT NULL,
        name          NVARCHAR(200) NOT NULL,
        due_date      DATE NOT NULL,
        type          NVARCHAR(32) NOT NULL DEFAULT 'custom',
        note          NVARCHAR(500) NULL,
        CONSTRAINT FK_PM_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT CK_PM_Type CHECK (type IN ('code-freeze','mock-go-live','go-live','workshop','cutover','custom'))
    );
    CREATE INDEX IX_ProjectMilestones_Due ON ProjectMilestones(due_date);
    PRINT 'Created ProjectMilestones';
END
GO

-- ProjectWeeklyStatus
IF OBJECT_ID('dbo.ProjectWeeklyStatus', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectWeeklyStatus (
        id                INT IDENTITY PRIMARY KEY,
        project_id        UNIQUEIDENTIFIER NOT NULL,
        report_date       DATE NOT NULL,
        overall_status    NVARCHAR(16) NOT NULL,
        overall_note      NVARCHAR(MAX) NULL,
        schedule_status   NVARCHAR(16) NOT NULL,
        schedule_note     NVARCHAR(MAX) NULL,
        budget_status     NVARCHAR(16) NOT NULL,
        budget_note       NVARCHAR(MAX) NULL,
        scope_status      NVARCHAR(16) NOT NULL,
        scope_note        NVARCHAR(MAX) NULL,
        resources_status  NVARCHAR(16) NOT NULL,
        resources_note    NVARCHAR(MAX) NULL,
        completed_bullets NVARCHAR(MAX) NULL,
        upcoming_bullets  NVARCHAR(MAX) NULL,
        created_by        INT NOT NULL,
        created_at        DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at        DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_PWS UNIQUE (project_id, report_date),
        CONSTRAINT FK_PWS_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT FK_PWS_Creator FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_PWS_Status_Overall   CHECK (overall_status   IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Status_Schedule  CHECK (schedule_status  IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Status_Budget    CHECK (budget_status    IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Status_Scope     CHECK (scope_status     IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Status_Resources CHECK (resources_status IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Monday CHECK (DATEDIFF(day, '2000-01-03', report_date) % 7 = 0)
    );
    PRINT 'Created ProjectWeeklyStatus';
END
GO

-- ProjectDecisions
IF OBJECT_ID('dbo.ProjectDecisions', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectDecisions (
        id               INT IDENTITY PRIMARY KEY,
        project_id       UNIQUEIDENTIFIER NOT NULL,
        decision_text    NVARCHAR(500) NOT NULL,
        details          NVARCHAR(MAX) NULL,
        assignee_user_id INT NULL,
        due_date         DATE NULL,
        ado_id           INT NULL,
        status           NVARCHAR(16) NOT NULL DEFAULT 'open',
        closed_at        DATETIME2 NULL,
        created_by       INT NOT NULL,
        created_at       DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_PD_Project  FOREIGN KEY (project_id)       REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT FK_PD_Assignee FOREIGN KEY (assignee_user_id) REFERENCES WorkspaceUsers(id),
        CONSTRAINT FK_PD_Creator  FOREIGN KEY (created_by)       REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_PD_Status CHECK (status IN ('open','closed'))
    );
    PRINT 'Created ProjectDecisions';
END
GO

-- ProjectRisks
IF OBJECT_ID('dbo.ProjectRisks', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectRisks (
        id               INT IDENTITY PRIMARY KEY,
        project_id       UNIQUEIDENTIFIER NOT NULL,
        risk_text        NVARCHAR(500) NOT NULL,
        details          NVARCHAR(MAX) NULL,
        impact           NVARCHAR(16) NOT NULL DEFAULT 'medium',
        mitigation       NVARCHAR(MAX) NULL,
        assignee_user_id INT NULL,
        ado_id           INT NULL,
        status           NVARCHAR(16) NOT NULL DEFAULT 'open',
        created_by       INT NOT NULL,
        created_at       DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_PR_Project  FOREIGN KEY (project_id)       REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT FK_PR_Assignee FOREIGN KEY (assignee_user_id) REFERENCES WorkspaceUsers(id),
        CONSTRAINT FK_PR_Creator  FOREIGN KEY (created_by)       REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_PR_Impact CHECK (impact IN ('low','medium','high')),
        CONSTRAINT CK_PR_Status CHECK (status IN ('open','mitigated','closed'))
    );
    PRINT 'Created ProjectRisks';
END
GO

-- Back-fill FK on ResourceAllocations (Migration 027 left conditional).
-- Clean up orphan allocations first: during Resource-Planner's stub-mode window
-- (between 027 live and 028 live), users may have created allocations referencing
-- stub project_ids (00000000-0000-0000-0000-00000000000X) that don't exist in Projects.
-- Those orphan rows must be removed or their project_id nulled before we can enforce the FK.
-- Strategy: convert orphans to allocation_type='internal' with project_id=NULL — preserves
-- the planned days so nobody loses a week of planning, just re-categorizes them as internal work.
IF OBJECT_ID('dbo.ResourceAllocations', 'U') IS NOT NULL
    AND OBJECT_ID('dbo.Projects', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Alloc_Project')
BEGIN
    UPDATE ResourceAllocations
    SET allocation_type = 'internal',
        project_id = NULL,
        note = ISNULL(note + ' | ', '') + 'auto-migrated from stub project'
    WHERE project_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM Projects WHERE id = ResourceAllocations.project_id);
    PRINT CONCAT('Orphan stub-allocations re-categorized: ', @@ROWCOUNT);
END
GO

IF OBJECT_ID('dbo.ResourceAllocations', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Alloc_Project')
BEGIN
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT FK_Alloc_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE;
    PRINT 'Added FK_Alloc_Project';
END
GO

-- Tile seed
MERGE WorkspaceTilePermissions AS t
USING (
    SELECT u.id AS user_id,
           CASE WHEN u.role IN ('admin','manager') THEN 1 ELSE 0 END AS enabled
    FROM WorkspaceUsers u
) AS s
ON (t.user_id = s.user_id AND t.tile_key = 'projektplaner')
WHEN NOT MATCHED THEN
    INSERT (user_id, tile_key, is_enabled, is_visible)
    VALUES (s.user_id, 'projektplaner', s.enabled, s.enabled);
GO

PRINT 'Migration 028 complete.';
