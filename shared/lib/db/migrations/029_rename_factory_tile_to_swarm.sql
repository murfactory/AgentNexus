-- ==============================================================
-- Migration 029 — Rename tile key 'factory' to 'swarm'
-- ==============================================================
-- The Swarm Command Center route moved from /factory to /swarm.
-- This migrates existing user tile permissions so access and
-- visibility settings carry over cleanly. Idempotent; safe to
-- re-run.
--
-- Duplicate avoidance: if a user already has a 'swarm' row (unlikely
-- since it's a new key), we delete the old 'factory' row instead of
-- updating it so we don't violate the unique (user_id, tile_key)
-- constraint.
-- ==============================================================

UPDATE WorkspaceTilePermissions
SET tile_key = 'swarm'
WHERE tile_key = 'factory'
  AND NOT EXISTS (
      SELECT 1 FROM WorkspaceTilePermissions t2
      WHERE t2.user_id = WorkspaceTilePermissions.user_id
        AND t2.tile_key = 'swarm'
  );
GO

DELETE FROM WorkspaceTilePermissions
WHERE tile_key = 'factory';
GO

PRINT 'Renamed tile key factory -> swarm';
GO
