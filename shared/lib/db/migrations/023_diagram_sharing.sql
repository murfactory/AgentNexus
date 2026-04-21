-- =============================================
-- 022: Diagram Generator - Session Sharing
-- Flag a session as is_public so any user with
-- tile access can view it read-only.
-- =============================================

IF COL_LENGTH('DiagramSessions', 'is_public') IS NULL
BEGIN
    ALTER TABLE DiagramSessions ADD is_public BIT NOT NULL DEFAULT 0;
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.indexes
    WHERE name = 'IX_DiagramSessions_Public' AND object_id = OBJECT_ID('DiagramSessions')
)
BEGIN
    CREATE INDEX IX_DiagramSessions_Public ON DiagramSessions(is_public, updated_at DESC)
        WHERE is_public = 1;
END
GO
