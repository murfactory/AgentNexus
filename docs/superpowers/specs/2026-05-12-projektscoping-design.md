# Projektscoping (Neues Projekt) — Phase 1 Design

**Datum:** 2026-05-12
**Status:** Draft → User-Review
**Scope:** Phase 1 — Erfassung (Scope-Catalog + Projekt-Shell) + Admin-UI
**Ursprung:** RSM-US-Excel `Scope & Estimate - v20.xlsm` (Pre-Sale-Scoping- & Pricing-Engine für D365 BC).

---

## 1. Motivation & Ausgangslage

RSM nutzt heute eine Excel-Datei (`Scope & Estimate - v20.xlsm`) für die Pre-Sale-Erfassung von BC-Projekten. Die Excel deckt 12 Sheets ab: Scope-Checkliste (~180 BC-Funktionen), technische Anpassungen, Migration, Lizenzen, Accelerators, Budget-Berechnung, 5-Year-TCO, Timeline und Kunden-Slides. Sie ist Single-Source-of-Truth für Angebote, Implementations-Scoping und nachgelagerte DevOps-Projekt-Anlage.

Im Nexus existieren bereits passende Folge-Features (Projektplaner, Resource-Planner, DevOps, Knowledge Base, Doc-Generator), die alle die existierende Tabelle [`Projects`](shared/lib/db/workspace-schema.sql) als Kunden-Projekt-Entität verwenden. Was fehlt, ist der **Pre-Sale-Front-End-Eintrittspunkt**: Erfassung & Persistierung eines Projekt-Scopes, von dem aus alles andere abzweigt.

Diese Spec beschreibt **Phase 1**. Phase 1 liefert bewusst nur die Erfassungs-Grundlage; Pricing, Migration, Timeline, Export und Cross-Feature-Brücken folgen in späteren Phasen.

## 2. Phase-1-Scope

**In Scope:**

- Neue Dashboard-Kachel "Neues Projekt", Feature unter `features/projektscoping/`, Routen unter `/[locale]/projektscoping`.
- Multi-Region-Catalog (Seeds: US, DE) für BC-Funktionen, gruppiert in Group → Section → Item, persistiert in der DB.
- Liste von Scoping-Projekten + Anlage + Bearbeitung.
- Beim Anlegen wird sowohl ein `Projects`-Datensatz als auch ein 1:1-Sidecar-Datensatz `ScopingProjects` erzeugt (siehe §4.2).
- Pro Projekt: Header (Name, Region, Status, Owner) + Scope-Checkliste mit ~180 Items.
- Pro Item editierbar: `In Scope` (Bool), `Integration` (Bool), `Standard Workflow` (Bool), `Comments` (Freitext).
- Admin-UI unter `/[locale]/settings/scope-catalog` für CRUD über Groups, Sections, Items (pro Region).

**Out of Scope (für spätere Phasen):**

- Pricing-Engine: Detail Budget, Summarized Budget, Admin Fee (5 %), 5-Year-TCO.
- Lizenz-Modul: Licensing, Licensing Compare.
- Accelerator-Pricing.
- Technical-Sheet (Modifications/Integrations/Reports/Workflows).
- Migration-Plan.
- Timeline / Gantt.
- Slide-Export, PPTX/PDF/Excel.
- Cross-Feature-Brücken: DevOps-Push, Knowledge-Lookup, Projektplaner/Resource-Planner-Übergabe, Doc-Generator-Integration.
- AI-Features (Tile-AI-Settings-Eintrag wird vorbereitet, aber nicht aktiv genutzt).
- DE-Übersetzung der Catalog-Items (Items bleiben Englisch, BC-Fachtermini).
- Versionierung des Catalogs (nur Soft-Delete via `is_active`).
- Verknüpfung eines neuen Scope-Datensatzes mit einem **bereits existierenden** `Projects` (Phase 1: nur paarweise Anlage).

## 3. Architektur-Übersicht

Drei Schichten, alle entlang existierender Nexus-Patterns:

