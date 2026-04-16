-- =============================================
-- 012: Dev Board - Stale Tracking
-- Tracks when ticket entered current state for reminders
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'state_changed_at'
)
BEGIN
    ALTER TABLE DevBoardCards ADD state_changed_at DATETIME2;
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'last_reminder_at'
)
BEGIN
    ALTER TABLE DevBoardCards ADD last_reminder_at DATETIME2;
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'iteration_count'
)
BEGIN
    ALTER TABLE DevBoardCards ADD iteration_count INT DEFAULT 0;
END
GO
