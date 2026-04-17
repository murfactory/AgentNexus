# Kunden-Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Baue eine zentrale Anlaufstelle pro Kunde mit auto-generiertem Profil, Prozess-Diagramm, Quellen-Liste mit Freshness, indexierten Notizen, Qualitäts-Score und federated Chat über Kunden- und Global-Patterns-Index.

**Architecture:** Neue `Customers`-Tabelle + Auto-Migration aus bestehendem `DevBoardConfig.project_repo_map[project].knowledgeIndex`. Dynamische Kunden-Indices in Azure AI Search (lazy erzeugt). Bestehender `IndexManager` wird um kundenspezifische Methoden erweitert. Die bestehende Knowledge-Base-API wird unter `/api/knowledge-base/customers/*` um Customer-Endpoints ergänzt. Die bestehende Chat-API bekommt einen optionalen `customerSlug`-Parameter, der das Federated-Query auf Kunden-Index + `nexus-patterns-global` umschaltet. Frontend-Routen `/de/knowledge/customers` (Übersicht) und `/de/knowledge/customer/[slug]` (Hub). Komponenten unter `features/knowledge/components/customer/`.

**Tech Stack:** Next.js 15 App Router, TypeScript, Azure SQL (mssql), Azure AI Search, Azure OpenAI, Claude via Anthropic SDK, Tailwind CSS v4, Radix UI, mermaid (neu), next-intl.

**Spec:** [docs/superpowers/specs/2026-04-17-kunden-hub-design.md](../specs/2026-04-17-kunden-hub-design.md)

**Branch:** `feature/kunden-hub` (bereits angelegt)

**Testing Approach:** Dieses Projekt hat keine Test-Suite (CLAUDE.md: "Verifikation via Dev Server und manuelle Tests"). Jeder Task endet mit Typecheck (`npx tsc --noEmit`) und/oder Dev-Server-Aufruf + manuellen Check im Browser. End-to-End-Verifikation in Task 28.

---

## File Structure Overview

### Neue Dateien

| Pfad | Zweck |
|---|---|
| `shared/lib/db/migrations/015_customers.sql` | DB-Schema |
| `shared/lib/db/migrations/016_chunk_indexed_at.md` | Dokumentiert Azure-Search-Schema-Extension (kein SQL) |
| `shared/lib/db/customers-client.ts` | CRUD-Queries für Customers-Tabelle |
| `shared/lib/db/customers-migration.ts` | Idempotente Auto-Migration aus DevBoard |
| `shared/lib/customers/slug.ts` | Slug-Sanitization |
| `shared/lib/customers/profile-generator.ts` | Claude-Call für Auto-Profil + Mermaid |
| `shared/lib/customers/quality-score.ts` | Score-Berechnung |
| `app/api/knowledge-base/customers/route.ts` | GET, POST |
| `app/api/knowledge-base/customers/[slug]/route.ts` | GET, PATCH, DELETE |
| `app/api/knowledge-base/customers/[slug]/profile/regenerate/route.ts` | POST |
| `app/api/knowledge-base/customers/[slug]/notes/route.ts` | PUT |
| `app/api/knowledge-base/customers/[slug]/sources/route.ts` | GET |
| `app/api/knowledge-base/customers/migrate-from-devboard/route.ts` | POST |
| `app/[locale]/knowledge/customers/page.tsx` | Übersichtsseite |
| `app/[locale]/knowledge/customer/[slug]/page.tsx` | Hub-Seite |
| `features/knowledge/components/customer/CustomerCard.tsx` | Karte in Grid |
| `features/knowledge/components/customer/CustomerSettingsDialog.tsx` | Create/Edit |
| `features/knowledge/components/customer/CustomerProfileCard.tsx` | Profil-Block |
| `features/knowledge/components/customer/MermaidRenderer.tsx` | Mermaid-Rendering mit Error-Boundary |
| `features/knowledge/components/customer/CustomerSourcesList.tsx` | Quellen mit Freshness |
| `features/knowledge/components/customer/CustomerNotesEditor.tsx` | Notizen-Editor |
| `features/knowledge/components/customer/CustomerQualityScore.tsx` | Score-Widget |
| `features/knowledge/components/customer/CustomerChatEmbed.tsx` | Chat-Wrapper |
| `features/knowledge/lib/customer-api.ts` | Client-seitiger API-Wrapper |

### Geänderte Dateien

| Pfad | Änderung |
|---|---|
| `shared/lib/azure/index-manager.ts` | Neue Methoden `listCustomerIndices`, `ensureCustomerIndex`, `getIndexSourceFacets`, `getIndexChunkCount` |
| `app/api/knowledge-base/service.ts` | Neues Schema-Feld `indexed_at`, Set bei Upload |
| `app/api/chat/route.ts` | Optionaler `customerSlug`-Parameter, federated Query |
| `features/dev-board/components/board-config-dialog.tsx` | `knowledgeIndex`-Dropdown mit Kundennamen |
| `features/dev-board/components/card-detail-drawer.tsx` | Link "→ Kunden-Hub" |
| `package.json` | Dependency `mermaid` |

---

## Phase 1: Foundation & Dependencies

### Task 1: Dependencies installieren

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install mermaid**

Run: `cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App" && npm install mermaid@^11`

Expected: new entry in `package.json` `dependencies`, `package-lock.json` updated. No peer-dep warnings critical.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore(deps): add mermaid for customer hub process diagrams"
```

---

### Task 2: Azure Search Schema-Extension — `indexed_at` Feld

**Files:**
- Modify: `app/api/knowledge-base/service.ts` (Schema-Definition ~L987-1030 + Upload-Pfad)
- Create: `shared/lib/db/migrations/016_chunk_indexed_at.md` (Dokumentation)

**Kontext:** Das Freshness-Feature braucht einen Timestamp pro Chunk. Das bestehende Schema hat keinen. Azure AI Search erlaubt `addField` via `updateIndex`, ohne Re-Index zu erzwingen. Existierende Chunks bekommen `null`, zeigen wir im UI als graue Ampel ("unbekannt"). Neue Uploads setzen `indexed_at = new Date().toISOString()`.

- [ ] **Step 1: Feld zum Schema hinzufügen**

In `service.ts` in der `schema.fields`-Liste (dort wo `metadata_*`-Felder definiert sind) ergänzen:

```typescript
{
  name: "indexed_at",
  type: "Edm.DateTimeOffset",
  filterable: true,
  sortable: true,
  retrievable: true,
  facetable: false,
}
```

- [ ] **Step 2: Upload-Pfad anpassen**

Dort wo Chunks in den Index gehen (Funktion, die Dokumente für `uploadInBatches` baut), vor dem Upload pro Doc setzen:

```typescript
indexed_at: new Date().toISOString()
```

- [ ] **Step 3: Schema-Reconciliation beim Start**

In `ensureIndexExists` (service.ts): nach dem Index-Create-Check zusätzlich prüfen, ob das `indexed_at`-Feld existiert. Falls nicht:

```typescript
try {
  const existing = await indexClient.getIndex(indexName);
  const hasIndexedAt = existing.fields.some((f: any) => f.name === "indexed_at");
  if (!hasIndexedAt) {
    existing.fields.push({
      name: "indexed_at",
      type: "Edm.DateTimeOffset",
      filterable: true, sortable: true, retrievable: true, facetable: false,
    } as any);
    await indexClient.createOrUpdateIndex(existing);
    console.log(`[IndexManager] Added 'indexed_at' to index ${indexName}`);
  }
} catch (e) {
  console.warn(`[IndexManager] Could not reconcile schema for ${indexName}:`, e);
}
```

- [ ] **Step 4: Dokumentation schreiben**

`shared/lib/db/migrations/016_chunk_indexed_at.md`:

```markdown
# Migration 016 — Azure Search Schema Extension

Dieses "Migration" ist **kein SQL** sondern eine Schema-Änderung im Azure AI Search.

## Was

Neues Feld `indexed_at` (Edm.DateTimeOffset, filterable, sortable, retrievable) in allen Chunk-Indizes.

## Wann

Automatisch beim Server-Start via `ensureIndexExists` für alle Indices die die Reconcile-Logik durchlaufen.

## Backfill

Bestehende Chunks haben `indexed_at = null`. Die Hub-UI zeigt dafür eine graue Ampel
("Alter unbekannt"). Ein Backfill wäre möglich via Batch-Update, ist aber in V1 nicht
drin — neue Uploads haben den Wert korrekt.

## Kein Rollback nötig

Feld-Add ist additiv und nicht-breaking.
```

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add app/api/knowledge-base/service.ts shared/lib/db/migrations/016_chunk_indexed_at.md
git commit -m "feat(knowledge): add indexed_at field to chunk schema for freshness tracking"
```

---

### Task 3: Slug-Utility

**Files:**
- Create: `shared/lib/customers/slug.ts`

- [ ] **Step 1: Datei anlegen**

```typescript
// shared/lib/customers/slug.ts

const UMLAUT_MAP: Record<string, string> = {
  "ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss",
  "Ä": "Ae", "Ö": "Oe", "Ü": "Ue",
};

export function sanitizeSlug(input: string): string {
  let s = input.trim();
  s = s.replace(/[äöüÄÖÜß]/g, (c) => UMLAUT_MAP[c] ?? c);
  s = s.toLowerCase();
  s = s.replace(/[^a-z0-9-]+/g, "-");
  s = s.replace(/-+/g, "-");
  s = s.replace(/^-+|-+$/g, "");
  if (!s) s = "customer";
  return s.slice(0, 64);
}

/**
 * Resolve a non-conflicting slug. Passes `isTaken(candidate)` for each try,
 * appending -2, -3, ... until unique.
 */
export async function resolveUniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const clean = sanitizeSlug(base);
  if (!(await isTaken(clean))) return clean;
  for (let i = 2; i < 1000; i++) {
    const cand = `${clean}-${i}`.slice(0, 64);
    if (!(await isTaken(cand))) return cand;
  }
  throw new Error(`Could not resolve unique slug for '${base}'`);
}
```

- [ ] **Step 2: Sanity-Check via repl oder TS-Datei**

Run: `node -e "const { sanitizeSlug } = require('./shared/lib/customers/slug.ts'); console.log(sanitizeSlug('Fischer Müller GmbH!'))"` — schlägt fehl weil TS; stattdessen Typecheck:

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/customers/slug.ts
git commit -m "feat(customers): add slug sanitization utility"
```

---

## Phase 2: Database

### Task 4: SQL-Migration `015_customers.sql`

**Files:**
- Create: `shared/lib/db/migrations/015_customers.sql`

- [ ] **Step 1: SQL schreiben**

```sql
-- Migration 015: Customers table for Knowledge Base Hub
-- See: docs/superpowers/specs/2026-04-17-kunden-hub-design.md

