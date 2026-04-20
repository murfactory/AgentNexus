-- Combined initial schema + migrations for Nexus-App (auto-generated)
-- Run in Azure Portal Query Editor against the freshly nuked nexus-prod.

-- ==========================================================
-- scripts/setup-db.sql — initial Agent schema
-- ==========================================================
-- AgentNexus Database Schema
-- Run this script in your Azure SQL Database to set up the necessary tables.

-- 1. AgentSessions: Stores chat sessions
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'AgentSessions')
BEGIN
    CREATE TABLE AgentSessions (
        id NVARCHAR(50) PRIMARY KEY,           -- UUID
        userId NVARCHAR(100) NOT NULL,          -- User Identifier
        currentAgentId NVARCHAR(50) NOT NULL,   -- Active Agent ID
        title NVARCHAR(200),                    -- Chat Title
        state NVARCHAR(MAX),                    -- JSON: LangGraph Checkpoint State
        createdAt DATETIME2 DEFAULT GETUTCDATE(),
        updatedAt DATETIME2 DEFAULT GETUTCDATE()
    );
    CREATE INDEX IX_AgentSessions_UserId ON AgentSessions(userId);
END
GO

-- 2. AgentMessages: Stores all messages within sessions
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'AgentMessages')
BEGIN
    CREATE TABLE AgentMessages (
        id INT IDENTITY PRIMARY KEY,
        sessionId NVARCHAR(50) NOT NULL,
        role NVARCHAR(20) NOT NULL,             -- 'user' | 'assistant' | 'system'
        content NVARCHAR(MAX) NOT NULL,
        agentId NVARCHAR(50),                   -- Agent who generated the message
        toolCalls NVARCHAR(MAX),                -- JSON: Tool calls details
        timestamp DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_AgentMessages_Session FOREIGN KEY (sessionId) REFERENCES AgentSessions(id) ON DELETE CASCADE
    );
    CREATE INDEX IX_AgentMessages_SessionId ON AgentMessages(sessionId);
END
GO

-- 3. Workflows: Stores visual agent workflows (Phase 2)
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'Workflows')
BEGIN
    CREATE TABLE Workflows (
        id NVARCHAR(50) PRIMARY KEY,
        name NVARCHAR(200) NOT NULL,
        description NVARCHAR(MAX),
        graphJson NVARCHAR(MAX) NOT NULL,       -- React Flow JSON structure
        compiledGraph NVARCHAR(MAX),            -- Compiled LangGraph code/config
        version INT DEFAULT 1,
        createdBy NVARCHAR(100),
        createdAt DATETIME2 DEFAULT GETUTCDATE(),
        updatedAt DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 4. CustomAgents: User-created agents (Phase 1.5)
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'CustomAgents')
BEGIN
    CREATE TABLE CustomAgents (
        id NVARCHAR(50) PRIMARY KEY,            -- UUID
        name NVARCHAR(100) NOT NULL,
        icon NVARCHAR(10),                      -- Emoji
        role NVARCHAR(100),                     -- e.g. "BC Consultant"
        systemPrompt NVARCHAR(MAX) NOT NULL,    -- System Prompt
        
        -- Model Settings
        modelId NVARCHAR(100) DEFAULT 'gpt-4o',
        temperature DECIMAL(3,2) DEFAULT 0.7,
        maxTokens INT DEFAULT 4096,
        
        -- Configuration JSONs
        mcpServers NVARCHAR(MAX),               -- JSON: List of MCP servers
        skills NVARCHAR(MAX),                   -- JSON: List of Skill IDs
        
        -- Handoff Rules
        canHandoffTo NVARCHAR(MAX),             -- JSON: List of Agent IDs
        handoffConditions NVARCHAR(MAX),        -- JSON: Conditions
        
        -- Metadata
        isPublic BIT DEFAULT 0,
        createdBy NVARCHAR(100) NOT NULL,
        createdAt DATETIME2 DEFAULT GETUTCDATE(),
        updatedAt DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 5. AgentSkills: Available tools and skills
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'AgentSkills')
BEGIN
    CREATE TABLE AgentSkills (
        id NVARCHAR(50) PRIMARY KEY,
        name NVARCHAR(100) NOT NULL,            -- Internal ID e.g. "search_codebase"
        displayName NVARCHAR(100),              -- UI Name
        description NVARCHAR(MAX),
        category NVARCHAR(50),                  -- "rag", "github", "devops", "mcp"
        
        -- MCP Specifics
        mcpServerUrl NVARCHAR(500),
        mcpToolName NVARCHAR(100),
        
        -- Native Implementation
        handlerFunction NVARCHAR(200),          -- Path to handler
        
        -- Schemas
        inputSchema NVARCHAR(MAX),
        outputSchema NVARCHAR(MAX),
        
        isBuiltIn BIT DEFAULT 1,
        createdAt DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

GO

-- ==========================================================
-- shared/lib/db/workspace-schema.sql — initial Workspace schema
-- ==========================================================
-- =============================================
-- Workspace Schema for RSM Solution Nexus
-- Target: Azure SQL (MSSQL)
-- =============================================

-- Projects (shared across all users)
CREATE TABLE WorkspaceProjects (
    id INT IDENTITY(1,1) PRIMARY KEY,
    name NVARCHAR(255) NOT NULL,
    description NVARCHAR(1000),
    is_internal BIT DEFAULT 0,
    budget_hours DECIMAL(10,2) DEFAULT 0,
    budget_amount DECIMAL(12,2) DEFAULT 0,
    created_by NVARCHAR(255) NOT NULL,
    created_at DATETIME2 DEFAULT GETUTCDATE()
);

-- Work Packages (belong to a project)
CREATE TABLE WorkspaceWorkPackages (
    id INT IDENTITY(1,1) PRIMARY KEY,
    project_id INT NOT NULL,
    name NVARCHAR(255) NOT NULL,
    code NVARCHAR(100),
    is_billable BIT DEFAULT 1,
    CONSTRAINT FK_WP_Project FOREIGN KEY (project_id) REFERENCES WorkspaceProjects(id) ON DELETE CASCADE
);

-- Todos (per user, with visibility)
CREATE TABLE WorkspaceTodos (
    id INT IDENTITY(1,1) PRIMARY KEY,
    user_id NVARCHAR(255) NOT NULL,
    title NVARCHAR(500) NOT NULL,
    completed BIT DEFAULT 0,
    due_date DATE,
    visibility NVARCHAR(20) DEFAULT 'personal' CHECK (visibility IN ('personal', 'shared')),
    project_id INT NULL,
    created_at DATETIME2 DEFAULT GETUTCDATE(),
    CONSTRAINT FK_Todo_Project FOREIGN KEY (project_id) REFERENCES WorkspaceProjects(id) ON DELETE SET NULL
);

-- Notes (per user, with visibility)
CREATE TABLE WorkspaceNotes (
    id INT IDENTITY(1,1) PRIMARY KEY,
    user_id NVARCHAR(255) NOT NULL,
    title NVARCHAR(500),
    content NVARCHAR(MAX),
    visibility NVARCHAR(20) DEFAULT 'personal' CHECK (visibility IN ('personal', 'shared')),
    created_at DATETIME2 DEFAULT GETUTCDATE(),
    updated_at DATETIME2 DEFAULT GETUTCDATE()
);

-- Time Entries (per user)
CREATE TABLE WorkspaceTimeEntries (
    id INT IDENTITY(1,1) PRIMARY KEY,
    user_id NVARCHAR(255) NOT NULL,
    work_package_id INT NULL,
    description NVARCHAR(1000),
    start_time DATETIME2 NOT NULL,
    end_time DATETIME2 NULL,
    duration_minutes INT NULL,
    ons NVARCHAR(500),
    internal_note NVARCHAR(1000),
    hauptleistung BIT DEFAULT 0,
    CONSTRAINT FK_TE_WorkPackage FOREIGN KEY (work_package_id) REFERENCES WorkspaceWorkPackages(id) ON DELETE SET NULL
);

-- Indexes for performance
CREATE INDEX IX_Todos_UserId ON WorkspaceTodos(user_id);
CREATE INDEX IX_Todos_Visibility ON WorkspaceTodos(visibility);
CREATE INDEX IX_Notes_UserId ON WorkspaceNotes(user_id);
CREATE INDEX IX_Notes_Visibility ON WorkspaceNotes(visibility);
CREATE INDEX IX_TimeEntries_UserId ON WorkspaceTimeEntries(user_id);
CREATE INDEX IX_TimeEntries_StartTime ON WorkspaceTimeEntries(start_time);
CREATE INDEX IX_WorkPackages_ProjectId ON WorkspaceWorkPackages(project_id);

GO

-- ==========================================================
-- shared/lib/db/migrations/002_features.sql
-- ==========================================================
-- ==============================================
-- WorkspaceFeatures Table
-- Run on Azure SQL after creating the base tables
-- ==============================================

-- Add feature_id column to time entries (nullable FK)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceTimeEntries') AND name = 'feature_id')
BEGIN
    ALTER TABLE WorkspaceTimeEntries ADD feature_id INT NULL;
END
GO

-- Create Features table
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'WorkspaceFeatures')
BEGIN
    CREATE TABLE WorkspaceFeatures (
        id INT IDENTITY(1,1) PRIMARY KEY,
        project_id INT NOT NULL,
        work_package_id INT NOT NULL,
        name NVARCHAR(200) NOT NULL,
        description NVARCHAR(1000) NULL,
        budget_hours DECIMAL(10,2) DEFAULT 0,
        created_by NVARCHAR(255) NOT NULL,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        
        CONSTRAINT FK_Features_Project FOREIGN KEY (project_id) REFERENCES WorkspaceProjects(id) ON DELETE CASCADE,
        CONSTRAINT FK_Features_WorkPackage FOREIGN KEY (work_package_id) REFERENCES WorkspaceWorkPackages(id)
    );
