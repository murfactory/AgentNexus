-- 050_mcp_jobs.sql — async job results for MCP tools. Idempotent.
-- Migration 048 was taken by projektscoping_pricing_engine, so this is 050.
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'McpJobs')
BEGIN
  CREATE TABLE dbo.McpJobs (
    id            UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
    user_email    NVARCHAR(255)    NOT NULL,
    tool          NVARCHAR(100)    NOT NULL,
    status        VARCHAR(10)      NOT NULL CHECK (status IN ('pending', 'done', 'failed')),
    input_json    NVARCHAR(MAX)    NOT NULL,
    result_json   NVARCHAR(MAX)    NULL,
    error_text    NVARCHAR(MAX)    NULL,
    created_at    DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    completed_at  DATETIME2        NULL
  );
  CREATE INDEX IX_McpJobs_user_created ON dbo.McpJobs(user_email, created_at DESC);
  PRINT 'Created McpJobs';
END
ELSE PRINT 'McpJobs already exists — skipped';