1. **DB (Azure SQL):** 4 neue Catalog-Tabellen + 1 Sidecar-Tabelle (`ScopingProjects`) zum bestehenden `Projects` + 1 Verbindungs-Tabelle (`ScopingProjectItems`). Lazy-Materialisierung von Per-Projekt-Items.
2. **API (`app/api/projektscoping/*`):** REST-Endpoints für Projekt-CRUD und Catalog-CRUD. Auth via bestehendem `auth()`-Pattern, Tile-Access via `requireTileAccess('projektscoping')`, Admin-Routes via `requireAdmin()`.
3. **UI (`features/projektscoping/*`):** Client-Komponenten für Liste, Detail und Admin. `next-intl` für i18n (DE-Default, EN-Mirror). Page-Layout-Contract aus [CLAUDE.md](CLAUDE.md) strikt eingehalten.

**Datenfluss:**

- Lesen: API joint `ScopingProjects` × `Projects` × (lazy gemerged mit `ScopingProjectItems`) × Catalog. Output ist ein Group→Section→Item-Tree.
- Schreiben: Toggle/Edit → `PATCH /projects/[id]/items/[catalogItemId]`. Server `UPSERT` auf `ScopingProjectItems`. Auto-Save mit 500ms-Debounce bei Comments, sofort bei Toggles.

## 4. Datenmodell

**Naming-Konvention (an existierendes DB-Schema angelehnt):** Tabellen in PascalCase, Spalten in snake_case (so wie `Projects`, `WorkspaceTodos`, `SwarmWorkspaces`).

### 4.1 Catalog-Tabellen

```sql
CREATE TABLE ScopeCatalogGroups (
  id INT IDENTITY(1,1) PRIMARY KEY,
  region NVARCHAR(8) NOT NULL,          -- 'US' | 'DE'
  code NVARCHAR(64) NOT NULL,            -- z.B. 'order-to-cash'
  name NVARCHAR(255) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BIT NOT NULL DEFAULT 1,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_ScopeCatalogGroups_region_code UNIQUE (region, code)
);
CREATE INDEX IX_ScopeCatalogGroups_region_active
  ON ScopeCatalogGroups(region, is_active);

CREATE TABLE ScopeCatalogSections (
  id INT IDENTITY(1,1) PRIMARY KEY,
  group_id INT NOT NULL
    REFERENCES ScopeCatalogGroups(id),
  code NVARCHAR(64) NOT NULL,            -- z.B. 'sales-ar'
  name NVARCHAR(255) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  default_multiplier DECIMAL(6,3) NOT NULL DEFAULT 0,
  is_active BIT NOT NULL DEFAULT 1,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_ScopeCatalogSections_group_code UNIQUE (group_id, code)
);
CREATE INDEX IX_ScopeCatalogSections_group_active
  ON ScopeCatalogSections(group_id, is_active);

CREATE TABLE ScopeCatalogItems (
  id INT IDENTITY(1,1) PRIMARY KEY,
  section_id INT NOT NULL
    REFERENCES ScopeCatalogSections(id),
  code NVARCHAR(64) NOT NULL,
  name NVARCHAR(255) NOT NULL,
  description NVARCHAR(MAX) NULL,
  multiplier DECIMAL(6,3) NOT NULL DEFAULT 0,
  default_in_scope BIT NOT NULL DEFAULT 0,
  is_active BIT NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_ScopeCatalogItems_section_code UNIQUE (section_id, code)
);
CREATE INDEX IX_ScopeCatalogItems_section_active
  ON ScopeCatalogItems(section_id, is_active);
```

Hard-Delete ist auf allen drei Catalog-Ebenen per FK-Constraint verhindert (keine `ON DELETE CASCADE`, weil `ScopingProjectItems.catalog_item_id` referenziert). Admin-DELETE-Endpunkte machen ausschließlich Soft-Delete (`is_active = 0`).

### 4.2 Sidecar zu Projects + Item-Daten