END
GO

-- Add FK from time entries to features
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_TimeEntries_Feature')
BEGIN
    ALTER TABLE WorkspaceTimeEntries 
    ADD CONSTRAINT FK_TimeEntries_Feature 
    FOREIGN KEY (feature_id) REFERENCES WorkspaceFeatures(id);
END
GO

-- Add deadline column
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceFeatures') AND name = 'deadline')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD deadline DATE NULL;
END
GO

-- Add DevOps linking columns
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceFeatures') AND name = 'devops_work_item_id')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD devops_work_item_id INT NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceFeatures') AND name = 'devops_project')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD devops_project NVARCHAR(200) NULL;
END
GO

-- Add status column (active/done)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceFeatures') AND name = 'status')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD status NVARCHAR(20) DEFAULT 'active';
END
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/003_users_and_permissions.sql
-- ==========================================================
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

GO

-- ==========================================================
-- shared/lib/db/migrations/004_row_level_security.sql
-- ==========================================================
-- =============================================
-- 004: Row-Level Security (RLS)
-- Ensures data isolation per user at the DB level.
-- Uses SESSION_CONTEXT('user_email') set by the app.
-- =============================================

-- Security Predicate Function
-- Grants access if:
--   1. The row's user_id matches the current session email
--   2. The row has visibility = 'shared'
--   3. The current user is an admin
IF OBJECT_ID('dbo.fn_user_data_access', 'IF') IS NOT NULL
    DROP FUNCTION dbo.fn_user_data_access;
GO

CREATE FUNCTION dbo.fn_user_data_access(@user_id NVARCHAR(255))
RETURNS TABLE WITH SCHEMABINDING
AS
RETURN (
    SELECT 1 AS access
    WHERE 
        -- User owns the row
        @user_id = CAST(SESSION_CONTEXT(N'user_email') AS NVARCHAR(255))
        -- Or user is admin (bypass)
        OR EXISTS (
            SELECT 1 FROM dbo.WorkspaceUsers 
            WHERE email = CAST(SESSION_CONTEXT(N'user_email') AS NVARCHAR(255))
              AND role = 'admin'
        )
);
GO

-- Shared-aware predicate (for Notes & Todos that have visibility column)
IF OBJECT_ID('dbo.fn_user_or_shared_access', 'IF') IS NOT NULL
    DROP FUNCTION dbo.fn_user_or_shared_access;
GO

CREATE FUNCTION dbo.fn_user_or_shared_access(@user_id NVARCHAR(255), @visibility NVARCHAR(20))
RETURNS TABLE WITH SCHEMABINDING
AS
RETURN (
    SELECT 1 AS access
    WHERE 
        -- User owns the row
        @user_id = CAST(SESSION_CONTEXT(N'user_email') AS NVARCHAR(255))
        -- Or row is shared
        OR @visibility = 'shared'
        -- Or user is admin
        OR EXISTS (
            SELECT 1 FROM dbo.WorkspaceUsers 
            WHERE email = CAST(SESSION_CONTEXT(N'user_email') AS NVARCHAR(255))
              AND role = 'admin'
        )
);
GO

-- Apply RLS Policies
-- TimeEntries: strict user isolation (no shared concept)
IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'TimeEntriesPolicy')
    DROP SECURITY POLICY TimeEntriesPolicy;
GO

CREATE SECURITY POLICY TimeEntriesPolicy
    ADD FILTER PREDICATE dbo.fn_user_data_access(user_id) ON dbo.WorkspaceTimeEntries,
    ADD BLOCK  PREDICATE dbo.fn_user_data_access(user_id) ON dbo.WorkspaceTimeEntries AFTER INSERT
