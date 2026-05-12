# Projektscoping (Neues Projekt) — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Liefere ein neues „Neues Projekt"-Tile im RSM-Solution-Nexus, das die Erfassungs-Sicht der RSM-Excel `Scope & Estimate - v20.xlsm` digital abbildet — Multi-Region-Katalog (US/DE), Scope-Checkliste pro Kunden-Projekt, mit Admin-CRUD für den Katalog. Pricing/Migration/Timeline/Export sind Phase-1-bewusst out-of-scope und folgen in Phase 2+.

**Architecture:** 5 neue DB-Tabellen (3 Catalog-Ebenen + Sidecar `ScopingProjects` 1:1 zur existierenden `Projects`-Tabelle (UUID-PK, seit Migration 029 unified) + `ScopingProjectItems`). API unter `/api/projektscoping/*` mit `requireTileAccess('projektscoping')` Gating; Admin-Routes zusätzlich `requireAdmin()`. UI unter `features/projektscoping/` + Pages unter `/app/[locale]/projektscoping/*` und `/app/[locale]/settings/scope-catalog/*`. Lazy-Materialisierung der Per-Projekt-Items (Eintrag erst bei Touch). Spec: [docs/superpowers/specs/2026-05-12-projektscoping-design.md](../specs/2026-05-12-projektscoping-design.md).

**Tech Stack:** Next.js 15 App Router · TypeScript · Tailwind CSS v4 · Radix UI Primitives · next-intl (de/en) · NextAuth v5 (Entra ID) · Azure SQL via `mssql` Singleton-Pool · Zod für API-Schemas · `lucide-react` Icons.

**Branch:** `feature/projektscoping-phase1` (bereits angelegt).

**Verifikations-Konvention:** Es gibt keine Test-Suite. Jede Task endet mit einer **Manual-Check-Liste** (Build/Typecheck + Dev-Server-Klickprüfung gegen lokales `nexus-prod` oder `nexus-staging`). Commits werden NICHT proaktiv erzeugt — der User entscheidet, wann committed/gemerged wird (Memory: `feedback_commit_cadence`).

---

## Reihenfolge & Abhängigkeiten

```text
T1 Schema ─┬─ T2 DB-Client ─┬─ T7 API Catalog ─┬─ T11 i18n ─┬─ T12 UI Foundation ─┬─ T13 List/Create ─┬─ T14 Detail ─┬─ T15 Admin ─┬─ T16 Tile + Verify
           │                │ T8 API Projects │            │                     │                   │              │             │
           │                │ T9 API Items    │            │                     │                   │              │             │
           │                └ T10 API Admin    │            │                     │                   │              │             │
T3 Tile/Access ────────────────────────────────┘            │                     │                   │              │             │
T4 US-Seed ─┐                                                                                                                       │
T5 DE-Seed ─┴─ T6 Migration 022 ─────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## File Structure

**DB:**

- Create: `shared/lib/db/migrations/044_projektscoping_schema.sql` — 5-Tabellen-Schema, idempotent. **Wichtig:** `ScopingProjects.project_id` ist `UNIQUEIDENTIFIER` und referenziert `Projects(id)` (NICHT die alte gedroppte `WorkspaceProjects`-Tabelle).
- Create: `shared/lib/db/migrations/045_projektscoping_seed.sql` — Catalog-Seed (US + DE), generiert.
- Create: `shared/lib/db/projektscoping-client.ts` — typed DB-Access-Funktionen.

**Catalog-Daten:**

- Create: `shared/data/scope-catalog/types.ts` — TS-Typen für Catalog-Tree (Source-of-Truth-Types).
- Create: `shared/data/scope-catalog/us.ts` — ~180 Items aus Excel v20.
- Create: `shared/data/scope-catalog/de.ts` — initiale DE-Variante.
- Create: `scripts/generate-scope-catalog-seed.ts` — node-Skript: liest TS-Dateien, schreibt `045_projektscoping_seed.sql`.

**Tile-Access & Registry:**

- Modify: `shared/lib/tiles/tile-registry.ts` — neuer Eintrag `projektscoping`.
- Modify: `shared/lib/auth/tile-access.ts` — neuer Route-Tile-Map-Eintrag.

**API Routes:**

- Create: `app/api/projektscoping/projects/route.ts` — `GET` (Liste), `POST` (Anlage).
- Create: `app/api/projektscoping/projects/[id]/route.ts` — `GET`, `PATCH`, `DELETE`.
- Create: `app/api/projektscoping/projects/[id]/items/[catalogItemId]/route.ts` — `PATCH`.
- Create: `app/api/projektscoping/catalog/route.ts` — `GET` (Tree pro Region).
- Create: `app/api/projektscoping/catalog/groups/route.ts` — `POST`.
- Create: `app/api/projektscoping/catalog/groups/[id]/route.ts` — `PATCH`, `DELETE` (Soft).
- Create: `app/api/projektscoping/catalog/sections/route.ts` — `POST`.
- Create: `app/api/projektscoping/catalog/sections/[id]/route.ts` — `PATCH`, `DELETE` (Soft).
- Create: `app/api/projektscoping/catalog/items/route.ts` — `POST`.
- Create: `app/api/projektscoping/catalog/items/[id]/route.ts` — `PATCH`, `DELETE` (Soft).

**Feature Components & Lib:**

- Create: `features/projektscoping/lib/types.ts` — Domain-Types (Project, CatalogTree, ScopeItemState).
- Create: `features/projektscoping/lib/schemas.ts` — Zod-Schemas für alle API-Inputs.
- Create: `features/projektscoping/lib/api-client.ts` — typed `fetch`-Wrapper.
- Create: `features/projektscoping/lib/catalog-merge.ts` — joint Catalog × per-project Items zu View-Model.
- Create: `features/projektscoping/components/project-list.tsx`.
- Create: `features/projektscoping/components/project-create-dialog.tsx`.
- Create: `features/projektscoping/components/project-detail-page.tsx`.
- Create: `features/projektscoping/components/project-header.tsx`.
- Create: `features/projektscoping/components/scope-group-accordion.tsx`.
- Create: `features/projektscoping/components/scope-item-row.tsx`.
- Create: `features/projektscoping/components/scope-comment-popover.tsx`.
- Create: `features/projektscoping/components/admin/catalog-overview.tsx`.
- Create: `features/projektscoping/components/admin/catalog-groups-tab.tsx`.
- Create: `features/projektscoping/components/admin/catalog-sections-tab.tsx`.
- Create: `features/projektscoping/components/admin/catalog-items-tab.tsx`.
- Create: `features/projektscoping/components/admin/catalog-item-form.tsx`.

**Pages:**

- Create: `app/[locale]/projektscoping/page.tsx`.
- Create: `app/[locale]/projektscoping/[id]/page.tsx`.
- Create: `app/[locale]/settings/scope-catalog/page.tsx`.
- Create: `app/[locale]/settings/scope-catalog/items/[id]/page.tsx`.

**i18n:**

- Modify: `messages/de.json` — neuer Namespace `Projektscoping`.
- Modify: `messages/en.json` — Mirror.

**Verification:**

- Modify: `test-login.mjs` — Route `/projektscoping` in der Klick-Liste.

---

## Task 1: DB-Schema-Migration

**Files:**

- Create: `shared/lib/db/migrations/044_projektscoping_schema.sql`

- [ ] **Step 1: Migration anlegen**

Inhalt der Datei:

```sql
-- Migration 044: Projektscoping schema (Phase 1)
-- See: docs/superpowers/specs/2026-05-12-projektscoping-design.md §4

-- =============================================
-- Catalog tables
-- =============================================

IF OBJECT_ID('dbo.ScopeCatalogGroups', 'U') IS NULL
BEGIN
    CREATE TABLE ScopeCatalogGroups (
        id INT IDENTITY(1,1) PRIMARY KEY,
        region NVARCHAR(8) NOT NULL,
        code NVARCHAR(64) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopeCatalogGroups_region_code UNIQUE (region, code)
    );
    CREATE INDEX IX_ScopeCatalogGroups_region_active
        ON ScopeCatalogGroups(region, is_active);
    PRINT 'Created table ScopeCatalogGroups';
END
ELSE
    PRINT 'Table ScopeCatalogGroups already exists -- skipped';

IF OBJECT_ID('dbo.ScopeCatalogSections', 'U') IS NULL
BEGIN
    CREATE TABLE ScopeCatalogSections (
        id INT IDENTITY(1,1) PRIMARY KEY,
        group_id INT NOT NULL,
        code NVARCHAR(64) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        default_multiplier DECIMAL(6,3) NOT NULL DEFAULT 0,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ScopeCatalogSections_Group FOREIGN KEY (group_id)
            REFERENCES ScopeCatalogGroups(id),
        CONSTRAINT UQ_ScopeCatalogSections_group_code UNIQUE (group_id, code)
    );
    CREATE INDEX IX_ScopeCatalogSections_group_active
        ON ScopeCatalogSections(group_id, is_active);
    PRINT 'Created table ScopeCatalogSections';
END
ELSE
    PRINT 'Table ScopeCatalogSections already exists -- skipped';

IF OBJECT_ID('dbo.ScopeCatalogItems', 'U') IS NULL
BEGIN
    CREATE TABLE ScopeCatalogItems (
        id INT IDENTITY(1,1) PRIMARY KEY,
        section_id INT NOT NULL,
        code NVARCHAR(64) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        description NVARCHAR(MAX) NULL,
        multiplier DECIMAL(6,3) NOT NULL DEFAULT 0,
        default_in_scope BIT NOT NULL DEFAULT 0,
        is_active BIT NOT NULL DEFAULT 1,
        sort_order INT NOT NULL DEFAULT 0,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ScopeCatalogItems_Section FOREIGN KEY (section_id)
            REFERENCES ScopeCatalogSections(id),
        CONSTRAINT UQ_ScopeCatalogItems_section_code UNIQUE (section_id, code)
    );
    CREATE INDEX IX_ScopeCatalogItems_section_active
        ON ScopeCatalogItems(section_id, is_active);
    PRINT 'Created table ScopeCatalogItems';
END
ELSE
    PRINT 'Table ScopeCatalogItems already exists -- skipped';

-- =============================================
-- Sidecar to Projects (UUID) + per-project items
-- =============================================

IF OBJECT_ID('dbo.ScopingProjects', 'U') IS NULL
BEGIN
    CREATE TABLE ScopingProjects (
        id INT IDENTITY(1,1) PRIMARY KEY,
        project_id UNIQUEIDENTIFIER NOT NULL,
        region NVARCHAR(8) NOT NULL,
        status NVARCHAR(32) NOT NULL DEFAULT 'draft',
        created_by NVARCHAR(255) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopingProjects_project UNIQUE (project_id),
        CONSTRAINT FK_ScopingProjects_Project FOREIGN KEY (project_id)
            REFERENCES Projects(id) ON DELETE CASCADE
    );
    CREATE INDEX IX_ScopingProjects_status ON ScopingProjects(status);
    PRINT 'Created table ScopingProjects';
END
ELSE
    PRINT 'Table ScopingProjects already exists -- skipped';

