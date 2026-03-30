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