**Wichtig:** Die zentrale Kunden-Projekt-Tabelle heißt `Projects` (UUID-PK, in Migration 028 erstellt und in Migration 029 zur Single-Source-of-Truth für Workspace/Projektplaner/Resource-Planner gemacht; die ältere `WorkspaceProjects`-Tabelle wurde dabei gedroppt). Spalten: `id UNIQUEIDENTIFIER PK DEFAULT NEWID()`, `name NVARCHAR(200)`, `description NVARCHAR(1000) NULL`, `is_internal BIT`, `customer_id UNIQUEIDENTIFIER NULL`, `status NVARCHAR(32) CHECK IN ('planned','active','paused','done','archived')`, `manager_id INT FK→WorkspaceUsers(id)`, weitere PM-Felder (start/end_date, budget, devops_*, phase_template_version). Kein `created_by` — Creator-Tracking machen wir im Sidecar.

```sql
CREATE TABLE ScopingProjects (
  id INT IDENTITY(1,1) PRIMARY KEY,
  project_id UNIQUEIDENTIFIER NOT NULL UNIQUE
    REFERENCES Projects(id) ON DELETE CASCADE,
  region NVARCHAR(8) NOT NULL,           -- 'US' | 'DE', immutable nach Anlage
  status NVARCHAR(32) NOT NULL DEFAULT 'draft',
                                          -- 'draft'|'in_review'|'won'|'lost'|'archived'
                                          -- unabhängig vom Projects.status-Set!
  created_by NVARCHAR(255) NOT NULL,     -- user email (Projects hat kein created_by)
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_ScopingProjects_status ON ScopingProjects(status);

CREATE TABLE ScopingProjectItems (
  id INT IDENTITY(1,1) PRIMARY KEY,
  scoping_project_id INT NOT NULL
    REFERENCES ScopingProjects(id) ON DELETE CASCADE,
  catalog_item_id INT NOT NULL
    REFERENCES ScopeCatalogItems(id),
  in_scope BIT NOT NULL DEFAULT 0,
  integration BIT NOT NULL DEFAULT 0,
  standard_workflow BIT NOT NULL DEFAULT 0,
  comments NVARCHAR(MAX) NULL,
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_ScopingProjectItems UNIQUE (scoping_project_id, catalog_item_id)
);
```

**Anker an `Projects`:** `ScopingProjects` ist 1:1 zu `Projects`. Die Anlage eines neuen Projektscopes erzeugt **paarweise** einen `Projects`-Datensatz (für Name, Beschreibung, künftige Budget-/Manager-/DevOps-Felder, mit Default-`status = 'planned'`) und einen `ScopingProjects`-Datensatz (für Region, Scoping-Status, Creator, künftige Pricing-Felder). Damit ist die Brücke zu Projektplaner, Resource-Planner und Time-Tracking nativ vorhanden, ohne dass diese Features sofort angepasst werden müssen.

