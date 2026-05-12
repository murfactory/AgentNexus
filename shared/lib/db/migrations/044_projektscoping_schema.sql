-- Migration 044: Projektscoping schema (Phase 1)
-- See: docs/superpowers/specs/2026-05-12-projektscoping-design.md §4

-- =============================================
-- Catalog tables
-- =============================================

IF OBJECT_ID('dbo.ScopeCatalogGroups', 'U') IS NULL
BEGIN
    CREATE TABLE ScopeCatalogGroups (
        id INT IDENTITY(1,1) PRIMARY KEY,
        region NVARCHAR(8) NOT NULL,
        code NVARCHAR(64) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopeCatalogGroups_region_code UNIQUE (region, code)
    );
    CREATE INDEX IX_ScopeCatalogGroups_region_active
        ON ScopeCatalogGroups(region, is_active);
    PRINT 'Created table ScopeCatalogGroups';
END
ELSE
    PRINT 'Table ScopeCatalogGroups already exists -- skipped';

IF OBJECT_ID('dbo.ScopeCatalogSections', 'U') IS NULL
BEGIN
    CREATE TABLE ScopeCatalogSections (
        id INT IDENTITY(1,1) PRIMARY KEY,
        group_id INT NOT NULL,
        code NVARCHAR(64) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        default_multiplier DECIMAL(6,3) NOT NULL DEFAULT 0,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ScopeCatalogSections_Group FOREIGN KEY (group_id)
            REFERENCES ScopeCatalogGroups(id),
        CONSTRAINT UQ_ScopeCatalogSections_group_code UNIQUE (group_id, code)
    );
    CREATE INDEX IX_ScopeCatalogSections_group_active
        ON ScopeCatalogSections(group_id, is_active);
    PRINT 'Created table ScopeCatalogSections';
END
ELSE
    PRINT 'Table ScopeCatalogSections already exists -- skipped';

IF OBJECT_ID('dbo.ScopeCatalogItems', 'U') IS NULL
BEGIN
    CREATE TABLE ScopeCatalogItems (
        id INT IDENTITY(1,1) PRIMARY KEY,
        section_id INT NOT NULL,
        code NVARCHAR(64) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        description NVARCHAR(MAX) NULL,
        multiplier DECIMAL(6,3) NOT NULL DEFAULT 0,
        default_in_scope BIT NOT NULL DEFAULT 0,
        is_active BIT NOT NULL DEFAULT 1,
        sort_order INT NOT NULL DEFAULT 0,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ScopeCatalogItems_Section FOREIGN KEY (section_id)
            REFERENCES ScopeCatalogSections(id),
        CONSTRAINT UQ_ScopeCatalogItems_section_code UNIQUE (section_id, code)
    );
    CREATE INDEX IX_ScopeCatalogItems_section_active
        ON ScopeCatalogItems(section_id, is_active);
    PRINT 'Created table ScopeCatalogItems';
END
ELSE
    PRINT 'Table ScopeCatalogItems already exists -- skipped';

-- =============================================
-- Sidecar to Projects (UUID) + per-project items
-- See: docs/superpowers/specs/2026-05-12-projektscoping-design.md §4.2
-- Note: Projects table (UUID PK) is created in migration 028 and unified in 029.
-- =============================================

IF OBJECT_ID('dbo.ScopingProjects', 'U') IS NULL
BEGIN
    CREATE TABLE ScopingProjects (
        id INT IDENTITY(1,1) PRIMARY KEY,
        project_id UNIQUEIDENTIFIER NOT NULL,
        region NVARCHAR(8) NOT NULL,
        status NVARCHAR(32) NOT NULL DEFAULT 'draft',
        created_by NVARCHAR(255) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopingProjects_project UNIQUE (project_id),
        CONSTRAINT FK_ScopingProjects_Project FOREIGN KEY (project_id)
            REFERENCES Projects(id) ON DELETE CASCADE
    );
    CREATE INDEX IX_ScopingProjects_status ON ScopingProjects(status);
    PRINT 'Created table ScopingProjects';
END
ELSE
    PRINT 'Table ScopingProjects already exists -- skipped';

IF OBJECT_ID('dbo.ScopingProjectItems', 'U') IS NULL
BEGIN
    CREATE TABLE ScopingProjectItems (
        id INT IDENTITY(1,1) PRIMARY KEY,
        scoping_project_id INT NOT NULL,
        catalog_item_id INT NOT NULL,
        in_scope BIT NOT NULL DEFAULT 0,
        integration BIT NOT NULL DEFAULT 0,
        standard_workflow BIT NOT NULL DEFAULT 0,
        comments NVARCHAR(MAX) NULL,
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopingProjectItems UNIQUE (scoping_project_id, catalog_item_id),
        CONSTRAINT FK_ScopingProjectItems_Project FOREIGN KEY (scoping_project_id)
            REFERENCES ScopingProjects(id) ON DELETE CASCADE,
        CONSTRAINT FK_ScopingProjectItems_CatalogItem FOREIGN KEY (catalog_item_id)
            REFERENCES ScopeCatalogItems(id)
    );
    CREATE INDEX IX_ScopingProjectItems_project ON ScopingProjectItems(scoping_project_id);
    PRINT 'Created table ScopingProjectItems';
END
ELSE
    PRINT 'Table ScopingProjectItems already exists -- skipped';
