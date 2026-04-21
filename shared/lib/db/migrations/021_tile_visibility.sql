-- Migration 021: Split tile-access into visibility + access
-- is_enabled stays = "access" (can call API + navigate URL)
-- is_visible (new) = "tile appears on dashboard"
-- Both default to 0 (opt-in). Existing rows with is_enabled=1 get is_visible=1 to preserve current behavior.
-- Also renames stale `chat` tile key to `al-app-factory`.

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('WorkspaceTilePermissions') AND name = 'is_visible')
BEGIN
    ALTER TABLE WorkspaceTilePermissions ADD is_visible BIT NOT NULL DEFAULT 0;
END
GO

UPDATE WorkspaceTilePermissions
SET is_visible = 1
WHERE is_enabled = 1 AND is_visible = 0;
GO

UPDATE WorkspaceTilePermissions
SET tile_key = 'al-app-factory'
WHERE tile_key = 'chat'
  AND NOT EXISTS (
      SELECT 1 FROM WorkspaceTilePermissions t2
      WHERE t2.user_id = WorkspaceTilePermissions.user_id
        AND t2.tile_key = 'al-app-factory'
  );
GO

-- Drop any leftover duplicates on 'chat' after merge attempt (user had both 'chat' and 'al-app-factory')
DELETE FROM WorkspaceTilePermissions WHERE tile_key = 'chat';
