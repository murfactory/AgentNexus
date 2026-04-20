-- Migration 020: Audit log for MCP + public REST API calls
-- See: docs/superpowers/specs/2026-04-17-mcp-server-design.md §6

IF OBJECT_ID('dbo.KnowledgeApiAuditLog', 'U') IS NULL
BEGIN
    CREATE TABLE KnowledgeApiAuditLog (
        id               UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id          INT              NULL,
        user_email       NVARCHAR(200)    NULL,
        transport        NVARCHAR(16)     NOT NULL,   -- 'mcp' | 'rest'
        tool_name        NVARCHAR(64)     NOT NULL,
        customer_slug    NVARCHAR(64)     NULL,
        query_hash       NVARCHAR(64)     NULL,       -- SHA-256, kein Klartext
        result_count     INT              NULL,
        latency_ms       INT              NULL,
        status           NVARCHAR(16)     NOT NULL,   -- 'ok' | 'error' | 'denied' | 'rate_limit'
        error_message    NVARCHAR(500)    NULL,
        created_at       DATETIME2        NOT NULL DEFAULT GETUTCDATE()
    );
    CREATE INDEX IX_AuditLog_user_time ON KnowledgeApiAuditLog(user_id, created_at DESC);
    CREATE INDEX IX_AuditLog_tool_time ON KnowledgeApiAuditLog(tool_name, created_at DESC);
    PRINT 'Created table KnowledgeApiAuditLog';
END
ELSE
BEGIN
    PRINT 'Table KnowledgeApiAuditLog already exists -- skipped';
END