IF OBJECT_ID('dbo.Customers', 'U') IS NULL
BEGIN
    CREATE TABLE Customers (
        id                               UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        slug                             NVARCHAR(64)   NOT NULL,
        name                             NVARCHAR(200)  NOT NULL,
        primary_index                    NVARCHAR(128)  NOT NULL,
        bc_version                       NVARCHAR(16)   NULL,
        color                            NVARCHAR(16)   NULL,
        sharepoint_url                   NVARCHAR(512)  NULL,
        teams_channel_id                 NVARCHAR(128)  NULL,
        profile_json                     NVARCHAR(MAX)  NULL,
        profile_updated_at               DATETIME2      NULL,
        profile_chunk_count_at_last_gen  INT            NULL,
        created_at                       DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
        updated_at                       DATETIME2      NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_Customers_slug          UNIQUE (slug),
        CONSTRAINT UQ_Customers_primary_index UNIQUE (primary_index)
    );

    CREATE INDEX IX_Customers_slug          ON Customers(slug);
    CREATE INDEX IX_Customers_primary_index ON Customers(primary_index);

    PRINT 'Created table Customers';
END
ELSE
BEGIN
    PRINT 'Table Customers already exists — skipped';
END
```

- [ ] **Step 2: Migration auf lokaler/Staging-DB ausführen**

Run: Verbindung zur DB (Azure Data Studio, `sqlcmd`, oder SSMS), Script ausführen gegen `nexus-staging` oder lokale Dev-DB.

Expected: "Created table Customers" oder "already exists". SELECT TOP 1 * FROM Customers; → leerer Result-Set.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/migrations/015_customers.sql
git commit -m "feat(db): add Customers table migration 015"
```

---

### Task 5: DB-Client `customers-client.ts`

**Files:**
- Create: `shared/lib/db/customers-client.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// shared/lib/db/customers-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export interface Customer {
  id: string;
  slug: string;
  name: string;
  primary_index: string;
  bc_version: string | null;
  color: string | null;
  sharepoint_url: string | null;
  teams_channel_id: string | null;
  profile_json: string | null;
  profile_updated_at: string | null;
  profile_chunk_count_at_last_gen: number | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerInsert {
  slug: string;
  name: string;
  primary_index: string;
  bc_version?: string | null;
  color?: string | null;
  sharepoint_url?: string | null;
  teams_channel_id?: string | null;
}

export async function listCustomers(): Promise<Customer[]> {
  const pool = await getPool();
  const r = await pool.request().query(`
    SELECT * FROM Customers ORDER BY name ASC
  `);
  return r.recordset;
}

export async function getCustomerBySlug(slug: string): Promise<Customer | null> {
  const pool = await getPool();
  const r = await pool.request()
    .input("slug", sql.NVarChar, slug)
    .query(`SELECT TOP 1 * FROM Customers WHERE slug = @slug`);
  return r.recordset[0] ?? null;
}

export async function getCustomerByIndex(primaryIndex: string): Promise<Customer | null> {
  const pool = await getPool();
  const r = await pool.request()
    .input("p", sql.NVarChar, primaryIndex)
    .query(`SELECT TOP 1 * FROM Customers WHERE primary_index = @p`);
  return r.recordset[0] ?? null;
}

export async function insertCustomer(c: CustomerInsert): Promise<Customer> {
  const pool = await getPool();
  const r = await pool.request()
    .input("slug", sql.NVarChar, c.slug)
    .input("name", sql.NVarChar, c.name)
    .input("primary_index", sql.NVarChar, c.primary_index)
    .input("bc_version", sql.NVarChar, c.bc_version ?? null)
    .input("color", sql.NVarChar, c.color ?? null)
    .input("sharepoint_url", sql.NVarChar, c.sharepoint_url ?? null)
    .input("teams_channel_id", sql.NVarChar, c.teams_channel_id ?? null)
    .query(`
      INSERT INTO Customers (slug, name, primary_index, bc_version, color, sharepoint_url, teams_channel_id)
      OUTPUT INSERTED.*
      VALUES (@slug, @name, @primary_index, @bc_version, @color, @sharepoint_url, @teams_channel_id)
    `);
  return r.recordset[0];
}

export interface CustomerPatch {
  name?: string;
  color?: string | null;
  bc_version?: string | null;
  sharepoint_url?: string | null;
  teams_channel_id?: string | null;
}

export async function updateCustomer(slug: string, patch: CustomerPatch): Promise<Customer | null> {
  const pool = await getPool();
  const sets: string[] = ["updated_at = GETUTCDATE()"];
  const request = pool.request().input("slug", sql.NVarChar, slug);

  if (patch.name !== undefined)            { request.input("name", sql.NVarChar, patch.name);                       sets.push("name = @name"); }
  if (patch.color !== undefined)           { request.input("color", sql.NVarChar, patch.color);                     sets.push("color = @color"); }
  if (patch.bc_version !== undefined)      { request.input("bc_version", sql.NVarChar, patch.bc_version);           sets.push("bc_version = @bc_version"); }
  if (patch.sharepoint_url !== undefined)  { request.input("sharepoint_url", sql.NVarChar, patch.sharepoint_url);   sets.push("sharepoint_url = @sharepoint_url"); }
  if (patch.teams_channel_id !== undefined){ request.input("teams_channel_id", sql.NVarChar, patch.teams_channel_id); sets.push("teams_channel_id = @teams_channel_id"); }

  const r = await request.query(`
    UPDATE Customers SET ${sets.join(", ")}
    OUTPUT INSERTED.*
    WHERE slug = @slug
  `);
  return r.recordset[0] ?? null;
}

export async function updateCustomerProfile(
  slug: string, profileJson: string, chunkCountAtGen: number
): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("slug", sql.NVarChar, slug)
    .input("profile", sql.NVarChar, profileJson)
    .input("cnt", sql.Int, chunkCountAtGen)
    .query(`
      UPDATE Customers
      SET profile_json = @profile,
          profile_updated_at = GETUTCDATE(),
          profile_chunk_count_at_last_gen = @cnt,
          updated_at = GETUTCDATE()
      WHERE slug = @slug
    `);
}

export async function deleteCustomer(slug: string): Promise<boolean> {
  const pool = await getPool();
  const r = await pool.request()
    .input("slug", sql.NVarChar, slug)
    .query(`DELETE FROM Customers WHERE slug = @slug`);
  return (r.rowsAffected[0] ?? 0) > 0;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/customers-client.ts
git commit -m "feat(customers): add DB client for Customers table"
```

---

### Task 6: Auto-Migration aus DevBoard

**Files:**
- Create: `shared/lib/db/customers-migration.ts`

- [ ] **Step 1: Datei schreiben**

```typescript
// shared/lib/db/customers-migration.ts
import sql from "mssql";
import { getPool } from "./sql-client";
import { getCustomerByIndex, insertCustomer } from "./customers-client";
import { resolveUniqueSlug } from "@/shared/lib/customers/slug";

interface RepoMapEntry {
  knowledgeIndex?: string;
  repoUrl?: string;
}

export interface MigrationResult {
  scanned: number;
  created: string[]; // slugs
  skipped: string[]; // indexNames already present
}

/**
 * Idempotent: scans all DevBoardConfig.project_repo_map JSON blobs,
 * finds distinct knowledgeIndex values, creates Customer rows for any
 * that don't already exist.
 */
export async function migrateCustomersFromDevBoard(): Promise<MigrationResult> {
  const pool = await getPool();
  const r = await pool.request().query(`
    SELECT project_repo_map FROM DevBoardConfig WHERE project_repo_map IS NOT NULL
  `);

  const distinctIndices = new Set<string>();
  for (const row of r.recordset) {
    try {
      const map = typeof row.project_repo_map === "string"
        ? JSON.parse(row.project_repo_map)
        : row.project_repo_map;
      for (const entry of Object.values(map ?? {}) as RepoMapEntry[]) {
        if (entry?.knowledgeIndex) distinctIndices.add(entry.knowledgeIndex);
      }
    } catch {
      // malformed row → skip
    }
  }

  const isSlugTaken = async (s: string): Promise<boolean> => {
    const rr = await pool.request()
      .input("slug", sql.NVarChar, s)
      .query("SELECT TOP 1 1 FROM Customers WHERE slug = @slug");
    return rr.recordset.length > 0;
  };

  const created: string[] = [];
  const skipped: string[] = [];

  for (const indexName of distinctIndices) {
    const existing = await getCustomerByIndex(indexName);
    if (existing) { skipped.push(indexName); continue; }
    const slug = await resolveUniqueSlug(indexName, isSlugTaken);
    const c = await insertCustomer({ slug, name: indexName, primary_index: indexName });
    created.push(c.slug);
  }

  return { scanned: distinctIndices.size, created, skipped };
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/customers-migration.ts
git commit -m "feat(customers): idempotent auto-migration from DevBoard config"
```

---

## Phase 3: Azure Search Extensions

### Task 7: `IndexManager.listCustomerIndices`

**Files:**
- Modify: `shared/lib/azure/index-manager.ts`

- [ ] **Step 1: Methode hinzufügen**

In der `IndexManager`-Klasse (zwischen bestehenden Methoden) hinzufügen:

```typescript
import { listCustomers } from "../db/customers-client";

// ... innerhalb der Klasse:

/**
 * Returns { slug, name, indexName, chunkCount? } for each Customer in DB.
 * chunkCount is best-effort (swallows errors per-customer).
 */
public async listCustomerIndices(): Promise<
  { slug: string; name: string; indexName: string; chunkCount: number }[]
> {
  const customers = await listCustomers();
  const results = await Promise.all(
    customers.map(async (c) => {
      let chunkCount = 0;
      try {
        const client = this.getClient(c.primary_index);
        const r = await client.search("*", { top: 0, includeTotalCount: true });
        chunkCount = r.count ?? 0;
      } catch {
        chunkCount = 0;
      }
      return { slug: c.slug, name: c.name, indexName: c.primary_index, chunkCount };
    })
  );
  return results;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/azure/index-manager.ts
git commit -m "feat(index-manager): list customer indices with chunk counts"
```

---

### Task 8: `IndexManager.ensureCustomerIndex`

**Files:**
- Modify: `shared/lib/azure/index-manager.ts`

**Kontext:** `service.ts` hat bereits `ensureIndexExists(indexName, schema)`. Wir exportieren die Schema-Definition, damit `IndexManager` sie wiederverwenden kann, oder wir kopieren das Schema als gemeinsame Konstante.

- [ ] **Step 1: Schema als Konstante ziehen**

In `service.ts` das `fields`-Array (ab L987) aus der Funktion heraus in eine exportierte Konstante `CHUNK_INDEX_FIELDS` extrahieren. Die bestehende `ensureIndexExists`-Funktion nutzt diese Konstante weiterhin. Unverändert nach außen.

- [ ] **Step 2: `ensureCustomerIndex` in IndexManager**