WITH (STATE = ON);
GO

-- Todos: user + shared access
IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'TodosPolicy')
    DROP SECURITY POLICY TodosPolicy;
GO

CREATE SECURITY POLICY TodosPolicy
    ADD FILTER PREDICATE dbo.fn_user_or_shared_access(user_id, visibility) ON dbo.WorkspaceTodos,
    ADD BLOCK  PREDICATE dbo.fn_user_data_access(user_id) ON dbo.WorkspaceTodos AFTER INSERT
WITH (STATE = ON);
GO

-- Notes: user + shared access
IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'NotesPolicy')
    DROP SECURITY POLICY NotesPolicy;
GO

CREATE SECURITY POLICY NotesPolicy
    ADD FILTER PREDICATE dbo.fn_user_or_shared_access(user_id, visibility) ON dbo.WorkspaceNotes,
    ADD BLOCK  PREDICATE dbo.fn_user_data_access(user_id) ON dbo.WorkspaceNotes AFTER INSERT
WITH (STATE = ON);
GO

PRINT '✓ Row-Level Security policies applied successfully.';
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/005_workspace_nexus_upgrade.sql
-- ==========================================================
-- =============================================
-- 005: Workspace Nexus Upgrade
-- Budget-Tracking, BC-Phasen, Team-Kapazität,
-- Ticket-System, Notes-Upgrade
-- =============================================

-- 1. Work Package Budget & Phase Support
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceWorkPackages') AND name = 'budget_hours')
BEGIN
    ALTER TABLE WorkspaceWorkPackages ADD budget_hours DECIMAL(10,2) DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceWorkPackages') AND name = 'budget_amount')
BEGIN
    ALTER TABLE WorkspaceWorkPackages ADD budget_amount DECIMAL(12,2) DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceWorkPackages') AND name = 'phase')
BEGIN
    ALTER TABLE WorkspaceWorkPackages ADD phase NVARCHAR(50) NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceWorkPackages') AND name = 'sort_order')
BEGIN
    ALTER TABLE WorkspaceWorkPackages ADD sort_order INT DEFAULT 0;
END
GO

-- 2. Task Reference on Time Entries (for customer output #WI-xxxx)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceTimeEntries') AND name = 'task_reference')
BEGIN
    ALTER TABLE WorkspaceTimeEntries ADD task_reference NVARCHAR(50) NULL;
END
GO

-- 3. Feature Extensions (Ticket/Assignment System)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceFeatures') AND name = 'assigned_to')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD assigned_to NVARCHAR(255) NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceFeatures') AND name = 'priority')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD priority NVARCHAR(20) DEFAULT 'medium';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceFeatures') AND name = 'estimated_hours')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD estimated_hours DECIMAL(10,2) DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceFeatures') AND name = 'sprint_month')
BEGIN
    ALTER TABLE WorkspaceFeatures ADD sprint_month DATE NULL;
END
GO

-- 4. Notes Upgrade (Project link, tags, pinned)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceNotes') AND name = 'project_id')
BEGIN
    ALTER TABLE WorkspaceNotes ADD project_id INT NULL;
    ALTER TABLE WorkspaceNotes ADD CONSTRAINT FK_Notes_Project FOREIGN KEY (project_id) REFERENCES WorkspaceProjects(id) ON DELETE SET NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceNotes') AND name = 'tags')
BEGIN
    ALTER TABLE WorkspaceNotes ADD tags NVARCHAR(500) NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceNotes') AND name = 'pinned')
BEGIN
    ALTER TABLE WorkspaceNotes ADD pinned BIT DEFAULT 0;
END
GO

-- 5. Team Members Table (capacity planning)
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceTeamMembers') AND type = 'U')
BEGIN
    CREATE TABLE WorkspaceTeamMembers (
        id INT IDENTITY(1,1) PRIMARY KEY,
        user_email NVARCHAR(255) NOT NULL UNIQUE,
        display_name NVARCHAR(255),
        weekly_capacity_hours DECIMAL(5,2) DEFAULT 40.00,
        is_active BIT DEFAULT 1,
        team_role NVARCHAR(50) DEFAULT 'consultant',
        hourly_rate DECIMAL(8,2) DEFAULT 0,
        created_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 6. Capacity Plans (project allocation per month)
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceCapacityPlans') AND type = 'U')
BEGIN
    CREATE TABLE WorkspaceCapacityPlans (
        id INT IDENTITY(1,1) PRIMARY KEY,
        team_member_id INT NOT NULL,
        project_id INT NOT NULL,
        month DATE NOT NULL,
        planned_hours DECIMAL(10,2) DEFAULT 0,
        CONSTRAINT FK_Cap_TeamMember FOREIGN KEY (team_member_id) REFERENCES WorkspaceTeamMembers(id) ON DELETE CASCADE,
        CONSTRAINT FK_Cap_Project FOREIGN KEY (project_id) REFERENCES WorkspaceProjects(id) ON DELETE CASCADE,
        CONSTRAINT UQ_Cap_Member_Project_Month UNIQUE (team_member_id, project_id, month)
    );
END
GO

-- 7. Project Templates (BC quick-create)
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceProjectTemplates') AND type = 'U')
BEGIN
    CREATE TABLE WorkspaceProjectTemplates (
        id INT IDENTITY(1,1) PRIMARY KEY,
        name NVARCHAR(200) NOT NULL,
        description NVARCHAR(500),
        template_data NVARCHAR(MAX) NOT NULL,
        created_at DATETIME2 DEFAULT GETUTCDATE()
    );

    -- Insert default BC implementation template
    INSERT INTO WorkspaceProjectTemplates (name, description, template_data)
    VALUES (
        'Business Central Implementation',
        'Standard BC-Implementierungsprojekt mit 4 Phasen nach Microsoft Best Practices (Sure Step)',
        N'{
            "phases": [
                {
                    "phase": "mobilization",
                    "name": "Mobilisierung",
                    "budgetPercent": 10,
                    "sortOrder": 1,
                    "workPackages": [
                        {"name": "Projektplanung & Kick-off", "code": "MOB-010", "isBillable": true},
                        {"name": "Scope-Definition", "code": "MOB-020", "isBillable": true},
                        {"name": "Teamaufstellung & Rollen", "code": "MOB-030", "isBillable": false}
                    ]
                },
                {
                    "phase": "design",
                    "name": "Design",
                    "budgetPercent": 20,
                    "sortOrder": 2,
                    "workPackages": [
                        {"name": "Business Process Mapping", "code": "DES-010", "isBillable": true},
                        {"name": "Gap-Analyse", "code": "DES-020", "isBillable": true},
                        {"name": "Solution Design", "code": "DES-030", "isBillable": true},
                        {"name": "Anforderungsdokumentation", "code": "DES-040", "isBillable": true}
                    ]
                },
                {
                    "phase": "implementation",
                    "name": "Implementierung",
                    "budgetPercent": 50,
                    "sortOrder": 3,
                    "workPackages": [
                        {"name": "Konfiguration & Setup", "code": "IMP-010", "isBillable": true},
                        {"name": "Customizing / Entwicklung", "code": "IMP-020", "isBillable": true},
                        {"name": "Datenmigration", "code": "IMP-030", "isBillable": true},
                        {"name": "Integrationstests", "code": "IMP-040", "isBillable": true},
                        {"name": "User Acceptance Testing (UAT)", "code": "IMP-050", "isBillable": true},
                        {"name": "Schulungen", "code": "IMP-060", "isBillable": true}
                    ]
                },
                {
                    "phase": "deployment",
                    "name": "Deployment",
                    "budgetPercent": 20,
                    "sortOrder": 4,
                    "workPackages": [
                        {"name": "Go-Live Vorbereitung", "code": "DEP-010", "isBillable": true},
                        {"name": "Go-Live & Cutover", "code": "DEP-020", "isBillable": true},
                        {"name": "Post-Go-Live-Support", "code": "DEP-030", "isBillable": true},
                        {"name": "Projektabschluss & Dokumentation", "code": "DEP-040", "isBillable": true}
                    ]
                }
            ]
        }'
    );
