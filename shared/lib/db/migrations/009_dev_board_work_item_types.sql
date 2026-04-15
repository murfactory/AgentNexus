-- =============================================
-- 009: Dev Board - Work Item Type Filter
-- Adds configurable work item type filter to DevBoardConfig
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardConfig') AND name = 'watched_work_item_types'
)
BEGIN
    ALTER TABLE DevBoardConfig
    ADD watched_work_item_types NVARCHAR(MAX);
END
GO
