-- =============================================
-- 011: Dev Board - Persona fields from DevOps
-- Tracks Customer, Consultant and Developer contacts
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'customer_contact'
)
BEGIN
    ALTER TABLE DevBoardCards ADD customer_contact NVARCHAR(255);
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'consultant_contact'
)
BEGIN
    ALTER TABLE DevBoardCards ADD consultant_contact NVARCHAR(255);
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID('DevBoardCards') AND name = 'developer_contact'
)
BEGIN
    ALTER TABLE DevBoardCards ADD developer_contact NVARCHAR(255);
END
GO