**Zwei unabhängige Status-Sets:** `Projects.status` (PM-Lifecycle: planned/active/paused/done/archived) und `ScopingProjects.status` (Pre-Sale-Lifecycle: draft/in_review/won/lost/archived) entwickeln sich getrennt. Phase-1-Annahme: Beide werden manuell durch den User gepflegt. Cross-Status-Automatik (z.B. „bei `won` → Projects auf `active`") ist Phase-2-Logik.

**Access-Modell:** Wie `Projects` selbst sind beide Tabellen **global geteilt** (kein per-User-Scoping). Zugriff wird ausschließlich über `requireTileAccess('projektscoping')` gegated. Das ist konsistent mit dem Pattern der existierenden Workspace-Features (Projektplaner, Resource-Planner).

### 4.3 Designentscheidungen

- **Region als String** (`'US'|'DE'`) statt FK auf eine eigene `Regions`-Tabelle. Nur zwei Werte, kein Bedarf an Metadaten pro Region.
- **Status-Set:** `draft`, `in_review`, `won`, `lost`, `archived`. Soft-Delete = `archived`. Hard-Delete in Phase 1 nicht möglich. Wenn ein ScopingProject hard-deletet werden soll (Test-Daten etc.), passiert das per DB-Eingriff, nicht per UI.
- **Lazy-Materialisierung:** `ScopingProjectItems`-Rows entstehen nur bei tatsächlichem Touch (Toggle oder Comment). Beim Lesen wird mit Catalog gejoint, ungetouchte Items zeigen Catalog-Defaults. Vorteile: schlanke Tabelle, neue Catalog-Items erscheinen automatisch in bestehenden Projekten ohne Backfill.
- **Region-Immutabilität:** `region` ist bei Anlage required; spätere PATCH-Versuche werden serverseitig still ignoriert.
- **Catalog-Items bleiben Englisch** (BC-Fachtermini wie "General Ledger", "Sales Order Management"). Übersetzung optional via späterer `name_de`-Spalte.
- **Catalog-Versionierung:** Nicht in Phase 1. Items haben nur `is_active`. Wenn ein Item-Name geändert wird, ändert sich das in allen Projekten — bewusst, weil bei Catalog-Anpassungen üblicherweise alle Projekte den neuen Stand reflektieren sollen.
- **Soft-Delete auf allen drei Catalog-Ebenen:** Items, Sections, Groups haben jeweils `is_active`. Admin-UI hat einen „Inaktive anzeigen"-Toggle.

## 5. UI / Komponenten

### 5.1 Routing & Tile

- Dashboard-Tile: **„Neues Projekt"** (Icon `FilePlus2` aus `lucide-react`). Tile-Registry-Eintrag mit `tileKey: 'projektscoping'`. Klick → Projekt-Liste.
- Routen (Plural-Konvention):

```text
/[locale]/projektscoping                       — Scoping-Projekt-Liste
/[locale]/projektscoping/[id]                  — Projekt-Detail
/[locale]/settings/scope-catalog               — Admin-Übersicht
/[locale]/settings/scope-catalog/items/[id]    — Admin-Item-Edit
```

`[id]` ist die `ScopingProjects.id`.

### 5.2 Page: Scoping-Projekt-Liste

- `usePageTitle("Projekte")`. Volle Seitenbreite (`p-6`, kein Outer-Max-Width-Wrapper).
- Header-Row mit Suchfeld (clientseitig auf `name` und `region`) und Button „+ Neues Projekt".
- Anlage-Dialog: `Name` (required, 1–200, weil `Projects.name` NVARCHAR(200) ist), `Beschreibung` (optional, NVARCHAR(1000)), `Region` (Radio US/DE, Default DE). Submit → `POST /projects` legt **paarweise** `Projects` (mit `status='planned'`) + `ScopingProjects` (mit `status='draft'`, `created_by=session.user.email`) an → Navigation auf Detailseite.
- Liste: Card-Grid (Tailwind, dark theme entlang `bg-[#1a1d21]` / `border-[#2d3136]`), pro Card `Name | Region-Badge | Status-Badge | Updated`. Sortiert nach `ScopingProjects.updated_at DESC`. Klick → Detail.
- Leerer Zustand: Hint-Text + zentraler Button.

### 5.3 Page: Projekt-Detail

- `usePageTitle(project.name)`.
- Header-Strip:
  - Inline-editierbarer Name (Click-to-Edit, Enter speichert `Projects.name`).
  - Status-Dropdown (`Select` aus `shared/components/ui/`).
  - Region-Badge (read-only).
  - Counter: `<inScopeCount> von <totalItems> Items in Scope` (live).
- Body: Akkordeon pro Group.
  - Group-Header zeigt Group-Name + `[X/Y in Scope]`.
  - Im aufgeklappten Zustand: Sektionen als Sub-Heading + Item-Rows.
  - Item-Row: `Name`, Toggle `In Scope` (Switch), Checkbox `Integration`, Checkbox `Standard Workflow`, Button öffnet Comment-Popover (mit Notiz-Icon, gefüllt wenn Comment vorhanden).
- Auto-Save:
  - Toggles/Checkboxes → sofort.
  - Comments → 500ms-Debounce nach letzter Eingabe.
  - Optimistic-UI auf Toggles; bei Server-Error toast + Rollback.
- Footer: Button „Projekt archivieren" → Confirm-Dialog → setzt Status `archived` (kein Hard-Delete).

### 5.4 Page: Admin Catalog-Übersicht

- Nur für `requireAdmin()` sichtbar (Server-Check), zusätzlich Client-Guard mit `accessDenied`-Screen falls direkt aufgerufen.
- Region-Tabs `US | DE`.
- Drei Sub-Tabs: `Groups`, `Sections`, `Items`. Jeder Tab hat einen Switch „Inaktive anzeigen" (default aus).
  - Groups: Tabelle `Name | Code | Sort | Aktiv | Actions`. „+ Neu", Edit-Inline, Soft-Delete.
  - Sections: Filterbar nach Group. Tabelle wie oben + `Default Multiplier`.
  - Items: Filterbar nach Group+Section. Tabelle `Name | Multiplier | Default-In-Scope | Aktiv | Actions`. Edit-Link → Item-Edit-Page.
- Sortier-Drag-Handle in jeder Tabelle für `sort_order` (optional, kann erste Iteration weglassen wenn knapp; Fallback: numerische Sortier-Spalte editieren).

### 5.5 Page: Admin Item-Edit

- Form-Felder: `name`, `description`, `section_id` (Dropdown), `multiplier`, `default_in_scope`, `is_active`, `sort_order`.
- Speichern → `PATCH /catalog/items/[id]` → zurück zur Übersicht.

### 5.6 Komponenten-Aufteilung

```text
features/projektscoping/
  components/
    project-list.tsx
    project-create-dialog.tsx
    project-detail-page.tsx
    project-header.tsx
    scope-group-accordion.tsx
    scope-item-row.tsx
    scope-comment-popover.tsx
    admin/
      catalog-overview.tsx
      catalog-groups-tab.tsx
      catalog-sections-tab.tsx
      catalog-items-tab.tsx
      catalog-item-form.tsx
  lib/
    api-client.ts
    catalog-merge.ts        — joint Catalog × ScopingProjectItems
    schemas.ts              — Zod-Schemas für API-Inputs
    types.ts                — UI/Domain-Types
  types/
    db.ts                   — DB-Row-Types
```

## 6. API

Alle Routes prüfen `auth()` und `requireTileAccess('projektscoping')`. Admin-Routes zusätzlich `requireAdmin()`. Route-Tile-Map in [`shared/lib/auth/tile-access.ts`](shared/lib/auth/tile-access.ts) um `'/api/projektscoping': 'projektscoping'` ergänzen.

```text
GET    /api/projektscoping/projects                              Liste aller Scoping-Projekte
POST   /api/projektscoping/projects                              Anlage (Projects + ScopingProjects paarweise)
GET    /api/projektscoping/projects/[id]                         Header + alle Items (gemerged mit Catalog)
PATCH  /api/projektscoping/projects/[id]                         Header-Felder (name geht an Projects;
                                                                  status an ScopingProjects; region wird verworfen)
DELETE /api/projektscoping/projects/[id]                         setzt ScopingProjects.status='archived'
PATCH  /api/projektscoping/projects/[id]/items/[catalogItemId]   in_scope / integration /
                                                                  standard_workflow / comments

GET    /api/projektscoping/catalog?region=US                     Group→Section→Item-Tree (nur aktive standard;
                                                                  ?includeInactive=true für Admin)
POST   /api/projektscoping/catalog/groups                        Admin
PATCH  /api/projektscoping/catalog/groups/[id]                   Admin
DELETE /api/projektscoping/catalog/groups/[id]                   Admin (Soft-Delete: is_active=0)
POST   /api/projektscoping/catalog/sections                      Admin
PATCH  /api/projektscoping/catalog/sections/[id]                 Admin
DELETE /api/projektscoping/catalog/sections/[id]                 Admin (Soft-Delete)
POST   /api/projektscoping/catalog/items                         Admin
PATCH  /api/projektscoping/catalog/items/[id]                    Admin
DELETE /api/projektscoping/catalog/items/[id]                    Admin (Soft-Delete)
```

**Validation:** Zod-Schemas in `lib/schemas.ts`.

- Region: `z.enum(['US','DE'])`.
- Status: `z.enum(['draft','in_review','won','lost','archived'])` (ScopingProjects-Status, nicht zu verwechseln mit Projects.status).
- Multiplier: `z.number().min(0).max(10)`.
- Name (Projects.name): `z.string().min(1).max(200)`.
- Beschreibung (Projects.description): `z.string().max(1000).nullable().optional()`.
- Code: `z.string().min(1).max(64).regex(/^[a-z0-9-]+$/)`.

## 7. Permissions

- Projekt-Routes: `requireTileAccess('projektscoping')`. Alle User mit Tile-Access sehen alle Scoping-Projekte.
- Admin-Routes (alle unter `/catalog/...`): zusätzlich `requireAdmin()` Server-seitig. Client-seitig zeigt die Admin-Page bei non-admin direkt einen `accessDenied`-Screen.
- `ScopingProjects.created_by` wird auf den anlegenden User gesetzt (NVARCHAR(255), Email). In Phase 1 nur informativ. Auf der `Projects`-Seite gibt es kein Creator-Feld — `Projects.manager_id` ist getrennt (FK auf WorkspaceUsers.id) und wird in Phase 1 NULL gelassen.

## 8. i18n

- Neuer next-intl-Namespace `Projektscoping`. DE-Default, EN als Mirror.
- Strings: UI-Labels, Buttons, Toast-Messages, Status-Labels (`draft`→„Entwurf" usw.).
- Catalog-Item-Namen NICHT durch i18n geleitet — sie sind Daten, kommen direkt aus DB.

## 9. Edge-Cases & Fehlerbehandlung

- **Catalog-Item-Soft-Delete während ScopingProject es referenziert:** Im Projekt-View weiterhin sichtbar mit „(deprecated)"-Badge; im Admin-Filter standardmäßig ausgeblendet, aber per Toggle anzeigbar. FK verhindert Hard-Delete.
- **Section/Group-Soft-Delete während Children-Items aktiv sind:** Catalog-API liefert sie nicht mehr aus; aktive Children werden im Tree mit „(parent inactive)"-Hinweis gezeigt. Im UI ist das ein unwahrscheinlicher Zustand (Admin sollte erst Kinder deaktivieren), aber wir crashen nicht.
- **Concurrent-Edit:** Last-Write-Wins per `updated_at`. Reicht für Phase 1 (Pre-Sale-Doc, niedrige Frequenz).
- **Region-Mismatch:** Projekt-View zeigt nur Catalog-Items mit `region = project.region`. Wenn per DB-Manipulation Items aus anderer Region referenziert sind, werden sie übersprungen + Server-Log.
- **Workspace ohne Tile-Access:** Tile auf Dashboard ausgeblendet, Direktnavigation → Standard-Access-Denied-Screen.
- **Catalog leer:** Bei sauberem Seed darf das nicht vorkommen. Falls doch: UI zeigt leere Akkordeons + Hinweis-Banner.

## 10. Migration & Rollout

1. **Migration 044** (`shared/lib/db/migrations/044_projektscoping_schema.sql`): 5 neue Tabellen + Indexe + FKs (FK auf `Projects(id)` UUID). Idempotent geschrieben (`IF OBJECT_ID ... IS NULL`-Pattern wie in den existierenden Migrationen).
2. **Migration 045** (`shared/lib/db/migrations/045_projektscoping_seed.sql`): Catalog-Seed (US + DE), generiert aus TS-Dateien unter `shared/data/scope-catalog/{us,de}.ts`. Die TS-Dateien sind Source-of-Truth, die SQL-Datei ist generiertes Artefakt (Generator-Skript unter `scripts/generate-scope-catalog-seed.ts`).
3. **Tile-Access-Map:** [`shared/lib/auth/tile-access.ts`](shared/lib/auth/tile-access.ts) um `'/api/projektscoping': 'projektscoping'` ergänzen.
4. **Migration auf Staging:** Manuelle Ausführung über bestehenden DB-Workflow (Azure Data Studio / sqlcmd) gegen `nexus-staging`.
5. **Migration auf Prod:** Selbe Schritte gegen `nexus-prod`. Per CLAUDE.md-Konvention: Deploy auf Prod nach Merge.
6. **Code-Deploy:** Push auf main triggert Staging-Deploy; Prod-Deploy via `gh workflow run deploy.yml -f environment=production`.
7. **Tile-Aktivierung:** Admin-Rolle hat Default-Access; einzelne User per User-Settings freischalten.

## 11. Seed-Daten

- `shared/data/scope-catalog/us.ts`: 1:1 aus Excel `Scope Sheet` v20 (Group → Section → Item, Multiplier, Default-In-Scope = Excel-"X"-Markierung). Generator-Skript `scripts/import-excel-scope.ts` parst die Excel und schreibt die TS-Datei (einmaliger Import, nicht laufend wiederholt; spätere Änderungen direkt in TS).
- `shared/data/scope-catalog/de.ts`: Variante mit folgenden Anpassungen:
  - US-Tax-Items (1099 Mgmt, US Sales Tax) entfernt.
  - DATEV/UStVA-spezifische Items ergänzt (initiale Liste in Abstimmung mit DE-RSM; Phase-1-Acceptance läuft auch mit minimalem DE-Seed).
  - US-ISVs ohne DE-Relevanz entfernt (Nodus, Insight Works, Xtivia GovCon365, Primo Payroll, BarTender).
  - Continia, Solver, Power BI bleiben.

## 12. Testing & Verifikation

Es gibt im Nexus keine Test-Suite. Verifikation manuell + Playwright-Login-Skript:

- `test-login.mjs` um Route `/projektscoping` ergänzen, Screenshot prüfen.
- **Manuelle Test-Checkliste** (Teil der PR-Beschreibung):
  1. Dashboard zeigt Tile „Neues Projekt".
  2. Klick öffnet Liste; leerer Zustand korrekt.
  3. Anlage eines US- und eines DE-Projekts; in DB existiert je ein neuer Row in `Projects` + `ScopingProjects`.
  4. Detail: Akkordeon expand/collapse, Counter aktualisiert sich beim Toggle.
  5. In-Scope-Toggle für 5 Items, Reload zeigt sie weiter aktiv.
  6. Integration- und Workflow-Checkbox funktionieren, persistieren.
  7. Comment-Popover speichert nach 500ms Idle.
  8. Admin sieht `/settings/scope-catalog`, Region-Tabs funktionieren.
  9. Admin kann Item editieren; Multiplier-Änderung erscheint im nächsten Projekt-Refresh.
  10. Soft-Delete eines Items: im Admin-Filter (Default) ausgeblendet; in einem Projekt, das das Item referenziert, weiterhin sichtbar mit „(deprecated)"-Badge.
  11. Non-Admin: kein Settings-Button, Direktnavigation auf Admin-Route → AccessDenied.
  12. Archivieren eines Projekts: Liste filtert es standardmäßig raus (Toggle „Archivierte anzeigen" optional in Phase 1, nice-to-have).

## 13. Open Questions

- **Tile-Registry:** Existiert eine zentrale Tile-Registry, in der ein neuer Tile-Key registriert werden muss? In der Implementation prüfen (siehe `shared/lib/tiles/tile-registry.ts`) und Eintrag ergänzen.
- **`/settings/scope-catalog`:** Liegt unter dem globalen Settings-Bereich. Bestätigen, dass die existierende Settings-Page-Architektur das problemlos aufnimmt; ansonsten Sub-Route innerhalb von `/settings`.
- **DE-Seed-Inhalt:** Die finale Item-Liste für DE muss inhaltlich mit DE-RSM abgestimmt werden. Phase-1-Acceptance läuft auch mit einem ersten minimalen Seed; finale Inhalte können nachgepflegt werden, sobald das Admin-UI existiert.

## 14. Folgende Phasen (Referenz, nicht in Phase 1)

- **Phase 2:** Pricing-Engine — Detail Budget, Summarized Budget, Admin Fee, 5-Year-TCO. Lizenzen + Accelerators. Tagessatz pro Workspace konfigurierbar.
- **Phase 3:** Technical-Sheet, Migration-Plan.
- **Phase 4:** Timeline + Slide-Export (PPTX) — nutzt vorhandenen Projektplaner-Renderer wo möglich.
- **Phase 5:** Cross-Feature-Brücken — DevOps-Push, Knowledge-Lookup pro Item, native Übergabe an Projektplaner/Resource-Planner (durch den Projects-Anker bereits Daten-seitig gegeben), Slide-Export via Doc-Generator.
