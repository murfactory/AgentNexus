-- Migration 037: AzureCostSnapshots
-- Cached snapshots of Azure Cost Management queries for the cost overview tile.
-- Each row is one query result (JSON blob), keyed by query type so multiple
-- breakdowns can coexist (by-service, by-rg, monthly-trend, ...).
-- Lazy-refreshed on read (TTL ~1h) or manually via the refresh button.

IF OBJECT_ID('dbo.AzureCostSnapshots', 'U') IS NULL
BEGIN
    CREATE TABLE AzureCostSnapshots (
        snapshot_key    NVARCHAR(64)   NOT NULL PRIMARY KEY,  -- e.g. 'mtd-by-service', 'mtd-by-rg', 'monthly-12'
        subscription_id NVARCHAR(64)   NOT NULL,
        currency        NVARCHAR(8)    NULL,
        payload_json    NVARCHAR(MAX)  NOT NULL,              -- normalized result rows
        fetched_at      DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
        fetched_by      NVARCHAR(255)  NULL                    -- email of user who triggered refresh, NULL for cron
    );

    PRINT 'Created table AzureCostSnapshots';
END
ELSE
BEGIN
    PRINT 'Table AzureCostSnapshots already exists - skipped';
END