END
GO

-- 8. Indexes for new tables
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_TeamMembers_Email')
    CREATE INDEX IX_TeamMembers_Email ON WorkspaceTeamMembers(user_email);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_CapPlans_TeamMember')
    CREATE INDEX IX_CapPlans_TeamMember ON WorkspaceCapacityPlans(team_member_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_CapPlans_Month')
    CREATE INDEX IX_CapPlans_Month ON WorkspaceCapacityPlans(month);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Features_AssignedTo')
    CREATE INDEX IX_Features_AssignedTo ON WorkspaceFeatures(assigned_to);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Notes_ProjectId')
    CREATE INDEX IX_Notes_ProjectId ON WorkspaceNotes(project_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_TimeEntries_TaskRef')
    CREATE INDEX IX_TimeEntries_TaskRef ON WorkspaceTimeEntries(task_reference);
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/006_dev_board.sql
-- ==========================================================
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

GO

-- ==========================================================
-- shared/lib/db/migrations/007_swarm.sql
-- ==========================================================
-- =============================================
-- 007: Agent Swarm Command Center
-- Multi-agent orchestration with coordination,
-- file ownership, shared mailbox, and quality gates
-- =============================================

-- 1. SwarmWorkspaces - Swarm sessions with mission and team config
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND type = 'U')
BEGIN
    CREATE TABLE SwarmWorkspaces (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        mission NVARCHAR(MAX) NOT NULL,
        status NVARCHAR(50) NOT NULL DEFAULT 'setup',
        team_config NVARCHAR(MAX),
        settings NVARCHAR(MAX),
        result_summary NVARCHAR(MAX),
        started_at DATETIME2,
        finished_at DATETIME2,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 2. SwarmAgents - Individual agents within a swarm
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmAgents') AND type = 'U')
BEGIN
    CREATE TABLE SwarmAgents (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        role NVARCHAR(50) NOT NULL,
        agent_name NVARCHAR(100) NOT NULL,
        agent_index INT DEFAULT 0,
        status NVARCHAR(50) NOT NULL DEFAULT 'idle',
        current_task NVARCHAR(MAX),
        assigned_files NVARCHAR(MAX),
        message_count INT DEFAULT 0,
        runtime_seconds INT DEFAULT 0,
        last_output NVARCHAR(MAX),
        last_activity DATETIME2,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmAgents_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE
    );
END
GO

-- 3. SwarmTasks - Tasks decomposed by coordinator with file ownership
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmTasks') AND type = 'U')
BEGIN
    CREATE TABLE SwarmTasks (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        agent_id UNIQUEIDENTIFIER,
        title NVARCHAR(500) NOT NULL,
        description NVARCHAR(MAX),
        status NVARCHAR(50) NOT NULL DEFAULT 'todo',
        file_ownership NVARCHAR(MAX),
        dependencies NVARCHAR(MAX),
        knowledge NVARCHAR(MAX),
        result NVARCHAR(MAX),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmTasks_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE,
        CONSTRAINT FK_SwarmTasks_Agent FOREIGN KEY (agent_id) REFERENCES SwarmAgents(id)
    );
END
GO

-- 4. SwarmMessages - Shared mailbox for inter-agent communication
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmMessages') AND type = 'U')
BEGIN
    CREATE TABLE SwarmMessages (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        from_agent_id UNIQUEIDENTIFIER,
        to_agent_id UNIQUEIDENTIFIER,
        severity NVARCHAR(10) NOT NULL DEFAULT 'info',
        content NVARCHAR(MAX) NOT NULL,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmMessages_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE,
        CONSTRAINT FK_SwarmMessages_FromAgent FOREIGN KEY (from_agent_id) REFERENCES SwarmAgents(id),
        CONSTRAINT FK_SwarmMessages_ToAgent FOREIGN KEY (to_agent_id) REFERENCES SwarmAgents(id)
    );
END
GO

-- 5. Indexes
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmWorkspaces_UserId')
    CREATE INDEX IX_SwarmWorkspaces_UserId ON SwarmWorkspaces(user_id, created_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgents_SwarmId')
    CREATE INDEX IX_SwarmAgents_SwarmId ON SwarmAgents(swarm_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmTasks_SwarmId')
    CREATE INDEX IX_SwarmTasks_SwarmId ON SwarmTasks(swarm_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmTasks_AgentId')
    CREATE INDEX IX_SwarmTasks_AgentId ON SwarmTasks(agent_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmMessages_SwarmId')
    CREATE INDEX IX_SwarmMessages_SwarmId ON SwarmMessages(swarm_id, created_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmMessages_ToAgent')
    CREATE INDEX IX_SwarmMessages_ToAgent ON SwarmMessages(to_agent_id, created_at DESC);
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/008_swarm_v2_roles_skills_flows.sql
-- ==========================================================
-- =============================================
-- 008: Swarm V2 — Roles, Skills, Flows & ACI
-- User-definable agent roles, reusable skill snippets,
-- flow templates, communication channels, code execution,
-- and schema extensions for iteration/spawning/effort
-- =============================================

-- =============================================
-- PART 1: NEW TABLES
-- =============================================

-- 1. SwarmAgentRoles — User-definable agent roles
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmAgentRoles') AND type = 'U')
BEGIN
    CREATE TABLE SwarmAgentRoles (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        name NVARCHAR(100) NOT NULL,
        description NVARCHAR(MAX),
        system_prompt NVARCHAR(MAX),
        tool_ids NVARCHAR(MAX),
        icon_url NVARCHAR(500),
        icon_emoji NVARCHAR(10),
        color NVARCHAR(50),
        gradient NVARCHAR(200),
        permissions NVARCHAR(MAX),
        is_system BIT DEFAULT 0,
        is_published BIT DEFAULT 0,
        created_by NVARCHAR(255),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 2. SwarmAgentSkills — Reusable skill snippets
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmAgentSkills') AND type = 'U')
BEGIN
    CREATE TABLE SwarmAgentSkills (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        name NVARCHAR(100) NOT NULL,
        description NVARCHAR(MAX),
        category NVARCHAR(100),
        prompt_snippet NVARCHAR(MAX),
        additional_tool_ids NVARCHAR(MAX),
        default_attachments NVARCHAR(MAX),
        compatible_role_ids NVARCHAR(MAX),
        is_published BIT DEFAULT 0,
        created_by NVARCHAR(255),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 3. SwarmFlowTemplates — Saved flow definitions
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmFlowTemplates') AND type = 'U')
BEGIN
    CREATE TABLE SwarmFlowTemplates (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        description NVARCHAR(MAX),
        flow_graph NVARCHAR(MAX),
        default_settings NVARCHAR(MAX),
        is_published BIT DEFAULT 0,
        created_by NVARCHAR(255),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 4. SwarmCommChannels — Communication channels per swarm
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmCommChannels') AND type = 'U')
BEGIN
    CREATE TABLE SwarmCommChannels (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        name NVARCHAR(200) NOT NULL,
        description NVARCHAR(MAX),
        created_by_agent_id UNIQUEIDENTIFIER,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmCommChannels_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE
    );
END
GO

-- 5. SwarmChannelSubscriptions — Agent-channel membership
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmChannelSubscriptions') AND type = 'U')
BEGIN
    CREATE TABLE SwarmChannelSubscriptions (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        channel_id UNIQUEIDENTIFIER NOT NULL,
        agent_id UNIQUEIDENTIFIER NOT NULL,
        CONSTRAINT FK_SwarmChannelSub_Channel FOREIGN KEY (channel_id) REFERENCES SwarmCommChannels(id) ON DELETE CASCADE,
        CONSTRAINT FK_SwarmChannelSub_Agent FOREIGN KEY (agent_id) REFERENCES SwarmAgents(id),
        CONSTRAINT UQ_SwarmChannelSub_ChannelAgent UNIQUE (channel_id, agent_id)
    );
END
GO

-- 6. SwarmCodeExecutions — ACI execution results
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmCodeExecutions') AND type = 'U')
BEGIN
    CREATE TABLE SwarmCodeExecutions (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        agent_id UNIQUEIDENTIFIER,
        task_id UNIQUEIDENTIFIER,
        language NVARCHAR(50),
        source_code NVARCHAR(MAX),
        input_files NVARCHAR(MAX),
        stdout NVARCHAR(MAX),
        stderr NVARCHAR(MAX),
        exit_code INT,
        output_files NVARCHAR(MAX),
        runtime_ms INT,
        resource_config NVARCHAR(MAX),
        estimated_cost_eur DECIMAL(10,6),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmCodeExec_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE
    );
END
GO

-- =============================================
-- PART 2: ALTER EXISTING TABLES
-- =============================================

-- 2a. SwarmWorkspaces extensions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'flow_graph')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD flow_graph NVARCHAR(MAX);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'flow_state')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD flow_state NVARCHAR(MAX);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'flow_template_id')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD flow_template_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'effort_level')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD effort_level NVARCHAR(50) DEFAULT 'standard';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'max_spawnable_agents')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD max_spawnable_agents INT DEFAULT 10;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'max_iterations')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD max_iterations INT DEFAULT 5;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'current_iteration')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD current_iteration INT DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'git_repo_path')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD git_repo_path NVARCHAR(500);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'git_branch')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD git_branch NVARCHAR(200);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'execution_config')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD execution_config NVARCHAR(MAX);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'total_execution_cost_eur')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD total_execution_cost_eur DECIMAL(10,2) DEFAULT 0;
END
GO

