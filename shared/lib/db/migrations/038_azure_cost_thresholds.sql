-- Migration 038: AzureCostThresholds
-- Singleton-Konfig (1 Zeile mit id=1) für Cost-Alerts auf der /azure-costs Page.
-- - eur_limit  + eur_enabled:  feuert wenn MTD-Total >= eur_limit
-- - delta_pct  + delta_enabled: feuert wenn (MTD - prevMonth)/prevMonth*100 >= delta_pct
-- Dedup pro Schwelle + Monat erfolgt über Notifications.source_id ('eur:YYYY-MM' bzw. 'delta:YYYY-MM').

IF OBJECT_ID('dbo.AzureCostThresholds', 'U') IS NULL
BEGIN
    CREATE TABLE AzureCostThresholds (
        id            INT            NOT NULL PRIMARY KEY,
        eur_limit     DECIMAL(10,2)  NULL,
        eur_enabled   BIT            NOT NULL DEFAULT 0,
        delta_pct     DECIMAL(5,2)   NULL,
        delta_enabled BIT            NOT NULL DEFAULT 0,
        updated_by    NVARCHAR(255)  NULL,
        updated_at    DATETIME2      NOT NULL DEFAULT GETUTCDATE()
    );

    -- Singleton row (id=1) erzwingt: nur eine Konfig
    INSERT INTO AzureCostThresholds (id, eur_limit, eur_enabled, delta_pct, delta_enabled)
    VALUES (1, NULL, 0, NULL, 0);

    PRINT 'Created table AzureCostThresholds with default singleton row';
END
ELSE
BEGIN
    PRINT 'Table AzureCostThresholds already exists - skipped';
END
