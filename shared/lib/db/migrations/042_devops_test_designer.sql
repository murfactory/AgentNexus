-- =============================================
-- 042: DevOps Test Designer (AI chat sessions for designing Test Cases)
-- Mirror of DiagramSessions/DiagramMessages structure but with parsed_test_cases
-- column on assistant messages so we can resume a session and re-render the
-- last preview without re-parsing the prose.
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevOpsTestDesignerSessions') AND type = 'U')
BEGIN
    CREATE TABLE DevOpsTestDesignerSessions (
        id          UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        user_id     INT NOT NULL,
        title       NVARCHAR(500) NOT NULL DEFAULT N'Neue Designer-Session',
        model       NVARCHAR(200) NOT NULL DEFAULT N'',
        created_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at  DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevOpsTestDesignerSessions_user' AND object_id = OBJECT_ID('DevOpsTestDesignerSessions'))
    CREATE INDEX IX_DevOpsTestDesignerSessions_user ON DevOpsTestDesignerSessions(user_id, updated_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('DevOpsTestDesignerMessages') AND type = 'U')
BEGIN
    CREATE TABLE DevOpsTestDesignerMessages (
        id                  UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        session_id          UNIQUEIDENTIFIER NOT NULL,
        role                NVARCHAR(20) NOT NULL,
        content             NVARCHAR(MAX) NOT NULL,
        parsed_test_cases   NVARCHAR(MAX) NULL,
        created_at          DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_DevOpsTestDesignerMessages_Session FOREIGN KEY (session_id)
            REFERENCES DevOpsTestDesignerSessions(id) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_DevOpsTestDesignerMessages_session' AND object_id = OBJECT_ID('DevOpsTestDesignerMessages'))
    CREATE INDEX IX_DevOpsTestDesignerMessages_session ON DevOpsTestDesignerMessages(session_id, created_at ASC);
GO