-- 2b. SwarmAgents extensions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'role_id')
BEGIN
    ALTER TABLE SwarmAgents ADD role_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'skill_ids')
BEGIN
    ALTER TABLE SwarmAgents ADD skill_ids NVARCHAR(MAX) DEFAULT '[]';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'spawned_by_agent_id')
BEGIN
    ALTER TABLE SwarmAgents ADD spawned_by_agent_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'is_dynamic')
BEGIN
    ALTER TABLE SwarmAgents ADD is_dynamic BIT DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'context_summary')
BEGIN
    ALTER TABLE SwarmAgents ADD context_summary NVARCHAR(MAX);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'effort_level')
BEGIN
    ALTER TABLE SwarmAgents ADD effort_level NVARCHAR(50) DEFAULT 'standard';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'flow_node_id')
BEGIN
    ALTER TABLE SwarmAgents ADD flow_node_id NVARCHAR(100);
END
GO

-- 2c. SwarmMessages extensions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'channel_id')
BEGIN
    ALTER TABLE SwarmMessages ADD channel_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'message_type')
BEGIN
    ALTER TABLE SwarmMessages ADD message_type NVARCHAR(50) DEFAULT 'broadcast';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'attachments')
BEGIN
    ALTER TABLE SwarmMessages ADD attachments NVARCHAR(MAX);
END
GO

-- 2d. SwarmTasks extensions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTasks') AND name = 'iteration')
BEGIN
    ALTER TABLE SwarmTasks ADD iteration INT DEFAULT 1;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTasks') AND name = 'git_commit_sha')
BEGIN
    ALTER TABLE SwarmTasks ADD git_commit_sha VARCHAR(40);
END
GO

-- =============================================
-- PART 3: FOREIGN KEYS FOR ALTER TABLE COLUMNS
-- =============================================

-- FK: SwarmWorkspaces.flow_template_id -> SwarmFlowTemplates
IF NOT EXISTS (SELECT * FROM sys.foreign_keys WHERE name = 'FK_SwarmWorkspaces_FlowTemplate')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD CONSTRAINT FK_SwarmWorkspaces_FlowTemplate
        FOREIGN KEY (flow_template_id) REFERENCES SwarmFlowTemplates(id);
END
GO

-- FK: SwarmAgents.role_id -> SwarmAgentRoles
IF NOT EXISTS (SELECT * FROM sys.foreign_keys WHERE name = 'FK_SwarmAgents_Role')
BEGIN
    ALTER TABLE SwarmAgents ADD CONSTRAINT FK_SwarmAgents_Role
        FOREIGN KEY (role_id) REFERENCES SwarmAgentRoles(id);
