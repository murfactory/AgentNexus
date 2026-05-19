-- 052_chat_tile_core.sql
-- Chat-Tile core tables: threads, messages, sources, attachments.
-- Companion: 053_chat_tile_admin_registries.sql for external MCP server registry
-- and known repos registry.

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ChatThreads')
BEGIN
    CREATE TABLE dbo.ChatThreads (
        id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        user_id INT NOT NULL,
        title NVARCHAR(200) NULL,
        model NVARCHAR(100) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        last_message_at DATETIME2 NULL,
        CONSTRAINT FK_ChatThreads_User FOREIGN KEY (user_id) REFERENCES dbo.Users(id) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ChatThreads_User_Recent' AND object_id = OBJECT_ID('dbo.ChatThreads'))
BEGIN
    CREATE INDEX IX_ChatThreads_User_Recent ON dbo.ChatThreads(user_id, last_message_at DESC);
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ChatMessages')
BEGIN
    CREATE TABLE dbo.ChatMessages (
        id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        thread_id UNIQUEIDENTIFIER NOT NULL,
        role NVARCHAR(20) NOT NULL,
        content NVARCHAR(MAX) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ChatMessages_Thread FOREIGN KEY (thread_id) REFERENCES dbo.ChatThreads(id) ON DELETE CASCADE,
        CONSTRAINT CK_ChatMessages_Role CHECK (role IN ('user','assistant','tool'))
    );
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ChatMessages_Thread_Order' AND object_id = OBJECT_ID('dbo.ChatMessages'))
BEGIN
    CREATE INDEX IX_ChatMessages_Thread_Order ON dbo.ChatMessages(thread_id, created_at ASC);
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ChatThreadSources')
BEGIN
    CREATE TABLE dbo.ChatThreadSources (
        id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        thread_id UNIQUEIDENTIFIER NOT NULL,
        source_type NVARCHAR(20) NOT NULL,
        source_ref NVARCHAR(200) NOT NULL,
        label NVARCHAR(200) NOT NULL,
        added_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ChatThreadSources_Thread FOREIGN KEY (thread_id) REFERENCES dbo.ChatThreads(id) ON DELETE CASCADE,
        CONSTRAINT CK_ChatThreadSources_Type CHECK (source_type IN ('customer','repo','file')),
        CONSTRAINT UQ_ChatThreadSources_Triple UNIQUE (thread_id, source_type, source_ref)
    );
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ChatAttachments')
BEGIN
    CREATE TABLE dbo.ChatAttachments (
        id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
        thread_id UNIQUEIDENTIFIER NOT NULL,
        user_id INT NOT NULL,
        blob_url NVARCHAR(500) NOT NULL,
        mime NVARCHAR(100) NOT NULL,
        size_bytes BIGINT NOT NULL,
        original_filename NVARCHAR(255) NOT NULL,
        extracted_text NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ChatAttachments_Thread FOREIGN KEY (thread_id) REFERENCES dbo.ChatThreads(id) ON DELETE CASCADE,
        CONSTRAINT FK_ChatAttachments_User FOREIGN KEY (user_id) REFERENCES dbo.Users(id)
    );
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ChatAttachments_Thread' AND object_id = OBJECT_ID('dbo.ChatAttachments'))
BEGIN
    CREATE INDEX IX_ChatAttachments_Thread ON dbo.ChatAttachments(thread_id);
END;
