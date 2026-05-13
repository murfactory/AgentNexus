-- Migration 046: Widen `code` from NVARCHAR(64) to NVARCHAR(128) on Catalog tables
-- Reason: RSM-Accelerators seed contains codes > 64 chars (e.g.
-- 'direct-store-delivery-includes-mobile-app-and-requires-industry-essentials' = 78 chars),
-- which caused the 17th batch in 045 to fail silently (section INSERT truncated,
-- @s_X resolved to NULL, item INSERT then violated NOT NULL on section_id).
--
-- NVARCHAR widen on a UNIQUE-constraint column is safe in SQL Server:
-- 128 chars * 2 bytes = 256 bytes, well within the 1700-byte nonclustered index limit.

ALTER TABLE ScopeCatalogGroups   ALTER COLUMN code NVARCHAR(128) NOT NULL;
PRINT 'Widened ScopeCatalogGroups.code to NVARCHAR(128)';

ALTER TABLE ScopeCatalogSections ALTER COLUMN code NVARCHAR(128) NOT NULL;
PRINT 'Widened ScopeCatalogSections.code to NVARCHAR(128)';

ALTER TABLE ScopeCatalogItems    ALTER COLUMN code NVARCHAR(128) NOT NULL;
PRINT 'Widened ScopeCatalogItems.code to NVARCHAR(128)';
