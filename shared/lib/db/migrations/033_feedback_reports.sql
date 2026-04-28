-- =============================================
-- 033: Feedback Reports
-- Mapping zwischen GHE-Issue und ursprünglichem Reporter,
-- damit der Reporter beim Schliessen benachrichtigt werden kann.
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('FeedbackReports') AND type = 'U')
BEGIN
    CREATE TABLE FeedbackReports (
        id                UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        issue_number      INT NOT NULL UNIQUE,
        issue_url         NVARCHAR(500) NOT NULL,
        report_type       NVARCHAR(20) NOT NULL,                    -- 'bug' | 'feature'
        title             NVARCHAR(500) NOT NULL,
        reporter_user_id  INT NULL,                                 -- FK WorkspaceUsers(id), NULL falls User weg
        reporter_email    NVARCHAR(320) NOT NULL,
        reporter_name     NVARCHAR(200) NOT NULL,
        status            NVARCHAR(20) NOT NULL DEFAULT 'open',     -- 'open' | 'notified'
        created_at        DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        closed_at         DATETIME2 NULL,
        notified_at       DATETIME2 NULL,
        notify_attempts   INT NOT NULL DEFAULT 0,
        CONSTRAINT FK_FeedbackReports_User FOREIGN KEY (reporter_user_id)
            REFERENCES WorkspaceUsers(id) ON DELETE SET NULL
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_FeedbackReports_status_open' AND object_id = OBJECT_ID('FeedbackReports'))
    CREATE INDEX IX_FeedbackReports_status_open
        ON FeedbackReports(status, notify_attempts)
        WHERE status = 'open';
GO