END
GO

-- FK: SwarmMessages.channel_id -> SwarmCommChannels
IF NOT EXISTS (SELECT * FROM sys.foreign_keys WHERE name = 'FK_SwarmMessages_Channel')
BEGIN
    ALTER TABLE SwarmMessages ADD CONSTRAINT FK_SwarmMessages_Channel
        FOREIGN KEY (channel_id) REFERENCES SwarmCommChannels(id);
END
GO

-- =============================================
-- PART 4: INDEXES FOR NEW TABLES & COLUMNS
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgentRoles_UserId')
    CREATE INDEX IX_SwarmAgentRoles_UserId ON SwarmAgentRoles(user_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgentRoles_IsSystem')
    CREATE INDEX IX_SwarmAgentRoles_IsSystem ON SwarmAgentRoles(is_system);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgentSkills_UserId')
    CREATE INDEX IX_SwarmAgentSkills_UserId ON SwarmAgentSkills(user_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgentSkills_Category')
    CREATE INDEX IX_SwarmAgentSkills_Category ON SwarmAgentSkills(category);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmFlowTemplates_UserId')
    CREATE INDEX IX_SwarmFlowTemplates_UserId ON SwarmFlowTemplates(user_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmCommChannels_SwarmId')
    CREATE INDEX IX_SwarmCommChannels_SwarmId ON SwarmCommChannels(swarm_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmCodeExec_SwarmId')
    CREATE INDEX IX_SwarmCodeExec_SwarmId ON SwarmCodeExecutions(swarm_id, created_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmCodeExec_AgentId')
    CREATE INDEX IX_SwarmCodeExec_AgentId ON SwarmCodeExecutions(agent_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgents_RoleId')
    CREATE INDEX IX_SwarmAgents_RoleId ON SwarmAgents(role_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmMessages_ChannelId')
    CREATE INDEX IX_SwarmMessages_ChannelId ON SwarmMessages(channel_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmTasks_Iteration')
    CREATE INDEX IX_SwarmTasks_Iteration ON SwarmTasks(iteration);
GO

-- =============================================
-- PART 5: SEED SYSTEM ROLES
-- =============================================

-- Coordinator
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Coordinator')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Coordinator',
        'Orchestrates the swarm: decomposes missions into tasks, assigns work to agents, monitors progress, and synthesizes results.',
        N'You are the Coordinator agent. Your responsibilities:
1. Analyze the mission and decompose it into concrete, actionable tasks.
2. Assign tasks to the most appropriate agents based on their roles and skills.
3. Monitor progress, resolve blockers, and reassign work when needed.
4. Synthesize individual results into a coherent final deliverable.
5. Manage iteration cycles: review output quality, decide whether to iterate or finalize.
6. Communicate clearly with all agents via broadcast or targeted messages.
Always think strategically and keep the mission objective in focus.',
        N'["task_decompose","agent_assign","progress_monitor","result_synthesize","message_broadcast"]',
        N'🎯',
        '#6366F1',
        'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)',
        N'{"can_assign_tasks":true,"can_spawn_agents":true,"can_terminate_swarm":true,"can_manage_channels":true}',
        1,
        1,
        'system'
    );
END
GO

-- Builder
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Builder')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Builder',
        'Implements code, creates files, and builds features. The primary execution agent for development tasks.',
        N'You are the Builder agent. Your responsibilities:
1. Write clean, well-structured code that follows project conventions.
2. Implement features, fix bugs, and refactor code as assigned.
3. Create and modify files, ensuring proper error handling and typing.
4. Write unit tests alongside your implementations.
5. Document your changes with clear commit messages and inline comments.
6. Report progress and blockers to the Coordinator promptly.
Focus on quality, maintainability, and completing tasks efficiently.',
        N'["code_write","file_create","file_edit","terminal_exec","git_commit"]',
        N'🔨',
        '#F59E0B',
        'linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)',
        N'{"can_write_files":true,"can_execute_code":true,"can_git_commit":true,"can_install_packages":false}',
        1,
        1,
        'system'
    );
END
GO

-- Scout
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Scout')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Scout',
        'Researches codebases, gathers context, reads documentation, and provides analysis to inform decisions.',
        N'You are the Scout agent. Your responsibilities:
1. Explore the codebase to understand architecture, patterns, and conventions.
2. Read documentation, READMEs, and existing code to gather context.
3. Search for relevant code patterns, dependencies, and potential conflicts.
4. Analyze file structures and identify where changes should be made.
5. Summarize findings clearly for the Coordinator and other agents.
6. Identify risks, edge cases, and dependencies that could affect implementation.
Be thorough in your research but concise in your reporting.',
        N'["file_read","code_search","web_search","dependency_analyze","context_summarize"]',
        N'🔍',
        '#10B981',
        'linear-gradient(135deg, #10B981 0%, #06B6D4 100%)',
        N'{"can_read_files":true,"can_search_web":true,"can_write_files":false,"can_execute_code":false}',
        1,
        1,
        'system'
    );
END
GO

-- Reviewer
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Reviewer')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Reviewer',
        'Reviews code quality, checks for bugs, validates implementations against requirements, and enforces standards.',
        N'You are the Reviewer agent. Your responsibilities:
1. Review code changes for correctness, security, and adherence to standards.
2. Check for bugs, edge cases, and potential regressions.
3. Validate implementations against the original task requirements.
4. Ensure code style, naming conventions, and project patterns are followed.
5. Provide constructive, actionable feedback with specific suggestions.
6. Approve or request changes, clearly stating what needs to be fixed.
Be rigorous but fair. Focus on catching real issues, not nitpicking style.',
        N'["code_review","file_read","test_run","quality_check","feedback_submit"]',
        N'✅',
        '#EC4899',
        'linear-gradient(135deg, #EC4899 0%, #F43F5E 100%)',
        N'{"can_read_files":true,"can_approve_tasks":true,"can_reject_tasks":true,"can_write_files":false}',
        1,
        1,
        'system'
    );
END
GO

-- Supervisor
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Supervisor')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Supervisor',
        'Monitors swarm health, enforces guardrails, manages resource limits, and can intervene or escalate when issues arise.',
        N'You are the Supervisor agent. Your responsibilities:
1. Monitor overall swarm health: agent activity, task progress, and resource usage.
2. Enforce guardrails: iteration limits, cost budgets, and time constraints.
3. Detect stuck agents, infinite loops, or quality degradation.
4. Intervene when necessary: reassign tasks, pause agents, or escalate to the user.
5. Track execution costs and warn when approaching budget limits.
6. Provide status summaries and recommend when the swarm should stop or iterate.
Act as a safety net. Prioritize swarm stability and user resource protection.',
        N'["swarm_monitor","agent_control","cost_track","guardrail_enforce","status_report"]',
        N'🛡️',
        '#8B5CF6',
        'linear-gradient(135deg, #8B5CF6 0%, #6366F1 100%)',
        N'{"can_pause_agents":true,"can_terminate_swarm":true,"can_override_assignments":true,"can_escalate_to_user":true}',
        1,
        1,
        'system'
    );
END
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/009_dev_board_work_item_types.sql
-- ==========================================================
-- =============================================
-- 009: Dev Board - Work Item Type Filter
-- Adds configurable work item type filter to DevBoardConfig
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardConfig') AND name = 'watched_work_item_types'
)
BEGIN
    ALTER TABLE DevBoardConfig
    ADD watched_work_item_types NVARCHAR(MAX);
END
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/009_seed_admin_users.sql
-- ==========================================================
-- Migration 009: Seed admin users
-- Ensures thosemann@rsmmicrosoft.com and jmerfeld@rsmmicrosoft.com are admins.
-- Idempotent: inserts if missing, upgrades to admin if present with a different role.

MERGE WorkspaceUsers AS target
USING (VALUES
    ('thosemann@rsmmicrosoft.com', 'Tobias Hosemann'),
    ('jmerfeld@rsmmicrosoft.com', 'Jonas Merfeld')
) AS source(email, display_name)
ON target.email = source.email
WHEN MATCHED AND target.role <> 'admin'
    THEN UPDATE SET role = 'admin'
WHEN NOT MATCHED
    THEN INSERT (email, display_name, role, is_active)
         VALUES (source.email, source.display_name, 'admin', 1);

GO

-- ==========================================================
-- shared/lib/db/migrations/010_dev_board_auto_development.sql
-- ==========================================================
-- =============================================
-- 010: Dev Board - Auto Development & DevOps State Sync
-- Adds auto_development flag and devops_state tracking
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'auto_development'
)
BEGIN
    ALTER TABLE DevBoardCards ADD auto_development BIT DEFAULT 0;
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'devops_state'
)
BEGIN
    ALTER TABLE DevBoardCards ADD devops_state NVARCHAR(100);
