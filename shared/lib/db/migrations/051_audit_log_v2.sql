-- 051_audit_log_v2.sql
-- Rename KnowledgeApiAuditLog → McpAuditLog, keep backward-compat view,
-- and add V2 columns (mutation_class, resource_type, resource_id_hash).
-- Idempotent: all blocks are guarded by IF EXISTS / COL_LENGTH checks.
-- Migration number: 051 (050 is taken by McpJobs from M4).

-- 1. Rename the table if it still has the old name
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'KnowledgeApiAuditLog')
   AND NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'McpAuditLog')
BEGIN
  EXEC sp_rename 'dbo.KnowledgeApiAuditLog', 'McpAuditLog';
END;

-- 2. Create a backward-compat view so any old code that still references
--    KnowledgeApiAuditLog by name continues to work.
IF NOT EXISTS (SELECT 1 FROM sys.views WHERE name = 'KnowledgeApiAuditLog')
   AND EXISTS (SELECT 1 FROM sys.tables WHERE name = 'McpAuditLog')
BEGIN
  EXEC('CREATE VIEW dbo.KnowledgeApiAuditLog AS SELECT * FROM dbo.McpAuditLog');
END;

-- 3. Add V2 columns (idempotent via COL_LENGTH guard)
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'McpAuditLog')
BEGIN
  -- mutation_class: 'read' | 'write' — derived from the McpToolDef
  IF COL_LENGTH('dbo.McpAuditLog', 'mutation_class') IS NULL
    ALTER TABLE dbo.McpAuditLog ADD mutation_class VARCHAR(10) NULL;

  -- resource_type: feature prefix extracted from tool name
  -- e.g. 'workspace_list_todos' → 'workspace', 'list_customers' → 'knowledge'
  IF COL_LENGTH('dbo.McpAuditLog', 'resource_type') IS NULL
    ALTER TABLE dbo.McpAuditLog ADD resource_type NVARCHAR(50) NULL;

  -- resource_id_hash: SHA-256 of any id/slug field present in the tool input
  -- Allows correlation without storing raw IDs
  IF COL_LENGTH('dbo.McpAuditLog', 'resource_id_hash') IS NULL
    ALTER TABLE dbo.McpAuditLog ADD resource_id_hash CHAR(64) NULL;
END;