IF OBJECT_ID('dbo.ScopingProjectItems', 'U') IS NULL
BEGIN
    CREATE TABLE ScopingProjectItems (
        id INT IDENTITY(1,1) PRIMARY KEY,
        scoping_project_id INT NOT NULL,
        catalog_item_id INT NOT NULL,
        in_scope BIT NOT NULL DEFAULT 0,
        integration BIT NOT NULL DEFAULT 0,
        standard_workflow BIT NOT NULL DEFAULT 0,
        comments NVARCHAR(MAX) NULL,
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopingProjectItems UNIQUE (scoping_project_id, catalog_item_id),
        CONSTRAINT FK_ScopingProjectItems_Project FOREIGN KEY (scoping_project_id)
            REFERENCES ScopingProjects(id) ON DELETE CASCADE,
        CONSTRAINT FK_ScopingProjectItems_CatalogItem FOREIGN KEY (catalog_item_id)
            REFERENCES ScopeCatalogItems(id)
    );
    CREATE INDEX IX_ScopingProjectItems_project ON ScopingProjectItems(scoping_project_id);
    PRINT 'Created table ScopingProjectItems';
END
ELSE
    PRINT 'Table ScopingProjectItems already exists -- skipped';
```

- [ ] **Step 2: Migration auf lokaler/Prod-DB ausführen**

Per CLAUDE.md läuft die Migration manuell. Befehl (Beispiel mit `sqlcmd`):

```bash
sqlcmd -S <SERVER> -d nexus-prod -U <USER> -P "$DB_PASSWORD" \
  -i shared/lib/db/migrations/044_projektscoping_schema.sql
```

Erwartete Ausgabe: `Created table ScopeCatalogGroups`, … 5x. Bei erneutem Ausführen: `already exists -- skipped` 5x.

- [ ] **Step 3: Verifikation**

```sql
SELECT name FROM sys.tables WHERE name LIKE 'Scope%' OR name LIKE 'Scoping%' ORDER BY name;
```

Erwartet: 5 Zeilen (ScopeCatalogGroups, ScopeCatalogItems, ScopeCatalogSections, ScopingProjectItems, ScopingProjects).

---

## Task 2: DB-Client

**Files:**

- Create: `shared/lib/db/projektscoping-client.ts`

- [ ] **Step 1: Datei mit Typen + Query-Funktionen anlegen**

```ts
import sql from 'mssql';
import { getPool } from './sql-client';

// =============================================
// Types (DB rows)
// =============================================

