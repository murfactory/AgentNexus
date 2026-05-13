-- Migration 049: Projektscoping licensing — catalog + project lines (Phase 3A).
-- Idempotent + GO-batched for per-batch error reporting.

-- ScopeLicenseCatalog (global, single source of truth, prices in USD).
IF OBJECT_ID('dbo.ScopeLicenseCatalog', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ScopeLicenseCatalog (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        code            NVARCHAR(64) NOT NULL,
        name            NVARCHAR(200) NOT NULL,
        unit_price      DECIMAL(10,2) NOT NULL,
        billing_cycle   NVARCHAR(16) NOT NULL,
        description     NVARCHAR(1000) NULL,
        sort_order      INT NOT NULL DEFAULT 0,
        is_active       BIT NOT NULL DEFAULT 1,
        created_at      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopeLicenseCatalog_code UNIQUE (code),
        CONSTRAINT CHK_ScopeLicenseCatalog_billing CHECK (billing_cycle IN ('monthly','one_time'))
    );
    CREATE INDEX IX_ScopeLicenseCatalog_active ON dbo.ScopeLicenseCatalog (is_active, sort_order);
END;
GO

-- Seed: 4 bootstrap licenses. Only insert if catalog is empty.
IF NOT EXISTS (SELECT 1 FROM dbo.ScopeLicenseCatalog)
BEGIN
    INSERT INTO dbo.ScopeLicenseCatalog (code, name, unit_price, billing_cycle, sort_order, description)
    VALUES
        ('BC_ESSENTIAL',   'D365 BC Essential',    70.00, 'monthly', 10, 'Per-user license, full BC core'),
        ('BC_PREMIUM',     'D365 BC Premium',     100.00, 'monthly', 20, 'Adds Service Mgmt + Manufacturing'),
        ('BC_TEAM_MEMBER', 'D365 BC Team Member',   8.00, 'monthly', 30, 'Light-user license'),
        ('BC_DEVICE',      'D365 BC Device',       40.00, 'monthly', 40, 'Shared shop-floor device');
END;
GO

-- ScopingProjectLicenses (per-project lines).
IF OBJECT_ID('dbo.ScopingProjectLicenses', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ScopingProjectLicenses (
        id                   INT IDENTITY(1,1) PRIMARY KEY,
        scoping_project_id   INT NOT NULL,
        catalog_license_id   INT NULL,
        custom_name          NVARCHAR(200) NULL,
        qty                  INT NOT NULL DEFAULT 0,
        unit_price_override  DECIMAL(10,2) NULL,
        billing_cycle        NVARCHAR(16) NOT NULL,
        comments             NVARCHAR(500) NULL,
        sort_order           INT NOT NULL DEFAULT 0,
        created_at           DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at           DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ScopingProjectLicenses_project FOREIGN KEY (scoping_project_id)
            REFERENCES dbo.ScopingProjects(id) ON DELETE CASCADE,
        CONSTRAINT FK_ScopingProjectLicenses_catalog FOREIGN KEY (catalog_license_id)
            REFERENCES dbo.ScopeLicenseCatalog(id) ON DELETE NO ACTION,
        CONSTRAINT CHK_License_CatalogOrCustom CHECK (
            (catalog_license_id IS NOT NULL AND custom_name IS NULL) OR
            (catalog_license_id IS NULL AND custom_name IS NOT NULL)
        ),
        CONSTRAINT CHK_License_Qty CHECK (qty >= 0),
        CONSTRAINT CHK_License_Billing CHECK (billing_cycle IN ('monthly','one_time'))
    );
    CREATE INDEX IX_ScopingProjectLicenses_project ON dbo.ScopingProjectLicenses (scoping_project_id, sort_order);
END;
GO