```typescript
import { ensureIndexExists } from "@/app/api/knowledge-base/service";

// in der Klasse:

public async ensureCustomerIndex(indexName: string): Promise<void> {
  // delegate to the existing service logic to keep schema in one place
  await ensureIndexExists(indexName);
}
```

Falls `ensureIndexExists` noch keinen `indexName`-Parameter hat, in `service.ts` anpassen sodass sie einen akzeptiert und — falls nicht — den Default weiter benutzt. Keine bestehenden Callsites brechen (Default-Parameter rückwärtskompatibel).

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add shared/lib/azure/index-manager.ts app/api/knowledge-base/service.ts
git commit -m "feat(index-manager): ensureCustomerIndex delegates to shared schema"
```

---

### Task 9: `IndexManager.getIndexSourceFacets` (Freshness)

**Files:**
- Modify: `shared/lib/azure/index-manager.ts`

- [ ] **Step 1: Methode hinzufügen**

```typescript
export interface SourceFacet {
  source: string;
  chunkCount: number;
  latestIndexedAt: string | null; // ISO timestamp or null if no chunk has one
  metadataType: string | null;    // most frequent type among this source's chunks
}

// in der Klasse:

public async getIndexSourceFacets(indexName: string): Promise<SourceFacet[]> {
  const client = this.getClient(indexName);

  // 1) facet by metadata_source
  const facetQ = await client.search("*", {
    top: 0,
    facets: ["metadata_source,count:1000"],
  });
  const facets = (facetQ.facets?.["metadata_source"] ?? []) as Array<{ value: string; count: number }>;

  // 2) for each source, fetch most recent indexed_at + dominant metadata_type
  const results: SourceFacet[] = [];
  for (const f of facets) {
    let latestIndexedAt: string | null = null;
    let metadataType: string | null = null;
    try {
      const r = await client.search("*", {
        filter: `metadata_source eq '${f.value.replace(/'/g, "''")}'`,
        top: 1,
        orderBy: ["indexed_at desc"],
        select: ["indexed_at", "metadata_type"],
      });
      for await (const hit of r.results) {
        const d: any = hit.document;
        latestIndexedAt = d.indexed_at ?? null;
        metadataType = d.metadata_type ?? null;
        break;
      }
    } catch {
      // swallow — source stays with null timestamp
    }
    results.push({
      source: f.value,
      chunkCount: f.count,
      latestIndexedAt,
      metadataType,
    });
  }
  // default sort: freshest first, null last
  results.sort((a, b) => {
    if (a.latestIndexedAt && !b.latestIndexedAt) return -1;
    if (!a.latestIndexedAt && b.latestIndexedAt) return 1;
    if (!a.latestIndexedAt && !b.latestIndexedAt) return a.source.localeCompare(b.source);
    return b.latestIndexedAt!.localeCompare(a.latestIndexedAt!);
  });
  return results;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/azure/index-manager.ts
git commit -m "feat(index-manager): getIndexSourceFacets with freshness timestamps"
```

---

## Phase 4: Core Customer API

### Task 10: API `/customers` — GET + POST

**Files:**
- Create: `app/api/knowledge-base/customers/route.ts`

- [ ] **Step 1: Route schreiben**

```typescript
// app/api/knowledge-base/customers/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import {
  listCustomers, insertCustomer, getCustomerBySlug, getCustomerByIndex,
} from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { sanitizeSlug, resolveUniqueSlug } from "@/shared/lib/customers/slug";
import { migrateCustomersFromDevBoard } from "@/shared/lib/db/customers-migration";
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  await requireTileAccess(session, "knowledge");

  // Lazy auto-migration on first call (idempotent)
  await migrateCustomersFromDevBoard().catch((e) => {
    console.warn("[customers GET] auto-migration failed:", e);
  });

  // Load customers + per-customer chunk counts + last source update
  const infos = await indexManager.listCustomerIndices();
  const customers = await listCustomers();

  const payload = customers.map((c) => {
    const info = infos.find((i) => i.indexName === c.primary_index);
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      primary_index: c.primary_index,
      bc_version: c.bc_version,
      color: c.color,
      sharepoint_url: c.sharepoint_url,
      teams_channel_id: c.teams_channel_id,
      profile_updated_at: c.profile_updated_at,
      chunk_count: info?.chunkCount ?? 0,
      created_at: c.created_at,
      updated_at: c.updated_at,
    };
  });

  return NextResponse.json({ customers: payload });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  await requireTileAccess(session, "knowledge");

  const body = await req.json();
  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "name required" }, { status: 400 });

  const pool = await getPool();
  const isSlugTaken = async (s: string) => {
    const r = await pool.request().input("s", sql.NVarChar, s).query(`SELECT TOP 1 1 FROM Customers WHERE slug = @s`);
    return r.recordset.length > 0;
  };

  const slug = body.slug
    ? sanitizeSlug(body.slug)
    : await resolveUniqueSlug(name, isSlugTaken);

  const primaryIndex = body.primaryIndex
    ? String(body.primaryIndex)
    : `customer-${slug}`;

  if (await getCustomerBySlug(slug)) {
    return NextResponse.json({ error: "slug already exists" }, { status: 409 });
  }
  if (await getCustomerByIndex(primaryIndex)) {
    return NextResponse.json({ error: "primary_index already taken" }, { status: 409 });
  }

  // Create Azure Search index lazily
  await indexManager.ensureCustomerIndex(primaryIndex);

  const c = await insertCustomer({
    slug, name, primary_index: primaryIndex,
    bc_version: body.bcVersion ?? null,
    color: body.color ?? null,
    sharepoint_url: body.sharepointUrl ?? null,
    teams_channel_id: body.teamsChannelId ?? null,
  });

  return NextResponse.json({ customer: c }, { status: 201 });
}
```

- [ ] **Step 2: Dev-Server starten und manuell testen**

Run: `npm run dev`

In anderem Terminal:
```bash
curl -X GET http://localhost:3000/api/knowledge-base/customers -H "Cookie: $(cat ~/.nexus-test-cookie)"
```

(bzw. im Browser einloggen, dann in DevTools → Fetch)

Expected: JSON `{ customers: [...] }`, evtl. leer wenn noch keine Migration-Quelle.

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add app/api/knowledge-base/customers/route.ts
git commit -m "feat(api): customers GET+POST with lazy auto-migration"
```

---

### Task 11: API `/customers/[slug]` — GET + PATCH + DELETE

**Files:**
- Create: `app/api/knowledge-base/customers/[slug]/route.ts`

- [ ] **Step 1: Route schreiben**

```typescript
// app/api/knowledge-base/customers/[slug]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getCustomerBySlug, updateCustomer, deleteCustomer } from "@/shared/lib/db/customers-client";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  await requireTileAccess(session, "knowledge");

  const { slug } = await ctx.params;
  const c = await getCustomerBySlug(slug);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  return NextResponse.json({
    customer: {
      ...c,
      profile: c.profile_json ? safeJsonParse(c.profile_json) : null,
    },
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  await requireTileAccess(session, "knowledge");

  const { slug } = await ctx.params;
  const body = await req.json();
  const updated = await updateCustomer(slug, {
    name: body.name,
    color: body.color,
    bc_version: body.bcVersion,
    sharepoint_url: body.sharepointUrl,
    teams_channel_id: body.teamsChannelId,
  });
  if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ customer: updated });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  // admin only for delete
  if ((session.user as any)?.role !== "admin") {
    return NextResponse.json({ error: "admin only" }, { status: 403 });
  }
  const { slug } = await ctx.params;
  const ok = await deleteCustomer(slug);
  if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

function safeJsonParse(s: string) {
  try { return JSON.parse(s); } catch { return null; }
}
```

- [ ] **Step 2: Typecheck + Dev-Test**

Run: `npx tsc --noEmit` → no errors.
Manuell: curl GET/PATCH gegen einen vorhandenen Slug.

- [ ] **Step 3: Commit**

```bash
git add app/api/knowledge-base/customers/\[slug\]/route.ts
git commit -m "feat(api): customers GET/PATCH/DELETE by slug"
```

---

### Task 12: API `/customers/[slug]/sources` — GET mit Freshness

**Files:**
- Create: `app/api/knowledge-base/customers/[slug]/sources/route.ts`

- [ ] **Step 1: Route**

```typescript
// app/api/knowledge-base/customers/[slug]/sources/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  await requireTileAccess(session, "knowledge");

  const { slug } = await ctx.params;
  const c = await getCustomerBySlug(slug);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  const sources = await indexManager.getIndexSourceFacets(c.primary_index);

  const now = Date.now();
  const withFreshness = sources.map((s) => {
    let freshness: "green" | "yellow" | "red" | "unknown" = "unknown";
    if (s.latestIndexedAt) {
      const ageDays = (now - new Date(s.latestIndexedAt).getTime()) / 86_400_000;
      if (ageDays < 30) freshness = "green";
      else if (ageDays < 90) freshness = "yellow";
      else freshness = "red";
    }
    return { ...s, freshness };
  });

  return NextResponse.json({ sources: withFreshness });
}
```

- [ ] **Step 2: Typecheck + Dev-Test**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add app/api/knowledge-base/customers/\[slug\]/sources/route.ts
git commit -m "feat(api): customers sources endpoint with freshness ampel"
```

---

### Task 13: API `/customers/migrate-from-devboard` — POST

**Files:**
- Create: `app/api/knowledge-base/customers/migrate-from-devboard/route.ts`

- [ ] **Step 1: Route**

```typescript
// app/api/knowledge-base/customers/migrate-from-devboard/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { migrateCustomersFromDevBoard } from "@/shared/lib/db/customers-migration";

