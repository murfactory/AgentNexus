-- Migration 051: Phase 3B — Accelerator Pricing.
-- Augment existing ScopeCatalogItems with monthly_price + is_accelerator flag.
-- Add accelerator_discount_pct on ScopingProjects. Idempotent + GO-batched.

IF COL_LENGTH('dbo.ScopeCatalogItems', 'monthly_price') IS NULL
    ALTER TABLE dbo.ScopeCatalogItems ADD monthly_price DECIMAL(10,2) NULL;
GO

IF COL_LENGTH('dbo.ScopeCatalogItems', 'is_accelerator') IS NULL
    ALTER TABLE dbo.ScopeCatalogItems ADD is_accelerator BIT NOT NULL DEFAULT 0 WITH VALUES;
GO

-- Flag the existing 22 accelerator items (group code 'rsm-accelerators').
UPDATE i SET i.is_accelerator = 1
FROM dbo.ScopeCatalogItems i
JOIN dbo.ScopeCatalogSections s ON s.id = i.section_id
JOIN dbo.ScopeCatalogGroups g ON g.id = s.group_id
WHERE g.code = 'rsm-accelerators';
GO

IF COL_LENGTH('dbo.ScopingProjects', 'accelerator_discount_pct') IS NULL
    ALTER TABLE dbo.ScopingProjects ADD accelerator_discount_pct DECIMAL(5,4) NOT NULL DEFAULT 0 WITH VALUES;
GO