export interface ScopeCatalogGroupRow {
    id: number;
    region: 'US' | 'DE';
    code: string;
    name: string;
    sort_order: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface ScopeCatalogSectionRow {
    id: number;
    group_id: number;
    code: string;
    name: string;
    sort_order: number;
    default_multiplier: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface ScopeCatalogItemRow {
    id: number;
    section_id: number;
    code: string;
    name: string;
    description: string | null;
    multiplier: number;
    default_in_scope: boolean;
    is_active: boolean;
    sort_order: number;
    created_at: string;
    updated_at: string;
}

export interface ScopingProjectRow {
    id: number;
    project_id: string;       // Projects.id, UUID string
    region: 'US' | 'DE';
    status: 'draft' | 'in_review' | 'won' | 'lost' | 'archived';
    created_by: string;       // user email; lives on ScopingProjects, not on Projects
    created_at: string;
    updated_at: string;
}

export interface ScopingProjectListRow extends ScopingProjectRow {
    name: string;             // joined from Projects.name
    description: string | null;
}

export interface ScopingProjectItemRow {
    id: number;
    scoping_project_id: number;
    catalog_item_id: number;
    in_scope: boolean;
    integration: boolean;
    standard_workflow: boolean;
    comments: string | null;
    updated_at: string;
}

// =============================================
// Catalog: read tree
// =============================================

export async function getCatalogTree(
    region: 'US' | 'DE',
    includeInactive = false,
): Promise<{
    groups: ScopeCatalogGroupRow[];
    sections: ScopeCatalogSectionRow[];
    items: ScopeCatalogItemRow[];
}> {
    const pool = await getPool();
    const r = pool.request().input('region', sql.NVarChar(8), region);
    const activeFilter = includeInactive ? '' : 'AND is_active = 1';
    const [groups, sections, items] = await Promise.all([
        r.query<ScopeCatalogGroupRow>(
            `SELECT * FROM ScopeCatalogGroups WHERE region = @region ${activeFilter} ORDER BY sort_order, id`
        ),
        r.query<ScopeCatalogSectionRow>(
            `SELECT s.* FROM ScopeCatalogSections s
             INNER JOIN ScopeCatalogGroups g ON g.id = s.group_id
             WHERE g.region = @region ${activeFilter.replace('is_active', 's.is_active')}
             ORDER BY s.sort_order, s.id`
        ),
        r.query<ScopeCatalogItemRow>(
            `SELECT i.* FROM ScopeCatalogItems i
             INNER JOIN ScopeCatalogSections s ON s.id = i.section_id
             INNER JOIN ScopeCatalogGroups g ON g.id = s.group_id
             WHERE g.region = @region ${activeFilter.replace('is_active', 'i.is_active')}
             ORDER BY i.sort_order, i.id`
        ),
    ]);
    return {
        groups: groups.recordset,
        sections: sections.recordset,
        items: items.recordset,
    };
}

// =============================================
// Catalog: admin CRUD (groups/sections/items)
// =============================================

export async function createCatalogGroup(input: {
    region: 'US' | 'DE'; code: string; name: string; sort_order: number;
}): Promise<ScopeCatalogGroupRow> {
    const pool = await getPool();
    const r = await pool.request()
        .input('region', sql.NVarChar(8), input.region)
        .input('code', sql.NVarChar(64), input.code)
        .input('name', sql.NVarChar(255), input.name)
        .input('sort_order', sql.Int, input.sort_order)
        .query<ScopeCatalogGroupRow>(
            `INSERT INTO ScopeCatalogGroups (region, code, name, sort_order)
             OUTPUT INSERTED.*
             VALUES (@region, @code, @name, @sort_order)`
        );
    return r.recordset[0];
}

export async function updateCatalogGroup(
    id: number,
    patch: Partial<Pick<ScopeCatalogGroupRow, 'code' | 'name' | 'sort_order' | 'is_active'>>,
): Promise<ScopeCatalogGroupRow | null> {
    const set: string[] = [];
    const pool = await getPool();
    const req = pool.request().input('id', sql.Int, id);
    if (patch.code !== undefined)       { set.push('code = @code'); req.input('code', sql.NVarChar(64), patch.code); }
    if (patch.name !== undefined)       { set.push('name = @name'); req.input('name', sql.NVarChar(255), patch.name); }
    if (patch.sort_order !== undefined) { set.push('sort_order = @sort_order'); req.input('sort_order', sql.Int, patch.sort_order); }
    if (patch.is_active !== undefined)  { set.push('is_active = @is_active'); req.input('is_active', sql.Bit, patch.is_active); }
    if (set.length === 0) return null;
    set.push('updated_at = SYSUTCDATETIME()');
    const r = await req.query<ScopeCatalogGroupRow>(
        `UPDATE ScopeCatalogGroups SET ${set.join(', ')} OUTPUT INSERTED.* WHERE id = @id`
    );
    return r.recordset[0] ?? null;
}

export async function softDeleteCatalogGroup(id: number): Promise<void> {
    return void (await updateCatalogGroup(id, { is_active: false }));
}

// Sections + Items follow the same pattern. Implement createCatalogSection,
// updateCatalogSection, softDeleteCatalogSection, createCatalogItem,
// updateCatalogItem, softDeleteCatalogItem identically with their respective
// columns (see schema in §4.1 of the spec).

// =============================================
// Projects (Sidecar to Projects table — UUID PK)
// Projects.id is UNIQUEIDENTIFIER with DEFAULT NEWID(); Projects has no created_by column,
// so creator tracking lives on ScopingProjects.
// =============================================

export async function listScopingProjects(): Promise<ScopingProjectListRow[]> {
    const pool = await getPool();
    const r = await pool.request().query<ScopingProjectListRow>(
        `SELECT sp.*, p.name, p.description
         FROM ScopingProjects sp
         INNER JOIN Projects p ON p.id = sp.project_id
         WHERE sp.status <> 'archived'
         ORDER BY sp.updated_at DESC`
    );
    return r.recordset;
}

export async function createScopingProject(input: {
    name: string;
    description: string | null;
    region: 'US' | 'DE';
    created_by: string;
}): Promise<ScopingProjectListRow> {
    const pool = await getPool();
    const tx = pool.transaction();
    await tx.begin();
    try {
        const p = await tx.request()
            .input('name', sql.NVarChar(200), input.name)
            .input('description', sql.NVarChar(1000), input.description)
            .query<{ id: string; name: string; description: string | null }>(
                `INSERT INTO Projects (name, description, status)
                 OUTPUT INSERTED.id, INSERTED.name, INSERTED.description
                 VALUES (@name, @description, 'planned')`
            );
        const pRow = p.recordset[0];
        const sp = await tx.request()
            .input('project_id', sql.UniqueIdentifier, pRow.id)
            .input('region', sql.NVarChar(8), input.region)
            .input('created_by', sql.NVarChar(255), input.created_by)
            .query<ScopingProjectRow>(
                `INSERT INTO ScopingProjects (project_id, region, created_by)
                 OUTPUT INSERTED.*
                 VALUES (@project_id, @region, @created_by)`
            );
        await tx.commit();
        return { ...sp.recordset[0], name: pRow.name, description: pRow.description };
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export async function getScopingProject(id: number): Promise<{
    project: ScopingProjectListRow;
    items: ScopingProjectItemRow[];
} | null> {
    const pool = await getPool();
    const p = await pool.request().input('id', sql.Int, id)
        .query<ScopingProjectListRow>(
            `SELECT sp.*, p.name, p.description
             FROM ScopingProjects sp
             INNER JOIN Projects p ON p.id = sp.project_id
             WHERE sp.id = @id`
        );
    if (!p.recordset[0]) return null;
    const items = await pool.request().input('id', sql.Int, id)
        .query<ScopingProjectItemRow>(
            `SELECT * FROM ScopingProjectItems WHERE scoping_project_id = @id`
        );
    return { project: p.recordset[0], items: items.recordset };
}

export async function updateScopingProjectHeader(
    id: number,
    patch: { name?: string; status?: ScopingProjectRow['status'] }
): Promise<void> {
    const pool = await getPool();
    const tx = pool.transaction();
    await tx.begin();
    try {
        if (patch.name !== undefined) {
            await tx.request()
                .input('id', sql.Int, id)
                .input('name', sql.NVarChar(200), patch.name)
                .query(
                    `UPDATE Projects SET name = @name
                     WHERE id = (SELECT project_id FROM ScopingProjects WHERE id = @id)`
                );
        }
        if (patch.status !== undefined) {
            await tx.request()
                .input('id', sql.Int, id)
                .input('status', sql.NVarChar(32), patch.status)
                .query(
                    `UPDATE ScopingProjects SET status = @status, updated_at = SYSUTCDATETIME()
                     WHERE id = @id`
                );
        }
        await tx.commit();
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export async function archiveScopingProject(id: number): Promise<void> {
    await updateScopingProjectHeader(id, { status: 'archived' });
}

export async function upsertScopingProjectItem(input: {
    scoping_project_id: number;
    catalog_item_id: number;
    in_scope?: boolean;
    integration?: boolean;
    standard_workflow?: boolean;
    comments?: string | null;
}): Promise<ScopingProjectItemRow> {
    const pool = await getPool();
    const r = await pool.request()
        .input('sp', sql.Int, input.scoping_project_id)
        .input('ci', sql.Int, input.catalog_item_id)
        .input('in_scope', sql.Bit, input.in_scope ?? null)
        .input('integration', sql.Bit, input.integration ?? null)
        .input('standard_workflow', sql.Bit, input.standard_workflow ?? null)
        .input('comments', sql.NVarChar(sql.MAX), input.comments ?? null)
        .query<ScopingProjectItemRow>(`
            MERGE ScopingProjectItems AS target
            USING (SELECT @sp AS sp, @ci AS ci) AS source
              ON target.scoping_project_id = source.sp AND target.catalog_item_id = source.ci
            WHEN MATCHED THEN UPDATE SET
                in_scope = COALESCE(@in_scope, target.in_scope),
                integration = COALESCE(@integration, target.integration),
                standard_workflow = COALESCE(@standard_workflow, target.standard_workflow),
                comments = CASE WHEN @comments IS NULL THEN target.comments ELSE @comments END,
                updated_at = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT
                (scoping_project_id, catalog_item_id, in_scope, integration, standard_workflow, comments)
                VALUES (@sp, @ci, COALESCE(@in_scope,0), COALESCE(@integration,0), COALESCE(@standard_workflow,0), @comments)
            OUTPUT INSERTED.*;
        `);
    return r.recordset[0];
}
```

**Hinweis zur Section/Item-Admin-CRUD:** `createCatalogSection`, `updateCatalogSection`, `softDeleteCatalogSection`, `createCatalogItem`, `updateCatalogItem`, `softDeleteCatalogItem` folgen exakt dem Pattern von `createCatalogGroup`/`updateCatalogGroup` oben, mit den jeweiligen Spalten aus §4.1. Im Quellcode mit denselben Signaturen wie Group anlegen, nur die Tabellen- und Feld-Namen tauschen.

- [ ] **Step 2: Typecheck**

```bash
npx tsc --noEmit
```

Erwartet: kein neuer Fehler in `shared/lib/db/projektscoping-client.ts`.

---

## Task 3: Tile-Registry + Tile-Access

**Files:**

- Modify: `shared/lib/tiles/tile-registry.ts`
- Modify: `shared/lib/auth/tile-access.ts`

- [ ] **Step 1: Tile-Eintrag**

In `shared/lib/tiles/tile-registry.ts` in das `TILES`-Array vor dem `azure-costs`-Eintrag einfügen:

```ts
    { key: "projektscoping",    label: "Neues Projekt",            description: "Pre-Sale-Scoping eines BC/D365-Kundenprojekts (Excel-Ersatz)", hasLlm: false },
```

- [ ] **Step 2: Route-Tile-Map**

In `shared/lib/auth/tile-access.ts` in `ROUTE_TILE_MAP` vor `"/api/projektplaner"` einfügen:

```ts
    "/api/projektscoping": "projektscoping",
```

- [ ] **Step 3: Typecheck + Verifikation**

```bash
npx tsc --noEmit
```

Im UI später prüfen: `/admin/users` zeigt den neuen Tile-Key in der Permissions-Matrix; `/admin/tile-ai-settings` listet ihn auf.

---

## Task 4: US-Seed (Catalog-Daten aus Excel)

**Files:**

- Create: `shared/data/scope-catalog/types.ts`
- Create: `shared/data/scope-catalog/us.ts`

- [ ] **Step 1: Typen-Datei**

```ts
// shared/data/scope-catalog/types.ts
export interface CatalogItemSeed {
    code: string;
    name: string;
    description?: string;
    multiplier: number;
    default_in_scope?: boolean;
    sort_order?: number;
}

export interface CatalogSectionSeed {
    code: string;
    name: string;
    default_multiplier?: number;
    sort_order?: number;
    items: CatalogItemSeed[];
}

export interface CatalogGroupSeed {
    code: string;
    name: string;
    sort_order?: number;
    sections: CatalogSectionSeed[];
}

export interface CatalogRegionSeed {
    region: 'US' | 'DE';
    groups: CatalogGroupSeed[];
}
```

- [ ] **Step 2: US-Seed-Datei**

Inhalt 1:1 aus Excel-Sheet "Scope Sheet" v20, Gruppen-Reihenfolge `Order to Cash`, `Procure to Pay`, `Receive to Ship`, `Plan to Produce`, `Record to Report`, `Cash and Bank`, `Fixed Assets`, `Project Accounting (Jobs)`, `Human Resources`, `Service Management`, `Administration`, `Enhanced Functionality (RSM Accelerators)`, `D365 - Customer Engagement`, `D365 - Human Resources`, `Third Party Solutions`.

Skelett (vollständige Item-Liste wird in dieser Task aus dem Excel-Sheet befüllt — siehe Spec §11):

```ts
// shared/data/scope-catalog/us.ts
import type { CatalogRegionSeed } from './types';

export const US_SEED: CatalogRegionSeed = {
    region: 'US',
    groups: [
        {
            code: 'order-to-cash',
            name: 'Order to Cash',
            sort_order: 10,
            sections: [
                {
                    code: 'sales-ar',
                    name: 'Sales / AR',
                    default_multiplier: 1,
                    sort_order: 10,
                    items: [
                        { code: 'customer-management', name: 'Customer Management', multiplier: 0.2, default_in_scope: true },
                        { code: 'sales-quotations', name: 'Sales Quotations', multiplier: 0.1 },
                        { code: 'sales-order-management', name: 'Sales Order Management', multiplier: 0.2 },
                        { code: 'sales-pricing-discounting', name: 'Sales Pricing/Discounting', multiplier: 0.1 },
                        { code: 'drop-shipments', name: 'Drop Shipments', multiplier: 0.1 },
                        { code: 'campaign-pricing', name: 'Campaign Pricing', multiplier: 0.1 },
                        { code: 'intercompany-sales-orders', name: 'Intercompany Sales Orders', multiplier: 0.2 },
                        { code: 'credit-card-processing', name: 'Credit Card Processing', multiplier: 0.1, description: 'ISV: Nodus - Setup Fee' },
                        { code: 'returns-order-management', name: 'Returns Order Management', multiplier: 0.1 },
                        { code: 'sales-tax', name: 'Sales Tax', multiplier: 0.2 },
                        { code: 'receivables-management', name: 'Receivables Management', multiplier: 0.1, default_in_scope: true },
                        { code: 'credit-and-collections', name: 'Credit and Collections (Reminders)', multiplier: 0.1 },
                        { code: 'sales-budget', name: 'Sales Budget', multiplier: 0.1 },
                        { code: 'sales-commissions', name: 'Sales Commissions', multiplier: 0.2 },
                        { code: 'customer-payment-management', name: 'Customer Payment Management', multiplier: 0.1, default_in_scope: true },
                    ],
                },
                {
                    code: 'crm',
                    name: 'CRM',
                    default_multiplier: 1,
                    sort_order: 20,
                    items: [
                        { code: 'contact-management', name: 'Contact Management', multiplier: 0.1 },
                        { code: 'profile-management', name: 'Profile Management', multiplier: 0.1 },
                        { code: 'interaction-management', name: 'Interaction Management', multiplier: 0.3 },
                        { code: 'campaigns-and-segments', name: 'Campaigns and Segments', multiplier: 0.2 },
                        { code: 'opportunities-and-tasks', name: 'Opportunities And Tasks', multiplier: 0.2 },
                        { code: 'email-logging', name: 'Email Logging', multiplier: 0.1 },
                        { code: 'social-listening', name: 'Social Listening', multiplier: 0.2 },
                    ],
                },
            ],
        },
        // ... weitere Gruppen analog: procure-to-pay, receive-to-ship,
        // plan-to-produce, record-to-report, cash-and-bank, fixed-assets,
        // jobs, human-resources, service-management, administration,
        // accelerators, d365-ce, d365-hr, third-party.
    ],
};
```

**Datenquelle:** Die vollständigen Items, Sections und Multiplier sind im Excel-Sheet `Scope Sheet` (Spalten A=Function, G=Section, H=Multiplier). Default-In-Scope = Excel-Markierung "X" in Spalte "In Scope".

**Extraktions-Helper** (einmalig laufen lassen, um die us.ts-Daten zu generieren — die Excel liegt unter `C:/Users/40559/Downloads/Scope & Estimate - v20.xlsm` auf der Maschine des Initiators; wenn dort nicht vorhanden, dem User Bescheid sagen und Pfad erfragen):

```bash
# Python 3 + openpyxl (pip install openpyxl)
python scripts/extract-scope-catalog.py > /tmp/us-items.json
```

Skript `scripts/extract-scope-catalog.py`:

```python
import json, openpyxl, sys, re
wb = openpyxl.load_workbook(sys.argv[1] if len(sys.argv) > 1
                             else r'C:/Users/40559/Downloads/Scope & Estimate - v20.xlsm', data_only=True)
ws = wb['Scope Sheet']
rows = list(ws.iter_rows(values_only=True))
items = []
for r in rows[15:]:                  # rows 16+ contain the items
    name, in_scope, _, _, _, _, section, multiplier, *_ = (r + (None,)*9)[:9]
    if not name or in_scope is None and section is None:
        continue
    if isinstance(multiplier, (int, float)) and section:
        code = re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-',
                      str(name).lower().strip())).strip('-')
        items.append({
            'name': str(name).strip(),
            'code': code,
            'section': str(section).strip(),
            'multiplier': float(multiplier),
            'default_in_scope': str(in_scope or '').strip().upper() == 'X',
        })
print(json.dumps(items, indent=2, ensure_ascii=False))
```

Aus der JSON-Datei dann die TS-Struktur befüllen — Items nach `section`-Wert gruppieren und in die korrespondierende `CatalogSectionSeed.items`-Liste einsortieren. Section-Codes folgen ebenfalls dem `kebab-case`-Pattern (`Sales / AR` → `sales-ar`).

**Code-Generierung im Allgemeinen:** Item- und Section-`code` aus Namen ableiten (kebab-case, ASCII-only). Hilfs-One-Liner für TS-Side:
`name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')`.

- [ ] **Step 3: Typecheck**

```bash
npx tsc --noEmit
```

---

## Task 5: DE-Seed

**Files:**

- Create: `shared/data/scope-catalog/de.ts`

- [ ] **Step 1: DE-Seed-Datei**

```ts
// shared/data/scope-catalog/de.ts
import type { CatalogRegionSeed } from './types';

export const DE_SEED: CatalogRegionSeed = {
    region: 'DE',
    groups: [
        // Gleiche Struktur wie US, aber mit folgenden Anpassungen:
        // - Entfernt: 1099 Management, Sales Tax (US), Nodus, Insight Works,
        //   Xtivia GovCon365, Primo Payroll, BarTender.
        // - Ergänzt im Record-to-Report:
        //   { code: 'datev-export', name: 'DATEV-Export', multiplier: 0.2 },
        //   { code: 'ustva-meldung', name: 'UStVA-Meldung', multiplier: 0.2 },
        // - Behalten: Continia, Solver, Power BI.
        //
        // Phase-1-Acceptance läuft auch mit minimalem DE-Seed (z.B. nur
        // Record-to-Report ausgefüllt); der Rest kann über die Admin-UI
        // nachgepflegt werden.
    ],
};
```

Initial-Inhalt mindestens: `record-to-report` mit `gl`-Section + 5 Items + `datev-export` + `ustva-meldung`. Restliche Groups dürfen leer bleiben — Admin pflegt nach.

- [ ] **Step 2: Typecheck**

```bash
npx tsc --noEmit
```

---

## Task 6: Seed-Generator + Migration 022

**Files:**

- Create: `scripts/generate-scope-catalog-seed.ts`
- Create: `shared/lib/db/migrations/045_projektscoping_seed.sql`

- [ ] **Step 1: Generator-Skript**

```ts
// scripts/generate-scope-catalog-seed.ts
// Run: npx tsx scripts/generate-scope-catalog-seed.ts
// Writes: shared/lib/db/migrations/045_projektscoping_seed.sql
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { US_SEED } from '../shared/data/scope-catalog/us';
import { DE_SEED } from '../shared/data/scope-catalog/de';
import type { CatalogRegionSeed } from '../shared/data/scope-catalog/types';

const sqlEscape = (s: string) => s.replace(/'/g, "''");

function buildSql(seeds: CatalogRegionSeed[]): string {
    const out: string[] = [];
    out.push('-- Migration 045: Projektscoping catalog seed (US + DE)');
    out.push('-- Generated by scripts/generate-scope-catalog-seed.ts');
    out.push('-- DO NOT EDIT DIRECTLY — edit shared/data/scope-catalog/{us,de}.ts and regenerate.');
    out.push('');
    out.push('SET XACT_ABORT ON;');
    out.push('BEGIN TRAN;');
    out.push('');

    for (const seed of seeds) {
        for (const [gi, group] of seed.groups.entries()) {
            const gSort = group.sort_order ?? (gi + 1) * 10;
            out.push(`-- ${seed.region} / ${group.name}`);
            out.push(`IF NOT EXISTS (SELECT 1 FROM ScopeCatalogGroups WHERE region = '${seed.region}' AND code = '${group.code}')`);
            out.push(`INSERT INTO ScopeCatalogGroups (region, code, name, sort_order) VALUES ('${seed.region}', '${group.code}', N'${sqlEscape(group.name)}', ${gSort});`);
            out.push(`DECLARE @g_${seed.region}_${group.code.replace(/-/g, '_')} INT = (SELECT id FROM ScopeCatalogGroups WHERE region = '${seed.region}' AND code = '${group.code}');`);
            for (const [si, section] of group.sections.entries()) {
                const sSort = section.sort_order ?? (si + 1) * 10;
                const sMul = section.default_multiplier ?? 0;
                const sVar = `@s_${seed.region}_${group.code.replace(/-/g, '_')}_${section.code.replace(/-/g, '_')}`;
                out.push(`IF NOT EXISTS (SELECT 1 FROM ScopeCatalogSections WHERE group_id = @g_${seed.region}_${group.code.replace(/-/g, '_')} AND code = '${section.code}')`);
                out.push(`INSERT INTO ScopeCatalogSections (group_id, code, name, sort_order, default_multiplier) VALUES (@g_${seed.region}_${group.code.replace(/-/g, '_')}, '${section.code}', N'${sqlEscape(section.name)}', ${sSort}, ${sMul});`);
                out.push(`DECLARE ${sVar} INT = (SELECT id FROM ScopeCatalogSections WHERE group_id = @g_${seed.region}_${group.code.replace(/-/g, '_')} AND code = '${section.code}');`);
                for (const [ii, item] of section.items.entries()) {
                    const iSort = item.sort_order ?? (ii + 1) * 10;
                    const desc = item.description ? `N'${sqlEscape(item.description)}'` : 'NULL';
                    const defIn = item.default_in_scope ? 1 : 0;
                    out.push(`IF NOT EXISTS (SELECT 1 FROM ScopeCatalogItems WHERE section_id = ${sVar} AND code = '${item.code}')`);
                    out.push(`INSERT INTO ScopeCatalogItems (section_id, code, name, description, multiplier, default_in_scope, sort_order) VALUES (${sVar}, '${item.code}', N'${sqlEscape(item.name)}', ${desc}, ${item.multiplier}, ${defIn}, ${iSort});`);
                }
            }
            out.push('');
        }
    }

    out.push('COMMIT;');
    return out.join('\n');
}

const sql = buildSql([US_SEED, DE_SEED]);
// Script is expected to be run from the repo root: `npx tsx scripts/generate-scope-catalog-seed.ts`
const outPath = resolve(process.cwd(), 'shared/lib/db/migrations/045_projektscoping_seed.sql');
writeFileSync(outPath, sql, 'utf8');
console.log(`Wrote ${outPath}`);
```

- [ ] **Step 2: Generator ausführen**

```bash
npx tsx scripts/generate-scope-catalog-seed.ts
```

Erwartet: `Wrote .../045_projektscoping_seed.sql`. Datei prüfen — sollte mit `BEGIN TRAN` starten, `COMMIT;` enden, idempotent dank `IF NOT EXISTS`-Wrappern.

- [ ] **Step 3: Migration 022 ausführen**

```bash
sqlcmd -S <SERVER> -d nexus-prod -U <USER> -P "$DB_PASSWORD" \
  -i shared/lib/db/migrations/045_projektscoping_seed.sql
```

Erwartet: keine Fehler. Bei erneutem Ausführen: keine Inserts (alle `IF NOT EXISTS` greifen).

- [ ] **Step 4: Verifikation**

```sql
SELECT region, COUNT(*) AS items FROM ScopeCatalogItems i
INNER JOIN ScopeCatalogSections s ON s.id = i.section_id
INNER JOIN ScopeCatalogGroups g ON g.id = s.group_id
GROUP BY region;
```

Erwartet: US ~180 (je nach finalem Seed-Stand), DE ≥ 5.

---

## Task 7: API — GET /catalog

**Files:**

- Create: `app/api/projektscoping/catalog/route.ts`

- [ ] **Step 1: Route**

```ts
import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { getCatalogTree } from '@/shared/lib/db/projektscoping-client';

export async function GET(req: NextRequest) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const region = req.nextUrl.searchParams.get('region');
    if (region !== 'US' && region !== 'DE') {
        return NextResponse.json({ error: 'region must be US or DE' }, { status: 400 });
    }
    const includeInactive = req.nextUrl.searchParams.get('includeInactive') === 'true';
    const tree = await getCatalogTree(region, includeInactive);
    return NextResponse.json(tree);
}
```

- [ ] **Step 2: Manueller Test (curl gegen lokalen Dev)**

```bash
npm run dev   # in separatem Terminal
curl -s "http://localhost:3000/api/projektscoping/catalog?region=US" \
    -H "Cookie: $(cat .auth-test-cookie 2>/dev/null)" | head -c 200
```

Erwartet (mit Test-Account-Login): JSON mit `groups`, `sections`, `items`. Ohne Login → 401.

---

## Task 8: API — Projects Liste + Anlage + Detail

**Files:**

- Create: `app/api/projektscoping/projects/route.ts`
- Create: `app/api/projektscoping/projects/[id]/route.ts`
- Create: `features/projektscoping/lib/schemas.ts`

- [ ] **Step 1: Zod-Schemas**

```ts
// features/projektscoping/lib/schemas.ts
import { z } from 'zod';

export const RegionSchema = z.enum(['US', 'DE']);
export const StatusSchema = z.enum(['draft', 'in_review', 'won', 'lost', 'archived']);

export const CreateProjectInput = z.object({
    name: z.string().min(1).max(255),
    description: z.string().max(1000).nullable().optional(),
    region: RegionSchema,
});

export const UpdateProjectHeaderInput = z.object({
    name: z.string().min(1).max(255).optional(),
    status: StatusSchema.optional(),
}).refine(v => v.name !== undefined || v.status !== undefined, { message: 'no fields to update' });

export const UpdateProjectItemInput = z.object({
    in_scope: z.boolean().optional(),
    integration: z.boolean().optional(),
    standard_workflow: z.boolean().optional(),
    comments: z.string().nullable().optional(),
}).refine(v => Object.values(v).some(x => x !== undefined), { message: 'no fields to update' });

const CodeRegex = /^[a-z0-9-]+$/;
export const CreateCatalogGroupInput = z.object({
    region: RegionSchema,
    code: z.string().min(1).max(64).regex(CodeRegex),
    name: z.string().min(1).max(255),
    sort_order: z.number().int().min(0).default(0),
});
export const UpdateCatalogGroupInput = z.object({
    code: z.string().min(1).max(64).regex(CodeRegex).optional(),
    name: z.string().min(1).max(255).optional(),
    sort_order: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
});

export const CreateCatalogSectionInput = z.object({
    group_id: z.number().int().positive(),
    code: z.string().min(1).max(64).regex(CodeRegex),
    name: z.string().min(1).max(255),
    sort_order: z.number().int().min(0).default(0),
    default_multiplier: z.number().min(0).max(10).default(0),
});
export const UpdateCatalogSectionInput = CreateCatalogSectionInput.partial().extend({
    is_active: z.boolean().optional(),
});

export const CreateCatalogItemInput = z.object({
    section_id: z.number().int().positive(),
    code: z.string().min(1).max(64).regex(CodeRegex),
    name: z.string().min(1).max(255),
    description: z.string().nullable().optional(),
    multiplier: z.number().min(0).max(10),
    default_in_scope: z.boolean().default(false),
    sort_order: z.number().int().min(0).default(0),
});
export const UpdateCatalogItemInput = CreateCatalogItemInput.partial().extend({
    is_active: z.boolean().optional(),
});
```

- [ ] **Step 2: List + Create**

```ts
// app/api/projektscoping/projects/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    listScopingProjects,
    createScopingProject,
} from '@/shared/lib/db/projektscoping-client';
import { CreateProjectInput } from '@/features/projektscoping/lib/schemas';

export async function GET() {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;
    const projects = await listScopingProjects();
    return NextResponse.json({ projects });
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;
    const session = await auth();
    const email = session?.user?.email;
    if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const parsed = CreateProjectInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const project = await createScopingProject({
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        region: parsed.data.region,
        created_by: email,
    });
    return NextResponse.json({ project }, { status: 201 });
}
```

- [ ] **Step 3: Detail + Patch + Archive**

```ts
// app/api/projektscoping/projects/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    getScopingProject,
    updateScopingProjectHeader,
    archiveScopingProject,
} from '@/shared/lib/db/projektscoping-client';
import { UpdateProjectHeaderInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
    const result = await getScopingProject(numId);
    if (!result) return NextResponse.json({ error: 'not found' }, { status: 404 });
    return NextResponse.json(result);
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
    const parsed = UpdateProjectHeaderInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    await updateScopingProjectHeader(numId, parsed.data);
    return NextResponse.json({ ok: true });
}

export async function DELETE(_: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
    await archiveScopingProject(numId);
    return NextResponse.json({ ok: true });
}
```

- [ ] **Step 4: Manueller Test**

```bash
# Anlage (Test-Account-Cookie vorausgesetzt)
curl -s -X POST "http://localhost:3000/api/projektscoping/projects" \
    -H "Content-Type: application/json" \
    -H "Cookie: $(cat .auth-test-cookie)" \
    -d '{"name":"Test Customer A","region":"US"}'

# Liste
curl -s "http://localhost:3000/api/projektscoping/projects" \
    -H "Cookie: $(cat .auth-test-cookie)"
```

Erwartet: 1. POST liefert 201 + `{project: {...}}` mit `id` (Sidecar-Int-ID), `project_id` (UUID-string), `name`. 2. GET listet das Projekt.

---

## Task 9: API — Project Items PATCH

**Files:**

- Create: `app/api/projektscoping/projects/[id]/items/[catalogItemId]/route.ts`

- [ ] **Step 1: Route**

```ts
import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { upsertScopingProjectItem } from '@/shared/lib/db/projektscoping-client';
import { UpdateProjectItemInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string; catalogItemId: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;
    const { id, catalogItemId } = await ctx.params;
    const sp = Number(id);
    const ci = Number(catalogItemId);
    if (!Number.isFinite(sp) || !Number.isFinite(ci)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }
    const parsed = UpdateProjectItemInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const item = await upsertScopingProjectItem({
        scoping_project_id: sp,
        catalog_item_id: ci,
        ...parsed.data,
    });
    return NextResponse.json({ item });
}
```

- [ ] **Step 2: Manueller Test**

```bash
# in_scope togglen
curl -s -X PATCH "http://localhost:3000/api/projektscoping/projects/1/items/1" \
    -H "Content-Type: application/json" \
    -H "Cookie: $(cat .auth-test-cookie)" \
    -d '{"in_scope":true}'
```

Erwartet: 200 + `{item: {...}}`. Erneuter Call mit `{"in_scope":false}` flippt. In der DB: ein Row in `ScopingProjectItems`, beim 2. Call MERGE-Update.

---

## Task 10: API — Admin Catalog CRUD

**Files:**

- Create: `app/api/projektscoping/catalog/groups/route.ts`
- Create: `app/api/projektscoping/catalog/groups/[id]/route.ts`
- Create: `app/api/projektscoping/catalog/sections/route.ts`
- Create: `app/api/projektscoping/catalog/sections/[id]/route.ts`
- Create: `app/api/projektscoping/catalog/items/route.ts`
- Create: `app/api/projektscoping/catalog/items/[id]/route.ts`

- [ ] **Step 1: Hilfs-Guard für Admin-Routes**

Alle 6 Routes folgen demselben Muster: zuerst `requireTileAccess('projektscoping')`, danach `requireAdmin()`. Beispiel für Groups-POST:

```ts
// app/api/projektscoping/catalog/groups/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { createCatalogGroup } from '@/shared/lib/db/projektscoping-client';
import { CreateCatalogGroupInput } from '@/features/projektscoping/lib/schemas';

export async function POST(req: NextRequest) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const parsed = CreateCatalogGroupInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const group = await createCatalogGroup({ ...parsed.data });
    return NextResponse.json({ group }, { status: 201 });
}
```

```ts
// app/api/projektscoping/catalog/groups/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { softDeleteCatalogGroup, updateCatalogGroup } from '@/shared/lib/db/projektscoping-client';
import { UpdateCatalogGroupInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const { id } = await ctx.params;
    const parsed = UpdateCatalogGroupInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const group = await updateCatalogGroup(Number(id), parsed.data);
    if (!group) return NextResponse.json({ error: 'no changes' }, { status: 400 });
    return NextResponse.json({ group });
}

export async function DELETE(_: NextRequest, ctx: Ctx) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const { id } = await ctx.params;
    await softDeleteCatalogGroup(Number(id));
    return NextResponse.json({ ok: true });
}
```

**Sections & Items:** Wiederhole dasselbe Muster (1:1, nur die Funktions- und Schema-Namen wechseln: `createCatalogSection`/`UpdateCatalogSectionInput`/`softDeleteCatalogSection`, `createCatalogItem`/`UpdateCatalogItemInput`/`softDeleteCatalogItem`).

- [ ] **Step 2: `admin-guard.ts` prüfen**

```bash
grep -n "export.*requireAdmin" shared/lib/auth/admin-guard.ts
```

Erwartet: `requireAdmin` ist als async-Funktion exportiert, gibt `NextResponse | null` zurück. Falls Signatur abweicht: Aufruf entsprechend anpassen.

- [ ] **Step 3: Manueller Test**

```bash
# Mit Admin-Account: neue Group anlegen
curl -s -X POST "http://localhost:3000/api/projektscoping/catalog/groups" \
    -H "Content-Type: application/json" \
    -H "Cookie: $(cat .auth-admin-cookie)" \
    -d '{"region":"DE","code":"test-group","name":"Test Gruppe","sort_order":999}'
```

Erwartet: 201. Mit Non-Admin-Cookie → 403.

---

## Task 11: i18n-Strings

**Files:**

- Modify: `messages/de.json`
- Modify: `messages/en.json`

- [ ] **Step 1: DE-Namespace**

In `messages/de.json` auf oberster Ebene (alphabetisch passend einsortieren):

```json
"Projektscoping": {
  "tileLabel": "Neues Projekt",
  "pageTitle": "Projekte",
  "createButton": "+ Neues Projekt",
  "createDialog": {
    "title": "Neues Projekt anlegen",
    "name": "Projektname",
    "description": "Beschreibung (optional)",
    "region": "Region",
    "regionUS": "US",
    "regionDE": "DE",
    "submit": "Anlegen",
    "cancel": "Abbrechen"
  },
  "list": {
    "empty": "Noch keine Projekte angelegt.",
    "updated": "Aktualisiert",
    "status": {
      "draft": "Entwurf",
      "in_review": "In Review",
      "won": "Gewonnen",
      "lost": "Verloren",
      "archived": "Archiviert"
    }
  },
  "detail": {
    "counterTemplate": "{inScope} von {total} Items in Scope",
    "archiveButton": "Projekt archivieren",
    "archiveConfirm": "Projekt wirklich archivieren?",
    "inScope": "In Scope",
    "integration": "Integration",
    "standardWorkflow": "Std. Workflow",
    "comments": "Kommentar",
    "commentPlaceholder": "Kommentar zu diesem Item…",
    "deprecated": "(deaktiviert)"
  },
  "admin": {
    "pageTitle": "Scope-Catalog",
    "regionUS": "US-Katalog",
    "regionDE": "DE-Katalog",
    "tabGroups": "Gruppen",
    "tabSections": "Sektionen",
    "tabItems": "Items",
    "showInactive": "Inaktive anzeigen",
    "newGroup": "+ Neue Gruppe",
    "newSection": "+ Neue Sektion",
    "newItem": "+ Neues Item",
    "active": "Aktiv",
    "actions": "Aktionen",
    "edit": "Bearbeiten",
    "softDelete": "Deaktivieren",
    "restore": "Reaktivieren",
    "form": {
      "code": "Code (z.B. order-to-cash)",
      "name": "Name",
      "description": "Beschreibung",
      "multiplier": "Multiplier",
      "defaultMultiplier": "Default Multiplier",
      "defaultInScope": "Default: In Scope",
      "sortOrder": "Sortier-Reihenfolge",
      "section": "Sektion",
      "save": "Speichern"
    }
  },
  "toast": {
    "saved": "Gespeichert",
    "saveFailed": "Speichern fehlgeschlagen",
    "archived": "Archiviert"
  }
}
```

- [ ] **Step 2: EN-Mirror**

In `messages/en.json` denselben Namespace mit englischen Strings (1:1 Übersetzung).

- [ ] **Step 3: Typecheck**

```bash
npx tsc --noEmit
```

---

## Task 12: UI-Foundation (Types, API-Client, Catalog-Merge)

**Files:**

- Create: `features/projektscoping/lib/types.ts`
- Create: `features/projektscoping/lib/api-client.ts`
- Create: `features/projektscoping/lib/catalog-merge.ts`

- [ ] **Step 1: UI-Types**

```ts
// features/projektscoping/lib/types.ts
export type Region = 'US' | 'DE';
export type ProjectStatus = 'draft' | 'in_review' | 'won' | 'lost' | 'archived';

export interface ProjectListItem {
    id: number;                  // ScopingProjects.id (INT)
    name: string;                // Projects.name
    description: string | null;  // Projects.description
    region: Region;
    status: ProjectStatus;
    created_by: string;          // ScopingProjects.created_by (email)
    created_at: string;
    updated_at: string;
    project_id: string;          // Projects.id (UUID)
}

export interface CatalogGroup {
    id: number;
    code: string;
    name: string;
    sort_order: number;
    is_active: boolean;
    sections: CatalogSection[];
}

export interface CatalogSection {
    id: number;
    group_id: number;
    code: string;
    name: string;
    sort_order: number;
    default_multiplier: number;
    is_active: boolean;
    items: CatalogItem[];
}

export interface CatalogItem {
    id: number;
    section_id: number;
    code: string;
    name: string;
    description: string | null;
    multiplier: number;
    default_in_scope: boolean;
    is_active: boolean;
    sort_order: number;
}

export interface ScopeItemState {
    in_scope: boolean;
    integration: boolean;
    standard_workflow: boolean;
    comments: string | null;
    deprecated?: boolean;   // true if catalog item became inactive after touch
}

export interface ScopeTreeNode extends CatalogGroup {
    sections: (CatalogSection & {
        items: (CatalogItem & { state: ScopeItemState })[];
    })[];
}
```

- [ ] **Step 2: catalog-merge**

```ts
// features/projektscoping/lib/catalog-merge.ts
import type { CatalogGroup, CatalogSection, CatalogItem, ScopeItemState, ScopeTreeNode } from './types';

interface FlatCatalog {
    groups: (CatalogGroup & { sections?: never })[];
    sections: (CatalogSection & { items?: never })[];
    items: CatalogItem[];
}

export function mergeCatalogWithState(
    flat: FlatCatalog,
    projectItems: Array<{
        catalog_item_id: number;
        in_scope: boolean;
        integration: boolean;
        standard_workflow: boolean;
        comments: string | null;
    }>,
): ScopeTreeNode[] {
    const stateByItem = new Map(projectItems.map(p => [p.catalog_item_id, p]));
    const itemsBySection = new Map<number, CatalogItem[]>();
    for (const it of flat.items) {
        if (!itemsBySection.has(it.section_id)) itemsBySection.set(it.section_id, []);
        itemsBySection.get(it.section_id)!.push(it);
    }
    const sectionsByGroup = new Map<number, CatalogSection[]>();
    for (const s of flat.sections) {
        if (!sectionsByGroup.has(s.group_id)) sectionsByGroup.set(s.group_id, []);
        sectionsByGroup.get(s.group_id)!.push(s);
    }
    return flat.groups
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .map(g => ({
            ...g,
            sections: (sectionsByGroup.get(g.id) ?? [])
                .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
                .map(s => ({
                    ...s,
                    items: (itemsBySection.get(s.id) ?? [])
                        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
                        .map(it => {
                            const st = stateByItem.get(it.id);
                            const state: ScopeItemState = st
                                ? {
                                    in_scope: st.in_scope,
                                    integration: st.integration,
                                    standard_workflow: st.standard_workflow,
                                    comments: st.comments,
                                    deprecated: !it.is_active,
                                }
                                : {
                                    in_scope: it.default_in_scope,
                                    integration: false,
                                    standard_workflow: false,
                                    comments: null,
                                };
                            return { ...it, state };
                        }),
                })),
        }));
}
```

- [ ] **Step 3: API-Client**

```ts
// features/projektscoping/lib/api-client.ts
import type { ProjectListItem, ScopeItemState, Region, ProjectStatus, CatalogGroup, CatalogSection, CatalogItem } from './types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
    const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
    if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${url} → ${res.status}`);
    return res.json() as Promise<T>;
}

export const projectsApi = {
    list: () => jsonFetch<{ projects: ProjectListItem[] }>('/api/projektscoping/projects'),
    create: (input: { name: string; description?: string | null; region: Region }) =>
        jsonFetch<{ project: ProjectListItem }>('/api/projektscoping/projects', {
            method: 'POST', body: JSON.stringify(input),
        }),
    detail: (id: number) =>
        jsonFetch<{ project: ProjectListItem; items: Array<{
            catalog_item_id: number;
            in_scope: boolean;
            integration: boolean;
            standard_workflow: boolean;
            comments: string | null;
        }> }>(`/api/projektscoping/projects/${id}`),
    patchHeader: (id: number, patch: { name?: string; status?: ProjectStatus }) =>
        jsonFetch<{ ok: true }>(`/api/projektscoping/projects/${id}`, {
            method: 'PATCH', body: JSON.stringify(patch),
        }),
    archive: (id: number) =>
        jsonFetch<{ ok: true }>(`/api/projektscoping/projects/${id}`, { method: 'DELETE' }),
    patchItem: (projectId: number, catalogItemId: number, patch: Partial<ScopeItemState>) =>
        jsonFetch<{ item: unknown }>(`/api/projektscoping/projects/${projectId}/items/${catalogItemId}`, {
            method: 'PATCH', body: JSON.stringify(patch),
        }),
};

export const catalogApi = {
    tree: (region: Region, includeInactive = false) =>
        jsonFetch<{ groups: CatalogGroup[]; sections: CatalogSection[]; items: CatalogItem[] }>(
            `/api/projektscoping/catalog?region=${region}${includeInactive ? '&includeInactive=true' : ''}`),
    createGroup:    (b: { region: Region; code: string; name: string; sort_order: number }) => jsonFetch('/api/projektscoping/catalog/groups',   { method: 'POST',  body: JSON.stringify(b) }),
    patchGroup:     (id: number, b: object) => jsonFetch(`/api/projektscoping/catalog/groups/${id}`,   { method: 'PATCH',  body: JSON.stringify(b) }),
    softDeleteGroup:(id: number) =>           jsonFetch(`/api/projektscoping/catalog/groups/${id}`,   { method: 'DELETE' }),
    createSection:  (b: object) =>            jsonFetch('/api/projektscoping/catalog/sections', { method: 'POST', body: JSON.stringify(b) }),
    patchSection:   (id: number, b: object) => jsonFetch(`/api/projektscoping/catalog/sections/${id}`, { method: 'PATCH',  body: JSON.stringify(b) }),
    softDeleteSection:(id: number) =>         jsonFetch(`/api/projektscoping/catalog/sections/${id}`, { method: 'DELETE' }),
    createItem:     (b: object) =>            jsonFetch('/api/projektscoping/catalog/items',    { method: 'POST', body: JSON.stringify(b) }),
    patchItem:      (id: number, b: object) => jsonFetch(`/api/projektscoping/catalog/items/${id}`,    { method: 'PATCH',  body: JSON.stringify(b) }),
    softDeleteItem: (id: number) =>           jsonFetch(`/api/projektscoping/catalog/items/${id}`,    { method: 'DELETE' }),
};
```

- [ ] **Step 4: Typecheck**

```bash
npx tsc --noEmit
```

---

## Task 13: UI — Projekt-Liste + Create-Dialog

**Files:**

- Create: `app/[locale]/projektscoping/page.tsx`
- Create: `features/projektscoping/components/project-list.tsx`
- Create: `features/projektscoping/components/project-create-dialog.tsx`

- [ ] **Step 1: Page-Wrapper (Server-Component)**

```tsx
// app/[locale]/projektscoping/page.tsx
import { ProjectList } from '@/features/projektscoping/components/project-list';
import { PageTitle } from '@/shared/components/page-title';

export default function ProjektscopingPage() {
    return (
        <div className="p-6">
            <PageTitle title="Projekte" />
            <ProjectList />
        </div>
    );
}
```

- [ ] **Step 2: project-list.tsx (Client)**

```tsx
'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { projectsApi } from '../lib/api-client';
import type { ProjectListItem } from '../lib/types';
import { ProjectCreateDialog } from './project-create-dialog';

export function ProjectList() {
    const t = useTranslations('Projektscoping');
    const [projects, setProjects] = useState<ProjectListItem[]>([]);
    const [openCreate, setOpenCreate] = useState(false);
    const [loading, setLoading] = useState(true);

    async function reload() {
        const { projects } = await projectsApi.list();
        setProjects(projects);
        setLoading(false);
    }
    useEffect(() => { reload(); }, []);

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <span className="text-sm text-zinc-400">{projects.length} Projekte</span>
                <button
                    onClick={() => setOpenCreate(true)}
                    className="inline-flex items-center gap-2 rounded bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-500"
                >
                    <Plus size={14} /> {t('createButton')}
                </button>
            </div>
            {loading ? (
                <div className="text-zinc-500">…</div>
            ) : projects.length === 0 ? (
                <div className="rounded border border-[#2d3136] bg-[#1a1d21] p-10 text-center text-zinc-400">
                    {t('list.empty')}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {projects.map(p => (
                        <Link key={p.id} href={`/projektscoping/${p.id}`}
                              className="block rounded border border-[#2d3136] bg-[#1a1d21] p-4 hover:border-emerald-700">
                            <div className="mb-1 text-lg font-medium text-white">{p.name}</div>
                            <div className="flex items-center gap-2 text-xs">
                                <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300">{p.region}</span>
                                <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300">
                                    {t(`list.status.${p.status}` as Parameters<typeof t>[0])}
                                </span>
                                <span className="ml-auto text-zinc-500">
                                    {new Date(p.updated_at).toLocaleDateString()}
                                </span>
                            </div>
                        </Link>
                    ))}
                </div>
            )}
            <ProjectCreateDialog
                open={openCreate}
                onClose={() => setOpenCreate(false)}
                onCreated={reload}
            />
        </div>
    );
}
```

- [ ] **Step 3: project-create-dialog.tsx**

```tsx
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { projectsApi } from '../lib/api-client';
import type { Region } from '../lib/types';

export function ProjectCreateDialog({
    open, onClose, onCreated,
}: { open: boolean; onClose: () => void; onCreated: () => void }) {
    const t = useTranslations('Projektscoping.createDialog');
    const router = useRouter();
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [region, setRegion] = useState<Region>('DE');
    const [busy, setBusy] = useState(false);

    if (!open) return null;

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        try {
            const { project } = await projectsApi.create({ name: name.trim(), description: description.trim() || null, region });
            onCreated();
            onClose();
            router.push(`/projektscoping/${project.id}`);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form onSubmit={submit} className="w-full max-w-md rounded border border-[#2d3136] bg-[#1a1d21] p-6 space-y-4">
                <h2 className="text-lg font-medium text-white">{t('title')}</h2>
                <label className="block">
                    <span className="text-xs text-zinc-400">{t('name')}</span>
                    <input value={name} onChange={e => setName(e.target.value)} required maxLength={255}
                           className="mt-1 w-full rounded border border-[#2d3136] bg-[#0B1120] px-3 py-1.5 text-sm text-white" />
                </label>
                <label className="block">
                    <span className="text-xs text-zinc-400">{t('description')}</span>
                    <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} rows={3}
                              className="mt-1 w-full rounded border border-[#2d3136] bg-[#0B1120] px-3 py-1.5 text-sm text-white" />
                </label>
                <div>
                    <span className="text-xs text-zinc-400">{t('region')}</span>
                    <div className="mt-1 flex gap-3 text-sm">
                        <label className="flex items-center gap-1.5 text-white">
                            <input type="radio" checked={region === 'DE'} onChange={() => setRegion('DE')} /> {t('regionDE')}
                        </label>
                        <label className="flex items-center gap-1.5 text-white">
                            <input type="radio" checked={region === 'US'} onChange={() => setRegion('US')} /> {t('regionUS')}
                        </label>
                    </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={onClose} disabled={busy}
                            className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-zinc-300">
                        {t('cancel')}
                    </button>
                    <button type="submit" disabled={busy || !name.trim()}
                            className="rounded bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-500 disabled:opacity-50">
                        {t('submit')}
                    </button>
                </div>
            </form>
        </div>
    );
}
```

- [ ] **Step 4: Dev-Server + Klick-Test**

```bash
npm run dev
```

- Browser auf `http://localhost:3000/de/projektscoping`
- Login mit Test-Account, falls nötig
- Liste leer → klick „+ Neues Projekt" → Dialog erscheint
- Name eingeben, US wählen, Submit → Navigation auf Detail (404, normal — Detail kommt in Task 14)

