-- Migration 047: Projektscoping Catalog Consolidation (Phase 1.5)
-- Drops region column from Groups, adds applicable_regions to Items,
-- deduplicates DE-stämmige rows against US-twins bottom-up
-- (Items → Sections → Groups) to avoid UQ violations.
-- See: docs/superpowers/specs/2026-05-13-projektscoping-phase1.5-catalog-consolidation-design.md

-- =============================================
-- Schritt 0: Spalte anlegen + DE-Items markieren
-- =============================================
IF COL_LENGTH('dbo.ScopeCatalogItems', 'applicable_regions') IS NULL
BEGIN
    ALTER TABLE ScopeCatalogItems
      ADD applicable_regions NVARCHAR(16) NOT NULL
      CONSTRAINT DF_ScopeCatalogItems_applicable_regions_bootstrap DEFAULT 'US' WITH VALUES;
    PRINT 'Added applicable_regions column';
END
ELSE
    PRINT 'applicable_regions already exists -- skipped';
GO

IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
BEGIN
    UPDATE i SET i.applicable_regions = 'DE'
      FROM ScopeCatalogItems i
      INNER JOIN ScopeCatalogSections s ON s.id = i.section_id
      INNER JOIN ScopeCatalogGroups   g ON g.id = s.group_id
      WHERE g.region = 'DE';
    PRINT 'Marked DE-only items';
END
GO

-- =============================================
-- Schritt 1: Item-Twins mergen
-- =============================================
IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
BEGIN
    DECLARE @item_twins TABLE (de_id INT, us_id INT);
    INSERT INTO @item_twins (de_id, us_id)
        SELECT de_i.id, us_i.id
        FROM ScopeCatalogItems de_i
        INNER JOIN ScopeCatalogSections de_s ON de_s.id = de_i.section_id
        INNER JOIN ScopeCatalogGroups   de_g ON de_g.id = de_s.group_id AND de_g.region = 'DE'
        INNER JOIN ScopeCatalogGroups   us_g ON us_g.code = de_g.code AND us_g.region = 'US'
        INNER JOIN ScopeCatalogSections us_s ON us_s.group_id = us_g.id AND us_s.code = de_s.code
        INNER JOIN ScopeCatalogItems    us_i ON us_i.section_id = us_s.id AND us_i.code = de_i.code;

    UPDATE i SET i.applicable_regions = 'US,DE'
      FROM ScopeCatalogItems i INNER JOIN @item_twins t ON i.id = t.us_id;

    UPDATE pi SET pi.catalog_item_id = t.us_id
      FROM ScopingProjectItems pi INNER JOIN @item_twins t ON pi.catalog_item_id = t.de_id;

    DELETE i FROM ScopeCatalogItems i INNER JOIN @item_twins t ON i.id = t.de_id;
    PRINT 'Merged item-twins';
END
GO

-- =============================================
-- Schritt 2: Section-Twins mergen
-- =============================================
IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
BEGIN
    DECLARE @section_twins TABLE (de_id INT, us_id INT);
    INSERT INTO @section_twins (de_id, us_id)
        SELECT de_s.id, us_s.id
        FROM ScopeCatalogSections de_s
        INNER JOIN ScopeCatalogGroups   de_g ON de_g.id = de_s.group_id AND de_g.region = 'DE'
        INNER JOIN ScopeCatalogGroups   us_g ON us_g.code = de_g.code AND us_g.region = 'US'
        INNER JOIN ScopeCatalogSections us_s ON us_s.group_id = us_g.id AND us_s.code = de_s.code;

    UPDATE i SET i.section_id = t.us_id
      FROM ScopeCatalogItems i INNER JOIN @section_twins t ON i.section_id = t.de_id;

    DELETE s FROM ScopeCatalogSections s INNER JOIN @section_twins t ON s.id = t.de_id;
    PRINT 'Merged section-twins';
END
GO

-- =============================================
-- Schritt 3: Group-Twins mergen
-- =============================================
IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
BEGIN
    DECLARE @group_twins TABLE (de_id INT, us_id INT);
    INSERT INTO @group_twins (de_id, us_id)
        SELECT de_g.id, us_g.id
        FROM ScopeCatalogGroups de_g
        INNER JOIN ScopeCatalogGroups us_g ON us_g.code = de_g.code AND us_g.region = 'US'
        WHERE de_g.region = 'DE';

    UPDATE s SET s.group_id = t.us_id
      FROM ScopeCatalogSections s INNER JOIN @group_twins t ON s.group_id = t.de_id;

    DELETE g FROM ScopeCatalogGroups g INNER JOIN @group_twins t ON g.id = t.de_id;
    PRINT 'Merged group-twins';
END
GO

-- =============================================
-- Schritt 4: Schema-Cleanup
-- =============================================
IF EXISTS (SELECT 1 FROM sys.objects WHERE name = 'UQ_ScopeCatalogGroups_region_code' AND type = 'UQ')
    ALTER TABLE ScopeCatalogGroups DROP CONSTRAINT UQ_ScopeCatalogGroups_region_code;

-- Drop the region-based index that blocks the column DROP
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ScopeCatalogGroups_region_active' AND object_id = OBJECT_ID('dbo.ScopeCatalogGroups'))
    DROP INDEX IX_ScopeCatalogGroups_region_active ON ScopeCatalogGroups;

IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
    ALTER TABLE ScopeCatalogGroups DROP COLUMN region;

IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE name = 'UQ_ScopeCatalogGroups_code' AND type = 'UQ')
    ALTER TABLE ScopeCatalogGroups ADD CONSTRAINT UQ_ScopeCatalogGroups_code UNIQUE (code);

-- Re-create the active-flag index without the now-dropped region column
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ScopeCatalogGroups_active' AND object_id = OBJECT_ID('dbo.ScopeCatalogGroups'))
    CREATE INDEX IX_ScopeCatalogGroups_active ON ScopeCatalogGroups(is_active);
GO

-- =============================================
-- Schritt 5: Default-Constraint von 'US' auf 'US,DE' umstellen
-- =============================================
IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_ScopeCatalogItems_applicable_regions_bootstrap')
    ALTER TABLE ScopeCatalogItems DROP CONSTRAINT DF_ScopeCatalogItems_applicable_regions_bootstrap;

IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_ScopeCatalogItems_applicable_regions')
    ALTER TABLE ScopeCatalogItems
      ADD CONSTRAINT DF_ScopeCatalogItems_applicable_regions DEFAULT 'US,DE' FOR applicable_regions;
GO
