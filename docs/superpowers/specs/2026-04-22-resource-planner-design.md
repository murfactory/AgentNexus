# Resource Planner — Design

**Datum:** 2026-04-22
**Branch:** `feature/resource-planner`
**Sync-Partner:** Projektplaner-Session (paralleles Feature, Migration 024 als Vorbedingung)
**Obsidian Sync-File:** `02 Projekte/Beruflich/Intern/Solution Nexus/Features/Ressourcenplanung/Ressourcenplanung.md`

## 1. Scope & Kernbegriffe

### Ziel

Neues Tile **`resource-planner`** für Manager und PMs zur wöchentlichen Tages-Allokation von Mitarbeitern auf Projekte (aus dem parallel entwickelten Projektplaner) über 4 bis 12 Wochen. Ergänzt durch fünf Konsument-Integrationen im bestehenden Workspace-Feature, durch die der einzelne Mitarbeiter seine Planungsdaten sieht und Abwesenheit self-service pflegen kann.

### Nicht-Ziele

- Kein Zeiterfassungs-Ersatz — das bestehende `time-tracking-panel` bleibt unverändert. Eine Allokation sagt aus, was geplant ist; gebuchte Stunden sagen aus, was tatsächlich gemacht wurde.
- Keine Projektphasen-/Milestone-Pflege — das lebt im Projektplaner.
- Kein Reporting-/BI-Tool — Retrospektive über historische Plandaten ist out-of-scope.

### Kernbegriffe

- **Allocation** — Row in `ResourceAllocations`: Mitarbeiter × Woche × Projekt/Abwesenheit × Tage.
- **Assignment-Gruppe** — mehrere Allocation-Rows mit gemeinsamer `assignment_group_id`, entstanden aus einer Range-Eingabe über mehrere Wochen.
- **Planbares Projekt** — `Projects.status ∈ { planned, active }`.
- **Cut-Off** — Ab Montag 00:00 der laufenden Woche sind Vorwochen für alle außer `admin` read-only.

### Scope-Cuts (bewusst nicht im MVP)

- PDF-/Excel-Export der Wochensicht.
- Stunden-Granularität unter halben Tagen.
- Drag-Resize auf Balken direkt im Gantt (stattdessen dialog-basierte Range-Eingabe).
- Plan-Snapshots / Plan-Versionierung.

## 2. Datenmodell

### Migration 025 — `ResourceAllocations` (neue Tabelle)

```sql
CREATE TABLE ResourceAllocations (
    id                  UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    user_id             INT NOT NULL,
    project_id          UNIQUEIDENTIFIER NULL,
    allocation_type     NVARCHAR(32) NOT NULL DEFAULT 'project',
                        -- project | vacation | sick | holiday | training | internal
    week_start          DATE NOT NULL,
    days                DECIMAL(3,1) NOT NULL,
    assignment_group_id UNIQUEIDENTIFIER NULL,
    note                NVARCHAR(500) NULL,
    created_by          INT NOT NULL,
    created_at          DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    updated_at          DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT FK_Alloc_User      FOREIGN KEY (user_id) REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
    CONSTRAINT FK_Alloc_Project   FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
    CONSTRAINT FK_Alloc_Creator   FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id),
    CONSTRAINT CK_Alloc_Days      CHECK (days >= 0.5 AND days <= 5.0),
    CONSTRAINT CK_Alloc_DaysHalf  CHECK (days * 2 = FLOOR(days * 2)),
    CONSTRAINT CK_Alloc_Monday    CHECK (DATEDIFF(day, '2000-01-03', week_start) % 7 = 0), -- 2000-01-03 war Montag, session-unabhängig
    CONSTRAINT CK_Alloc_ProjectId CHECK (
        (allocation_type = 'project' AND project_id IS NOT NULL) OR
        (allocation_type <> 'project' AND project_id IS NULL)
    )
);

CREATE INDEX IX_Alloc_UserWeek    ON ResourceAllocations(user_id, week_start);
CREATE INDEX IX_Alloc_ProjectWeek ON ResourceAllocations(project_id, week_start) WHERE project_id IS NOT NULL;
CREATE INDEX IX_Alloc_Group       ON ResourceAllocations(assignment_group_id) WHERE assignment_group_id IS NOT NULL;
```

### Read-Abhängigkeiten zum Projektplaner-Schema (Migration 024, liefert Projektplaner-Session)

