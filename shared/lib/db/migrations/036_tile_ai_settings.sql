-- Migration 036: TileAiSettings table
-- Per-tile AI configuration (model, prompt, temperature, knowledge index).
-- One row per tile (max 11). NULL columns mean "fall back to code default".
-- See: docs/superpowers/specs/2026-04-28-tile-ai-settings-design.md

IF OBJECT_ID('dbo.TileAiSettings', 'U') IS NULL
BEGIN
    CREATE TABLE TileAiSettings (
        tile_key        NVARCHAR(64)   NOT NULL PRIMARY KEY,
        model           NVARCHAR(64)   NULL,
        system_prompt   NVARCHAR(MAX)  NULL,
        temperature     FLOAT          NULL,
        knowledge_index NVARCHAR(120)  NULL,
        config_json     NVARCHAR(MAX)  NULL,
        enabled         BIT            NOT NULL DEFAULT 1,
        updated_by      NVARCHAR(255)  NOT NULL,
        updated_at      DATETIME2      NOT NULL DEFAULT GETUTCDATE()
    );

    PRINT 'Created table TileAiSettings';
END
ELSE
BEGIN
    PRINT 'Table TileAiSettings already exists - skipped';
END