---

## Task 14: UI — Projekt-Detail (Header + Scope-Tree + Auto-Save)

**Files:**

- Create: `app/[locale]/projektscoping/[id]/page.tsx`
- Create: `features/projektscoping/components/project-detail-page.tsx`
- Create: `features/projektscoping/components/project-header.tsx`
- Create: `features/projektscoping/components/scope-group-accordion.tsx`
- Create: `features/projektscoping/components/scope-item-row.tsx`
- Create: `features/projektscoping/components/scope-comment-popover.tsx`

- [ ] **Step 1: Page-Wrapper**

```tsx
// app/[locale]/projektscoping/[id]/page.tsx
import { ProjectDetailPage } from '@/features/projektscoping/components/project-detail-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectDetailPage projectId={Number(id)} />;
}
```

- [ ] **Step 2: ProjectDetailPage (lädt Daten, kombiniert mergeCatalogWithState)**

```tsx
'use client';
import { useEffect, useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { usePageTitle } from '@/shared/components/page-title';
import { projectsApi, catalogApi } from '../lib/api-client';
import { mergeCatalogWithState } from '../lib/catalog-merge';
import type { ProjectListItem, ScopeTreeNode, ScopeItemState } from '../lib/types';
import { ProjectHeader } from './project-header';
import { ScopeGroupAccordion } from './scope-group-accordion';

export function ProjectDetailPage({ projectId }: { projectId: number }) {
    const t = useTranslations('Projektscoping.detail');
    const [project, setProject] = useState<ProjectListItem | null>(null);
    const [tree, setTree] = useState<ScopeTreeNode[]>([]);
    usePageTitle(project?.name ?? '…');

    const load = useCallback(async () => {
        const detail = await projectsApi.detail(projectId);
        const flat = await catalogApi.tree(detail.project.region);
        const merged = mergeCatalogWithState(
            { groups: flat.groups as never, sections: flat.sections as never, items: flat.items },
            detail.items,
        );
        setProject(detail.project);
        setTree(merged);
    }, [projectId]);
    useEffect(() => { load(); }, [load]);

    const onItemPatch = async (catalogItemId: number, patch: Partial<ScopeItemState>) => {
        setTree(prev => prev.map(g => ({
            ...g,
            sections: g.sections.map(s => ({
                ...s,
                items: s.items.map(it =>
                    it.id === catalogItemId
                        ? { ...it, state: { ...it.state, ...patch } as ScopeItemState }
                        : it),
            })),
        })));
        try {
            await projectsApi.patchItem(projectId, catalogItemId, patch);
        } catch {
            // rollback by reloading
            await load();
        }
    };

    const inScopeCount = tree.flatMap(g => g.sections.flatMap(s => s.items)).filter(i => i.state.in_scope).length;
    const totalCount = tree.flatMap(g => g.sections.flatMap(s => s.items)).length;

    if (!project) return <div className="p-6 text-zinc-400">…</div>;
    return (
        <div className="p-6 space-y-4">
            <ProjectHeader project={project} onPatch={async patch => { await projectsApi.patchHeader(projectId, patch); await load(); }} />
            <div className="text-sm text-zinc-400">
                {t('counterTemplate', { inScope: inScopeCount, total: totalCount })}
            </div>
            <div className="space-y-2">
                {tree.map(g => (
                    <ScopeGroupAccordion key={g.id} group={g} onItemPatch={onItemPatch} />
                ))}
            </div>
        </div>
    );
}
```