- `Projects(id, name, customer_id, status, manager_id, start_date, end_date, devops_project_name, budget_amount, budget_hours, phase_template_version)` — Picker im Range-Dialog filtert nach `status ∈ { planned, active }`.
- `ProjectTeamMembers(project_id, user_id, project_role)` — Lookup für Team-Member-Warnung und pm-Rolle-Check.
- `ProjectMilestones(project_id, name, due_date, type)` — nur für Workspace-Integrationen 4.1 (Sidebar) und 4.5 (Milestones als Todos).

### Einziger Schreibzugriff auf Projektplaner-Schema

- `POST /api/resource-planner/team-members` fügt idempotent in `ProjectTeamMembers` ein, wenn der Manager via Warn-Dialog "Als Team-Member hinzufügen" bestätigt. Default `project_role = 'consultant'`. Im Sync-File an Projektplaner-Session kommuniziert.

### Keine Overbooking-Constraint auf DB-Ebene

Soft-Warning ist UI-Regel, nicht DB-Regel. DB erlaubt Summen > 5 Tage pro User × Woche, Server berechnet Warnungen zur Response.

### Stub-Modus für Parallel-Entwicklung

Solange Migration 024 nicht live ist, nutzt Resource Planner `features/resource-planner/lib/stubs/projects-stub.ts` mit 3–5 Test-Projekten, aktiviert via `RESOURCE_PLANNER_USE_STUB=1` in `.env.local`. Wenn 024 live ist, Flag entfernen, echte Queries greifen.

### Keine Mirror-Tabelle für Workspace-Konsumenten

Die fünf Workspace-Integrationen lesen direkt aus `ResourceAllocations` + `Projects` + `ProjectTeamMembers` + `ProjectMilestones`.

## 3. UI — Resource Planner (Manager-Tile)

### Route und Einstieg

- Route: `/resource-planner`
- Page: `app/[locale]/resource-planner/page.tsx`, Schutz durch `TileGuard tileKey="resource-planner"` + Rollen-Check (`admin | manager`, oder `user` mit mindestens einem `ProjectTeamMembers.project_role = 'pm'`).
- Tile-Registrierung auf der Landing mit Kalender-Icon und amber-Akzent.

### Layout (folgt Page-Layout-Contract)

