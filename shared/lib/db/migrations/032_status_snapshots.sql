-- 032_status_snapshots.sql
-- Append-only audit log of status reports. Each Speichern-Klick im Status-Tab
-- erzeugt eine Zeile. Edit/Delete sind weder im Repo noch in der API erlaubt
-- (Beweisdokument für Kunden-Diskussionen).

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ProjectStatusSnapshots')
BEGIN
  CREATE TABLE ProjectStatusSnapshots (
    id              BIGINT IDENTITY(1,1) PRIMARY KEY,
    project_id      UNIQUEIDENTIFIER NOT NULL,
    report_date     DATE NOT NULL,

    overall_status   NVARCHAR(10) NOT NULL,
    overall_note     NVARCHAR(MAX) NULL,
    schedule_status  NVARCHAR(10) NOT NULL,
    schedule_note    NVARCHAR(MAX) NULL,
    budget_status    NVARCHAR(10) NOT NULL,
    budget_note      NVARCHAR(MAX) NULL,
    scope_status     NVARCHAR(10) NOT NULL,
    scope_note       NVARCHAR(MAX) NULL,
    resources_status NVARCHAR(10) NOT NULL,
    resources_note   NVARCHAR(MAX) NULL,

    completed_bullets NVARCHAR(MAX) NULL,
    upcoming_bullets  NVARCHAR(MAX) NULL,

    created_by INT NOT NULL,
    created_at DATETIME2 NOT NULL CONSTRAINT DF_PSS_created_at DEFAULT GETUTCDATE(),

    ppt_blob_status  NVARCHAR(20) NOT NULL CONSTRAINT DF_PSS_blob_status DEFAULT 'pending',
    ppt_blob_path    NVARCHAR(500) NULL,
    ppt_render_error NVARCHAR(MAX) NULL,

    CONSTRAINT FK_PSS_Project FOREIGN KEY (project_id) REFERENCES Projects(id),
    CONSTRAINT FK_PSS_User    FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id)
  );

  CREATE INDEX IX_PSS_project_date ON ProjectStatusSnapshots(project_id, report_date DESC, created_at DESC);
  CREATE INDEX IX_PSS_blob_pending ON ProjectStatusSnapshots(ppt_blob_status) WHERE ppt_blob_status <> 'stored';
END
