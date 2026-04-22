-- Migration 025: Shared Knowledge Hubs
-- Adds an is_shared flag to Customers so the same schema, UI and connector
-- plumbing can host both per-customer knowledge and cross-customer topic
-- hubs (RSM methodology, BC standard, ...). Shared hubs ignore
-- customer:<slug> tile permissions — every user with the "knowledge" tile
-- sees them.

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.Customers')
      AND name = 'is_shared'
)
BEGIN
    ALTER TABLE Customers
        ADD is_shared BIT NOT NULL CONSTRAINT DF_Customers_is_shared DEFAULT 0;
    PRINT 'Added column Customers.is_shared';
END
ELSE
BEGIN
    PRINT 'Column Customers.is_shared already exists - skipped';
END

GO

-- Seed a handful of shared hubs so the new tab is populated on first load.
-- MERGE-style idempotent inserts keyed on slug.
DECLARE @SharedHubs TABLE (
    slug           NVARCHAR(64)  NOT NULL,
    name           NVARCHAR(200) NOT NULL,
    color          NVARCHAR(16)  NOT NULL,
    primary_index  NVARCHAR(128) NOT NULL
);

INSERT INTO @SharedHubs (slug, name, color, primary_index) VALUES
    ('bc-standard',                'BC Standard',                    '#0078d4', 'shared-bc-standard'),
    ('bc-cloud-migration',         'BC Cloud Migration',             '#2b88d8', 'shared-bc-cloud-migration'),
    ('rsm-entwicklungsrichtlinien','RSM Entwicklungsrichtlinien',    '#e36c00', 'shared-rsm-entwicklungsrichtlinien'),
    ('ms-dynamics-365',            'Microsoft Dynamics 365',         '#8764b8', 'shared-ms-dynamics-365'),
    ('customer-onboarding',        'Kunden-Onboarding',              '#107c10', 'shared-customer-onboarding');

INSERT INTO Customers (slug, name, primary_index, color, is_shared)
SELECT s.slug, s.name, s.primary_index, s.color, 1
FROM @SharedHubs s
WHERE NOT EXISTS (
    SELECT 1 FROM Customers c WHERE c.slug = s.slug
);

PRINT 'Seeded shared knowledge hubs';