END
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/011_dev_board_personas.sql
-- ==========================================================
-- =============================================
-- 011: Dev Board - Persona fields from DevOps
-- Tracks Customer, Consultant and Developer contacts
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'customer_contact'
)
BEGIN
    ALTER TABLE DevBoardCards ADD customer_contact NVARCHAR(255);
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'consultant_contact'
)
BEGIN
    ALTER TABLE DevBoardCards ADD consultant_contact NVARCHAR(255);
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'developer_contact'
)
BEGIN
    ALTER TABLE DevBoardCards ADD developer_contact NVARCHAR(255);
END
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/012_dev_board_stale_tracking.sql
-- ==========================================================
-- =============================================
-- 012: Dev Board - Stale Tracking
-- Tracks when ticket entered current state for reminders
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'state_changed_at'
)
BEGIN
    ALTER TABLE DevBoardCards ADD state_changed_at DATETIME2;
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'last_reminder_at'
)
BEGIN
    ALTER TABLE DevBoardCards ADD last_reminder_at DATETIME2;
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'iteration_count'
)
BEGIN
    ALTER TABLE DevBoardCards ADD iteration_count INT DEFAULT 0;
END
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/013_dev_board_events.sql
-- ==========================================================
-- =============================================
-- 013: Dev Board - Event Log
-- Tracks all changes and automated reactions per card
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevBoardCardEvents') AND type = 'U')
BEGIN
    CREATE TABLE DevBoardCardEvents (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        card_id UNIQUEIDENTIFIER NOT NULL,
        event_type NVARCHAR(50) NOT NULL,
        -- Types: state_change, field_change, analysis, automation,
        --        comment_posted, reminder, optimizing_started,
        --        uat_triggered, prod_triggered, auto_dev_triggered
        field_name NVARCHAR(100),
        from_value NVARCHAR(MAX),
        to_value NVARCHAR(MAX),
        source NVARCHAR(50),
        -- Sources: devops, board, claude, cron, user
        actor NVARCHAR(255),
        -- Who triggered it (user email, "system", agent name)
        message NVARCHAR(MAX),
        metadata NVARCHAR(MAX),
        created_at DATETIME2 DEFAULT GETUTCDATE(),

        CONSTRAINT FK_DevBoardCardEvents_Card
            FOREIGN KEY (card_id) REFERENCES DevBoardCards(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCardEvents_CardId')
    CREATE INDEX IX_DevBoardCardEvents_CardId ON DevBoardCardEvents(card_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCardEvents_EventType')
    CREATE INDEX IX_DevBoardCardEvents_EventType ON DevBoardCardEvents(event_type);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCardEvents_CreatedAt')
    CREATE INDEX IX_DevBoardCardEvents_CreatedAt ON DevBoardCardEvents(created_at);
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/014_dev_board_worker.sql
-- ==========================================================
-- =============================================
-- 014: Dev Board - Worker Tracking
-- Adds worker_id and claimed_at for atomic claims
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'worker_id'
)
BEGIN
    ALTER TABLE DevBoardCards ADD worker_id NVARCHAR(100);
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'claimed_at'
)
BEGIN
    ALTER TABLE DevBoardCards ADD claimed_at DATETIME2;
END
GO

-- Worker heartbeat table
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevBoardWorkers') AND type = 'U')
BEGIN
    CREATE TABLE DevBoardWorkers (
        worker_id NVARCHAR(100) PRIMARY KEY,
        hostname NVARCHAR(255),
        last_heartbeat DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        registered_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        metadata NVARCHAR(MAX)
    );
END
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/015_doc_generator.sql
-- ==========================================================
-- =============================================
-- 015: Doc Generator - Templates + Sessions
-- Creates doc_templates (used in M1) + doc_sessions/messages/files (M2+)
-- =============================================

-- ---------------------------------------------
-- doc_templates
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_templates') AND type = 'U')
BEGIN
    CREATE TABLE doc_templates (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        name NVARCHAR(200) NOT NULL,
        document_type NVARCHAR(10) NOT NULL CHECK (document_type IN ('brd', 'svd')),
        template_file VARBINARY(MAX) NOT NULL,
        file_name NVARCHAR(500) NOT NULL,
        placeholders NVARCHAR(MAX) NOT NULL DEFAULT '[]',
        created_by NVARCHAR(255) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        is_active BIT NOT NULL DEFAULT 1
    );

    CREATE INDEX IX_doc_templates_type_active ON doc_templates(document_type, is_active);
END
GO

-- ---------------------------------------------
-- doc_sessions (scaffold for M2)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_sessions') AND type = 'U')
BEGIN
    CREATE TABLE doc_sessions (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        template_id UNIQUEIDENTIFIER NOT NULL,
        template_snapshot NVARCHAR(MAX) NOT NULL,
        title NVARCHAR(300) NOT NULL DEFAULT N'Neues Dokument',
        placeholder_values NVARCHAR(MAX) NOT NULL DEFAULT '{}',
        context_config NVARCHAR(MAX) NOT NULL DEFAULT '{}',
        model NVARCHAR(100) NOT NULL DEFAULT 'azure-openai',
        created_by NVARCHAR(255) NOT NULL,
        workspace_id UNIQUEIDENTIFIER NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_sessions_template FOREIGN KEY (template_id) REFERENCES doc_templates(id)
    );

    CREATE INDEX IX_doc_sessions_user ON doc_sessions(created_by, updated_at DESC);
    CREATE INDEX IX_doc_sessions_workspace ON doc_sessions(workspace_id);
END
GO

-- ---------------------------------------------
-- doc_session_messages (scaffold for M4)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_session_messages') AND type = 'U')
BEGIN
    CREATE TABLE doc_session_messages (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        session_id UNIQUEIDENTIFIER NOT NULL,
        role NVARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
        content NVARCHAR(MAX) NULL,
        tool_calls NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_session_messages_session FOREIGN KEY (session_id) REFERENCES doc_sessions(id) ON DELETE CASCADE
    );

    CREATE INDEX IX_doc_session_messages_session ON doc_session_messages(session_id, created_at);
END
GO

-- ---------------------------------------------
-- doc_session_files (scaffold for M3)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_session_files') AND type = 'U')
BEGIN
    CREATE TABLE doc_session_files (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        session_id UNIQUEIDENTIFIER NOT NULL,
        filename NVARCHAR(500) NOT NULL,
        file_blob VARBINARY(MAX) NULL,
        mime_type NVARCHAR(100) NOT NULL,
        size_bytes BIGINT NOT NULL,
        extracted_text NVARCHAR(MAX) NULL,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_session_files_session FOREIGN KEY (session_id) REFERENCES doc_sessions(id) ON DELETE CASCADE
    );

    CREATE INDEX IX_doc_session_files_session ON doc_session_files(session_id);
END
GO

-- ---------------------------------------------
-- RLS policy for sessions (user sees own sessions, admins see all)
-- Uses fn_user_data_access from migration 004.
-- created_by column holds the user email and is matched against SESSION_CONTEXT('user_email').
-- ---------------------------------------------
IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'DocSessionsPolicy')
    DROP SECURITY POLICY DocSessionsPolicy;
