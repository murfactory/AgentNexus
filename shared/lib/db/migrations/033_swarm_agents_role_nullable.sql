-- =============================================
-- Migration 033 — SwarmAgents.role nullable
-- =============================================
-- Background: V1 hatte einen NOT NULL `role`-String ('coordinator' / 'builder' / etc.).
-- V3 nutzt nur noch `role_id` (UUID) als Quelle der Wahrheit — der String ist redundant.
-- V3-Inserts setzen `role` nicht mehr explizit, was auf Prod zu
--   "Cannot insert the value NULL into column 'role'" führt.
--
-- Fix: ALTER COLUMN ... NULL.  Bestehende Werte bleiben.  Neue V3-Inserts dürfen NULL
-- liefern (Code-seitig setzen wir trotzdem 'agent' als sinnvollen Default).
-- =============================================

IF EXISTS (
    SELECT 1
      FROM sys.columns
     WHERE object_id = OBJECT_ID('SwarmAgents')
       AND name = 'role'
       AND is_nullable = 0
)
BEGIN
    ALTER TABLE SwarmAgents ALTER COLUMN role NVARCHAR(50) NULL;
END
GO
