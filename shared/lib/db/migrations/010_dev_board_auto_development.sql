-- =============================================
-- 010: Dev Board - Auto Development & DevOps State Sync
-- Adds auto_development flag and devops_state tracking
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'auto_development'
)
BEGIN
    ALTER TABLE DevBoardCards ADD auto_development BIT DEFAULT 0;
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'devops_state'
)
BEGIN
    ALTER TABLE DevBoardCards ADD devops_state NVARCHAR(100);
END
GO
