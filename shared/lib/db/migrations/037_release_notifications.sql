-- =============================================
-- 037: Release Notifications
-- ProdReleases tracks which commit is currently live in prod, so the next
-- deploy knows which PRs are new. Filtered unique index on Notifications
-- prevents duplicate per-user release rows on workflow reruns.
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('ProdReleases') AND type = 'U')
BEGIN
    CREATE TABLE ProdReleases (
        deployed_sha NVARCHAR(40) NOT NULL PRIMARY KEY,
        deployed_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_ProdReleases_deployed_at' AND object_id = OBJECT_ID('ProdReleases'))
    CREATE INDEX IX_ProdReleases_deployed_at ON ProdReleases(deployed_at DESC);
GO

-- Filtered unique index for release notifications: 1 row per (user, PR).
-- Filtered to source='release' so existing feedback notifications stay unaffected.
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'UQ_Notifications_release_user_pr' AND object_id = OBJECT_ID('Notifications'))
    CREATE UNIQUE INDEX UQ_Notifications_release_user_pr
        ON Notifications(user_id, source_id)
        WHERE source = 'release' AND source_id IS NOT NULL;
GO
