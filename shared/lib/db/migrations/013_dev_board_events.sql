-- =============================================
-- 013: Dev Board - Event Log
-- Tracks all changes and automated reactions per card
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevBoardCardEvents') AND type = 'U')
BEGIN
    CREATE TABLE DevBoardCardEvents (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        card_id UNIQUEIDENTIFIER NOT NULL,
        event_type NVARCHAR(50) NOT NULL,
        -- Types: state_change, field_change, analysis, automation,
        --        comment_posted, reminder, optimizing_started,
        --        uat_triggered, prod_triggered, auto_dev_triggered
        field_name NVARCHAR(100),
        from_value NVARCHAR(MAX),
        to_value NVARCHAR(MAX),
        source NVARCHAR(50),
        -- Sources: devops, board, claude, cron, user
        actor NVARCHAR(255),
        -- Who triggered it (user email, "system", agent name)
        message NVARCHAR(MAX),
        metadata NVARCHAR(MAX),
        created_at DATETIME2 DEFAULT GETUTCDATE(),

        CONSTRAINT FK_DevBoardCardEvents_Card
            FOREIGN KEY (card_id) REFERENCES DevBoardCards(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCardEvents_CardId')
    CREATE INDEX IX_DevBoardCardEvents_CardId ON DevBoardCardEvents(card_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCardEvents_EventType')
    CREATE INDEX IX_DevBoardCardEvents_EventType ON DevBoardCardEvents(event_type);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevBoardCardEvents_CreatedAt')
    CREATE INDEX IX_DevBoardCardEvents_CreatedAt ON DevBoardCardEvents(created_at);
GO
