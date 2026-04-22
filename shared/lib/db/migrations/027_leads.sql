-- =============================================
-- 027: Leads Tile — Base schema (M1)
-- 4 tables for sales lead tracking: Leads, LeadContacts,
-- LeadResearchReports, LeadStageHistory. Seeds tile-permission
-- row for existing admin users (non-admins opt-in via admin UI).
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('Leads') AND type = 'U')
BEGIN
    CREATE TABLE Leads (
        id              UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        company_name    NVARCHAR(200)    NOT NULL,
        website         NVARCHAR(400)    NULL,
        industry        NVARCHAR(120)    NULL,
        employee_range  NVARCHAR(40)     NULL,
        country         NVARCHAR(80)     NULL,
        hq_city         NVARCHAR(120)    NULL,
        stage           TINYINT          NOT NULL DEFAULT 0,
        close_reason    NVARCHAR(40)     NULL,
        owner_user_id   INT              NOT NULL,
        is_private      BIT              NOT NULL DEFAULT 0,
        notes_md        NVARCHAR(MAX)    NULL,
        enrichment_json NVARCHAR(MAX)    NULL,
        enriched_at     DATETIME2        NULL,
        created_by      INT              NOT NULL,
        created_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        updated_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_Leads_Owner FOREIGN KEY (owner_user_id) REFERENCES WorkspaceUsers(id),
        CONSTRAINT FK_Leads_Creator FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_Leads_Stage CHECK (stage BETWEEN 0 AND 9),
        CONSTRAINT CK_Leads_CloseReason CHECK (
            close_reason IS NULL
            OR (stage = 9 AND close_reason IN ('Lost','Withdrawn','NoDecision'))
        )
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Leads_Stage' AND object_id = OBJECT_ID('Leads'))
    CREATE INDEX IX_Leads_Stage ON Leads(stage);
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Leads_Owner' AND object_id = OBJECT_ID('Leads'))
    CREATE INDEX IX_Leads_Owner ON Leads(owner_user_id);
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Leads_Updated' AND object_id = OBJECT_ID('Leads'))
    CREATE INDEX IX_Leads_Updated ON Leads(updated_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('LeadContacts') AND type = 'U')
BEGIN
    CREATE TABLE LeadContacts (
        id          UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        lead_id     UNIQUEIDENTIFIER NOT NULL,
        name        NVARCHAR(200)    NOT NULL,
        role        NVARCHAR(120)    NULL,
        email       NVARCHAR(200)    NULL,
        phone       NVARCHAR(60)     NULL,
        linkedin    NVARCHAR(400)    NULL,
        is_primary  BIT              NOT NULL DEFAULT 0,
        note        NVARCHAR(1000)   NULL,
        created_at  DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        updated_at  DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_LeadContacts_Lead FOREIGN KEY (lead_id) REFERENCES Leads(id) ON DELETE CASCADE
    );
END
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_LeadContacts_Lead' AND object_id = OBJECT_ID('LeadContacts'))
    CREATE INDEX IX_LeadContacts_Lead ON LeadContacts(lead_id);
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('LeadResearchReports') AND type = 'U')
BEGIN
    CREATE TABLE LeadResearchReports (
        id              UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        lead_id         UNIQUEIDENTIFIER NOT NULL,
        structured_json NVARCHAR(MAX)    NULL,
        narrative_md    NVARCHAR(MAX)    NULL,
        flow_run_id     NVARCHAR(128)    NULL,
        model           NVARCHAR(80)     NULL,
        status          NVARCHAR(20)     NOT NULL,
        error_message   NVARCHAR(MAX)    NULL,
        generated_by    INT              NOT NULL,
        generated_at    DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_LeadResearchReports_Lead FOREIGN KEY (lead_id) REFERENCES Leads(id) ON DELETE CASCADE,
        CONSTRAINT FK_LeadResearchReports_User FOREIGN KEY (generated_by) REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_LeadResearchReports_Status CHECK (status IN ('queued','running','done','failed'))
    );
END
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_LeadResearchReports_Lead' AND object_id = OBJECT_ID('LeadResearchReports'))
    CREATE INDEX IX_LeadResearchReports_Lead ON LeadResearchReports(lead_id, generated_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('LeadStageHistory') AND type = 'U')
BEGIN
    CREATE TABLE LeadStageHistory (
        id            UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        lead_id       UNIQUEIDENTIFIER NOT NULL,
        from_stage    TINYINT          NULL,
        to_stage      TINYINT          NOT NULL,
        close_reason  NVARCHAR(40)     NULL,
        changed_by    INT              NOT NULL,
        changed_at    DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_LeadStageHistory_Lead FOREIGN KEY (lead_id) REFERENCES Leads(id) ON DELETE CASCADE,
        CONSTRAINT FK_LeadStageHistory_User FOREIGN KEY (changed_by) REFERENCES WorkspaceUsers(id)
    );
END
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_LeadStageHistory_Lead' AND object_id = OBJECT_ID('LeadStageHistory'))
    CREATE INDEX IX_LeadStageHistory_Lead ON LeadStageHistory(lead_id, changed_at DESC);
GO

-- Seed tile permission for all existing admins (non-admins opt-in via admin UI)
IF EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceTilePermissions') AND type = 'U')
BEGIN
    INSERT INTO WorkspaceTilePermissions (user_id, tile_key, is_enabled, is_visible)
    SELECT u.id, 'leads', 1, 1
    FROM WorkspaceUsers u
    WHERE u.role = 'admin'
      AND NOT EXISTS (
          SELECT 1 FROM WorkspaceTilePermissions p
          WHERE p.user_id = u.id AND p.tile_key = 'leads'
      );
END
GO