- [ ] **Step 3: ProjectHeader**

```tsx
'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectListItem, ProjectStatus } from '../lib/types';

const STATUSES: ProjectStatus[] = ['draft', 'in_review', 'won', 'lost', 'archived'];

export function ProjectHeader({
    project, onPatch,
}: { project: ProjectListItem; onPatch: (p: { name?: string; status?: ProjectStatus }) => Promise<void> }) {
    const t = useTranslations('Projektscoping.list.status');
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(project.name);
    return (
        <div className="flex items-center gap-3">
            {editing ? (
                <input
                    autoFocus value={name} onChange={e => setName(e.target.value)}
                    onBlur={async () => { setEditing(false); if (name !== project.name) await onPatch({ name }); }}
                    onKeyDown={async e => {
                        if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); }
                        if (e.key === 'Escape') { setName(project.name); setEditing(false); }
                    }}
                    className="text-2xl font-medium text-white bg-transparent border-b border-zinc-600"
                />
            ) : (
                <h1 onClick={() => setEditing(true)} className="text-2xl font-medium text-white cursor-text">
                    {project.name}
                </h1>
            )}
            <select
                value={project.status}
                onChange={e => onPatch({ status: e.target.value as ProjectStatus })}
                className="rounded bg-zinc-800 px-2 py-1 text-sm text-white"
            >
                {STATUSES.map(s => <option key={s} value={s}>{t(s)}</option>)}
            </select>
            <span className="rounded bg-zinc-800 px-2 py-1 text-xs text-zinc-300">{project.region}</span>
        </div>
    );
}
```

