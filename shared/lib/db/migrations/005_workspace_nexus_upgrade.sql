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