- Volle Seitenbreite, kein Outer-Wrapper mit `max-w-*`.
- Back-Button, Settings-Button und User-Anzeige aus globaler `shared/components/top-bar.tsx`. Page darf nichts davon rendern.
- Page-Titel via `usePageTitle("📅 Resource Planner")` im Client-Component.
- Full-Screen-Shell-Höhe: `h-[calc(100vh-3.5rem-2.5rem)]` (TopBar 3.5rem + FeedbackFooter 2.5rem). Gantt scrollt intern.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  [Zoom: 4W | 12W ▼]  [KW 18 2026 ◀ ▶]  [Filter ▼]  [⚠ 2 Überbuchungen]  [+] │
├─────────────────────────────────────────────────────────────────────────────┤
│               │ KW 18 │ KW 19 │ KW 20 │ KW 21 │ KW 22 │ KW 23 │ KW 24 │ ... │
├───────────────┼───────┼───────┼───────┼───────┼───────┼───────┼───────┼─────┤
│ 👤 Max M.     │ ██░░░ │ ██░░░ │ ███░░ │ ███░░ │ ████▲ │ ███░░ │ ░░░░░ │     │
│   Sparkasse   │  3d   │  3d   │  3d   │  3d   │  3d   │  3d   │       │     │
│   Drenker     │       │       │  2d   │  2d   │  3d ⚠ │  2d   │       │     │
├───────────────┼───────┼───────┼───────┼───────┼───────┼───────┼───────┼─────┤
│ 👤 Anna K.    │ ██░░░ │ ░░░░░ │ ██░░░ │ ██░░░ │ ██░░░ │ ░░░░░ │ ░░░░░ │     │
│   Urlaub      │       │ 5d 🌴 │       │       │       │       │       │     │
│   Sparkasse   │  2d   │       │  2d   │  2d   │  2d   │       │       │     │
└───────────────┴───────┴───────┴───────┴───────┴───────┴───────┴───────┴─────┘
```

### Komponenten

- `ResourcePlannerHeader` — Zoom-Toggle (4W/12W), Wochen-Navigation (◀/▶ + "Heute"), Filter-Dropdown, Überbuchungs-Badge, Plus-Button.
- `ResourceGanttGrid` — Hauptkomponente, virtualized list für Zeilen, Zeilen = Mitarbeiter, Spalten = Wochen.
- `WeekCell` — pro Allocation ein farbiges Segment, Höhe ∝ Tage an 5. Klick = Detail-Popover, Doppelklick = Quick-Add.
- `AssignmentDialog` (Radix) — Kern des Editings:
  - Mitarbeiter-Combobox (alle `WorkspaceUsers`, filterbar).
  - Typ-Toggle: **Projekt** oder **Abwesenheit**.
  - Projekt-Combobox (nur `planned | active`) mit Team-Member-Warnung.
  - Abwesenheits-Typ-Select (`vacation | sick | holiday | training | internal`).
  - Von-KW / Bis-KW (zwei Week-Picker).
  - Tage pro Woche (Stepper 0.5–5.0).
  - Notiz (optional).
  - Save erzeugt N Rows mit gemeinsamer `assignment_group_id`.
- `OverbookingBanner` — oben sichtbar, klickbar, springt auf betroffene Zeilen.
- `TeamMemberWarning` (inline im AssignmentDialog) — "X ist kein Team-Member von Projekt Y. [Als Team-Member hinzufügen] [Trotzdem zuweisen]".

### Farbsystem

- Projekte: `Projects.color` falls vorhanden, sonst Hash(name) → stabile Farbe.
- Abwesenheiten fest: `vacation` = amber, `sick` = rot, `holiday` = grau, `training` = cyan, `internal` = violet.

### Filter-Dropdown

- Nach Kunde, nach Projekt-Status, nach Team-Mitglied, "Nur meine Projekte" (als pm).

## 4. UI — Workspace-Integrationen (Mitarbeiter-Seite)

Fünf Berührungspunkte, alle read-only außer Self-Service-Abwesenheit. Manager-Gesamtsicht bleibt strikt im Resource-Planner-Tile; der Workspace ist persönlich, auch für Manager.

### 4.1 Neuer Tab "📅 Meine Woche"

- Position: 7. Tab in `app/[locale]/workspace/page.tsx`.
- Komponente: `features/workspace/components/my-week-panel.tsx`.
- Mini-Gantt, nur eigene Zeile, 4 Wochen default (Toggle 4W/12W).
- Read-only bei `allocation_type = 'project'`.
- Button "Abwesenheit eintragen" öffnet `AssignmentDialog` mit fixierter User = self + Typ = Abwesenheit.
- Eigene Abwesenheits-Einträge editierbar bis Cut-Off greift.
- Sidebar "Anstehende Milestones" (max 5, aus `ProjectMilestones` der Projekte mit eigener Allokation).

### 4.2 Dashboard-Widget "Meine Auslastung"

- Position: neue Sektion in `dashboard-panel.tsx`, über den bestehenden KPI-Cards.
- 4 Kapazitätsbalken (aktuelle + nächste 3 Wochen), farbig unterteilt nach Projekt.
- Über 5d → rot + Warn-Icon.
- Klick auf Balken → springt in "Meine Woche" auf diese KW.

### 4.3 Projects-Panel: Legacy + Projektplaner nebeneinander

Zwei Sektionen untereinander mit sichtbarem Trenner:

- "Meine Workspace-Projekte" (Legacy, unverändert).
- "Meine Projekte aus Projektplaner" — `Projects` JOIN (`ProjectTeamMembers` OR `EXISTS ResourceAllocations`) mit `user_id = self`. Zeile zeigt: Projekt-Name, Kunde, aktuelle Phase, nächster Milestone, eigene Allokation dieser Woche.
- **Keine** Cross-Write, **keine** Vereinheitlichung der ID-Welten (`INT` Legacy vs. `UNIQUEIDENTIFIER` neu). Code-Kommentar markiert Migrations-Kandidat.

### 4.4 Time-Tracking-Panel: Projekt-Dropdown-Priorisierung

Im bestehenden Time-Entry-Dialog:

- Projekt-Dropdown bekommt zwei Sektionen: "Diese Woche geplant" (aus eigenen Allocations der aktuellen KW) und "Alle anderen".
- Buchung auf ein nicht-geplantes Projekt → dezenter Info-Hinweis, kein Block.
- **Kein** Write zurück in `ResourceAllocations`. Plan ≠ Buchung.

### 4.5 Todos-Panel: Milestones als Reminder

- Neue Sektion "Milestones" über echten Todos.
- Read-only, nicht erledigbar/löschbar, anderer Rand/Icon.
- Quelle: `ProjectMilestones` mit `due_date` in nächsten 14 Tagen aus zugewiesenen Projekten.
- Klick springt in "Meine Woche".

### Rollen-Verhalten im Workspace

| Rolle                        | Meine Woche | Dashboard-Widget | Projekte-Panel        | Time-Tracking-Hint | Todos-Milestones |
|------------------------------|-------------|------------------|-----------------------|--------------------|------------------|
| `user` ohne Allocations      | leer + Urlaub-Button | leer | nur Legacy            | kein Hint          | leer             |
| `user` mit Allocations       | aktiv       | aktiv            | beide Sektionen       | aktiv              | aktiv            |
| `manager`/`admin`            | persönliche Sicht wie `user` | wie `user` | wie `user`     | wie `user`         | wie `user`       |

## 5. API

Alle unter `app/api/resource-planner/` (Auth über `auth()` + RBAC-Check je Endpoint) bzw. `app/api/workspace/my-*` (nur Auth-Check).

### Lese-Endpoints

- `GET /api/resource-planner/allocations?from=&to=&user_ids=&project_ids=` — liefert `{ allocations, overbookings }`; Server berechnet Überbuchungen. RBAC: admin/manager = alle, pm = eigene Projekte + self, user = self only.
- `GET /api/resource-planner/projects-picker` — `Projects` mit `status ∈ { planned, active }`, Flag `is_team_member` für aktuellen User. Nutzt Stub-Layer wenn Flag gesetzt.
- `GET /api/resource-planner/milestones-upcoming?user_id=&days=14` — für Sidebar + Todos.

### Schreib-Endpoints

- `POST /api/resource-planner/assignments` — Body `{ user_id, project_id|null, allocation_type, from_week, to_week, days_per_week, note? }`. Erzeugt N Rows mit gemeinsamer `assignment_group_id`. Response `{ assignment_group_id, allocation_ids }`.
- `PATCH /api/resource-planner/allocations/:id` — Body `{ days?, note? }`. Einzelne Woche überschreiben. `assignment_group_id` bleibt erhalten.
- `DELETE /api/resource-planner/allocations/:id` — einzelne Woche löschen.
- `DELETE /api/resource-planner/assignments/:group_id` — ganze Gruppe löschen.
- `POST /api/resource-planner/team-members` — Cross-Feature Convenience, idempotenter Insert in `ProjectTeamMembers`, default `project_role='consultant'`. RBAC: admin/manager/pm des Projekts.

### Workspace-Konsumenten-Endpoints

- `GET /api/workspace/my-week?from=&weeks=` — eigene Allocations + Milestones.
- `GET /api/workspace/my-utilization` — 4 Wochen ab aktueller KW, Summe + Breakdown pro Projekt.
- `GET /api/workspace/my-projects-from-planner` — `Projects` JOIN Team-Member ODER Allocation für self.
- `GET /api/workspace/time-tracking-suggestions` — Projekte mit Allocation in aktueller KW für self.

### Fehler-Codes

- `400` — ungültiger Input (`from_week > to_week`, `days` nicht 0.5er).
- `403` — RBAC-Verletzung.
- `409` — Cut-Off-Verletzung (UI reagiert spezifisch).
- `422` — Consistency-Check-Fehler (z.B. `allocation_type='vacation'` mit `project_id`).
- **Überbuchung ist kein Fehler** — `overbooking_warning`-Feld im Response.

## 6. Permissions & Tile-Registrierung

### Migration 025 seed-Sektion

- `WorkspaceTilePermissions`: für User mit `role ∈ { admin, manager }` → `is_visible=1`, `is_enabled=1`; alle anderen → `0/0`. Der Insert-Block muss als MERGE/IF-NOT-EXISTS formuliert sein, damit frische DBs und Re-Runs beide sauber durchlaufen (Muster wie `009_seed_admin_users.sql`). Admin-User-Creation passiert nicht hier — das bleibt bei Migration 009.
- Tile-Registry: Eintrag für `resource-planner` (Label, Icon, Route, Default-Rolle) in der bestehenden Tile-Metadaten-Liste.

### Page-Schutz (defense-in-depth)

- Server-seitig in der Page: `requireTileAccess("resource-planner")` + Rollen-Check. Sonst `accessDenied`.
- API-seitig in jedem `/api/resource-planner/*`-Endpoint derselbe Check. Die `/api/workspace/my-*`-Endpoints prüfen nur, dass der User eingeloggt ist.

### Rollen-Matrix (endgültig)

| Aktion                                                     | admin | manager | user (pm)                 | user        |
|------------------------------------------------------------|-------|---------|---------------------------|-------------|
| Resource-Planner-Tile sehen                                | ✅    | ✅      | ✅                        | ❌ (default) |
| Alle Mitarbeiter alloziert sehen                           | ✅    | ✅      | ✅ (nur eigene Projekte)  | ❌          |
| Allokation anlegen/ändern                                  | ✅    | ✅      | ✅ (nur eigene Projekte)  | ❌          |
| Team-Member aus Resource-Planner hinzufügen                | ✅    | ✅      | ✅ (nur eigene Projekte)  | ❌          |
| Vergangene KWs editieren (Cut-Off-Override)                | ✅    | ❌      | ❌                        | ❌          |
| "Meine Woche" im Workspace sehen                           | ✅    | ✅      | ✅                        | ✅          |
| Self-Service Abwesenheit eintragen                         | ✅    | ✅      | ✅                        | ✅          |

## 7. Rollout, Tests, Risiken

### Rollout-Reihenfolge

1. Projektplaner-Session liefert Migration 024 + Schema-Stub.
2. Migration 025 (Resource Planner) direkt auf Prod (Staging-DB aktuell tot, siehe Projekt-Memory).
3. Resource-Planner-Tile als MVP-PR deployen (Gantt + Assignment-Dialog + Soft-Warning + Cut-Off), ohne Workspace-Integrationen.
4. Workspace-Integration 4.1 (Meine Woche) als eigenes PR-Paket.
5. Workspace-Integrationen 4.2–4.5 in einem weiteren PR, teilen sich die `/api/workspace/my-*`-Endpoints.

### Manuelle Test-Checkliste

- Resource Planner: Range-Assignment über 4 Wochen, einzelne Woche überschreiben, ganze Gruppe löschen.
- Soft-Warning: 3+3 Tage in eine Woche, rot + Banner, trotzdem speicherbar.
- Cut-Off: Manager versucht Vorwoche zu editieren → 409; Admin klappt.
- Team-Member-Hinzufügen: Allokation ohne Membership → Warnung → "Hinzufügen" → Warnung verschwindet.
- Workspace "Meine Woche": non-manager einloggen, Urlaub eintragen, Milestones-Sidebar prüfen.
- Dashboard-Widget: 4 Balken stimmen mit Gantt-Summen überein.
- RBAC: user ohne pm-Rolle sieht Tile nicht; admin kann freischalten.

### Risiken und Behandlung

| Risiko                                                           | Umgang im MVP                                                                                                       |
|------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------|
| Migration 024 verspätet                                          | Stub-Modus + Tile-Flag auf Landing erst nach 024 freischalten.                                                      |
| Legacy-Workspace-Projekte (INT) vs. neue Projekte (UUID)         | Dualität im Projects-Panel sichtbar, **keine** Migration jetzt. Code-Kommentar als Migrations-Kandidat.             |
| Konflikt bei `POST /api/resource-planner/team-members`           | Im Sync-File dokumentiert, idempotent. Projektplaner-Session entscheidet, ob sie denselben Endpoint exposed.        |
| Performance bei 50+ Mitarbeitern × 12 Wochen                     | Virtualized-List im Frontend, API gibt nur Range zurück — eine Query-Roundtrip, indexiert auf `(user_id, week_start)`. |
| Azure Foundry-Regel                                              | Feature nutzt keine LLM-Calls → nicht betroffen.                                                                     |
| Staging-DB Free Tier tot                                         | Migration + Tests direkt auf Prod (bestätigtes Pattern).                                                             |
| Überbuchungs-Berechnung inkonsistent                             | Server berechnet, Client rendert; kein Client-seitiges Nachzählen.                                                  |

### YAGNI / Folge-Pakete (nicht im MVP)

- Plan-Snapshots für historische Retro-Auswertungen.
- Multi-Tenant / Team-Trennung.
- Automatische Kapazitäts-Kalkulation aus Urlaubskontingenten.
- Drag-Resize auf Gantt-Balken.
- PDF-/Excel-Export.
- Legacy-Workspace-Projekt-Migration auf `Projects`-Schema.
