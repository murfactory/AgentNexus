-- =============================================
-- 014: Dev Board - Worker Tracking
-- Adds worker_id and claimed_at for atomic claims
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'worker_id'
)
BEGIN
    ALTER TABLE DevBoardCards ADD worker_id NVARCHAR(100);
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'claimed_at'
)
BEGIN
    ALTER TABLE DevBoardCards ADD claimed_at DATETIME2;
END
GO

-- Worker heartbeat table
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevBoardWorkers') AND type = 'U')
BEGIN
    CREATE TABLE DevBoardWorkers (
        worker_id NVARCHAR(100) PRIMARY KEY,
        hostname NVARCHAR(255),
        last_heartbeat DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        registered_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        metadata NVARCHAR(MAX)
    );
END
GO