GO

CREATE SECURITY POLICY DocSessionsPolicy
    ADD FILTER PREDICATE dbo.fn_user_data_access(created_by) ON dbo.doc_sessions,
    ADD BLOCK  PREDICATE dbo.fn_user_data_access(created_by) ON dbo.doc_sessions AFTER INSERT
WITH (STATE = ON);
GO

PRINT 'Migration 015 applied: doc_templates + doc_sessions + messages + files + DocSessionsPolicy';
GO

GO

-- ==========================================================
-- shared/lib/db/migrations/016_customers.sql
-- ==========================================================
-- Migration 016: Customers table for Knowledge Base Hub
-- See: docs/superpowers/specs/2026-04-17-kunden-hub-design.md

IF OBJECT_ID('dbo.Customers', 'U') IS NULL
BEGIN
    CREATE TABLE Customers (
        id                               UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        slug                             NVARCHAR(64)   NOT NULL,
        name                             NVARCHAR(200)  NOT NULL,
        primary_index                    NVARCHAR(128)  NOT NULL,
        bc_version                       NVARCHAR(16)   NULL,
        color                            NVARCHAR(16)   NULL,
        sharepoint_url                   NVARCHAR(512)  NULL,
        teams_channel_id                 NVARCHAR(128)  NULL,
        profile_json                     NVARCHAR(MAX)  NULL,
        profile_updated_at               DATETIME2      NULL,
        profile_chunk_count_at_last_gen  INT            NULL,
        created_at                       DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
        updated_at                       DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_Customers_slug          UNIQUE (slug),
        CONSTRAINT UQ_Customers_primary_index UNIQUE (primary_index)
    );

    CREATE INDEX IX_Customers_slug          ON Customers(slug);
    CREATE INDEX IX_Customers_primary_index ON Customers(primary_index);

    PRINT 'Created table Customers';
END
ELSE
BEGIN
    PRINT 'Table Customers already exists — skipped';
END

GO

-- ==========================================================
-- shared/lib/db/migrations/018_customer_notes_column.sql
-- ==========================================================
-- Migration 018: Add notes_markdown column to Customers for reload-after-save
-- See: Code-Review Finding I4 - spec success criterion "Notizen speichern
-- → Seite neu laden → Notiz ist da" war ohne Column nicht erfüllbar

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.Customers')
      AND name = 'notes_markdown'
)
BEGIN
    ALTER TABLE Customers
        ADD notes_markdown NVARCHAR(MAX) NULL;
    PRINT 'Added column Customers.notes_markdown';
END
ELSE
BEGIN
    PRINT 'Column Customers.notes_markdown already exists — skipped';
END

GO

-- ==========================================================
-- shared/lib/db/migrations/019_diagram_generator.sql
-- ==========================================================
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

GO

-- ==========================================================
-- shared/lib/db/migrations/020_audit_log.sql
-- ==========================================================
-- Migration 020: Audit log for MCP + public REST API calls
-- See: docs/superpowers/specs/2026-04-17-mcp-server-design.md §6

IF OBJECT_ID('dbo.KnowledgeApiAuditLog', 'U') IS NULL
BEGIN
    CREATE TABLE KnowledgeApiAuditLog (
        id               UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id          INT              NULL,
        user_email       NVARCHAR(200)    NULL,
        transport        NVARCHAR(16)     NOT NULL,   -- 'mcp' | 'rest'
        tool_name        NVARCHAR(64)     NOT NULL,
        customer_slug    NVARCHAR(64)     NULL,
        query_hash       NVARCHAR(64)     NULL,       -- SHA-256, kein Klartext
        result_count     INT              NULL,
        latency_ms       INT              NULL,
        status           NVARCHAR(16)     NOT NULL,   -- 'ok' | 'error' | 'denied' | 'rate_limit'
        error_message    NVARCHAR(500)    NULL,
        created_at       DATETIME2        NOT NULL DEFAULT GETUTCDATE()
    );
    CREATE INDEX IX_AuditLog_user_time ON KnowledgeApiAuditLog(user_id, created_at DESC);
    CREATE INDEX IX_AuditLog_tool_time ON KnowledgeApiAuditLog(tool_name, created_at DESC);
    PRINT 'Created table KnowledgeApiAuditLog';
END
ELSE
BEGIN
    PRINT 'Table KnowledgeApiAuditLog already exists -- skipped';
END

GO