- [ ] **Step 4: ScopeGroupAccordion + ScopeItemRow + ScopeCommentPopover**

```tsx
// features/projektscoping/components/scope-group-accordion.tsx
'use client';
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ScopeTreeNode, ScopeItemState } from '../lib/types';
import { ScopeItemRow } from './scope-item-row';

export function ScopeGroupAccordion({
    group, onItemPatch,
}: { group: ScopeTreeNode; onItemPatch: (id: number, patch: Partial<ScopeItemState>) => Promise<void> }) {
    const [open, setOpen] = useState(false);
    const itemsAll = group.sections.flatMap(s => s.items);
    const inScope = itemsAll.filter(i => i.state.in_scope).length;
    return (
        <div className="rounded border border-[#2d3136] bg-[#1a1d21]">
            <button onClick={() => setOpen(o => !o)}
                    className="flex w-full items-center gap-2 px-4 py-3 text-left text-white hover:bg-[#22262b]">
                {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                <span className="font-medium">{group.name}</span>
                <span className="ml-auto text-xs text-zinc-400">[{inScope}/{itemsAll.length} in Scope]</span>
            </button>
            {open && (
                <div className="border-t border-[#2d3136] px-4 py-3 space-y-4">
                    {group.sections.map(s => (
                        <div key={s.id}>
                            <h3 className="mb-2 text-sm font-medium text-zinc-300">{s.name}</h3>
                            <div className="divide-y divide-[#22262b]">
                                {s.items.map(it => (
                                    <ScopeItemRow key={it.id} item={it} onPatch={p => onItemPatch(it.id, p)} />
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
```

