-- =============================================
-- 004: Row-Level Security (RLS)
-- Ensures data isolation per user at the DB level.
-- Uses SESSION_CONTEXT('user_email') set by the app.
-- =============================================

-- Security Predicate Function
-- Grants access if:
--   1. The row's user_id matches the current session email
--   2. The row has visibility = 'shared'
--   3. The current user is an admin
IF OBJECT_ID('dbo.fn_user_data_access', 'IF') IS NOT NULL
    DROP FUNCTION dbo.fn_user_data_access;
GO

CREATE FUNCTION dbo.fn_user_data_access(@user_id NVARCHAR(255))
RETURNS TABLE WITH SCHEMABINDING
AS
RETURN (
    SELECT 1 AS access
    WHERE 
        -- User owns the row
        @user_id = CAST(SESSION_CONTEXT(N'user_email') AS NVARCHAR(255))
        -- Or user is admin (bypass)
        OR EXISTS (
            SELECT 1 FROM dbo.WorkspaceUsers 
            WHERE email = CAST(SESSION_CONTEXT(N'user_email') AS NVARCHAR(255))
              AND role = 'admin'
        )
);
GO

-- Shared-aware predicate (for Notes & Todos that have visibility column)
IF OBJECT_ID('dbo.fn_user_or_shared_access', 'IF') IS NOT NULL
    DROP FUNCTION dbo.fn_user_or_shared_access;
GO

CREATE FUNCTION dbo.fn_user_or_shared_access(@user_id NVARCHAR(255), @visibility NVARCHAR(20))
RETURNS TABLE WITH SCHEMABINDING
AS
RETURN (
    SELECT 1 AS access
    WHERE 
        -- User owns the row
        @user_id = CAST(SESSION_CONTEXT(N'user_email') AS NVARCHAR(255))
        -- Or row is shared
        OR @visibility = 'shared'
        -- Or user is admin
        OR EXISTS (
            SELECT 1 FROM dbo.WorkspaceUsers 
            WHERE email = CAST(SESSION_CONTEXT(N'user_email') AS NVARCHAR(255))
              AND role = 'admin'
        )
);
GO

-- Apply RLS Policies
-- TimeEntries: strict user isolation (no shared concept)
IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'TimeEntriesPolicy')
    DROP SECURITY POLICY TimeEntriesPolicy;
GO

CREATE SECURITY POLICY TimeEntriesPolicy
    ADD FILTER PREDICATE dbo.fn_user_data_access(user_id) ON dbo.WorkspaceTimeEntries,
    ADD BLOCK  PREDICATE dbo.fn_user_data_access(user_id) ON dbo.WorkspaceTimeEntries AFTER INSERT
WITH (STATE = ON);
GO

-- Todos: user + shared access
IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'TodosPolicy')
    DROP SECURITY POLICY TodosPolicy;
GO

CREATE SECURITY POLICY TodosPolicy
    ADD FILTER PREDICATE dbo.fn_user_or_shared_access(user_id, visibility) ON dbo.WorkspaceTodos,
    ADD BLOCK  PREDICATE dbo.fn_user_data_access(user_id) ON dbo.WorkspaceTodos AFTER INSERT
WITH (STATE = ON);
GO

-- Notes: user + shared access
IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'NotesPolicy')
    DROP SECURITY POLICY NotesPolicy;
GO

CREATE SECURITY POLICY NotesPolicy
    ADD FILTER PREDICATE dbo.fn_user_or_shared_access(user_id, visibility) ON dbo.WorkspaceNotes,
    ADD BLOCK  PREDICATE dbo.fn_user_data_access(user_id) ON dbo.WorkspaceNotes AFTER INSERT
WITH (STATE = ON);
GO

PRINT '✓ Row-Level Security policies applied successfully.';
GO
