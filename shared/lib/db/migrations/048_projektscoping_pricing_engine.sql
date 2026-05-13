-- Migration 048: Projektscoping Pricing Engine (Phase 2)
-- Adds day_rate / admin_fee_pct / 3 complexity columns to ScopingProjects.
-- Creates ScopingProjectSections for per-project, per-section adjustment.
-- Backfills ScopeCatalogSections.default_multiplier with Excel-derived values.
-- See: docs/superpowers/specs/2026-05-13-projektscoping-phase2-pricing-engine-design.md
-- Prerequisite: Migration 047 (catalog consolidation) must have run.

-- =============================================
-- Schritt 1: ScopingProjects-Spalten anlegen
-- =============================================
IF COL_LENGTH('dbo.ScopingProjects', 'day_rate') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD day_rate DECIMAL(10,2) NULL;
    PRINT 'Added day_rate';
END
GO

IF COL_LENGTH('dbo.ScopingProjects', 'admin_fee_pct') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD admin_fee_pct DECIMAL(5,4) NOT NULL
        CONSTRAINT DF_ScopingProjects_admin_fee_pct DEFAULT 0.05 WITH VALUES;
    PRINT 'Added admin_fee_pct';
END
GO

IF COL_LENGTH('dbo.ScopingProjects', 'complexity_companies') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD complexity_companies DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_companies DEFAULT 1.000 WITH VALUES;
    PRINT 'Added complexity_companies';
END
GO

IF COL_LENGTH('dbo.ScopingProjects', 'complexity_industry') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD complexity_industry DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_industry DEFAULT 1.000 WITH VALUES;
    PRINT 'Added complexity_industry';
END
GO

IF COL_LENGTH('dbo.ScopingProjects', 'complexity_entity_type') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD complexity_entity_type DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_entity_type DEFAULT 1.000 WITH VALUES;
    PRINT 'Added complexity_entity_type';
END
GO

-- =============================================
-- Schritt 2: ScopingProjectSections-Tabelle
-- =============================================
IF OBJECT_ID('dbo.ScopingProjectSections', 'U') IS NULL
BEGIN
    CREATE TABLE ScopingProjectSections (
        id INT IDENTITY(1,1) PRIMARY KEY,
        scoping_project_id INT NOT NULL,
        catalog_section_id INT NOT NULL,
        adjustment DECIMAL(6,2) NOT NULL DEFAULT 0,
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopingProjectSections UNIQUE (scoping_project_id, catalog_section_id),
        CONSTRAINT FK_ScopingProjectSections_Project FOREIGN KEY (scoping_project_id)
            REFERENCES ScopingProjects(id) ON DELETE CASCADE,
        CONSTRAINT FK_ScopingProjectSections_Section FOREIGN KEY (catalog_section_id)
            REFERENCES ScopeCatalogSections(id)
    );
    CREATE INDEX IX_ScopingProjectSections_project
        ON ScopingProjectSections(scoping_project_id);
    PRINT 'Created ScopingProjectSections';
END
ELSE
    PRINT 'ScopingProjectSections already exists -- skipped';
GO

-- =============================================
-- Schritt 3: Section-Standard-Backfill aus Excel
-- =============================================
UPDATE s SET s.default_multiplier = src.std
  FROM ScopeCatalogSections s
  INNER JOIN (VALUES
      ('general-ledger',                         1.5),
      ('inventory',                              4.0),
      ('warehouse-management',                   4.0),
      ('production',                             6.0),
      ('service',                                4.0),
      ('jobs',                                   5.0),
      ('human-resources',                        2.0),
      ('electronic-data-interchange-edi',        7.0),
      ('binary-stream-sbs',                     10.0),
      ('project-pro',                           10.0),
      ('power-bi-training',                      2.0),
      ('binary-stream-multi-entity-management',  2.0)
  ) AS src(code, std) ON src.code = s.code;
PRINT 'Backfilled section default_multiplier from Excel';
GO