```tsx
// features/projektscoping/components/scope-item-row.tsx
'use client';
import { useTranslations } from 'next-intl';
import { ScopeCommentPopover } from './scope-comment-popover';
import type { CatalogItem, ScopeItemState } from '../lib/types';

export function ScopeItemRow({
    item, onPatch,
}: { item: CatalogItem & { state: ScopeItemState }; onPatch: (p: Partial<ScopeItemState>) => void }) {
    const t = useTranslations('Projektscoping.detail');
    return (
        <div className="flex items-center gap-3 py-2 text-sm">
            <span className="flex-1 text-white">
                {item.name}
                {item.state.deprecated && <span className="ml-2 text-xs text-amber-500">{t('deprecated')}</span>}
            </span>
            <label className="flex items-center gap-1.5 text-zinc-300">
                <input type="checkbox" checked={item.state.in_scope}
                       onChange={e => onPatch({ in_scope: e.target.checked })} /> {t('inScope')}
            </label>
            <label className="flex items-center gap-1.5 text-zinc-300">
                <input type="checkbox" checked={item.state.integration}
                       onChange={e => onPatch({ integration: e.target.checked })} /> {t('integration')}
            </label>
            <label className="flex items-center gap-1.5 text-zinc-300">
                <input type="checkbox" checked={item.state.standard_workflow}
                       onChange={e => onPatch({ standard_workflow: e.target.checked })} /> {t('standardWorkflow')}
            </label>
            <ScopeCommentPopover value={item.state.comments} onSave={v => onPatch({ comments: v })} />
        </div>
    );
}
```

```tsx
// features/projektscoping/components/scope-comment-popover.tsx
'use client';
import { useEffect, useRef, useState } from 'react';
import { MessageSquare, MessageSquareText } from 'lucide-react';
import { useTranslations } from 'next-intl';

export function ScopeCommentPopover({ value, onSave }: { value: string | null; onSave: (v: string | null) => void }) {
    const t = useTranslations('Projektscoping.detail');
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState(value ?? '');
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const filled = value !== null && value !== '';

    useEffect(() => { setDraft(value ?? ''); }, [value]);

    useEffect(() => {
        if (!open) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => { onSave(draft.trim() ? draft : null); }, 500);
        return () => { if (timer.current) clearTimeout(timer.current); };
    }, [draft, open, onSave]);

    return (
        <div className="relative">
            <button onClick={() => setOpen(o => !o)} className={`p-1 ${filled ? 'text-emerald-400' : 'text-zinc-500'}`}>
                {filled ? <MessageSquareText size={16} /> : <MessageSquare size={16} />}
            </button>
            {open && (
                <div className="absolute right-0 top-7 z-10 w-72 rounded border border-[#2d3136] bg-[#1a1d21] p-3 shadow">
                    <textarea autoFocus rows={4} value={draft} onChange={e => setDraft(e.target.value)}
                              placeholder={t('commentPlaceholder')}
                              onBlur={() => setTimeout(() => setOpen(false), 100)}
                              className="w-full rounded border border-[#2d3136] bg-[#0B1120] p-2 text-sm text-white" />
                </div>
            )}
        </div>
    );
}
```

- [ ] **Step 5: Klick-Test**

- Detail-Seite öffnet sich → Header zeigt Name, Status-Dropdown, Region-Badge, Counter
- Akkordeon klappt auf/zu, Counter aktualisiert sich beim Toggle
- Checkbox-Click → API-Call (Network-Tab prüfen), Optimistic-UI
- Comment eingeben → 500ms später `PATCH /items/[id]` mit `{comments: "..."}`
- Reload → Werte persistieren

---

## Task 15: UI — Admin Catalog

**Files:**

- Create: `app/[locale]/settings/scope-catalog/page.tsx`
- Create: `app/[locale]/settings/scope-catalog/items/[id]/page.tsx`
- Create: `features/projektscoping/components/admin/catalog-overview.tsx`
- Create: `features/projektscoping/components/admin/catalog-groups-tab.tsx`
- Create: `features/projektscoping/components/admin/catalog-sections-tab.tsx`
- Create: `features/projektscoping/components/admin/catalog-items-tab.tsx`
- Create: `features/projektscoping/components/admin/catalog-item-form.tsx`

- [ ] **Step 1: Page-Wrapper mit Admin-Guard (Server-Component)**

```tsx
// app/[locale]/settings/scope-catalog/page.tsx
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getUserByEmail } from '@/shared/lib/db/workspace-client';
import { CatalogOverview } from '@/features/projektscoping/components/admin/catalog-overview';
import { PageTitle } from '@/shared/components/page-title';

export default async function Page() {
    const session = await auth();
    if (!session?.user?.email) redirect('/api/auth/signin');
    const user = await getUserByEmail(session.user.email);
    if (user?.role !== 'admin') {
        return <div className="p-6 text-zinc-400">Zugriff verweigert.</div>;
    }
    return (
        <div className="p-6">
            <PageTitle title="Scope-Catalog" />
            <CatalogOverview />
        </div>
    );
}
```

- [ ] **Step 2: CatalogOverview**

```tsx
// features/projektscoping/components/admin/catalog-overview.tsx
'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Region } from '../../lib/types';
import { CatalogGroupsTab } from './catalog-groups-tab';
import { CatalogSectionsTab } from './catalog-sections-tab';
import { CatalogItemsTab } from './catalog-items-tab';

export function CatalogOverview() {
    const t = useTranslations('Projektscoping.admin');
    const [region, setRegion] = useState<Region>('DE');
    const [tab, setTab] = useState<'groups' | 'sections' | 'items'>('items');
    const [showInactive, setShowInactive] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const refresh = () => setRefreshKey(k => k + 1);

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-2">
                <RegionTab cur={region} val="DE" set={setRegion} label={t('regionDE')} />
                <RegionTab cur={region} val="US" set={setRegion} label={t('regionUS')} />
                <label className="ml-auto flex items-center gap-2 text-sm text-zinc-300">
                    <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} />
                    {t('showInactive')}
                </label>
            </div>
            <div className="flex gap-2 border-b border-[#2d3136]">
                <SubTab cur={tab} val="groups" set={setTab} label={t('tabGroups')} />
                <SubTab cur={tab} val="sections" set={setTab} label={t('tabSections')} />
                <SubTab cur={tab} val="items" set={setTab} label={t('tabItems')} />
            </div>
            {tab === 'groups'   && <CatalogGroupsTab   region={region} showInactive={showInactive} refreshKey={refreshKey} onChanged={refresh} />}
            {tab === 'sections' && <CatalogSectionsTab region={region} showInactive={showInactive} refreshKey={refreshKey} onChanged={refresh} />}
            {tab === 'items'    && <CatalogItemsTab    region={region} showInactive={showInactive} refreshKey={refreshKey} onChanged={refresh} />}
        </div>
    );
}

function RegionTab<T extends string>({ cur, val, set, label }: { cur: T; val: T; set: (v: T) => void; label: string }) {
    return (
        <button onClick={() => set(val)}
                className={`rounded px-3 py-1.5 text-sm ${cur === val ? 'bg-emerald-700 text-white' : 'bg-zinc-800 text-zinc-300'}`}>
            {label}
        </button>
    );
}

function SubTab<T extends string>({ cur, val, set, label }: { cur: T; val: T; set: (v: T) => void; label: string }) {
    return (
        <button onClick={() => set(val)}
                className={`px-3 py-2 text-sm ${cur === val ? 'border-b-2 border-emerald-500 text-white' : 'text-zinc-400'}`}>
            {label}
        </button>
    );
}
```

- [ ] **Step 3: Groups-Tab + Sections-Tab + Items-Tab**

Skelett für `CatalogItemsTab` (Groups und Sections folgen exakt demselben Tabellen-Muster, nur mit jeweils anderen Spalten und API-Calls — siehe `catalogApi.createGroup`/`createSection`/`createItem` etc.):

