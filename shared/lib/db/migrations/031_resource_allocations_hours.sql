-- Migration 031: ResourceAllocations Tagen → Stunden
-- Hartcut: TRUNCATE + Spalte days (DECIMAL(3,1)) durch hours (DECIMAL(5,2)) ersetzen.
-- Quarter-Hour-Raster (CK_Alloc_HoursQtr). Obergrenze 60h pro Allocation als Sanity-Check.
-- User bestätigt: keine Live-Daten in ResourceAllocations, daher kein Backfill.
-- Idempotent geguarded — re-runs sind no-ops.

SET DATEFIRST 1;
GO

-- ============================================================
-- 1. Constraints + FKs droppen, falls vorhanden
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Days')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_Days;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_DaysHalf')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_DaysHalf;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Monday')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_Monday;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Type')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_Type;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_ProjectId')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_ProjectId;
GO

-- ============================================================
-- 2. Tabelle leeren (kein Backfill)
-- ============================================================
IF OBJECT_ID('dbo.ResourceAllocations', 'U') IS NOT NULL
BEGIN
    TRUNCATE TABLE ResourceAllocations;
    PRINT 'Truncated ResourceAllocations';
END
GO

-- ============================================================
-- 3. Spalte days droppen, hours hinzufügen
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ResourceAllocations') AND name = 'days')
BEGIN
    ALTER TABLE ResourceAllocations DROP COLUMN days;
    PRINT 'Dropped ResourceAllocations.days';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ResourceAllocations') AND name = 'hours')
BEGIN
    ALTER TABLE ResourceAllocations ADD hours DECIMAL(5,2) NOT NULL CONSTRAINT DF_Alloc_Hours DEFAULT 0;
    PRINT 'Added ResourceAllocations.hours (DECIMAL(5,2))';
END
GO

-- ============================================================
-- 4. Constraints zurück (Quarter-Hour-Raster)
-- ============================================================
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Hours')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_Hours CHECK (hours >= 0.25 AND hours <= 60.0);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_HoursQtr')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_HoursQtr CHECK (hours * 4 = FLOOR(hours * 4));
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Monday')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_Monday CHECK (DATEDIFF(day, '2000-01-03', week_start) % 7 = 0);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Type')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_Type CHECK (allocation_type IN ('project','vacation','sick','holiday','training','internal'));
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_ProjectId')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_ProjectId CHECK (
            (allocation_type = 'project' AND project_id IS NOT NULL) OR
            (allocation_type <> 'project' AND project_id IS NULL)
        );
GO

PRINT 'Migration 031 complete: ResourceAllocations.days → hours.';
GO
