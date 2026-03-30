-- =============================================
-- 006: Developer Kanban Board
-- DevOps-integrated Kanban board with AI analysis
-- and Claude Code automation pipeline
-- =============================================

-- 1. DevBoardCards - Work items on the Kanban board
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevBoardCards') AND type = 'U')
BEGIN
    CREATE TABLE DevBoardCards (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        devops_project NVARCHAR(255) NOT NULL,
        work_item_id INT NOT NULL,
        work_item_type NVARCHAR(50),
        title NVARCHAR(500),
        description NVARCHAR(MAX),
        priority INT DEFAULT 2,
        assigned_to NVARCHAR(255),
        area_path NVARCHAR(500),
        iteration_path NVARCHAR(500),
        lane NVARCHAR(50) NOT NULL DEFAULT 'inbox',
        lane_order INT DEFAULT 0,

        -- AI Analysis
        ai_analysis NVARCHAR(MAX),
        ai_analyzed_at DATETIME2,

        -- Automation Config
        repo_url NVARCHAR(500),
        local_repo_path NVARCHAR(500),
        base_branch NVARCHAR(100) DEFAULT 'main',
        target_branch NVARCHAR(200),

        -- Automation State
        automation_status NVARCHAR(50),
        automation_log NVARCHAR(MAX),
        automation_started DATETIME2,
        automation_finished DATETIME2,
        pr_url NVARCHAR(500),

        -- Reviewer
        reviewer_email NVARCHAR(255),

        -- Metadata
        last_synced_at DATETIME2,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE(),

        CONSTRAINT UQ_DevBoard_User_Project_WI UNIQUE (user_id, devops_project, work_item_id)
    );
END
GO

-- 2. DevBoardConfig - Per-user board configuration
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevBoardConfig') AND type = 'U')
BEGIN
    CREATE TABLE DevBoardConfig (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL UNIQUE,
        watched_projects NVARCHAR(MAX),
        project_repo_map NVARCHAR(MAX),
        cron_enabled BIT DEFAULT 0,
        cron_interval_min INT DEFAULT 15,
        auto_analyze BIT DEFAULT 1,
        auto_start BIT DEFAULT 0,
        default_reviewer NVARCHAR(255),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 3. Indexes
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCards_UserId')
    CREATE INDEX IX_DevBoardCards_UserId ON DevBoardCards(user_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCards_Lane')
    CREATE INDEX IX_DevBoardCards_Lane ON DevBoardCards(lane);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCards_WorkItemId')
    CREATE INDEX IX_DevBoardCards_WorkItemId ON DevBoardCards(work_item_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCards_AutomationStatus')
    CREATE INDEX IX_DevBoardCards_AutomationStatus ON DevBoardCards(automation_status);
GO