```tsx
// features/projektscoping/components/admin/catalog-items-tab.tsx
'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { catalogApi } from '../../lib/api-client';
import type { CatalogGroup, CatalogSection, CatalogItem, Region } from '../../lib/types';

export function CatalogItemsTab({
    region, showInactive, refreshKey, onChanged,
}: { region: Region; showInactive: boolean; refreshKey: number; onChanged: () => void }) {
    const t = useTranslations('Projektscoping.admin');
    const [groups, setGroups] = useState<CatalogGroup[]>([]);
    const [sections, setSections] = useState<CatalogSection[]>([]);
    const [items, setItems] = useState<CatalogItem[]>([]);
    const [groupFilter, setGroupFilter] = useState<number | 'all'>('all');
    const [sectionFilter, setSectionFilter] = useState<number | 'all'>('all');

    useEffect(() => {
        catalogApi.tree(region, showInactive).then(flat => {
            setGroups(flat.groups as CatalogGroup[]);
            setSections(flat.sections as CatalogSection[]);
            setItems(flat.items);
        });
    }, [region, showInactive, refreshKey]);

    const filteredSections = groupFilter === 'all' ? sections : sections.filter(s => s.group_id === groupFilter);
    const filteredItems = items.filter(i => {
        if (sectionFilter !== 'all') return i.section_id === sectionFilter;
        if (groupFilter !== 'all') return filteredSections.some(s => s.id === i.section_id);
        return true;
    });

    return (
        <div className="space-y-3">
            <div className="flex gap-2">
                <select value={groupFilter} onChange={e => setGroupFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                        className="rounded bg-zinc-800 px-2 py-1 text-sm text-white">
                    <option value="all">— Alle Gruppen —</option>
                    {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <select value={sectionFilter} onChange={e => setSectionFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                        className="rounded bg-zinc-800 px-2 py-1 text-sm text-white">
                    <option value="all">— Alle Sektionen —</option>
                    {filteredSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <button onClick={() => alert('Neu-Anlage: erst über Item-Form-Page bauen; hier nur Filter')}
                        className="ml-auto rounded bg-emerald-600 px-3 py-1.5 text-sm text-white">
                    {t('newItem')}
                </button>
            </div>
            <table className="w-full text-sm">
                <thead className="text-left text-zinc-400">
                    <tr>
                        <th className="px-2 py-1">{t('form.name')}</th>
                        <th className="px-2 py-1">{t('form.multiplier')}</th>
                        <th className="px-2 py-1">{t('form.defaultInScope')}</th>
                        <th className="px-2 py-1">{t('active')}</th>
                        <th className="px-2 py-1 text-right">{t('actions')}</th>
                    </tr>
                </thead>
                <tbody className="text-white">
                    {filteredItems.map(it => (
                        <tr key={it.id} className="border-t border-[#2d3136]">
                            <td className="px-2 py-1.5">{it.name}</td>
                            <td className="px-2 py-1.5">{it.multiplier}</td>
                            <td className="px-2 py-1.5">{it.default_in_scope ? '✓' : ''}</td>
                            <td className="px-2 py-1.5">{it.is_active ? '✓' : '—'}</td>
                            <td className="px-2 py-1.5 text-right">
                                <Link href={`/settings/scope-catalog/items/${it.id}`} className="text-emerald-400 hover:underline">
                                    {t('edit')}
                                </Link>
                                <button onClick={async () => { await catalogApi.softDeleteItem(it.id); onChanged(); }}
                                        className="ml-3 text-amber-400 hover:underline">
                                    {t('softDelete')}
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
```

**Groups-Tab und Sections-Tab:** Selbes Muster. Groups-Tab listet `groups` mit Spalten `Name | Code | Sort | Aktiv | Actions`, „+ Neu" öffnet Inline-Form (state in der Component). Sections-Tab listet `sections` mit zusätzlich `Default Multiplier`-Spalte und Group-Filter. Beide mit identischem Soft-Delete-Pattern.

- [ ] **Step 4: catalog-item-form.tsx + item-edit Page**

```tsx
// features/projektscoping/components/admin/catalog-item-form.tsx
'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { catalogApi } from '../../lib/api-client';
import type { CatalogItem, CatalogSection } from '../../lib/types';

export function CatalogItemForm({ item, sections }: { item: CatalogItem; sections: CatalogSection[] }) {
    const t = useTranslations('Projektscoping.admin.form');
    const router = useRouter();
    const [form, setForm] = useState(item);
    const [busy, setBusy] = useState(false);

    async function save(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        try {
            await catalogApi.patchItem(item.id, {
                name: form.name, description: form.description, section_id: form.section_id,
                multiplier: form.multiplier, default_in_scope: form.default_in_scope,
                is_active: form.is_active, sort_order: form.sort_order,
            });
            router.push('/settings/scope-catalog');
        } finally { setBusy(false); }
    }

    return (
        <form onSubmit={save} className="space-y-3 max-w-lg">
            <Field label={t('name')}>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required className="input" />
            </Field>
            <Field label={t('description')}>
                <textarea value={form.description ?? ''} rows={2}
                          onChange={e => setForm(f => ({ ...f, description: e.target.value || null }))} className="input" />
            </Field>
            <Field label={t('section')}>
                <select value={form.section_id} onChange={e => setForm(f => ({ ...f, section_id: Number(e.target.value) }))} className="input">
                    {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
            </Field>
            <Field label={t('multiplier')}>
                <input type="number" step="0.05" value={form.multiplier}
                       onChange={e => setForm(f => ({ ...f, multiplier: Number(e.target.value) }))} className="input" />
            </Field>
            <label className="flex items-center gap-2 text-zinc-300">
                <input type="checkbox" checked={form.default_in_scope}
                       onChange={e => setForm(f => ({ ...f, default_in_scope: e.target.checked }))} />
                {t('defaultInScope')}
            </label>
            <Field label={t('sortOrder')}>
                <input type="number" value={form.sort_order}
                       onChange={e => setForm(f => ({ ...f, sort_order: Number(e.target.value) }))} className="input" />
            </Field>
            <button type="submit" disabled={busy} className="rounded bg-emerald-600 px-3 py-1.5 text-sm text-white">
                {t('save')}
            </button>
        </form>
    );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return <label className="block"><span className="text-xs text-zinc-400">{label}</span><div className="mt-1">{children}</div></label>;
}
```

Server-Component für Item-Edit-Page:

```tsx
// app/[locale]/settings/scope-catalog/items/[id]/page.tsx
import { redirect, notFound } from 'next/navigation';
import { auth } from '@/auth';
import { getUserByEmail } from '@/shared/lib/db/workspace-client';
import { getCatalogTree } from '@/shared/lib/db/projektscoping-client';
import { CatalogItemForm } from '@/features/projektscoping/components/admin/catalog-item-form';
import { PageTitle } from '@/shared/components/page-title';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) redirect('/api/auth/signin');
    const user = await getUserByEmail(session.user.email);
    if (user?.role !== 'admin') return <div className="p-6 text-zinc-400">Zugriff verweigert.</div>;

    const { id } = await params;
    // Find item across both regions
    for (const region of ['US', 'DE'] as const) {
        const tree = await getCatalogTree(region, true);
        const it = tree.items.find(x => x.id === Number(id));
        if (it) {
            const sections = tree.sections;
            return (
                <div className="p-6">
                    <PageTitle title={`Item: ${it.name}`} />
                    <CatalogItemForm item={{ ...it, description: it.description }} sections={sections} />
                </div>
            );
        }
    }
    notFound();
}
```

- [ ] **Step 5: Klick-Test**

- Mit Admin-Login: `/de/settings/scope-catalog` öffnen → Region-Tabs DE/US funktionieren
- Items-Tab zeigt nach Region-Wechsel die richtigen Items
- Edit eines Items: Multiplier ändern, Save → zurück zur Übersicht → neue Multiplier sichtbar
- Soft-Delete: Item verschwindet aus der Liste; mit Toggle „Inaktive anzeigen" wieder sichtbar
- Mit Non-Admin-Login: `/de/settings/scope-catalog` → Zugriff verweigert

---

## Task 16: Tile + Playwright-Verifikation

**Files:**

- Modify: `test-login.mjs`
- Modify: `shared/lib/tiles/tile-registry.ts` (falls noch nicht in Task 3 geschehen — Doppelcheck)

- [ ] **Step 1: Tile auf Dashboard sichtbar machen**

Verifizieren: Das Dashboard-Tile-Grid liest aus `TILES` in `shared/lib/tiles/tile-registry.ts`. Mit dem Eintrag aus Task 3 sollte das Tile bei Admin (oder bei freigegebenem User) bereits erscheinen. Prüfung:

```bash
npm run dev
# Browser: http://localhost:3000/de
# Admin-Login → Tile "Neues Projekt" sichtbar
```

Falls das Tile nicht erscheint, prüfen wo das Dashboard die Tiles rendert (z.B. `app/[locale]/page.tsx` oder eine Komponente unter `features/dashboard/`) und ob der `tileKey` dort ein Icon/Route-Mapping braucht. Falls ja: Mapping ergänzen mit Icon `FilePlus2` und Route `/projektscoping`.

- [ ] **Step 2: Playwright-Skript erweitern**

In `test-login.mjs` die Liste der zu testenden Routen um `/projektscoping` ergänzen (Suche nach existierenden Routen wie `/factory`, `/knowledge`):

```js
// Pseudo — exakte Stelle hängt vom existierenden Skript ab
const routes = [
    // ... bestehende
    { path: '/de/projektscoping', screenshot: 'projektscoping-list.png' },
];
```

- [ ] **Step 3: Skript laufen lassen**

```bash
node test-login.mjs http://localhost:3000
```

Erwartet: Screenshot in `screenshots/projektscoping-list.png` — Liste sichtbar (auch wenn leer).

- [ ] **Step 4: End-to-End-Check (manuell)**

Vollständige Test-Checkliste aus Spec §12 abarbeiten:

1. Dashboard zeigt Tile „Neues Projekt".
2. Klick öffnet Liste; leerer Zustand korrekt.
3. Anlage eines US- und eines DE-Projekts; in DB existiert je ein neuer Row in `Projects` (UUID-PK) + `ScopingProjects` (Sidecar mit project_id-FK).
4. Detail: Akkordeon expand/collapse, Counter aktualisiert sich beim Toggle.
5. In-Scope-Toggle für 5 Items, Reload zeigt sie weiter aktiv.
6. Integration- und Workflow-Checkbox funktionieren, persistieren.
7. Comment-Popover speichert nach 500ms Idle.
8. Admin sieht `/settings/scope-catalog`, Region-Tabs funktionieren.
9. Admin kann Item editieren; Multiplier-Änderung erscheint im nächsten Projekt-Refresh.
10. Soft-Delete eines Items: im Admin-Filter (Default) ausgeblendet; in einem Projekt, das das Item referenziert, weiterhin sichtbar mit „(deprecated)"-Badge.
11. Non-Admin: kein Settings-Button, Direktnavigation auf Admin-Route → AccessDenied.
12. Archivieren eines Projekts: Liste filtert es standardmäßig raus.

- [ ] **Step 5: Build-Check**

```bash
npm run build
```

Erwartet: kein Fehler, keine neuen Warnings im Projektscoping-Bereich.

---

## Phase-1-Abschluss

Wenn alle 16 Tasks grün sind:

- [ ] **Commits zusammenfassen**

Der User entscheidet, wann committet wird. Empfohlene Commit-Gliederung (kann zu einem großen Commit oder mehreren kleinen werden):

```text
feat(projektscoping): DB-Schema + Catalog-Seed (Task 1-6)
feat(projektscoping): API-Routes (Task 7-10)
feat(projektscoping): UI Phase 1 (Task 11-15)
feat(projektscoping): Tile-Registrierung + Verifikation (Task 16)
```

- [ ] **PR**

```bash
npm run pr
```

(Per Memory: nicht `gh pr create` direkt, weil `npm run pr` den graphify-Refresh mitnimmt. Wenn `*.md`-Dateien geändert wurden — was hier der Fall ist — vorher `/graphify --update .` laufen lassen.)

- [ ] **Prod-Deploy nach Merge**

```bash
gh workflow run deploy.yml -f environment=production
```

Vorher: Migration 044 + 045 auf Prod-DB. Sequence: erst Migrationen, dann Code-Deploy.

---

## Folgende Phasen (Referenz)

- **Phase 2:** Pricing-Engine — Detail Budget, Summarized Budget, Admin Fee, 5-Year-TCO. Lizenzen + Accelerators. Tagessatz konfigurierbar.
- **Phase 3:** Technical-Sheet, Migration-Plan.
- **Phase 4:** Timeline + Slide-Export (PPTX).
- **Phase 5:** Cross-Feature-Brücken (DevOps-Push, Knowledge-Lookup, native Projektplaner/Resource-Planner-Übergabe via Projects-Anker, Doc-Generator-Slides).
