-- Migration 022: CustomerSources — tracks external data sources linked to a customer
-- Powers the Kundenhub "Integrationen" tab and the auto-sync cron job.

IF OBJECT_ID('dbo.CustomerSources', 'U') IS NULL
BEGIN
    CREATE TABLE CustomerSources (
        id                     UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        customer_slug          NVARCHAR(64)    NOT NULL,
        connector_type         NVARCHAR(32)    NOT NULL,
        source_ref             NVARCHAR(1024)  NOT NULL,
        display_name           NVARCHAR(256)   NULL,
        config_json            NVARCHAR(MAX)   NULL,
        sync_interval_minutes  INT             NOT NULL DEFAULT 60,
        enabled                BIT             NOT NULL DEFAULT 1,
        last_sync_at           DATETIME2       NULL,
        last_sync_status       NVARCHAR(16)    NULL,
        last_sync_error        NVARCHAR(MAX)   NULL,
        last_sync_stats_json   NVARCHAR(MAX)   NULL,
        content_hash           NVARCHAR(128)   NULL,
        created_at             DATETIME2       NOT NULL DEFAULT GETUTCDATE(),
        created_by             NVARCHAR(256)   NULL,
        updated_at             DATETIME2       NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_CustomerSources_Customer FOREIGN KEY (customer_slug)
            REFERENCES Customers(slug) ON DELETE CASCADE
    );

    CREATE INDEX IX_CustomerSources_customer     ON CustomerSources(customer_slug);
    CREATE INDEX IX_CustomerSources_enabled_next ON CustomerSources(enabled, last_sync_at);
    CREATE INDEX IX_CustomerSources_connector    ON CustomerSources(connector_type);

    PRINT 'Created table CustomerSources';
END
ELSE
BEGIN
    PRINT 'Table CustomerSources already exists - skipped';
END