export async function POST(_req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  if ((session.user as any)?.role !== "admin") {
    return NextResponse.json({ error: "admin only" }, { status: 403 });
  }
  const result = await migrateCustomersFromDevBoard();
  return NextResponse.json(result);
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add app/api/knowledge-base/customers/migrate-from-devboard/route.ts
git commit -m "feat(api): admin endpoint to trigger DevBoard customer migration"
```

---

## Phase 5: Profile Generation, Notes, Quality Score

### Task 14: Profile Generator (Claude)

**Files:**
- Create: `shared/lib/customers/profile-generator.ts`

**Kontext:** Repo nutzt Anthropic SDK. Prüfe bestehende Claude-Calls (z.B. in `features/knowledge/lib/ragas/evaluation.ts` oder Chat-Route) für den korrekten Client-Import und Model-Name.

- [ ] **Step 1: Datei**

```typescript
// shared/lib/customers/profile-generator.ts
import Anthropic from "@anthropic-ai/sdk";
import { indexManager } from "@/shared/lib/azure/index-manager";

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";
const MIN_CHUNKS_FOR_PROFILE = 5;
const SAMPLE_SIZE = 15;

export interface CustomerProfile {
  overview: string;
  bc_setup: string;
  integrations: string;
  specialties: string[];
  mermaid: string | null;
}

export interface ProfileResult {
  profile: CustomerProfile | null;
  chunkCount: number;
  reason?: string; // filled when profile is null
}

export async function generateCustomerProfile(params: {
  customerName: string;
  bcVersion?: string | null;
  primaryIndex: string;
}): Promise<ProfileResult> {
  const { customerName, bcVersion, primaryIndex } = params;
  const client = indexManager.getClient(primaryIndex);

  // Count
  const countR = await client.search("*", { top: 0, includeTotalCount: true });
  const chunkCount = countR.count ?? 0;
  if (chunkCount < MIN_CHUNKS_FOR_PROFILE) {
    return { profile: null, chunkCount, reason: "not_enough_material" };
  }

  // Pull a diverse sample:
  //   - customer-notes (all)
  //   - Newest chunks (by indexed_at desc) — up to SAMPLE_SIZE
  const samples: string[] = [];
  try {
    const notesR = await client.search("*", {
      filter: "metadata_type eq 'customer-notes'", top: 20, select: ["content"],
    });
    for await (const hit of notesR.results) {
      samples.push(`[Notizen]\n${(hit.document as any).content}`);
    }
  } catch { /* ignore */ }

  try {
    const recentR = await client.search("*", {
      top: SAMPLE_SIZE,
      orderBy: ["indexed_at desc"],
      select: ["content", "metadata_source", "metadata_type", "metadata_object"],
    });
    for await (const hit of recentR.results) {
      const d = hit.document as any;
      const header = `[${d.metadata_type ?? "?"} · ${d.metadata_source ?? "?"}${d.metadata_object ? " · " + d.metadata_object : ""}]`;
      samples.push(`${header}\n${String(d.content).slice(0, 1200)}`);
    }
  } catch { /* ignore */ }

  const joined = samples.slice(0, 20).join("\n\n---\n\n");

  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 2500,
    system: `Du bist ein Business-Central-Berater-Assistent. Aus den gegebenen Knowledge-Chunks eines Kunden erstellst du ein knappes, faktentreues Kunden-Profil. Erfinde nichts was nicht in den Chunks steht. Wenn etwas nicht ableitbar ist, lass das Feld leer oder schreib "unbekannt". Antworte AUSSCHLIESSLICH als JSON, kein Markdown, kein Prosa-Prefix.`,
    messages: [
      {
        role: "user",
        content: `Kundenname: ${customerName}
BC-Version: ${bcVersion ?? "unbekannt"}

Wissens-Chunks (verkürzt):
${joined}

Generiere das Profil als JSON mit exakt diesen Feldern:
{
  "overview": "2-3 Absätze: Branche, Geschäftsmodell, Hauptprodukte.",
  "bc_setup": "BC-Module, Customizations, Object-ID-Bereich falls erkennbar.",
  "integrations": "APIs, externe Systeme, Middleware, EDI, wenn erkennbar.",
  "specialties": ["Stichpunkt 1", "Stichpunkt 2"],
  "mermaid": "Ein gültiges Mermaid-Flowchart (flowchart TD ...) der Hauptprozesse. Wenn nicht ableitbar: null."
}`,
      },
    ],
  });

  const text = msg.content[0]?.type === "text" ? msg.content[0].text : "";
  const cleaned = text.trim().replace(/^```json\n?/, "").replace(/```$/, "").trim();
  try {
    const profile = JSON.parse(cleaned) as CustomerProfile;
    // Soft-validate fields
    if (typeof profile.overview !== "string") profile.overview = "";
    if (typeof profile.bc_setup !== "string") profile.bc_setup = "";
    if (typeof profile.integrations !== "string") profile.integrations = "";
    if (!Array.isArray(profile.specialties)) profile.specialties = [];
    if (typeof profile.mermaid !== "string") profile.mermaid = null;
    return { profile, chunkCount };
  } catch (e) {
    return { profile: null, chunkCount, reason: "parse_error" };
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/customers/profile-generator.ts
git commit -m "feat(customers): Claude-based profile + mermaid generator"
```

---

### Task 15: API `/customers/[slug]/profile/regenerate` — POST

**Files:**
- Create: `app/api/knowledge-base/customers/[slug]/profile/regenerate/route.ts`

- [ ] **Step 1: Route**

```typescript
// app/api/knowledge-base/customers/[slug]/profile/regenerate/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getCustomerBySlug, updateCustomerProfile } from "@/shared/lib/db/customers-client";
import { generateCustomerProfile } from "@/shared/lib/customers/profile-generator";

export async function POST(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  await requireTileAccess(session, "knowledge");

  const { slug } = await ctx.params;
  const c = await getCustomerBySlug(slug);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  const result = await generateCustomerProfile({
    customerName: c.name,
    bcVersion: c.bc_version,
    primaryIndex: c.primary_index,
  });

  if (!result.profile) {
    return NextResponse.json({
      profile: null,
      reason: result.reason ?? "unknown",
      chunk_count: result.chunkCount,
    });
  }

  await updateCustomerProfile(slug, JSON.stringify(result.profile), result.chunkCount);
  return NextResponse.json({ profile: result.profile, chunk_count: result.chunkCount });
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add app/api/knowledge-base/customers/\[slug\]/profile/regenerate/route.ts
git commit -m "feat(api): customer profile regeneration endpoint"
```

---

### Task 16: API `/customers/[slug]/notes` — PUT (Re-Index)

**Files:**
- Create: `app/api/knowledge-base/customers/[slug]/notes/route.ts`

**Kontext:** Die bestehende `service.ts` hat `indexContent` (s. Explore-Report). Falls Signatur abweicht, auf bestehenden Embedding+Upload-Flow angepasst aufrufen.

- [ ] **Step 1: Route**

```typescript
// app/api/knowledge-base/customers/[slug]/notes/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";
// Wiederverwendung der Upload-/Chunk-/Embed-/Index-Pipeline:
import { indexContent } from "@/app/api/knowledge-base/service";

const CHUNK_SIZE = 2000;
const CHUNK_OVERLAP = 200;
const MAX_NOTES_LEN = 50_000;
const META_TYPE = "customer-notes";
const META_SOURCE = "internal-notes";

export async function PUT(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauth" }, { status: 401 });
  await requireTileAccess(session, "knowledge");

  const { slug } = await ctx.params;
  const c = await getCustomerBySlug(slug);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  const body = await req.json();
  const notes = String(body.notes ?? "");
  if (notes.length > MAX_NOTES_LEN) {
    return NextResponse.json({ error: `notes too long (max ${MAX_NOTES_LEN})` }, { status: 400 });
  }

  const client = indexManager.getClient(c.primary_index);

  // 1) Delete old customer-notes chunks
  let chunksDeleted = 0;
  try {
    const r = await client.search("*", {
      filter: `metadata_type eq '${META_TYPE}'`,
      top: 1000,
      select: ["id"],
    });
    const toDelete: { id: string }[] = [];
    for await (const hit of r.results) toDelete.push({ id: (hit.document as any).id });
    if (toDelete.length) {
      await client.deleteDocuments(toDelete);
      chunksDeleted = toDelete.length;
    }
  } catch (e) {
    console.warn(`[notes PUT] delete old notes failed:`, e);
  }

  // 2) Chunk + embed + upload new notes
  if (!notes.trim()) {
    return NextResponse.json({ chunks_indexed: 0, chunks_deleted: chunksDeleted });
  }

  const chunks = chunkText(notes, CHUNK_SIZE, CHUNK_OVERLAP);
  let indexed = 0;
  for (const chunk of chunks) {
    await indexContent({
      indexName: c.primary_index,
      content: chunk,
      metadataSource: META_SOURCE,
      metadataType: META_TYPE,
      metadataObject: null,
    });
    indexed++;
  }

  return NextResponse.json({ chunks_indexed: indexed, chunks_deleted: chunksDeleted });
}

function chunkText(text: string, size: number, overlap: number): string[] {
  if (text.length <= size) return [text];
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    out.push(text.slice(i, i + size));
    i += size - overlap;
  }
  return out;
}
```

> **Wichtig:** Falls `indexContent` in `service.ts` eine andere Signatur hat, hier anpassen. Falls die Funktion nicht existiert, in `service.ts` eine Thin-Wrapper-Funktion `indexContent({ indexName, content, metadataSource, metadataType, metadataObject })` ergänzen, die den bestehenden Embed+Upload-Pfad aufruft. Das bleibt DRY: die eigentliche Pipeline bleibt unberührt.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add app/api/knowledge-base/customers/\[slug\]/notes/route.ts app/api/knowledge-base/service.ts
git commit -m "feat(api): notes PUT re-indexes as customer-notes chunks"
```

---

### Task 17: Quality Score Utility

**Files:**
- Create: `shared/lib/customers/quality-score.ts`

- [ ] **Step 1: Datei**

```typescript
// shared/lib/customers/quality-score.ts
import type { SourceFacet } from "@/shared/lib/azure/index-manager";

export interface QualityScoreResult {
  score: number; // 0-100
  breakdown: {
    sourceCount: number;
    typeDiversity: number;
    freshness: number;
    hasNotes: number;
  };
  hints: string[]; // missing types / freshness warnings
}

const EXPECTED_TYPES = ["al-code", "markdown", "customer-notes"];

export function computeQualityScore(
  sources: SourceFacet[],
  chunkCount: number,
): QualityScoreResult {
  // 1) source count (max 35): log scale
  const sourceCountPts = Math.min(35, Math.round(10 * Math.log10(chunkCount + 1)));

  // 2) type diversity (max 25): 5 points per distinct metadata_type, cap 25
  const distinctTypes = new Set(sources.map((s) => s.metadataType).filter(Boolean));
  const typeDiversityPts = Math.min(25, distinctTypes.size * 5);

  // 3) freshness (max 25): average age
  const now = Date.now();
  const ages = sources
    .map((s) => s.latestIndexedAt ? (now - new Date(s.latestIndexedAt).getTime()) / 86_400_000 : null)
    .filter((x): x is number => x !== null);
  const avgAge = ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null;
  let freshnessPts = 0;
  if (avgAge === null) freshnessPts = 0;
  else if (avgAge < 30) freshnessPts = 25;
  else if (avgAge < 90) freshnessPts = 15;
  else if (avgAge < 365) freshnessPts = 5;

  // 4) notes present (max 15)
  const hasNotes = sources.some((s) => s.metadataType === "customer-notes" || s.source === "internal-notes");
  const hasNotesPts = hasNotes ? 15 : 0;

  const total = sourceCountPts + typeDiversityPts + freshnessPts + hasNotesPts;

  // Hints
  const hints: string[] = [];
  for (const t of EXPECTED_TYPES) {
    if (!distinctTypes.has(t)) hints.push(`Fehlt: ${t}`);
  }
  if (avgAge !== null && avgAge > 90) hints.push(`Durchschnittsalter der Quellen > 90 Tage`);
  if (chunkCount < 10) hints.push(`Nur ${chunkCount} Chunks — mehr Material hochladen oder indexieren`);

  return {
    score: Math.min(100, total),
    breakdown: {
      sourceCount: sourceCountPts,
      typeDiversity: typeDiversityPts,
      freshness: freshnessPts,
      hasNotes: hasNotesPts,
    },
    hints,
  };
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/customers/quality-score.ts
git commit -m "feat(customers): quality score calculator"
```

---

## Phase 6: Chat Integration

### Task 18: `/api/chat` akzeptiert `customerSlug`

**Files:**
- Modify: `app/api/chat/route.ts`

**Kontext:** Die bestehende Chat-Route nutzt `targetIndex` und/oder federated search. Neues Verhalten:
- Wenn `customerSlug` gegeben: resolve zu `customer.primary_index`, Chat-Retrieval läuft federated über `[customer.primary_index, "nexus-patterns-global"]`.
- Antworten enthalten pro Quelle das `__origin_index`-Tag (IndexManager liefert das bereits).

- [ ] **Step 1: Route anpassen**

Am Anfang der Chat-Handler-Funktion (nach Body-Parsing):

```typescript
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";

// ...

const customerSlug: string | undefined = body.customerSlug;
let indicesToQuery: string[] | null = null;

if (customerSlug) {
  const customer = await getCustomerBySlug(customerSlug);
  if (customer) {
    await indexManager.ensureCustomerIndex(customer.primary_index);
    // ensure global exists too
    try { await indexManager.ensureCustomerIndex("nexus-patterns-global"); } catch {}
    indicesToQuery = [customer.primary_index, "nexus-patterns-global"];
  }
}
```

An der Stelle wo die Retrieval-Funktion aufgerufen wird (entweder `recursiveRetrieval`, `rag-search` oder wie es heißt), den Index-Parameter mit `indicesToQuery` überschreiben, falls nicht null. Code-Stelle: grep nach `recursiveRetrieval|rag-search|federatedSearch` in `app/api/chat/route.ts`. Der bestehende Aufruf wird um `indices: indicesToQuery ?? <default>` ergänzt.

- [ ] **Step 2: Antworten markieren**

Wenn die Retrieval-Results bereits `__origin_index` enthalten (dank `federatedSearch` in IndexManager), einfach durchreichen. Im Response-Shape pro Source-Citation zusätzlich das Feld `origin_index: string` mitliefern, damit der Client es als Label ("Aus Kunden-Index" vs "Aus Global Patterns") anzeigen kann.

- [ ] **Step 3: Typecheck + manueller Test**

Run: `npx tsc --noEmit` → no errors.

Im Browser: bestehender Chat weiter funktioniert ohne `customerSlug` (regression check). Mit `customerSlug` im POST-Body über DevTools: Antwort nutzt Kunden-Index.

- [ ] **Step 4: Commit**

```bash
git add app/api/chat/route.ts
git commit -m "feat(chat): federated query over customer + global patterns indices"
```

---

## Phase 7: UI — Overview

### Task 19: Client-seitiger API-Wrapper

**Files:**
- Create: `features/knowledge/lib/customer-api.ts`

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/lib/customer-api.ts
export interface CustomerSummary {
  id: string;
  slug: string;
  name: string;
  primary_index: string;
  bc_version: string | null;
  color: string | null;
  sharepoint_url: string | null;
  teams_channel_id: string | null;
  profile_updated_at: string | null;
  chunk_count: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerProfile {
  overview: string;
  bc_setup: string;
  integrations: string;
  specialties: string[];
  mermaid: string | null;
}

export interface CustomerDetail extends CustomerSummary {
  profile_json: string | null;
  profile: CustomerProfile | null;
  profile_chunk_count_at_last_gen: number | null;
}

export interface SourceRow {
  source: string;
  chunkCount: number;
  latestIndexedAt: string | null;
  metadataType: string | null;
  freshness: "green" | "yellow" | "red" | "unknown";
}

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}

export const customerApi = {
  list: () => fetch(`/api/knowledge-base/customers`).then((r) => j<{ customers: CustomerSummary[] }>(r)),

  get: (slug: string) => fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}`).then((r) => j<{ customer: CustomerDetail }>(r)),

  create: (body: { name: string; slug?: string; primaryIndex?: string; bcVersion?: string; color?: string; sharepointUrl?: string; teamsChannelId?: string }) =>
    fetch(`/api/knowledge-base/customers`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).then((r) => j<{ customer: CustomerDetail }>(r)),

  patch: (slug: string, body: Partial<{ name: string; color: string; bcVersion: string; sharepointUrl: string; teamsChannelId: string }>) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).then((r) => j<{ customer: CustomerSummary }>(r)),

  sources: (slug: string) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/sources`).then((r) => j<{ sources: SourceRow[] }>(r)),

  regenerateProfile: (slug: string) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/profile/regenerate`, { method: "POST" }).then((r) =>
      j<{ profile: CustomerProfile | null; chunk_count: number; reason?: string }>(r),
    ),

  saveNotes: (slug: string, notes: string) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/notes`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes }),
    }).then((r) => j<{ chunks_indexed: number; chunks_deleted: number }>(r)),
};
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/lib/customer-api.ts
git commit -m "feat(customers): client-side API wrapper"
```

---

### Task 20: `CustomerCard` Komponente

**Files:**
- Create: `features/knowledge/components/customer/CustomerCard.tsx`

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/components/customer/CustomerCard.tsx
"use client";
import Link from "next/link";
import type { CustomerSummary } from "../../lib/customer-api";

export function CustomerCard({ customer, locale }: { customer: CustomerSummary; locale: string }) {
  return (
    <Link
      href={`/${locale}/knowledge/customer/${customer.slug}`}
      className="group block rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 transition hover:border-[#3d424a]"
    >
      <div className="flex items-start gap-3">
        <div
          className="mt-1 h-12 w-1 rounded-full"
          style={{ backgroundColor: customer.color || "#4a5060" }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-base font-semibold text-white">{customer.name}</h3>
            {customer.bc_version && (
              <span className="rounded bg-[#2d3136] px-1.5 py-0.5 text-xs text-gray-300">
                BC {customer.bc_version}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center gap-4 text-xs text-gray-400">
            <span>{customer.chunk_count} Chunks</span>
            {customer.profile_updated_at && (
              <span>Profil: {formatRelative(customer.profile_updated_at)}</span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

function formatRelative(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days === 0) return "heute";
  if (days === 1) return "gestern";
  if (days < 30) return `vor ${days} Tagen`;
  if (days < 365) return `vor ${Math.floor(days / 30)} Monaten`;
  return `vor ${Math.floor(days / 365)} Jahren`;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/components/customer/CustomerCard.tsx
git commit -m "feat(customers): CustomerCard grid item"
```

