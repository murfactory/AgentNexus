-- =============================================
-- 015: Doc Generator - Templates + Sessions
-- Creates doc_templates (used in M1) + doc_sessions/messages/files (M2+)
-- =============================================

-- ---------------------------------------------
-- doc_templates
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_templates') AND type = 'U')
BEGIN
    CREATE TABLE doc_templates (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        name NVARCHAR(200) NOT NULL,
        document_type NVARCHAR(10) NOT NULL CHECK (document_type IN ('brd', 'svd')),
        template_file VARBINARY(MAX) NOT NULL,
        file_name NVARCHAR(500) NOT NULL,
        placeholders NVARCHAR(MAX) NOT NULL DEFAULT '[]',
        created_by NVARCHAR(255) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        is_active BIT NOT NULL DEFAULT 1
    );

    CREATE INDEX IX_doc_templates_type_active ON doc_templates(document_type, is_active);
END
GO

-- ---------------------------------------------
-- doc_sessions (scaffold for M2)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_sessions') AND type = 'U')
BEGIN
    CREATE TABLE doc_sessions (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        template_id UNIQUEIDENTIFIER NOT NULL,
        template_snapshot NVARCHAR(MAX) NOT NULL,
        title NVARCHAR(300) NOT NULL DEFAULT N'Neues Dokument',
        placeholder_values NVARCHAR(MAX) NOT NULL DEFAULT '{}',
        context_config NVARCHAR(MAX) NOT NULL DEFAULT '{}',
        model NVARCHAR(100) NOT NULL DEFAULT 'azure-openai',
        created_by NVARCHAR(255) NOT NULL,
        workspace_id UNIQUEIDENTIFIER NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_sessions_template FOREIGN KEY (template_id) REFERENCES doc_templates(id)
    );

    CREATE INDEX IX_doc_sessions_user ON doc_sessions(created_by, updated_at DESC);
    CREATE INDEX IX_doc_sessions_workspace ON doc_sessions(workspace_id);
END
GO

-- ---------------------------------------------
-- doc_session_messages (scaffold for M4)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_session_messages') AND type = 'U')
BEGIN
    CREATE TABLE doc_session_messages (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        session_id UNIQUEIDENTIFIER NOT NULL,
        role NVARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
        content NVARCHAR(MAX) NULL,
        tool_calls NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_session_messages_session FOREIGN KEY (session_id) REFERENCES doc_sessions(id) ON DELETE CASCADE
    );

    CREATE INDEX IX_doc_session_messages_session ON doc_session_messages(session_id, created_at);
END
GO

-- ---------------------------------------------
-- doc_session_files (scaffold for M3)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_session_files') AND type = 'U')
BEGIN
    CREATE TABLE doc_session_files (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        session_id UNIQUEIDENTIFIER NOT NULL,
        filename NVARCHAR(500) NOT NULL,
        file_blob VARBINARY(MAX) NULL,
        mime_type NVARCHAR(100) NOT NULL,
        size_bytes BIGINT NOT NULL,
        extracted_text NVARCHAR(MAX) NULL,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_session_files_session FOREIGN KEY (session_id) REFERENCES doc_sessions(id) ON DELETE CASCADE
    );

    CREATE INDEX IX_doc_session_files_session ON doc_session_files(session_id);
END
GO

-- ---------------------------------------------
-- RLS policy for sessions (user sees own sessions, admins see all)
-- Uses fn_user_data_access from migration 004.
-- created_by column holds the user email and is matched against SESSION_CONTEXT('user_email').
-- ---------------------------------------------
IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'DocSessionsPolicy')
    DROP SECURITY POLICY DocSessionsPolicy;
GO

CREATE SECURITY POLICY DocSessionsPolicy
    ADD FILTER PREDICATE dbo.fn_user_data_access(created_by) ON dbo.doc_sessions,
    ADD BLOCK  PREDICATE dbo.fn_user_data_access(created_by) ON dbo.doc_sessions AFTER INSERT
WITH (STATE = ON);
GO

PRINT 'Migration 015 applied: doc_templates + doc_sessions + messages + files + DocSessionsPolicy';
GO
