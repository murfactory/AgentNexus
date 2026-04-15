-- Migration 009: Seed admin users
-- Sets thosemann@rsmmicrosoft.com and jmerfeld@rsmmicrosoft.com as administrators

UPDATE WorkspaceUsers
SET role = 'admin'
WHERE email IN ('thosemann@rsmmicrosoft.com', 'jmerfeld@rsmmicrosoft.com')
  AND role != 'admin';
