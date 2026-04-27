-- Migration 032: ResourceAllocations Tagesbereich (Mo–Fr) pro Allocation
-- Erlaubt krumme Datumsbereiche (z.B. Mi–Fr) und 1W-Zoom-Tagesaufteilung im UI.
-- Default 1/5 = volle Werktagswoche → bestehende Rows verhalten sich identisch.
-- Idempotent geguarded.

SET DATEFIRST 1;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ResourceAllocations') AND name = 'workday_start')
BEGIN
    ALTER TABLE ResourceAllocations
        ADD workday_start TINYINT NOT NULL CONSTRAINT DF_Alloc_WdStart DEFAULT 1;
    PRINT 'Added ResourceAllocations.workday_start (TINYINT, default 1=Mo)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ResourceAllocations') AND name = 'workday_end')
BEGIN
    ALTER TABLE ResourceAllocations
        ADD workday_end TINYINT NOT NULL CONSTRAINT DF_Alloc_WdEnd DEFAULT 5;
    PRINT 'Added ResourceAllocations.workday_end (TINYINT, default 5=Fr)';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_WorkdayRange')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_WorkdayRange CHECK (
            workday_start BETWEEN 1 AND 5
            AND workday_end BETWEEN 1 AND 5
            AND workday_start <= workday_end
        );
GO

PRINT 'Migration 032 complete: ResourceAllocations.workday_start/_end (1=Mo .. 5=Fr).';
GO