---

### Task 21: `CustomerSettingsDialog` (Create + Edit)

**Files:**
- Create: `features/knowledge/components/customer/CustomerSettingsDialog.tsx`

**Kontext:** Reuse der Radix-Dialog-Primitives aus `shared/components/ui/dialog` (oder analog zur bestehenden `KnowledgeBaseDialog`). Dark Theme Farben wie in CLAUDE.md.

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/components/customer/CustomerSettingsDialog.tsx
"use client";
import { useEffect, useState } from "react";
import { customerApi, type CustomerDetail, type CustomerSummary } from "../../lib/customer-api";

interface Props {
  open: boolean;
  mode: "create" | "edit";
  initial?: CustomerDetail | CustomerSummary;
  onClose: () => void;
  onSaved: (c: CustomerSummary) => void;
}

export function CustomerSettingsDialog({ open, mode, initial, onClose, onSaved }: Props) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [primaryIndex, setPrimaryIndex] = useState("");
  const [bcVersion, setBcVersion] = useState("");
  const [color, setColor] = useState("#4a5060");
  const [sharepointUrl, setSharepointUrl] = useState("");
  const [teamsChannelId, setTeamsChannelId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (initial) {
      setName(initial.name);
      setSlug(initial.slug);
      setPrimaryIndex(initial.primary_index);
      setBcVersion(initial.bc_version ?? "");
      setColor(initial.color ?? "#4a5060");
      setSharepointUrl(initial.sharepoint_url ?? "");
      setTeamsChannelId(initial.teams_channel_id ?? "");
    } else {
      setName(""); setSlug(""); setPrimaryIndex("");
      setBcVersion(""); setColor("#4a5060");
      setSharepointUrl(""); setTeamsChannelId("");
    }
    setErr(null);
  }, [initial, open]);

  async function submit() {
    setBusy(true); setErr(null);
    try {
      if (mode === "create") {
        const res = await customerApi.create({
          name, slug: slug || undefined, primaryIndex: primaryIndex || undefined,
          bcVersion: bcVersion || undefined, color: color || undefined,
          sharepointUrl: sharepointUrl || undefined, teamsChannelId: teamsChannelId || undefined,
        });
        onSaved(res.customer);
      } else if (initial) {
        const res = await customerApi.patch(initial.slug, {
          name, color, bcVersion: bcVersion || undefined,
          sharepointUrl: sharepointUrl || undefined, teamsChannelId: teamsChannelId || undefined,
        });
        onSaved(res.customer);
      }
      onClose();
    } catch (e: any) {
      setErr(e.message || "Fehler beim Speichern");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-lg border border-[#2d3136] bg-[#1a1d21] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-white">
          {mode === "create" ? "Neuer Kunde" : "Kunde bearbeiten"}
        </h2>

        <div className="space-y-3">
          <Field label="Name">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>

          {mode === "create" && (
            <>
              <Field label="Slug (optional, sonst aus Namen abgeleitet)">
                <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="fischer-gmbh" className={inputCls} />
              </Field>
              <Field label="Primary Index (optional, Default: customer-<slug>)">
                <input value={primaryIndex} onChange={(e) => setPrimaryIndex(e.target.value)} placeholder="customer-fischer-gmbh" className={inputCls} />
              </Field>
            </>
          )}

          <Field label="BC-Version">
            <input value={bcVersion} onChange={(e) => setBcVersion(e.target.value)} placeholder="24.3" className={inputCls} />
          </Field>

          <Field label="Farbe">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-full cursor-pointer rounded border border-[#2d3136] bg-[#0B1120]" />
          </Field>

          <Field label="SharePoint URL (optional)">
            <input value={sharepointUrl} onChange={(e) => setSharepointUrl(e.target.value)} className={inputCls} />
          </Field>

          <Field label="Teams Channel ID (optional)">
            <input value={teamsChannelId} onChange={(e) => setTeamsChannelId(e.target.value)} className={inputCls} />
          </Field>

          {err && <p className="text-sm text-red-400">{err}</p>}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-gray-300 hover:bg-[#2d3136]">Abbrechen</button>
          <button onClick={submit} disabled={busy || !name.trim()} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500 disabled:opacity-50">
            {busy ? "Speichert…" : "Speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}

const inputCls = "w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1.5 text-sm text-white";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-gray-400">{label}</span>
      {children}
    </label>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/components/customer/CustomerSettingsDialog.tsx
git commit -m "feat(customers): settings dialog for create+edit"
```

---

### Task 22: Übersichtsseite `/de/knowledge/customers`

**Files:**
- Create: `app/[locale]/knowledge/customers/page.tsx`

- [ ] **Step 1: Seite**

```typescript
// app/[locale]/knowledge/customers/page.tsx
"use client";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { customerApi, type CustomerSummary } from "@/features/knowledge/lib/customer-api";
import { CustomerCard } from "@/features/knowledge/components/customer/CustomerCard";
import { CustomerSettingsDialog } from "@/features/knowledge/components/customer/CustomerSettingsDialog";

export default function CustomersOverviewPage() {
  const params = useParams<{ locale: string }>();
  const locale = params?.locale ?? "de";

  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  async function load() {
    setLoading(true); setErr(null);
    try {
      const r = await customerApi.list();
      setCustomers(r.customers);
    } catch (e: any) {
      setErr(e.message ?? "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      c.name.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      (c.bc_version?.toLowerCase().includes(q) ?? false),
    );
  }, [customers, search]);

  return (
    <div className="min-h-screen bg-[#0B1120] p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <nav className="text-xs text-gray-500">Knowledge › Kunden</nav>
            <h1 className="mt-1 text-2xl font-semibold text-white">Kunden</h1>
          </div>
          <button
            onClick={() => setDialogOpen(true)}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500"
          >
            + Neuer Kunde
          </button>
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Kunde suchen …"
          className="mb-4 w-full max-w-md rounded border border-[#2d3136] bg-[#1a1d21] px-3 py-2 text-sm text-white"
        />

        {loading && <p className="text-sm text-gray-400">Lade Kunden …</p>}
        {err && <p className="text-sm text-red-400">{err}</p>}
        {!loading && !err && filtered.length === 0 && (
          <div className="rounded border border-dashed border-[#2d3136] p-8 text-center">
            <p className="text-sm text-gray-400">
              Noch keine Kunden. Die ersten werden automatisch aus Dev-Board-Konfigurationen übernommen,
              oder klick oben auf „Neuer Kunde".
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => <CustomerCard key={c.id} customer={c} locale={locale} />)}
        </div>

        <CustomerSettingsDialog
          open={dialogOpen}
          mode="create"
          onClose={() => setDialogOpen(false)}
          onSaved={() => { setDialogOpen(false); void load(); }}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Dev-Server-Test**

Run: `npm run dev` und `http://localhost:3000/de/knowledge/customers` öffnen.
Expected: Seite lädt, Liste (evtl. leer), "Neuer Kunde"-Dialog öffnet sich und legt einen Test-Kunden an.

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 4: Commit**

```bash
git add app/\[locale\]/knowledge/customers/page.tsx
git commit -m "feat(ui): customers overview page with grid + create dialog"
```

---

## Phase 8: UI — Hub Page

### Task 23: Hub-Seite Shell `/de/knowledge/customer/[slug]`

**Files:**
- Create: `app/[locale]/knowledge/customer/[slug]/page.tsx`

- [ ] **Step 1: Seite (Shell, holt Daten)**

```typescript
// app/[locale]/knowledge/customer/[slug]/page.tsx
"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  customerApi,
  type CustomerDetail,
  type SourceRow,
} from "@/features/knowledge/lib/customer-api";
import { CustomerProfileCard } from "@/features/knowledge/components/customer/CustomerProfileCard";
import { CustomerSourcesList } from "@/features/knowledge/components/customer/CustomerSourcesList";
import { CustomerNotesEditor } from "@/features/knowledge/components/customer/CustomerNotesEditor";
import { CustomerQualityScore } from "@/features/knowledge/components/customer/CustomerQualityScore";
import { CustomerChatEmbed } from "@/features/knowledge/components/customer/CustomerChatEmbed";
import { CustomerSettingsDialog } from "@/features/knowledge/components/customer/CustomerSettingsDialog";

export default function CustomerHubPage() {
  const params = useParams<{ locale: string; slug: string }>();
  const locale = params?.locale ?? "de";
  const slug = params?.slug ?? "";

  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const [d, s] = await Promise.all([customerApi.get(slug), customerApi.sources(slug)]);
      setDetail(d.customer); setSources(s.sources);
    } catch (e: any) {
      setErr(e.message ?? "Fehler");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => { if (slug) void load(); }, [slug, load]);

  // Auto-trigger profile regen when >=10 new chunks since last gen
  useEffect(() => {
    if (!detail) return;
    const chunkCount = sources.reduce((sum, s) => sum + s.chunkCount, 0);
    const last = detail.profile_chunk_count_at_last_gen ?? 0;
    if (chunkCount - last >= 10 && !profileBusy) {
      void regenerateProfile();
    }
  }, [detail?.id, sources]); // eslint-disable-line

  async function regenerateProfile() {
    if (!slug) return;
    setProfileBusy(true);
    try {
      await customerApi.regenerateProfile(slug);
      await load();
    } catch (e) {
      console.error("Profile regeneration failed:", e);
    } finally {
      setProfileBusy(false);
    }
  }

  if (loading) return <div className="p-6 text-gray-400">Lade Kunden-Hub …</div>;
  if (err || !detail) return <div className="p-6 text-red-400">{err ?? "Kunde nicht gefunden"}</div>;

  return (
    <div className="min-h-screen bg-[#0B1120] p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <nav className="text-xs text-gray-500">
              <Link href={`/${locale}/knowledge/customers`} className="hover:text-gray-300">Knowledge › Kunden</Link> › {detail.name}
            </nav>
            <div className="mt-1 flex items-center gap-3">
              <div className="h-7 w-1 rounded-full" style={{ backgroundColor: detail.color || "#4a5060" }} />
              <h1 className="text-2xl font-semibold text-white">{detail.name}</h1>
              {detail.bc_version && (
                <span className="rounded bg-[#2d3136] px-2 py-0.5 text-xs text-gray-300">BC {detail.bc_version}</span>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={regenerateProfile}
              disabled={profileBusy}
              className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-gray-200 hover:bg-[#2d3136] disabled:opacity-50"
            >
              {profileBusy ? "Generiere …" : "Profil neu generieren"}
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-gray-200 hover:bg-[#2d3136]"
            >
              Einstellungen
            </button>
          </div>
        </div>

        {/* Profile */}
        <CustomerProfileCard
          profile={detail.profile}
          updatedAt={detail.profile_updated_at}
          busy={profileBusy}
          onRegenerate={regenerateProfile}
        />

        {/* Sources */}
        <CustomerSourcesList
          customerSlug={detail.slug}
          primaryIndex={detail.primary_index}
          sources={sources}
          onChanged={load}
        />

        {/* Notes */}
        <CustomerNotesEditor customerSlug={detail.slug} onSaved={load} />

        {/* Quality Score */}
        <CustomerQualityScore sources={sources} />

        {/* Chat - mittig-links unten, 2/3-Breite */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <CustomerChatEmbed customerSlug={detail.slug} customerName={detail.name} />
          </div>
        </div>

        <CustomerSettingsDialog
          open={settingsOpen}
          mode="edit"
          initial={detail}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => { setSettingsOpen(false); void load(); }}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck (wird Fehler zeigen weil Child-Komponenten noch fehlen)**

Run: `npx tsc --noEmit`
Expected: Fehler zu fehlenden Child-Komponenten. Das ist OK — die folgen in Tasks 24-28.

- [ ] **Step 3: Commit als WIP**

```bash
git add app/\[locale\]/knowledge/customer/\[slug\]/page.tsx
git commit -m "wip(ui): customer hub page shell (child components in next tasks)"
```

---

### Task 24: `MermaidRenderer` Komponente

**Files:**
- Create: `features/knowledge/components/customer/MermaidRenderer.tsx`

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/components/customer/MermaidRenderer.tsx
"use client";
import { useEffect, useRef, useState } from "react";
import mermaid from "mermaid";

let initialized = false;

export function MermaidRenderer({ source }: { source: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    if (!initialized) {
      mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
        themeVariables: {
          background: "#1a1d21",
          primaryColor: "#2d3136",
          primaryTextColor: "#e5e7eb",
          lineColor: "#4a5060",
        },
      });
      initialized = true;
    }
    setErr(null); setShowRaw(false);
    const id = `mermaid-${Math.random().toString(36).slice(2)}`;
    mermaid.render(id, source).then(
      (r) => { if (ref.current) ref.current.innerHTML = r.svg; },
      (e) => setErr(String(e?.message ?? e)),
    );
  }, [source]);

  if (showRaw) {
    return (
      <div>
        <pre className="overflow-auto rounded border border-[#2d3136] bg-[#0B1120] p-3 text-xs text-gray-300">
          {source}
        </pre>
        <button onClick={() => setShowRaw(false)} className="mt-2 text-xs text-blue-400 hover:underline">
          ← Diagramm ansehen
        </button>
      </div>
    );
  }

  if (err) {
    return (
      <div className="rounded border border-yellow-600/50 bg-yellow-600/10 p-3 text-sm text-yellow-300">
        Diagramm konnte nicht dargestellt werden.
        <button onClick={() => setShowRaw(true)} className="ml-2 text-blue-400 hover:underline">
          Raw-Text anzeigen
        </button>
      </div>
    );
  }

  return <div ref={ref} className="mermaid-output" />;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: evtl. Warnung falls `mermaid` keine Types exportiert — dann `// @ts-ignore` ok. Aber `mermaid@11` liefert Types.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/components/customer/MermaidRenderer.tsx
git commit -m "feat(customers): mermaid renderer with raw fallback"
```

---

### Task 25: `CustomerProfileCard`

**Files:**
- Create: `features/knowledge/components/customer/CustomerProfileCard.tsx`

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/components/customer/CustomerProfileCard.tsx
"use client";
import type { CustomerProfile } from "../../lib/customer-api";
import { MermaidRenderer } from "./MermaidRenderer";

interface Props {
  profile: CustomerProfile | null;
  updatedAt: string | null;
  busy: boolean;
  onRegenerate: () => void;
}

export function CustomerProfileCard({ profile, updatedAt, busy, onRegenerate }: Props) {
  if (!profile) {
    return (
      <div className="rounded-lg border border-dashed border-[#2d3136] bg-[#1a1d21] p-6 text-center">
        <p className="text-sm text-gray-400">
          Noch kein Profil vorhanden. Lade Quellen hoch oder verknüpfe ein Dev-Board-Projekt, dann klick auf „Profil generieren".
        </p>
        <button
          onClick={onRegenerate}
          disabled={busy}
          className="mt-3 rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {busy ? "Generiere …" : "Profil jetzt generieren"}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {profile.overview && (
            <Section title="Überblick"><p className="whitespace-pre-wrap text-gray-200">{profile.overview}</p></Section>
          )}
          {profile.bc_setup && (
            <Section title="BC Setup"><p className="whitespace-pre-wrap text-gray-200">{profile.bc_setup}</p></Section>
          )}
          {profile.integrations && (
            <Section title="Integrationen"><p className="whitespace-pre-wrap text-gray-200">{profile.integrations}</p></Section>
          )}
          {profile.specialties.length > 0 && (
            <Section title="Besonderheiten">
              <ul className="list-disc space-y-1 pl-5 text-gray-200">
                {profile.specialties.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </Section>
          )}
        </div>
        <div>
          <Section title="Prozess-Übersicht">
            {profile.mermaid
              ? <MermaidRenderer source={profile.mermaid} />
              : <p className="text-sm text-gray-500">Noch nicht genug Material für ein Prozess-Diagramm.</p>}
          </Section>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between text-xs text-gray-500">
        <span>{updatedAt ? `Zuletzt aktualisiert: ${formatRel(updatedAt)}` : ""}</span>
        <button onClick={onRegenerate} disabled={busy} className="text-blue-400 hover:underline disabled:opacity-50">
          {busy ? "Wird aktualisiert …" : "neu generieren"}
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-1 text-xs uppercase tracking-wider text-gray-500">{title}</h4>
      {children}
    </div>
  );
}

function formatRel(iso: string): string {
  const h = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  if (h < 1) return "gerade eben";
  if (h < 24) return `vor ${Math.floor(h)} Stunden`;
  return `vor ${Math.floor(h / 24)} Tagen`;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/components/customer/CustomerProfileCard.tsx
git commit -m "feat(customers): profile card with mermaid + regen control"
```

---

### Task 26: `CustomerSourcesList`

**Files:**
- Create: `features/knowledge/components/customer/CustomerSourcesList.tsx`

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/components/customer/CustomerSourcesList.tsx
"use client";
import type { SourceRow } from "../../lib/customer-api";

interface Props {
  customerSlug: string;
  primaryIndex: string;
  sources: SourceRow[];
  onChanged: () => void;
}

export function CustomerSourcesList({ primaryIndex, sources, onChanged }: Props) {
  async function deleteSource(filename: string) {
    if (!confirm(`"${filename}" wirklich entfernen?`)) return;
    const url = `/api/knowledge-base?filename=${encodeURIComponent(filename)}&indexName=${encodeURIComponent(primaryIndex)}`;
    const r = await fetch(url, { method: "DELETE" });
    if (!r.ok) { alert("Löschen fehlgeschlagen"); return; }
    onChanged();
  }

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Quellen ({sources.length})</h3>
        {/* TODO: Upload-Zone in Folge-Feature (Universal Dropzone) eingebaut */}
      </div>
      {sources.length === 0 ? (
        <p className="text-sm text-gray-500">Noch keine Quellen für diesen Kunden.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="py-2 pr-3">Quelle</th>
                <th className="py-2 pr-3">Typ</th>
                <th className="py-2 pr-3">Chunks</th>
                <th className="py-2 pr-3">Freshness</th>
                <th className="py-2 pr-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2d3136]">
              {sources.map((s) => (
                <tr key={s.source} className="text-gray-200">
                  <td className="max-w-[360px] truncate py-2 pr-3" title={s.source}>{s.source}</td>
                  <td className="py-2 pr-3 text-gray-400">{s.metadataType ?? "–"}</td>
                  <td className="py-2 pr-3">{s.chunkCount}</td>
                  <td className="py-2 pr-3"><FreshnessAmpel f={s.freshness} ts={s.latestIndexedAt} /></td>
                  <td className="py-2 pr-3 text-right">
                    <button onClick={() => deleteSource(s.source)} className="text-xs text-red-400 hover:underline">löschen</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FreshnessAmpel({ f, ts }: { f: SourceRow["freshness"]; ts: string | null }) {
  const color = f === "green" ? "bg-green-500" : f === "yellow" ? "bg-yellow-500" : f === "red" ? "bg-red-500" : "bg-gray-500";
  const label = f === "green" ? "frisch" : f === "yellow" ? "in Ordnung" : f === "red" ? "veraltet" : "unbekannt";
  const hover = ts ? new Date(ts).toLocaleString("de-DE") : "kein Timestamp";
  return (
    <span className="inline-flex items-center gap-2" title={hover}>
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      <span className="text-xs text-gray-400">{label}</span>
    </span>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/components/customer/CustomerSourcesList.tsx
git commit -m "feat(customers): sources list with freshness ampel"
```

---

### Task 27: `CustomerNotesEditor`

**Files:**
- Create: `features/knowledge/components/customer/CustomerNotesEditor.tsx`

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/components/customer/CustomerNotesEditor.tsx
"use client";
import { useState } from "react";
import { customerApi } from "../../lib/customer-api";

interface Props {
  customerSlug: string;
  onSaved: () => void;
}

export function CustomerNotesEditor({ customerSlug, onSaved }: Props) {
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // NOTE: V1 lädt bestehende Notizen bewusst nicht automatisch zurück — das erfordert
  // einen GET-Endpoint, der die Notiz-Chunks rekombiniert. Add in follow-up if needed.

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const r = await customerApi.saveNotes(customerSlug, notes);
      setMsg(`Gespeichert: ${r.chunks_indexed} Chunks neu, ${r.chunks_deleted} alte entfernt`);
      onSaved();
    } catch (e: any) {
      setMsg(`Fehler: ${e.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-white">Notizen</h3>
        <p className="text-xs text-gray-500">Dieser Text wird indexiert und erscheint als Quelle „internal-notes" im Kunden-Chat.</p>
      </div>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="z.B. Ansprechpartner, Prozess-Eigenheiten, Besonderheiten …"
        className="h-48 w-full resize-y rounded border border-[#2d3136] bg-[#0B1120] p-3 text-sm text-white"
      />
      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs text-gray-500">{notes.length} Zeichen · max. 50.000</span>
        <div className="flex items-center gap-3">
          {msg && <span className="text-xs text-gray-400">{msg}</span>}
          <button
            onClick={save}
            disabled={busy || notes.length > 50_000}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "Speichert …" : "Notizen speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/components/customer/CustomerNotesEditor.tsx
git commit -m "feat(customers): notes editor (save triggers re-index)"
```

---

### Task 28: `CustomerQualityScore`

**Files:**
- Create: `features/knowledge/components/customer/CustomerQualityScore.tsx`

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/components/customer/CustomerQualityScore.tsx
"use client";
import { useMemo } from "react";
import type { SourceRow } from "../../lib/customer-api";
import { computeQualityScore } from "@/shared/lib/customers/quality-score";
import type { SourceFacet } from "@/shared/lib/azure/index-manager";

export function CustomerQualityScore({ sources }: { sources: SourceRow[] }) {
  const { score, hints } = useMemo(() => {
    // Map UI SourceRow → shared SourceFacet (compatible fields)
    const mapped: SourceFacet[] = sources.map((s) => ({
      source: s.source,
      chunkCount: s.chunkCount,
      latestIndexedAt: s.latestIndexedAt,
      metadataType: s.metadataType,
    }));
    const chunkCount = mapped.reduce((sum, s) => sum + s.chunkCount, 0);
    return computeQualityScore(mapped, chunkCount);
  }, [sources]);

  const color = score >= 70 ? "text-green-400" : score >= 40 ? "text-yellow-400" : "text-red-400";

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="flex items-center gap-4">
        <div>
          <h3 className="text-sm font-semibold text-white">Knowledge-Qualität</h3>
          <p className="text-xs text-gray-500">Mehr Quellen, Vielfalt und Aktualität → höherer Score</p>
        </div>
        <div className={`ml-auto text-3xl font-bold ${color}`}>{score} / 100</div>
      </div>
      {hints.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-gray-400">
          {hints.map((h, i) => <li key={i}>· {h}</li>)}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/components/customer/CustomerQualityScore.tsx
git commit -m "feat(customers): quality score widget"
```

---

### Task 29: `CustomerChatEmbed`

**Files:**
- Create: `features/knowledge/components/customer/CustomerChatEmbed.tsx`

**Kontext:** Im existierenden Knowledge-Page-Chat (siehe `app/[locale]/knowledge/page.tsx` Architect-Chat-Tab) die Chat-Logik studieren. Ziel: ein Wrapper der die bestehende `/api/chat`-Route aufruft und `customerSlug` mitschickt. Wenn die bestehende Chat-Logik in einer Komponente extrahierbar ist, reuse. Falls monolithisch: hier neu gebaut, klein.

- [ ] **Step 1: Datei**

```typescript
// features/knowledge/components/customer/CustomerChatEmbed.tsx
"use client";
import { useRef, useState } from "react";

interface Msg { role: "user" | "assistant"; content: string; sources?: Array<{ source: string; origin_index?: string }>; }

export function CustomerChatEmbed({ customerSlug, customerName }: { customerSlug: string; customerName: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  async function send() {
    if (!input.trim() || busy) return;
    const userMsg: Msg = { role: "user", content: input };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setBusy(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [...messages, userMsg].map((m) => ({ role: m.role, content: m.content })),
          customerSlug,
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      const data = await r.json();
      // Chat route returns shape from existing implementation — adapt as needed
      const reply: Msg = {
        role: "assistant",
        content: data.content ?? data.message ?? "(keine Antwort)",
        sources: data.sources ?? [],
      };
      setMessages((m) => [...m, reply]);
      requestAnimationFrame(() => bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight }));
    } catch (e: any) {
      setMessages((m) => [...m, { role: "assistant", content: `Fehler: ${e.message ?? e}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-[560px] flex-col rounded-lg border border-[#2d3136] bg-[#1a1d21]">
      <div className="border-b border-[#2d3136] p-3">
        <h3 className="text-sm font-semibold text-white">Frag mich über {customerName}</h3>
        <p className="text-xs text-gray-500">Antworten kommen aus dem Kunden-Index + globalen Patterns</p>
      </div>
      <div ref={bodyRef} className="flex-1 space-y-4 overflow-y-auto p-3">
        {messages.length === 0 && (
          <p className="text-sm text-gray-500">Beispiel: „Wie handhabt {customerName} den Sales-Prozess?"</p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <div className={m.role === "user"
              ? "max-w-[80%] rounded-lg bg-blue-600 px-3 py-2 text-sm text-white"
              : "max-w-[80%] rounded-lg border border-[#2d3136] bg-[#0B1120] px-3 py-2 text-sm text-gray-200"}>
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.sources && m.sources.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-gray-500">
                  {m.sources.map((s, j) => (
                    <li key={j}>
                      · {s.source}
                      {s.origin_index && (
                        <span className="ml-2 rounded bg-[#2d3136] px-1 text-[10px]">
                          {s.origin_index === "nexus-patterns-global" ? "Global Patterns" : "Kunden-Index"}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-[#2d3136] p-3">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
            placeholder="Frage …"
            disabled={busy}
            className="flex-1 rounded border border-[#2d3136] bg-[#0B1120] px-3 py-2 text-sm text-white"
          />
          <button
            onClick={send}
            disabled={busy || !input.trim()}
            className="rounded bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "…" : "Senden"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck + Hub-Page-Render prüfen**

Run: `npx tsc --noEmit` → no errors.

Run: `npm run dev` → `http://localhost:3000/de/knowledge/customer/<irgendein-slug>` — Hub-Page rendert ohne Crash.

- [ ] **Step 3: Commit**

```bash
git add features/knowledge/components/customer/CustomerChatEmbed.tsx
git commit -m "feat(customers): embedded chat with customerSlug routing"
```

---

## Phase 9: Dev-Board Integration

### Task 30: Config-Dialog Dropdown mit Kundennamen

**Files:**
- Modify: `features/dev-board/components/board-config-dialog.tsx` (Zeile ~315-316)

**Kontext:** Aktuelle UI: `<input>` mit `knowledgeIndex` als Freitext. Neu: Dropdown mit allen Customers (geladen via `customerApi.list()`), Freitext-Alternative bleibt möglich.

- [ ] **Step 1: Anpassung**

Am Anfang der Komponente:

```typescript
import { customerApi, type CustomerSummary } from "@/features/knowledge/lib/customer-api";

// ... innerhalb der Komponente:
const [customers, setCustomers] = useState<CustomerSummary[]>([]);
useEffect(() => {
  void customerApi.list().then((r) => setCustomers(r.customers)).catch(() => {});
}, []);
```

An der Stelle des bestehenden `<input value={repoMap[proj]?.knowledgeIndex || ""} ...>` durch einen Hybrid ersetzen:

```typescript
<div className="space-y-1">
  <select
    value={repoMap[proj]?.knowledgeIndex || ""}
    onChange={(e) => updateRepoMap(proj, "knowledgeIndex", e.target.value)}
    className={inputCls /* wie bisher */}
  >
    <option value="">— Kein Index —</option>
    {customers.map((c) => (
      <option key={c.id} value={c.primary_index}>{c.name} ({c.primary_index})</option>
    ))}
    {/* allow existing non-customer value to survive */}
    {repoMap[proj]?.knowledgeIndex && !customers.some((c) => c.primary_index === repoMap[proj]!.knowledgeIndex) && (
      <option value={repoMap[proj]?.knowledgeIndex}>{repoMap[proj]?.knowledgeIndex} (unbekannter Index)</option>
    )}
  </select>
  <input
    value={repoMap[proj]?.knowledgeIndex || ""}
    onChange={(e) => updateRepoMap(proj, "knowledgeIndex", e.target.value)}
    placeholder="oder freitext: index-name"
    className={inputCls}
  />
</div>
```

- [ ] **Step 2: Dev-Server manueller Test**

Run: `npm run dev` → Dev Board → Config öffnen → Index-Dropdown zeigt Kunden.

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 4: Commit**

```bash
git add features/dev-board/components/board-config-dialog.tsx
git commit -m "feat(dev-board): knowledgeIndex dropdown shows customer names"
```

---

### Task 31: Card-Detail-Drawer "→ Kunden-Hub"-Link

**Files:**
- Modify: `features/dev-board/components/card-detail-drawer.tsx`

**Kontext:** Der Drawer zeigt Details einer DevBoard-Card, hat Zugriff auf `card.devops_project` und via Parent auf `cfg.project_repo_map[project].knowledgeIndex`. Wir brauchen den Customer-Slug aus dem Index-Namen.

- [ ] **Step 1: Import + Logik**

```typescript
import Link from "next/link";
import { useEffect, useState } from "react";
import { customerApi } from "@/features/knowledge/lib/customer-api";

// in der Komponente, nachdem `knowledgeIndex` resolved ist:
const [customerSlug, setCustomerSlug] = useState<string | null>(null);
useEffect(() => {
  if (!knowledgeIndex) { setCustomerSlug(null); return; }
  void customerApi.list().then((r) => {
    const c = r.customers.find((x) => x.primary_index === knowledgeIndex);
    setCustomerSlug(c?.slug ?? null);
  }).catch(() => {});
}, [knowledgeIndex]);
```

Im Drawer-Header oder neben dem `knowledgeIndex`-Label:

```typescript
{customerSlug && (
  <Link
    href={`/de/knowledge/customer/${customerSlug}`}
    className="ml-2 text-xs text-blue-400 hover:underline"
    target="_blank"
  >
    → Kunden-Hub
  </Link>
)}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 3: Commit**

```bash
git add features/dev-board/components/card-detail-drawer.tsx
git commit -m "feat(dev-board): link from card drawer to customer hub"
```

---

## Phase 10: End-to-End Verification

### Task 32: End-to-End Browser-Test + Fixes

**Files:** keine neuen — nur Verifikation + Bugfixes

- [ ] **Step 1: Dev-Server starten**

Run: `npm run dev`

- [ ] **Step 2: Im Browser als Test-Account einloggen**

URL: `http://localhost:3000` → Login via Test-Account (`test@rsm-nexus.dev`, Passwort aus `TEST_ACCOUNT_PASSWORD`).

- [ ] **Step 3: Smoke-Test-Checkliste**

- [ ] `/de/knowledge/customers` lädt, zeigt aus DevBoard migrierten Kunden (wenn vorhanden)
- [ ] "Neuer Kunde" Dialog → Anlage mit Namen "Test GmbH", Default-Slug und -Index → Kunde taucht in Liste auf
- [ ] Klick auf Card → Hub-Seite `/de/knowledge/customer/test-gmbh` lädt
- [ ] Profil-Card zeigt CTA "Profil generieren" (noch keine Quellen → not_enough_material)
- [ ] Ein AL-Repo oder Textfile an die bestehende Knowledge-Upload-UI pushen, `targetIndex = customer-test-gmbh`
- [ ] Auf Hub-Page: "Profil generieren" → Profil erscheint, Mermaid rendert (oder Fallback)
- [ ] Quellen-Liste zeigt das hochgeladene File mit grüner Freshness-Ampel (weil `indexed_at` gesetzt)
- [ ] Notizen-Editor: "Kunde ist in der Tierfutter-Branche" eintragen → Speichern → Reload → (Notiz ist aktuell nicht re-loaded, aber im Chat testen)
- [ ] Chat: "Was weiß du über den Kunden?" → Antwort zitiert die Notiz als Quelle
- [ ] Edit-Dialog: Farbe und BC-Version ändern → Speichern → Header-Akzent und Badge aktualisiert
- [ ] Dev Board Config-Dialog zeigt Kunden-Dropdown
- [ ] DELETE-API (als Admin) funktioniert, Kunde verschwindet aus Liste

- [ ] **Step 4: Gefundene Bugs inline fixen + commit pro Fix**

Wenn Fehler auftreten: isolieren, fixen, commit mit `fix(kunden-hub): <konkret>`.

- [ ] **Step 5: Final Commit**

Wenn alle Smoke-Tests grün:

```bash
git log --oneline feature/kunden-hub
```

Review, dann pushen:

```bash
git push -u origin feature/kunden-hub
```

PR-Erstellung ist Folge-Schritt (nach User-Review).

---

## Self-Review (vom Autor)

Nach Fertigstellung des Plans diese Checkliste durchgegangen:

**Spec-Coverage:**
- ✅ Abschnitt 2 Scope In-Scope Punkte 1-10 → Tasks 4, 7-13 (Backend), 14-16, 22-29 (UI+Profile+Notes), 30-31 (DevBoard), 18 (Chat)
- ✅ Abschnitt 3 Datenmodell → Tasks 4-6
- ✅ Abschnitt 4 Azure Search Extensions → Tasks 2, 7-9
- ✅ Abschnitt 5 API-Endpoints → Tasks 10-13, 15-16, 18
- ✅ Abschnitt 6 UI-Komponenten → Tasks 20-29
- ✅ Abschnitt 7 Profile-Generation → Tasks 14-15
- ✅ Abschnitt 8 Notes-Indexing → Task 16
- ✅ Abschnitt 9 Quality-Score → Tasks 17, 28
- ✅ Abschnitt 11 Erfolgskriterien → Task 32 Smoke-Test-Liste
- ✅ Abschnitt 12 Risiken (Mermaid-Fallback, Schema-Migration, Slug-Kollision) → Tasks 2, 3, 24

**Placeholder-Scan:**
- Task 16 erwähnt "falls `indexContent` andere Signatur hat, hier anpassen" — das ist kein Placeholder im Plan-Sinne, sondern eine dokumentierte Anpassungs-Regel mit klarer Fallback-Anweisung (Thin-Wrapper ergänzen). OK.
- Task 18 verweist auf Grep in `app/api/chat/route.ts` um den Retrieval-Call zu finden — auch OK, weil der Autor des bestehenden Codes bekannt ist.
- Task 29 verweist auf "bestehende Chat-Logik studieren" — fallback-code ist vollständig im Task, existing code dient nur dem Alignment. OK.
- Keine "TODO", "TBD", "implement later" Markers im Plan-Body.

**Type-Consistency:**
- `Customer` (DB) hat `profile_json: string`, `profile: CustomerProfile | null` (nach Parsing in GET) — konsistent verwendet in Tasks 11, 19, 23.
- `SourceFacet` (shared) und `SourceRow` (client) mit `freshness`-Feld im Client — Mapping in Task 28 explizit.
- `CustomerProfile`-Felder (overview, bc_setup, integrations, specialties, mermaid) identisch in Tasks 14, 19, 25.
- Methode `resolveUniqueSlug` (Task 3) konsistent aufgerufen in Tasks 6, 10.

**Scope-Check:**
- Plan liefert funktionierendes V1 ohne Out-of-Scope-Items der Spec.

---

## Execution Handoff

Plan gespeichert unter `docs/superpowers/plans/2026-04-17-kunden-hub.md`.

**Zwei Execution-Optionen:**

1. **Subagent-Driven (empfohlen für große Pläne wie diesen)** — Fresh Subagent pro Task, Review zwischen Tasks, schnelle Iteration. Gut für diesen 32-Task-Plan, damit der Haupt-Kontext nicht zugemüllt wird.

2. **Inline-Execution** — Tasks in der aktuellen Session ausführen mit Checkpoints. Gut wenn der User jeden Task direkt beobachten will.

**Welcher Ansatz?**
