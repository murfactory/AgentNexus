-- Migration 017: Add notes_markdown column to Customers for reload-after-save
-- See: Code-Review Finding I4 - spec success criterion "Notizen speichern
-- → Seite neu laden → Notiz ist da" war ohne Column nicht erfüllbar

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.Customers')
      AND name = 'notes_markdown'
)
BEGIN
    ALTER TABLE Customers
        ADD notes_markdown NVARCHAR(MAX) NULL;
    PRINT 'Added column Customers.notes_markdown';
END
ELSE
BEGIN
    PRINT 'Column Customers.notes_markdown already exists — skipped';
END
