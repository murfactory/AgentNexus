-- =============================================
-- 034: Notifications
-- Generic in-app notifications. Source-Spalte erlaubt Wiederverwendung
-- (feedback, devboard, allocations, ...).
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('Notifications') AND type = 'U')
BEGIN
    CREATE TABLE Notifications (
        id          UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        user_id     INT NOT NULL,
        source      NVARCHAR(50) NOT NULL,             -- 'feedback' | 'devboard' | ...
        source_id   NVARCHAR(100) NULL,                -- z.B. issue_number als String
        title       NVARCHAR(200) NOT NULL,
        body        NVARCHAR(1000) NULL,
        link_url    NVARCHAR(500) NULL,
        read_at     DATETIME2 NULL,
        created_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_Notifications_User FOREIGN KEY (user_id)
            REFERENCES WorkspaceUsers(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Notifications_user_unread' AND object_id = OBJECT_ID('Notifications'))
    CREATE INDEX IX_Notifications_user_unread
        ON Notifications(user_id, created_at DESC)
        WHERE read_at IS NULL;
GO
