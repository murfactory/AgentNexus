# Projektplaner — Design Spec (V1)

**Status:** Draft → pending User-Review
**Datum:** 2026-04-23
**Branch:** `feature/projektplaner`
**Sister-Feature:** Resource Planner (bereits live auf main, PR #90). Shared-Schema-Owner: dieses Feature.
**Author:** Claude + Jonas

---

## 1. Kontext und Motivation

Projektleiter (PMs) von ERP-Projekten bei RSM arbeiten heute mit Excel-Templates (`ProjektPlan_Template.xlsx`, `RSM - BC Project plan - Template - Planner.xlsx`) für die Phasen-Planung und füllen den wöchentlichen Status Report (`RSM_Microsoft_Weekly_StatusReport.pptx`) manuell mit Daten aus Azure DevOps, dem Projektplan und manuellen Notizen. Das ist fehleranfällig, zeitraubend, und es fehlt ein Überblick über mehrere parallele Projekte.

Der **Projektplaner** ersetzt diesen Workflow durch ein integriertes Tile im Solution Nexus:
- Multi-Projekt-Wochenstrahl mit den fünf ERP-Phasen (Mobilization, Design, Implementation, Deployment, Go-Live)
- Strukturierte Erfassung der wöchentlichen Status-Ampel, Decisions, Risks, Activities
- PPT-Export mit Auto-Befüllung aus Projektplan + DevOps + Manuellem

Resource Planner (Sister-Feature, schon live) liefert dem Projektplaner die Auslastungs-Daten für die Team-Picker-UI. Der Projektplaner liefert dem Resource Planner die `Projects`-Tabelle + PM-Milestones für dessen Kontext-Anzeige.

### Nord-Stern für V1
Ein PM kann ein Projekt in unter 10 Minuten vollständig anlegen (Phasen, Milestones, Team), pflegt in 5 Minuten pro Woche den Status, und exportiert den fertigen PPT-Report mit einem Klick.

### Was heute fehlt
- Keine `Projects`-Tabelle in der DB — nur Stubs im Resource Planner (`features/resource-planner/lib/stubs/projects-stub.ts`)
- Keine Zentrale für ERP-Phasen-Template und Weekly-Status-Daten
- Keine PPT-Generation im System
- Resource Planner's `projects-source.ts` liest auf `Projects`/`ProjectTeamMembers`/`ProjectMilestones` — noch im Stub-Fallback weil Tabellen fehlen

---

## 2. Scope

### In-Scope (V1, Big Bang — User hat "A" gewählt)

1. **Migration 028** — Shared `Projects` + sechs PM-spezifische Satelliten-Tabellen
2. **Tile `projektplaner`** (Label: "Projektplaner") im Tile-Registry, default `manager + admin`
3. **Routes** unter `/de/projektplaner` (Liste) + `/de/projektplaner/projekte/[id]` (Detail mit 3 Tabs)
4. **Multi-Projekt-Übersicht** (Liste) mit einem Single-Lane-Gantt pro Projekt
5. **Projekt-Detail** mit 5-Lane-Timeline, Drag-Handles + Click-to-Edit-Popover, Milestone-Chips, Team-Panel mit Auslastungs-Badge aus Resource Planner
6. **Status-Tab** mit Ampel-Erfassung (5 Zeilen), Weekly-Activities-Bullets, Report-KW-Picker für Historie
7. **Logs-Tab** mit Decision-Log und Risk-Log, inline-editierbar
8. **PPT-Export** via `docxtemplater` (Haupt-Slides) + `@svgdotjs/svg.js` + `sharp` (Timeline-SVG → PNG)
9. **Master-Template im Repo** unter `features/projektplaner/templates/weekly-status.pptx`
10. **DevOps-Auto-Pull** für Activity-Slide via existierendem `features/devops/` Client
11. **Shared-Lib** `shared/lib/planner/` mit `getResourceAvailability()` + `getProjectContext()` für Cross-Feature-Reads
12. **Convenience-Endpoint** `POST /api/projektplaner/projekte/[id]/team-members` für Resource Planner's "Als Team-Member hinzufügen"-Flow

### Out-of-Scope (explizit)

- **Ressourcen-Allokation editieren** — Resource-Planner-exklusiv, Projektplaner zeigt nur read-only Badges
- **Time Tracking** — bleibt im Workspace
- **Gantt-Task-Abhängigkeiten** — nicht in den Templates, nicht gebaut
- **Cross-Projekt-Decision/Risk-Views** — per-Projekt genügt
- **Report-Historie als eigene Page** — nur via Report-KW-Picker in Tab "Status"
- **Custom Phase-Templates** (z.B. "waterfall-v2") — `phase_template_version` vorgesehen, aber V1 hardcoded `erp-v1`
- **DB-Upload des PPT-Masters per Workspace** — V1 Repo-File, später migrierbar

---

## 3. Daten-Modell (Migration 028)

### 3.1 Shared-Schema (von Resource Planner lesbar)

```sql
CREATE TABLE Projects (
    id                      UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    name                    NVARCHAR(200) NOT NULL,
    customer_id             UNIQUEIDENTIFIER NULL,
    status                  NVARCHAR(32) NOT NULL DEFAULT 'active',
                            -- planned | active | paused | done | archived
    manager_id              INT NULL,
    start_date              DATE NULL,
    end_date                DATE NULL,
    color                   NVARCHAR(20) NULL,              -- hex e.g. #38bdf8 (used by Resource Planner)
    devops_project_name     NVARCHAR(200) NULL,
    devops_area_path        NVARCHAR(400) NULL,
    budget_amount           DECIMAL(18,2) NULL,
    budget_hours            INT NULL,
    phase_template_version  NVARCHAR(20) NOT NULL DEFAULT 'erp-v1',
    created_at              DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    updated_at              DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT FK_Projects_Customer FOREIGN KEY (customer_id) REFERENCES Customers(id),
    CONSTRAINT FK_Projects_Manager  FOREIGN KEY (manager_id)  REFERENCES WorkspaceUsers(id)
);
CREATE INDEX IX_Projects_Status  ON Projects(status);
CREATE INDEX IX_Projects_Manager ON Projects(manager_id);
```

**`color`-Feld** ist Resource-Planner-Requirement (siehe `features/resource-planner/lib/projects-source.ts:41`). NVARCHAR(20) reicht für Hex-Strings.

### 3.2 PM-Tool-eigen (von Resource Planner für Warn-UI + Kontext lesbar)

```sql
CREATE TABLE ProjectTeamMembers (
    id            INT IDENTITY PRIMARY KEY,
    project_id    UNIQUEIDENTIFIER NOT NULL,
    user_id       INT NOT NULL,
    project_role  NVARCHAR(32) NOT NULL,  -- pm | po | consultant | dev | tester
    added_at      DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT UQ_PTM UNIQUE (project_id, user_id),
    CONSTRAINT FK_PTM_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
    CONSTRAINT FK_PTM_User    FOREIGN KEY (user_id)    REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
    CONSTRAINT CK_PTM_Role CHECK (project_role IN ('pm','po','consultant','dev','tester'))
);

CREATE TABLE ProjectPhases (
    id            INT IDENTITY PRIMARY KEY,
    project_id    UNIQUEIDENTIFIER NOT NULL,
    phase_key     NVARCHAR(32) NOT NULL,
                  -- mobilization | design | implementation | deployment | go-live
    start_week    DATE NOT NULL,   -- Monday of start KW
    end_week      DATE NOT NULL,   -- Monday of end KW
    CONSTRAINT UQ_PP UNIQUE (project_id, phase_key),
    CONSTRAINT FK_PP_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
    CONSTRAINT CK_PP_Phase CHECK (phase_key IN ('mobilization','design','implementation','deployment','go-live')),
    CONSTRAINT CK_PP_Range CHECK (end_week >= start_week),
    CONSTRAINT CK_PP_Monday_Start CHECK (DATEDIFF(day, '2000-01-03', start_week) % 7 = 0),
    CONSTRAINT CK_PP_Monday_End   CHECK (DATEDIFF(day, '2000-01-03', end_week)   % 7 = 0)
);

CREATE TABLE ProjectMilestones (
    id            INT IDENTITY PRIMARY KEY,
    project_id    UNIQUEIDENTIFIER NOT NULL,
    name          NVARCHAR(200) NOT NULL,
    due_date      DATE NOT NULL,
    type          NVARCHAR(32) NOT NULL DEFAULT 'custom',
                  -- code-freeze | mock-go-live | go-live | workshop | cutover | custom
    note          NVARCHAR(500) NULL,
    CONSTRAINT FK_PM_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
    CONSTRAINT CK_PM_Type CHECK (type IN ('code-freeze','mock-go-live','go-live','workshop','cutover','custom'))
);
CREATE INDEX IX_ProjectMilestones_Due ON ProjectMilestones(due_date);
```

### 3.3 Pure PM-Tool (Resource Planner liest nur letzte `overall_status`-Zeile)

```sql
CREATE TABLE ProjectWeeklyStatus (
    id                INT IDENTITY PRIMARY KEY,
    project_id        UNIQUEIDENTIFIER NOT NULL,
    report_date       DATE NOT NULL,               -- Monday of report KW
    overall_status    NVARCHAR(16) NOT NULL,       -- green | yellow | red
    overall_note      NVARCHAR(MAX) NULL,
    schedule_status   NVARCHAR(16) NOT NULL,
    schedule_note     NVARCHAR(MAX) NULL,
    budget_status     NVARCHAR(16) NOT NULL,
    budget_note       NVARCHAR(MAX) NULL,
    scope_status      NVARCHAR(16) NOT NULL,
    scope_note        NVARCHAR(MAX) NULL,
    resources_status  NVARCHAR(16) NOT NULL,
    resources_note    NVARCHAR(MAX) NULL,
    completed_bullets NVARCHAR(MAX) NULL,          -- JSON array of strings
    upcoming_bullets  NVARCHAR(MAX) NULL,          -- JSON array of strings
    created_by        INT NOT NULL,
    created_at        DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    updated_at        DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT UQ_PWS UNIQUE (project_id, report_date),
    CONSTRAINT FK_PWS_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
    CONSTRAINT FK_PWS_Creator FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id),
    CONSTRAINT CK_PWS_Status_Overall   CHECK (overall_status   IN ('green','yellow','red')),
    CONSTRAINT CK_PWS_Status_Schedule  CHECK (schedule_status  IN ('green','yellow','red')),
    CONSTRAINT CK_PWS_Status_Budget    CHECK (budget_status    IN ('green','yellow','red')),
    CONSTRAINT CK_PWS_Status_Scope     CHECK (scope_status     IN ('green','yellow','red')),
    CONSTRAINT CK_PWS_Status_Resources CHECK (resources_status IN ('green','yellow','red')),
    CONSTRAINT CK_PWS_Monday CHECK (DATEDIFF(day, '2000-01-03', report_date) % 7 = 0)
);

CREATE TABLE ProjectDecisions (
    id               INT IDENTITY PRIMARY KEY,
    project_id       UNIQUEIDENTIFIER NOT NULL,
    decision_text    NVARCHAR(500) NOT NULL,
    details          NVARCHAR(MAX) NULL,
    assignee_user_id INT NULL,
    due_date         DATE NULL,
    ado_id           INT NULL,
    status           NVARCHAR(16) NOT NULL DEFAULT 'open',  -- open | closed
    closed_at        DATETIME2 NULL,
    created_by       INT NOT NULL,
    created_at       DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT FK_PD_Project  FOREIGN KEY (project_id)       REFERENCES Projects(id) ON DELETE CASCADE,
    CONSTRAINT FK_PD_Assignee FOREIGN KEY (assignee_user_id) REFERENCES WorkspaceUsers(id),
    CONSTRAINT FK_PD_Creator  FOREIGN KEY (created_by)       REFERENCES WorkspaceUsers(id),
    CONSTRAINT CK_PD_Status CHECK (status IN ('open','closed'))
);

CREATE TABLE ProjectRisks (
    id               INT IDENTITY PRIMARY KEY,
    project_id       UNIQUEIDENTIFIER NOT NULL,
    risk_text        NVARCHAR(500) NOT NULL,
    details          NVARCHAR(MAX) NULL,
    impact           NVARCHAR(16) NOT NULL DEFAULT 'medium',  -- low | medium | high
    mitigation       NVARCHAR(MAX) NULL,
    assignee_user_id INT NULL,
    ado_id           INT NULL,
    status           NVARCHAR(16) NOT NULL DEFAULT 'open',    -- open | mitigated | closed
    created_by       INT NOT NULL,
    created_at       DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT FK_PR_Project  FOREIGN KEY (project_id)       REFERENCES Projects(id) ON DELETE CASCADE,
    CONSTRAINT FK_PR_Assignee FOREIGN KEY (assignee_user_id) REFERENCES WorkspaceUsers(id),
    CONSTRAINT FK_PR_Creator  FOREIGN KEY (created_by)       REFERENCES WorkspaceUsers(id),
    CONSTRAINT CK_PR_Impact CHECK (impact IN ('low','medium','high')),
    CONSTRAINT CK_PR_Status CHECK (status IN ('open','mitigated','closed'))
);
```

### 3.4 Back-fill: Resource Planner FK

Migration 028 fügt den FK `ResourceAllocations.project_id → Projects.id` hinzu, den Migration 027 absichtlich offen gelassen hat:

```sql
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Alloc_Project')
    ALTER TABLE ResourceAllocations
      ADD CONSTRAINT FK_Alloc_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE;
```

### 3.5 Tile-Seeding

```sql
MERGE WorkspaceTilePermissions AS t
USING (
    SELECT u.id AS user_id,
           CASE WHEN u.role IN ('admin','manager') THEN 1 ELSE 0 END AS enabled
    FROM WorkspaceUsers u
) AS s
ON (t.user_id = s.user_id AND t.tile_key = 'projektplaner')
WHEN NOT MATCHED THEN
    INSERT (user_id, tile_key, is_enabled, is_visible)
    VALUES (s.user_id, 'projektplaner', s.enabled, s.enabled);
```

---

## 4. UI — Routes und Pages

### 4.1 `/de/projektplaner` — Multi-Projekt-Übersicht

- **Layout:** Full-Width, subtrahiert TopBar (3.5rem) + FeedbackFooter (2.5rem) → `h-[calc(100vh-3.5rem-2.5rem)]` (Page-Layout-Contract Regel 5)
- **Header-Zeile:** KW-Zoom-Buttons (4 / 13 / 26 / 52), Jahr-Navigator, Status-Filter (default: `planned+active`), Customer-Filter, Manager-Filter, Such-Feld, `+ Neues Projekt`
- **Body:** Links sticky Spalte mit pro Projekt 1 Zeile (Name, Kunde, Manager-Avatar, aktuelle Ampel-Dot). Rechts Wochenstrahl-Header (KW-Nummern) + pro Projekt eine Single-Lane mit 5 Phase-Bars hintereinander. Milestones als Rauten oberhalb der Lane mit Tooltip. Aktuelle KW als vertikale rote Linie.
- **Click auf Projekt-Zeile** → Navigation auf Detail-Seite
- **Keine Inline-Edits** auf dieser Page

### 4.2 `/de/projektplaner/projekte/[id]` — Projekt-Detail

Drei Tabs via `?tab=timeline|status|logs` (URL-persistent).

#### Tab `timeline` (Default)
- Fünf horizontale Lanes (Mobilization/Design/Implementation/Deployment/Go-Live)
- Phase-Bar per Lane mit:
  - **Drag-Handles** an Anfang/Ende (verschiebt auf KW-Raster, snaps to Monday)
  - **Click auf Bar** → Popover mit Start-KW / End-KW Dropdowns (präzise Einstellung)
  - **Empty Lane** zeigt "Phase noch nicht geplant" + "+"-Button → öffnet Popover
- **Milestone-Sidebar links** mit Chips für die 6 Typen (Code-Freeze, Mock-Go-Live, Go-Live, Workshop, Cutover, Custom) — Drag-to-Canvas ODER Klick-auf-Woche + "+"
- **Milestone-Rauten** auf X-Achse oberhalb der Lanes, Klick öffnet Detail-Popover (Name, Date, Type, Note, Delete)
- **Team-Panel rechts unten:** `ProjectTeamMembers` mit Add-Button (User-Picker). Pro Person: Name, project_role, Auslastungs-Badge ("4.5d/5d KW17") aus `getResourceAvailability()`
- **Einstellungen-Button** oben rechts öffnet Drawer mit Stammdaten-Edit

#### Tab `status`
- **Datumspicker für Report-KW** oben (default: aktuelle KW, bleibt read-only falls KW in Vergangenheit)
- **Fünf Ampel-Zeilen** (Overall, Schedule, Budget, Scope, Resources) mit grün/gelb/rot-Toggle + Textarea
- **Weekly-Activities:** zwei Bullet-Listen "Completed this week" + "Upcoming next week" mit +/- Buttons
- **Buttons unten:** *Speichern*, *Export Weekly Status Report (PPT)*

#### Tab `logs`
- **Sektion "Decisions":** Tabelle mit inline-Edit. Spalten: Decision, Details, Assignee, Due, ADO, Status. Filter open/closed/alle.
- **Sektion "Risks":** Tabelle mit inline-Edit. Spalten: Risk, Impact, Mitigation, Assignee, ADO, Status.
- Neue Zeilen per "+"-Button unter jeder Sektion.

### 4.3 Projekt-Stammdaten-Drawer

Aus Detail-Seite per Settings-Icon. Felder: Name, Customer (dropdown), Manager (dropdown), Status, Start/End, Color (Farbwähler), DevOps-Project-Name, DevOps-Area-Path, Budget-Amount, Budget-Hours. Löschen mit Confirm (nur `manager_id` oder Admin).

### 4.4 TopBar-Titel

`usePageTitle("Projektplaner")` auf List-Page. Auf Detail: `usePageTitle(project.name)` — Kontextname.

---

## 5. API-Routes

Alle Routes prüfen `auth()` + `requireTileAccess("projektplaner")` (außer als Kommentar vermerkt).

### 5.1 Projekt-CRUD

- `GET  /api/projektplaner/projekte?status=planned,active&customer_id=...&manager_id=...&q=...`
- `POST /api/projektplaner/projekte` — body: `{ name, customer_id?, manager_id?, status?, start_date?, end_date?, color? }` → returns new project
- `GET  /api/projektplaner/projekte/[id]` — full project with phases, milestones, team, latest status
- `PATCH /api/projektplaner/projekte/[id]` — update stammdaten
- `DELETE /api/projektplaner/projekte/[id]` — only `manager_id` or admin; cascades via FKs

### 5.2 Phasen

- `PUT /api/projektplaner/projekte/[id]/phases` — body: array of `{ phase_key, start_week, end_week }`. Upsert-semantic (UQ auf `project_id, phase_key`). Phases that exist and aren't in payload are deleted.

### 5.3 Milestones

- `POST   /api/projektplaner/projekte/[id]/milestones` — body: `{ name, due_date, type, note? }`
- `PATCH  /api/projektplaner/projekte/[id]/milestones/[milestoneId]`
- `DELETE /api/projektplaner/projekte/[id]/milestones/[milestoneId]`

### 5.4 Team-Members

- `GET    /api/projektplaner/projekte/[id]/team-members`
- `POST   /api/projektplaner/projekte/[id]/team-members` — body: `{ user_id, project_role? (default: consultant) }`. **Dieser Endpoint dient auch dem Resource Planner als Convenience-Write via shared-lib — siehe Abschnitt 8.**
- `PATCH  /api/projektplaner/projekte/[id]/team-members/[userId]` — update role
- `DELETE /api/projektplaner/projekte/[id]/team-members/[userId]`

### 5.5 Weekly Status

- `GET  /api/projektplaner/projekte/[id]/weekly-status/[reportDate]` — single row
- `GET  /api/projektplaner/projekte/[id]/weekly-status?limit=10` — history list (recent N)
- `PUT  /api/projektplaner/projekte/[id]/weekly-status/[reportDate]` — upsert (UQ `project_id, report_date`)
- `POST /api/projektplaner/projekte/[id]/weekly-status/[reportDate]/export` — PPT stream (see Section 6)

### 5.6 Decisions + Risks

- `GET  /api/projektplaner/projekte/[id]/decisions?status=open|closed|all`
- `POST /api/projektplaner/projekte/[id]/decisions`
- `PATCH /api/projektplaner/projekte/[id]/decisions/[decisionId]`
- `DELETE /api/projektplaner/projekte/[id]/decisions/[decisionId]`
- Analog für `risks`

### 5.7 Cross-Feature-Reads

- `GET /api/projektplaner/resource-availability?user_ids=1,2,3&week_from=2026-04-20&week_to=2026-05-11`
  → `week_from`/`week_to` sind YYYY-MM-DD Montag-Daten (konsistent mit Shared-Lib-Signatur in 8.1 und mit `ResourceAllocations.week_start`). Returns per-user per-week days-allocated + absence flags. Consumed by Team-Panel in Timeline-Tab.

### 5.8 DevOps-Proxy (für Activity-Slide)

- `GET /api/projektplaner/projekte/[id]/devops-activity` → reads `Projects.devops_project_name` + `devops_area_path`, calls existing `features/devops/` client, returns work items grouped by area-path.

---

## 6. PPT-Export Pipeline

### 6.1 Master-Template

File: `features/projektplaner/templates/weekly-status.pptx` — Kopie von `C:\Users\37761\Downloads\ProjektPlan_Template\RSM_Microsoft_Weekly_StatusReport.pptx` mit Platzhaltern, die von `docxtemplater-pptx-module` ersetzt werden:

| Placeholder | Ersatz |
|---|---|
| `{projectName}` | `Projects.name` |
| `{clientName}` | `Customers.name` oder "Internal" |
| `{reportDate}` | Formatted DD.MM.YYYY |
| `{reportWeek}` | "KW NN" |
| `{timelineImage}` | Generated PNG |
| `{overallStatus}` / `{overallNote}` ... ×5 | From ProjectWeeklyStatus |
| `{#completed}{.}{/completed}` | Loop über JSON-Array |
| `{#upcoming}{.}{/upcoming}` | Loop |
| `{#activities}` | Loop über DevOps-Work-Items (Area, Title, Id, State, Assignee) |
| `{#decisionsOpen}` / `{#decisionsClosed}` | Loop |
| `{#risksOpen}` | Loop |
| `{budgetAmount}` / `{budgetUsed}` / `{budgetRemaining}` | Projects + optional DevOps aggregate |

Das Template wird einmalig manuell mit Word/PowerPoint angelegt (Platzhalter in Textfeldern platzieren).

### 6.2 Timeline-SVG → PNG

Modul: `features/projektplaner/lib/export/timeline-renderer.ts`
- Input: `ProjectPhases[]`, `ProjectMilestones[]`, `currentWeek`
- Output: PNG Buffer, Dimensions matching the placeholder-shape in the template (fixed: 860×220 pixel)
- Library: `@svgdotjs/svg.js` für SVG-Build + `sharp` für rasterization (sharp ist bereits im Projekt via diagram-generator)
- Phasen-Farben: aus einer zentralen Map `ERP_PHASE_COLORS` — `mobilization: #3B82F6, design: #8B5CF6, implementation: #10B981, deployment: #F59E0B, go-live: #EF4444`
- Milestones: Rauten oberhalb mit Label. Aktuelle KW: rote vertikale Linie

### 6.3 Export-Flow

1. `POST /api/projektplaner/projekte/[id]/weekly-status/[reportDate]/export`
2. Lade Projekt, Phasen, Milestones, ProjectWeeklyStatus, Decisions (open+closed), Risks (open), DevOps-Items (falls konfiguriert)
3. Render Timeline-PNG
4. Lade Master-Template (Buffer aus Repo-File)
5. `docxtemplater` fill mit Data-Object + `imageModule` für `timelineImage`
6. Generate PPTX Buffer
7. Return mit `Content-Disposition: attachment; filename="WeeklyStatus_<project>_<reportDate>.pptx"`

### 6.4 Fehlende Daten

Modal vor Export-Call wenn:
- Keine `ProjectPhases` → "Timeline leer"
- Keine `ProjectWeeklyStatus` für gewählte KW → "Status nicht erfasst"
- Kein `devops_project_name` → "Activity-Slide wird ohne DevOps-Daten exportiert"

User entscheidet "Trotzdem exportieren" oder "Abbrechen".

### 6.5 Libraries (neu im Projekt)

Zu `package.json` hinzufügen:
- `docxtemplater` (^3.x)
- `docxtemplater-pptx-module` (oder äquivalent — final im Plan festlegen, Lib-Research)
- `pizzip` (^3.x) — Dependency für docxtemplater
- `@svgdotjs/svg.js` (^3.x) — nur für timeline-renderer
- `sharp` ist bereits vorhanden (genutzt von diagram-generator)

---

## 7. Access Control & Permissions

### 7.1 Tile-Level

- Default `manager + admin`-Role aktiviert + sichtbar via Migration 028 Seed
- Admin kann pro User an/aus im Settings → Admin → Kacheln (wie alle anderen Tiles)

### 7.2 Aktionen innerhalb des Tiles

| Aktion | Wer darf |
|---|---|
| Projekt anlegen | `manager`, `admin` |
| Projekt editieren (Stammdaten, Phasen, Milestones, Team) | Projekt-`manager_id` oder `admin` |
| Projekt löschen | Projekt-`manager_id` oder `admin` |
| Weekly-Status schreiben | Projekt-`manager_id`, Projekt-Team-Member mit `project_role = 'pm'`, oder `admin` |
| Decisions/Risks editieren | Projekt-Team-Member oder `admin` |
| PPT exportieren | Projekt-Team-Member oder `admin` (alle mit Tile-Zugang können lesen+exportieren) |

Server-seitige Checks in allen Mutation-Endpoints. Defense-in-depth im UI (Buttons ausblenden).

### 7.3 Resource-Planner-Integration

Resource Planner's "Als Team-Member hinzufügen"-Button (aus RP-Session dokumentiert) ruft über `shared/lib/planner/` → `POST /api/projektplaner/projekte/[id]/team-members`. Dieser Endpoint akzeptiert den Call wenn der aufrufende User `manager` oder `admin` ist (globale Rolle), ODER er bereits `project_role='pm'` für dieses Projekt hat. Default `project_role='consultant'`. Owner der Tabelle bleibt eindeutig Projektplaner.

---

## 8. Cross-Feature-Integration

### 8.1 Shared-Lib: `shared/lib/planner/`

Zwei reine Read-Funktionen, konsumiert von beiden Features (nicht vom jeweils fremden DB-Access):

```ts
// shared/lib/planner/resource-availability.ts
export async function getResourceAvailability(
  userIds: number[],
  weekFrom: string,  // YYYY-MM-DD Monday
  weekTo: string,    // YYYY-MM-DD Monday
): Promise<ResourceAvailabilityEntry[]>;
// reads ResourceAllocations, groups by user_id × week_start, returns total days per bucket

// shared/lib/planner/project-context.ts
export async function getProjectContext(
  projectIds: string[],
): Promise<ProjectContextEntry[]>;
// reads Projects + current-week ProjectPhase + next ProjectMilestone + latest ProjectWeeklyStatus
```

### 8.2 Resource Planner's bestehende Erwartung

`features/resource-planner/lib/projects-source.ts` liest bereits:
- `SELECT p.id, p.name, c.name AS customer_name, p.color, p.status ...` → **`color` ist Pflicht in meinem Schema** ✓ (siehe 3.1)
- `ProjectTeamMembers` mit `project_role` ✓
- `ProjectMilestones(id, project_id, name, due_date, type)` ✓

Sobald Migration 028 live ist, kippt Resource Planner automatisch von Stub auf echte Daten — die Auto-Detection `projectsTableExists()` prüft das.

### 8.3 Resource Planner Stub-Abschaltung

Nach Deployment von 028: env-var `RESOURCE_PLANNER_USE_STUB` kann entfernt werden. Keine Code-Änderung an RP nötig.

---

## 9. Implementation Order und Risiken

### 9.1 Vorschlagene Reihenfolge (finaler Plan folgt in `writing-plans`-Schritt)

1. **Migration 028 schreiben + lokal durchlaufen** — unblockt alles andere, freut Resource Planner
2. **DB-Client-Layer** (`features/projektplaner/lib/db/*-repo.ts`) — Pool-Queries pro Tabelle
3. **API-Routes** (CRUD für Projekt, Phasen, Milestones, Team, Status, Decisions, Risks)
4. **Shared-Lib** `shared/lib/planner/` — Resource-Availability-Read und Project-Context-Read
5. **UI-Pages** (Liste, Detail mit 3 Tabs, Drawer) — Frontend kann parallel zu 3/4 beginnen sobald erste Endpoints stehen
6. **Timeline-SVG-Renderer + PPT-Export** — isoliertes Modul, ans Ende
7. **Tile-Registry-Eintrag + Tile-Guard** — kleine Schritte parallel
8. **Manuelle Tests** — lokal gegen nexus-prod, anschließend Staging (falls Quota wieder da)

### 9.2 Bekannte Risiken

| Risiko | Mitigation |
|---|---|
| **`docxtemplater-pptx-module` Limitation bei dynamic shapes** — Tabellen-Loops funktionieren, komplexe Shape-Manipulation evtl. nicht | Nur Text-Placeholder + `imageModule` für Timeline. Keine Shape-Geometrie-Manipulation. |
| **Timeline-PNG-Position im Template** — Pixel-genau platzieren | Einmalig im Template manuell messen, Dimensionen im Renderer hardcoden |
| **DevOps-PAT-Rate-Limit bei vielen Projekten** | DevOps-Activity-Pull ist on-demand pro Export — kein Bulk |
| **Migration 028 gegen nexus-prod riskant** | Lokal erst gegen Staging (falls wieder verfügbar) oder mit Dry-Run gegen prod-Kopie |
| **Resource-Planner-Stub wird vergessen abzuschalten** | Doc im PR: `RESOURCE_PLANNER_USE_STUB`-Env entfernen nach Deploy |
| **Cross-Feature-Deadlock** | Shared-Lib-Funktionen sind pure Reads, keine Transaktions-Overlaps |

### 9.3 Out-of-Scope-Erinnerung

Wird in PR-Description + Issue-Template aufgenommen: Resource-Allocation-Edit, Task-Dependencies, Time-Tracking, Cross-Project-Decision-Views sind bewusst NICHT Teil von V1.

---

## 10. Verifikations-Strategie

Kein Auto-Test-Suite-Support im Repo (siehe CLAUDE.md). Verifikation manuell:

1. **Lokal (`SKIP_AUTH=true`, nexus-prod)** — CRUD-Flow durchtesten, PPT-Export per Screenshot validieren
2. **Playwright-Script** `test-projektplaner.mjs` analog zu `test-login.mjs` — Screenshots von List + Detail + Export-Download
3. **PPT-Manual-Review** — generierte Datei in PowerPoint öffnen, mit Original-Template visuell abgleichen
4. **Resource-Planner-Regression** — nach Migration 028: Resource Planner soll plötzlich echte Projekte statt Stubs zeigen. Kontroll-Check am Dashboard-Tile.

---

## 11. Deployment-Plan

Entsprechend User-Memory `deploy_prod_directly`:

1. Merge PR in `main` → Staging deployt automatisch
2. Migration 028 auf nexus-staging via `/api/migrate` ausführen (falls Staging-Quota zurück)
3. Migration 028 auf nexus-prod via `/api/migrate` ausführen
4. `gh workflow run deploy.yml -f environment=production`
5. Smoke-Test auf beiden Umgebungen
6. Env-Var `RESOURCE_PLANNER_USE_STUB` aus App-Service entfernen (Prod + Staging)

---

## 12. Open Items

- Auswahl der konkreten pptx-Template-Engine: `docxtemplater-pptx-module` vs. `easy-template-x` vs. manuelle `pizzip`-XML-Manipulation — wird im Implementation-Plan durch Micro-Research entschieden
- Timeline-PNG-Slot-Dimensionen — nach manueller Template-Vermessung fixen
- Phase-Farben final festzurren (siehe 6.2 — Draft-Werte). Ggf. mit RSM-UI-Design-Skill abgleichen

---

**Sister-Session-Sync:** Diese Spec ist die Antwort auf alle in `[Obsidian]/02 Projekte/Beruflich/Intern/Solution Nexus/Features/Ressourcenplanung/Ressourcenplanung.md` gestellten Fragen. Shared-Schema stabil.
