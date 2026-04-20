-- Migration 009: Seed admin users
-- Ensures thosemann@rsmmicrosoft.com and jmerfeld@rsmmicrosoft.com are admins.
-- Idempotent: inserts if missing, upgrades to admin if present with a different role.

MERGE WorkspaceUsers AS target
USING (VALUES
    ('thosemann@rsmmicrosoft.com', 'Tobias Hosemann'),
    ('jmerfeld@rsmmicrosoft.com', 'Jonas Merfeld')
) AS source(email, display_name)
ON target.email = source.email
WHEN MATCHED AND target.role <> 'admin'
    THEN UPDATE SET role = 'admin'
WHEN NOT MATCHED
    THEN INSERT (email, display_name, role, is_active)
         VALUES (source.email, source.display_name, 'admin', 1);
