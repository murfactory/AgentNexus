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
