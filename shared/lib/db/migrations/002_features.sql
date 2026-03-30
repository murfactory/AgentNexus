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
