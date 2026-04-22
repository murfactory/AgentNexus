-- ==============================================================
-- Migration 026 — Fix Swarm system-role tool_ids
-- ==============================================================
-- The seeds in migration 008 referenced tool IDs that do not exist
-- in the tool registry (e.g. "file_read", "code_write", "task_decompose").
-- As a result, the four system roles had effectively zero tools bound
-- at runtime beyond the always-on swarm_* / channel_* / execute_code
-- helpers. This migration rewrites the tool_ids to the real registry
-- keys from shared/lib/tools/agent-tools.ts.
--
-- Registry keys: web_search, web_read, read_file, write_file,
--                list_files, search_files, generate_pdf, generate_markdown
--
-- Idempotent: UPDATE scoped to is_system = 1 role names.
-- ==============================================================

-- Coordinator: research + synthesis
UPDATE SwarmAgentRoles
SET tool_ids = N'["web_search","web_read","read_file","list_files","search_files","generate_markdown"]',
    updated_at = GETUTCDATE()
WHERE is_system = 1 AND name = 'Coordinator';

-- Builder: file I/O (execute_code + git_commit are bound automatically via V2 tools)
UPDATE SwarmAgentRoles
SET tool_ids = N'["read_file","write_file","list_files","search_files"]',
    updated_at = GETUTCDATE()
WHERE is_system = 1 AND name = 'Builder';

-- Scout: research-heavy, read-only
UPDATE SwarmAgentRoles
SET tool_ids = N'["web_search","web_read","read_file","list_files","search_files"]',
    updated_at = GETUTCDATE()
WHERE is_system = 1 AND name = 'Scout';

-- Reviewer: read-only + produce review report as markdown
UPDATE SwarmAgentRoles
SET tool_ids = N'["read_file","list_files","search_files","generate_markdown"]',
    updated_at = GETUTCDATE()
WHERE is_system = 1 AND name = 'Reviewer';

-- Supervisor (if seeded): same as Coordinator, plus spawn handled via permissions
UPDATE SwarmAgentRoles
SET tool_ids = N'["web_search","web_read","read_file","list_files","search_files","generate_markdown"]',
    updated_at = GETUTCDATE()
WHERE is_system = 1 AND name = 'Supervisor';

PRINT 'Swarm system-role tool_ids updated to match the runtime registry';
GO
