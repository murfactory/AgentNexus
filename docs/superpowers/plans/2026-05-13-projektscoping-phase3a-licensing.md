# Projektscoping Phase 3A — Licensing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pro Projekt eine Liste von Lizenz-Positionen (aus globalem Katalog oder Custom) mit Menge, Preis-Override und Billing-Zyklus. Excel-Parity: Year-1 = monthly×12 + one_time. Implementation-Cost + Year-1-Lizenz bleiben zwei sichtbar getrennte Blöcke im Right-Panel.

**Architecture:** Pure-Function `computeLicensingTotals()` in `features/projektscoping/lib/licensing.ts` ist Single-Source-of-Truth. Migration 049 legt zwei neue Tabellen + 4 Seed-Lizenzen an (additiv, kein Schema-Wechsel an bestehenden Tabellen). UI: Lizenzen-Section unten im Scope-Accordion + Right-Panel-Summary-Block + Modal-Picker für Katalog-Add.

**Tech Stack:** Azure SQL (mssql), Next.js 15 App Router, next-intl, Zod, Tailwind, Playwright.

**Spec:** [docs/superpowers/specs/2026-05-13-projektscoping-phase3a-licensing-design.md](docs/superpowers/specs/2026-05-13-projektscoping-phase3a-licensing-design.md)

**Prerequisite:** Phase 2 (Migration 048) muss auf prod live sein. Aktueller Stand: ✅ live seit 2026-05-13.

---

## File Structure

**Create:**

- `shared/lib/db/migrations/049_projektscoping_licensing.sql`
- `features/projektscoping/lib/licensing.ts` — pure math
- `features/projektscoping/lib/licensing.test.ts` — unit tests
- `app/api/projektscoping/license-catalog/route.ts` — GET catalog
- `app/api/projektscoping/projects/[id]/licenses/route.ts` — POST add line
- `app/api/projektscoping/projects/[id]/licenses/[lineId]/route.ts` — PATCH / DELETE line
- `features/projektscoping/components/license-section.tsx` — accordion-style section with table
- `features/projektscoping/components/license-row.tsx` — inline-edit row (qty, price-override, billing-cycle)
- `features/projektscoping/components/license-catalog-picker.tsx` — modal picker
- `features/projektscoping/components/budget-panel-licensing.tsx` — right-panel summary block

**Modify:**

- `shared/lib/db/projektscoping-client.ts` — types (`ScopeLicenseCatalogRow`, `ScopingProjectLicenseRow`), getScopingProject returns `licenses`, new helpers `insertScopingProjectLicense`, `updateScopingProjectLicense`, `deleteScopingProjectLicense`, `listLicenseCatalog`
- `features/projektscoping/lib/schemas.ts` — `CreateLicenseInput`, `UpdateLicenseInput`
- `features/projektscoping/lib/types.ts` — `ScopingProjectLicense`, `ScopeLicenseCatalog`
- `features/projektscoping/lib/api-client.ts` — `licensesApi.listCatalog`, `.create`, `.patch`, `.delete`
- `app/api/projektscoping/projects/[id]/route.ts` — GET response includes `licenses`
- `features/projektscoping/components/project-detail-page.tsx` — state for `licenses`, integration of LicenseSection + budget-panel-licensing
- `features/projektscoping/components/budget-panel.tsx` — render BudgetPanelLicensing + grand total
- `messages/de.json` + `messages/en.json` — i18n under `Projektscoping.licensing`
- `test-projektscoping.mjs` — License asserts (sections 7 + 8)

---

## Task 0: Verify Phase 2 prerequisite on prod

**Files:** none (verification only)

- [ ] **Step 1: Confirm Migration 048 is live on prod**

Run a Smoke-Test ping against prod and verify the budget-panel renders (already in [test-projektscoping.mjs](test-projektscoping.mjs) — section 5b should PASS).

```bash
PROD_TEST_PW=$(az keyvault secret show --vault-name kv-rsm-solution-nexus --name TEST-ACCOUNT-PASSWORD --query value -o tsv)
node test-projektscoping.mjs https://rsm-nxs-prd-8r2.azurewebsites.net "$PROD_TEST_PW"
```

Expected: 9/9 PASS. If section 5b fails, STOP and fix Phase 2 first.

---

## Task 1: Migration 049 — license tables + seed

**Files:**

- Create: `shared/lib/db/migrations/049_projektscoping_licensing.sql`

- [ ] **Step 1: Write the migration SQL**

```sql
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
        scoping_project_id   UNIQUEIDENTIFIER NOT NULL,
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
```

- [ ] **Step 2: Run migration locally (or trust idempotency on prod)**

```bash
curl -s -X POST "http://localhost:3000/api/migrate?file=049_projektscoping_licensing.sql"
```

Expected output: `{"file":"049_projektscoping_licensing.sql","batches":3,"ok":true}`

- [ ] **Step 3: Verify seed**

```sql
SELECT code, name, unit_price, billing_cycle FROM ScopeLicenseCatalog ORDER BY sort_order;
-- expect: 4 rows (BC_ESSENTIAL, BC_PREMIUM, BC_TEAM_MEMBER, BC_DEVICE)
```

- [ ] **Step 4: Commit**

```bash
git add shared/lib/db/migrations/049_projektscoping_licensing.sql
git commit -m "feat(projektscoping/3A): add license catalog + project-license tables (migration 049)"
```

---

## Task 2: Pure-function math + types

**Files:**

- Create: `features/projektscoping/lib/licensing.ts`
- Create: `features/projektscoping/lib/licensing.test.ts`

- [ ] **Step 1: Write licensing.ts (pure function, no IO)**

```typescript
// features/projektscoping/lib/licensing.ts
// Pure math for licensing totals. Re-usable client + server.

export type LicenseBillingCycle = 'monthly' | 'one_time';

export type LicenseLineInput = {
    id: number;
    catalog_unit_price: number | null;   // from joined catalog, null for custom lines
    catalog_name: string | null;          // from joined catalog, null for custom lines
    custom_name: string | null;
    unit_price_override: number | null;
    qty: number;
    billing_cycle: LicenseBillingCycle;
};

export type LicenseLineResolved = {
    id: number;
    name: string;
    effective_price: number;
    qty: number;
    billing_cycle: LicenseBillingCycle;
    is_custom: boolean;
    is_override: boolean;
    line_total: number;
};

export type LicensingTotals = {
    lines: LicenseLineResolved[];
    total_monthly: number;
    total_annual: number;
    total_one_time: number;
    year_1_total: number;
    currency: 'USD' | 'EUR';
};

export function computeLicensingTotals(
    lines: LicenseLineInput[],
    region: 'US' | 'DE'
): LicensingTotals {
    const resolved: LicenseLineResolved[] = lines.map(l => {
        const is_custom = l.catalog_unit_price === null;
        const catalog_price = l.catalog_unit_price ?? 0;
        const effective_price = l.unit_price_override ?? catalog_price;
        const name = l.custom_name ?? l.catalog_name ?? '';
        const is_override = !is_custom && l.unit_price_override !== null && l.unit_price_override !== catalog_price;
        const line_total = l.qty * effective_price;
        return {
            id: l.id,
            name,
            effective_price,
            qty: l.qty,
            billing_cycle: l.billing_cycle,
            is_custom,
            is_override,
            line_total,
        };
    });

    const total_monthly = resolved
        .filter(r => r.billing_cycle === 'monthly')
        .reduce((s, r) => s + r.line_total, 0);
    const total_one_time = resolved
        .filter(r => r.billing_cycle === 'one_time')
        .reduce((s, r) => s + r.line_total, 0);
    const total_annual = total_monthly * 12;
    const year_1_total = total_annual + total_one_time;

    return {
        lines: resolved,
        total_monthly,
        total_annual,
        total_one_time,
        year_1_total,
        currency: region === 'US' ? 'USD' : 'EUR',
    };
}
```

- [ ] **Step 2: Write licensing.test.ts**

```typescript
// features/projektscoping/lib/licensing.test.ts
import { describe, it, expect } from 'vitest';
import { computeLicensingTotals } from './licensing';

describe('computeLicensingTotals', () => {
    it('returns zero totals for empty input', () => {
        const t = computeLicensingTotals([], 'US');
        expect(t.total_monthly).toBe(0);
        expect(t.year_1_total).toBe(0);
        expect(t.currency).toBe('USD');
    });

    it('computes monthly only (catalog row)', () => {
        const t = computeLicensingTotals([
            { id: 1, catalog_unit_price: 70, catalog_name: 'Essential', custom_name: null, unit_price_override: null, qty: 10, billing_cycle: 'monthly' },
        ], 'US');
        expect(t.total_monthly).toBe(700);
        expect(t.total_annual).toBe(8400);
        expect(t.total_one_time).toBe(0);
        expect(t.year_1_total).toBe(8400);
        expect(t.lines[0].is_custom).toBe(false);
        expect(t.lines[0].is_override).toBe(false);
    });

    it('applies override and marks is_override', () => {
        const t = computeLicensingTotals([
            { id: 2, catalog_unit_price: 70, catalog_name: 'Essential', custom_name: null, unit_price_override: 95, qty: 2, billing_cycle: 'monthly' },
        ], 'US');
        expect(t.lines[0].effective_price).toBe(95);
        expect(t.lines[0].is_override).toBe(true);
        expect(t.total_monthly).toBe(190);
    });

    it('handles one_time custom line', () => {
        const t = computeLicensingTotals([
            { id: 3, catalog_unit_price: null, catalog_name: null, custom_name: 'SmartList', unit_price_override: 2000, qty: 1, billing_cycle: 'one_time' },
        ], 'US');
        expect(t.lines[0].is_custom).toBe(true);
        expect(t.lines[0].name).toBe('SmartList');
        expect(t.total_one_time).toBe(2000);
        expect(t.total_monthly).toBe(0);
        expect(t.year_1_total).toBe(2000);
    });

    it('mixes monthly + one_time correctly', () => {
        const t = computeLicensingTotals([
            { id: 1, catalog_unit_price: 70, catalog_name: 'E', custom_name: null, unit_price_override: null, qty: 10, billing_cycle: 'monthly' },
            { id: 2, catalog_unit_price: null, catalog_name: null, custom_name: 'SmartList', unit_price_override: 2000, qty: 1, billing_cycle: 'one_time' },
        ], 'US');
        expect(t.year_1_total).toBe(8400 + 2000);
    });

    it('treats qty=0 as zero total but keeps the line', () => {
        const t = computeLicensingTotals([
            { id: 1, catalog_unit_price: 70, catalog_name: 'E', custom_name: null, unit_price_override: null, qty: 0, billing_cycle: 'monthly' },
        ], 'US');
        expect(t.lines).toHaveLength(1);
        expect(t.total_monthly).toBe(0);
    });

    it('uses EUR symbol for DE region (numbers unchanged)', () => {
        const t = computeLicensingTotals([
            { id: 1, catalog_unit_price: 70, catalog_name: 'E', custom_name: null, unit_price_override: null, qty: 10, billing_cycle: 'monthly' },
        ], 'DE');
        expect(t.currency).toBe('EUR');
        expect(t.total_monthly).toBe(700);
    });
});
```

- [ ] **Step 3: Run tests**

```bash
npx vitest run features/projektscoping/lib/licensing.test.ts
```

Expected: 7/7 PASS.

- [ ] **Step 4: Commit**

```bash
git add features/projektscoping/lib/licensing.ts features/projektscoping/lib/licensing.test.ts
git commit -m "feat(projektscoping/3A): add computeLicensingTotals pure function + tests"
```

---

## Task 3: DB helpers + types

**Files:**

- Modify: `shared/lib/db/projektscoping-client.ts`
- Modify: `features/projektscoping/lib/types.ts`

- [ ] **Step 1: Add types in projektscoping-client.ts**

After the existing `ScopingProjectSectionRow` type, add:

```typescript
export type ScopeLicenseCatalogRow = {
    id: number;
    code: string;
    name: string;
    unit_price: number;
    billing_cycle: 'monthly' | 'one_time';
    description: string | null;
    sort_order: number;
    is_active: boolean;
};

export type ScopingProjectLicenseRow = {
    id: number;
    scoping_project_id: string;
    catalog_license_id: number | null;
    catalog_name: string | null;        // joined from ScopeLicenseCatalog
    catalog_unit_price: number | null;  // joined from ScopeLicenseCatalog
    custom_name: string | null;
    qty: number;
    unit_price_override: number | null;
    billing_cycle: 'monthly' | 'one_time';
    comments: string | null;
    sort_order: number;
};
```

- [ ] **Step 2: Add `listLicenseCatalog`, license CRUD helpers**

```typescript
export async function listLicenseCatalog(): Promise<ScopeLicenseCatalogRow[]> {
    const pool = await getPool();
    const r = await pool.request().query(`
        SELECT id, code, name, unit_price, billing_cycle, description, sort_order, is_active
        FROM ScopeLicenseCatalog
        WHERE is_active = 1
        ORDER BY sort_order, id
    `);
    return r.recordset;
}

export async function listScopingProjectLicenses(projectId: string): Promise<ScopingProjectLicenseRow[]> {
    const pool = await getPool();
    const r = await pool.request()
        .input('pid', sql.UniqueIdentifier, projectId)
        .query(`
            SELECT
                spl.id, spl.scoping_project_id, spl.catalog_license_id,
                lc.name AS catalog_name, lc.unit_price AS catalog_unit_price,
                spl.custom_name, spl.qty, spl.unit_price_override,
                spl.billing_cycle, spl.comments, spl.sort_order
            FROM ScopingProjectLicenses spl
            LEFT JOIN ScopeLicenseCatalog lc ON lc.id = spl.catalog_license_id
            WHERE spl.scoping_project_id = @pid
            ORDER BY spl.sort_order, spl.id
        `);
    return r.recordset;
}

export async function insertScopingProjectLicense(
    projectId: string,
    input: {
        catalog_license_id: number | null;
        custom_name: string | null;
        qty: number;
        unit_price_override: number | null;
        billing_cycle: 'monthly' | 'one_time';
        comments: string | null;
    },
): Promise<number> {
    const pool = await getPool();
    const r = await pool.request()
        .input('pid', sql.UniqueIdentifier, projectId)
        .input('catalogId', sql.Int, input.catalog_license_id)
        .input('customName', sql.NVarChar(200), input.custom_name)
        .input('qty', sql.Int, input.qty)
        .input('override', sql.Decimal(10, 2), input.unit_price_override)
        .input('cycle', sql.NVarChar(16), input.billing_cycle)
        .input('comments', sql.NVarChar(500), input.comments)
        .query(`
            INSERT INTO ScopingProjectLicenses
              (scoping_project_id, catalog_license_id, custom_name, qty, unit_price_override, billing_cycle, comments, sort_order)
            VALUES
              (@pid, @catalogId, @customName, @qty, @override, @cycle, @comments,
               COALESCE((SELECT MAX(sort_order) + 10 FROM ScopingProjectLicenses WHERE scoping_project_id = @pid), 0));
            SELECT SCOPE_IDENTITY() AS id;
        `);
    return Number(r.recordset[0].id);
}

export async function updateScopingProjectLicense(
    projectId: string,
    lineId: number,
    patch: {
        qty?: number;
        unit_price_override?: number | null;
        billing_cycle?: 'monthly' | 'one_time';
        custom_name?: string;
        comments?: string | null;
    },
): Promise<void> {
    const pool = await getPool();
    const setClauses: string[] = [];
    const req = pool.request()
        .input('pid', sql.UniqueIdentifier, projectId)
        .input('lid', sql.Int, lineId);

    if (patch.qty !== undefined) { setClauses.push('qty = @qty'); req.input('qty', sql.Int, patch.qty); }
    if (patch.unit_price_override !== undefined) { setClauses.push('unit_price_override = @override'); req.input('override', sql.Decimal(10, 2), patch.unit_price_override); }
    if (patch.billing_cycle !== undefined) { setClauses.push('billing_cycle = @cycle'); req.input('cycle', sql.NVarChar(16), patch.billing_cycle); }
    if (patch.custom_name !== undefined) { setClauses.push('custom_name = @customName'); req.input('customName', sql.NVarChar(200), patch.custom_name); }
    if (patch.comments !== undefined) { setClauses.push('comments = @comments'); req.input('comments', sql.NVarChar(500), patch.comments); }
    if (setClauses.length === 0) return;
    setClauses.push('updated_at = SYSUTCDATETIME()');

    await req.query(`
        UPDATE ScopingProjectLicenses
        SET ${setClauses.join(', ')}
        WHERE id = @lid AND scoping_project_id = @pid
    `);
}

export async function deleteScopingProjectLicense(projectId: string, lineId: number): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('pid', sql.UniqueIdentifier, projectId)
        .input('lid', sql.Int, lineId)
        .query(`DELETE FROM ScopingProjectLicenses WHERE id = @lid AND scoping_project_id = @pid`);
}
```

- [ ] **Step 2b: Extend `getScopingProject` to return licenses**

Find `getScopingProject` and add `licenses: ScopingProjectLicenseRow[]` to its return tuple by calling `listScopingProjectLicenses(projectId)` inside it.

- [ ] **Step 3: Update types.ts**

Add `ScopingProjectLicense` and `ScopeLicenseCatalog` types mirroring the row types (so client doesn't import row types).

- [ ] **Step 4: Commit**

```bash
git add shared/lib/db/projektscoping-client.ts features/projektscoping/lib/types.ts
git commit -m "feat(projektscoping/3A): add license catalog + project-license DB helpers"
```

---

## Task 4: API routes

**Files:**

- Create: `app/api/projektscoping/license-catalog/route.ts`
- Create: `app/api/projektscoping/projects/[id]/licenses/route.ts`
- Create: `app/api/projektscoping/projects/[id]/licenses/[lineId]/route.ts`
- Modify: `features/projektscoping/lib/schemas.ts`
- Modify: `app/api/projektscoping/projects/[id]/route.ts`

- [ ] **Step 1: Add Zod schemas**

In `schemas.ts`:

```typescript
export const BillingCycleSchema = z.enum(['monthly', 'one_time']);

export const CreateLicenseInputSchema = z.discriminatedUnion('kind', [
    z.object({
        kind: z.literal('catalog'),
        catalog_license_id: z.number().int().positive(),
        qty: z.number().int().min(0).max(99999),
        unit_price_override: z.number().min(0).max(999999.99).nullable().optional(),
        comments: z.string().max(500).nullable().optional(),
    }),
    z.object({
        kind: z.literal('custom'),
        custom_name: z.string().min(1).max(200),
        qty: z.number().int().min(0).max(99999),
        unit_price_override: z.number().min(0).max(999999.99),
        billing_cycle: BillingCycleSchema,
        comments: z.string().max(500).nullable().optional(),
    }),
]);

export const UpdateLicenseInputSchema = z.object({
    qty: z.number().int().min(0).max(99999).optional(),
    unit_price_override: z.number().min(0).max(999999.99).nullable().optional(),
    billing_cycle: BillingCycleSchema.optional(),
    custom_name: z.string().min(1).max(200).optional(),
    comments: z.string().max(500).nullable().optional(),
});
```

- [ ] **Step 2: GET /api/projektscoping/license-catalog**

```typescript
// app/api/projektscoping/license-catalog/route.ts
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { listLicenseCatalog } from '@/shared/lib/db/projektscoping-client';

export async function GET() {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const access = await requireTileAccess(session.user.email!, 'projektscoping');
    if (!access.ok) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

    const licenses = await listLicenseCatalog();
    return NextResponse.json({ licenses });
}
```

- [ ] **Step 3: POST /api/projektscoping/projects/[id]/licenses**

```typescript
// app/api/projektscoping/projects/[id]/licenses/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { CreateLicenseInputSchema } from '@/features/projektscoping/lib/schemas';
import {
    insertScopingProjectLicense,
    listScopingProjectLicenses,
    getScopingProject,
} from '@/shared/lib/db/projektscoping-client';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const access = await requireTileAccess(session.user.email!, 'projektscoping');
    if (!access.ok) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

    const { id } = await params;
    const project = await getScopingProject(id);
    if (!project) return NextResponse.json({ error: 'not_found' }, { status: 404 });

    const body = await req.json();
    const parsed = CreateLicenseInputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'invalid', details: parsed.error.format() }, { status: 400 });

    let lineId: number;
    if (parsed.data.kind === 'catalog') {
        // Resolve billing_cycle from catalog
        const catalog = (await import('@/shared/lib/db/projektscoping-client')).listLicenseCatalog;
        const all = await catalog();
        const cat = all.find(c => c.id === parsed.data.catalog_license_id);
        if (!cat) return NextResponse.json({ error: 'catalog_not_found' }, { status: 400 });
        lineId = await insertScopingProjectLicense(id, {
            catalog_license_id: parsed.data.catalog_license_id,
            custom_name: null,
            qty: parsed.data.qty,
            unit_price_override: parsed.data.unit_price_override ?? null,
            billing_cycle: cat.billing_cycle,
            comments: parsed.data.comments ?? null,
        });
    } else {
        lineId = await insertScopingProjectLicense(id, {
            catalog_license_id: null,
            custom_name: parsed.data.custom_name,
            qty: parsed.data.qty,
            unit_price_override: parsed.data.unit_price_override,
            billing_cycle: parsed.data.billing_cycle,
            comments: parsed.data.comments ?? null,
        });
    }

    const all = await listScopingProjectLicenses(id);
    const license = all.find(l => l.id === lineId);
    return NextResponse.json({ license });
}
```

- [ ] **Step 4: PATCH + DELETE /api/projektscoping/projects/[id]/licenses/[lineId]**

```typescript
// app/api/projektscoping/projects/[id]/licenses/[lineId]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { UpdateLicenseInputSchema } from '@/features/projektscoping/lib/schemas';
import {
    updateScopingProjectLicense,
    deleteScopingProjectLicense,
    listScopingProjectLicenses,
} from '@/shared/lib/db/projektscoping-client';

async function authorize(email: string | null | undefined) {
    if (!email) return { ok: false as const, status: 401 };
    const access = await requireTileAccess(email, 'projektscoping');
    if (!access.ok) return { ok: false as const, status: 403 };
    return { ok: true as const };
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; lineId: string }> }) {
    const session = await auth();
    const auz = await authorize(session?.user?.email);
    if (!auz.ok) return NextResponse.json({ error: auz.status === 401 ? 'unauthorized' : 'forbidden' }, { status: auz.status });

    const { id, lineId } = await params;
    const body = await req.json();
    const parsed = UpdateLicenseInputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'invalid', details: parsed.error.format() }, { status: 400 });

    await updateScopingProjectLicense(id, Number(lineId), parsed.data);

    const all = await listScopingProjectLicenses(id);
    const license = all.find(l => l.id === Number(lineId));
    if (!license) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    return NextResponse.json({ license });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; lineId: string }> }) {
    const session = await auth();
    const auz = await authorize(session?.user?.email);
    if (!auz.ok) return NextResponse.json({ error: auz.status === 401 ? 'unauthorized' : 'forbidden' }, { status: auz.status });

    const { id, lineId } = await params;
    await deleteScopingProjectLicense(id, Number(lineId));
    return NextResponse.json({ success: true });
}
```

- [ ] **Step 5: Extend GET /api/projektscoping/projects/[id]/route.ts**

Add `licenses` to the response payload (re-using the now-extended `getScopingProject`).

- [ ] **Step 6: Commit**

```bash
git add app/api/projektscoping/license-catalog/route.ts app/api/projektscoping/projects/\[id\]/licenses features/projektscoping/lib/schemas.ts app/api/projektscoping/projects/\[id\]/route.ts
git commit -m "feat(projektscoping/3A): add license CRUD API endpoints"
```

---

## Task 5: API client + state plumbing

**Files:**

- Modify: `features/projektscoping/lib/api-client.ts`
- Modify: `features/projektscoping/components/project-detail-page.tsx`

- [ ] **Step 1: Add licensesApi**

```typescript
// in api-client.ts
export const licensesApi = {
    listCatalog: async (): Promise<{ licenses: ScopeLicenseCatalog[] }> => {
        const r = await fetch('/api/projektscoping/license-catalog');
        if (!r.ok) throw new Error('catalog_fetch_failed');
        return r.json();
    },
    create: async (projectId: string, input: CreateLicenseBody): Promise<{ license: ScopingProjectLicense }> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/licenses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
        });
        if (!r.ok) throw new Error('create_failed');
        return r.json();
    },
    patch: async (projectId: string, lineId: number, patch: UpdateLicenseBody): Promise<{ license: ScopingProjectLicense }> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/licenses/${lineId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
        });
        if (!r.ok) throw new Error('patch_failed');
        return r.json();
    },
    delete: async (projectId: string, lineId: number): Promise<void> => {
        const r = await fetch(`/api/projektscoping/projects/${projectId}/licenses/${lineId}`, { method: 'DELETE' });
        if (!r.ok) throw new Error('delete_failed');
    },
};
```

(Define `CreateLicenseBody` + `UpdateLicenseBody` types matching the API schemas.)

- [ ] **Step 2: Wire licenses into ProjectDetailPage**

Add state:
```typescript
const [licenses, setLicenses] = useState<ScopingProjectLicense[]>([]);
```

In `load()`, populate `setLicenses(data.licenses ?? [])`.

Add callbacks:
- `addLicense(input)` — calls `licensesApi.create` + `load()`
- `patchLicense(id, patch)` — optimistic update + API call, fallback `load()` on error
- `deleteLicense(id)` — optimistic remove + API call, fallback `load()` on error

- [ ] **Step 3: Commit**

```bash
git add features/projektscoping/lib/api-client.ts features/projektscoping/components/project-detail-page.tsx
git commit -m "feat(projektscoping/3A): wire license state + API client"
```

---

## Task 6: UI — LicenseSection + LicenseRow + Picker

**Files:**

- Create: `features/projektscoping/components/license-section.tsx`
- Create: `features/projektscoping/components/license-row.tsx`
- Create: `features/projektscoping/components/license-catalog-picker.tsx`

- [ ] **Step 1: LicenseRow with debounced inline-edit**

A row component with:
- Name (read-only for catalog, editable text for custom)
- Qty (number input)
- Price (number input, disabled if catalog + no override yet — click to "enable override")
- Billing cycle (select, only editable for custom; catalog rows show read-only badge)
- Total (computed display)
- ⋯ menu (delete)

All inputs use `useEffect`+`setTimeout(500ms)` debounce pattern identical to [section-adjustment-input.tsx](features/projektscoping/components/section-adjustment-input.tsx). Stale-value-sync via `useEffect([initialValue], () => setValue(initialValue.toString()))`.

- [ ] **Step 2: LicenseCatalogPicker (modal)**

Modal with:
- Search input (filters catalog by name + code, case-insensitive)
- Scrollable list of catalog rows (name, billing-cycle badge, price)
- Click → calls `onPick(catalog_license_id)` → modal closes
- Cancel button

- [ ] **Step 3: LicenseSection (accordion-style)**

- Header: `▾ Lizenzen` + summary `"{n} Zeilen · ${monthly}/Jahr + ${one_time} einmalig"`
- Body: table with rows (LicenseRow), two buttons at bottom
- "+ Aus Katalog" opens the picker
- "+ Custom-Zeile" calls `onAdd({ kind: 'custom', custom_name: '', qty: 1, unit_price_override: 0, billing_cycle: 'monthly' })`
- Empty state: text "Keine Lizenzen — füge welche hinzu" + the two buttons

- [ ] **Step 4: Commit**

```bash
git add features/projektscoping/components/license-section.tsx features/projektscoping/components/license-row.tsx features/projektscoping/components/license-catalog-picker.tsx
git commit -m "feat(projektscoping/3A): license-section + inline-edit row + catalog picker modal"
```

---

## Task 7: UI — Right-Panel Licensing Block + Grand Total

**Files:**

- Create: `features/projektscoping/components/budget-panel-licensing.tsx`
- Modify: `features/projektscoping/components/budget-panel.tsx`

- [ ] **Step 1: BudgetPanelLicensing**

Props: `totals: LicensingTotals`. Renders nothing if `totals.lines.length === 0`. Otherwise:

```
─── LIZENZEN ───
monatlich        $X
jährlich (×12)   $X
einmalig         $X
─────────────
Year-1 Lizenz    $X
```

Uses the same `$1.6k`-style formatter as the Implementation block.

- [ ] **Step 2: Wire into BudgetPanel**

Below the Implementation block:
```tsx
<BudgetPanelLicensing totals={licensingTotals} />
{licensingTotals.lines.length > 0 && (
  <div className="mt-3 rounded border border-emerald-700 bg-[#0B1120] p-2">
    <div className="text-[10px] uppercase text-zinc-500">Year-1 Gesamt</div>
    <div className="flex justify-between text-sm">
      <strong>Implementation + Lizenzen</strong>
      <strong className="text-emerald-400">{formatCurrency(budget.grand_total + licensingTotals.year_1_total, totals.currency)}</strong>
    </div>
  </div>
)}
```

- [ ] **Step 3: Wire LicenseSection into ProjectDetailPage**

Below the existing Scope-Accordion (between the accordion and the optional Archive button), render:

```tsx
<LicenseSection
    licenses={licenses}
    totals={licensingTotals}
    onAdd={addLicense}
    onPatch={patchLicense}
    onDelete={deleteLicense}
    disabled={project.is_archived}
/>
```

- [ ] **Step 4: Commit**

```bash
git add features/projektscoping/components/budget-panel-licensing.tsx features/projektscoping/components/budget-panel.tsx features/projektscoping/components/project-detail-page.tsx
git commit -m "feat(projektscoping/3A): right-panel licensing summary + grand total"
```

---

## Task 8: i18n

**Files:** `messages/de.json`, `messages/en.json`

- [ ] **Step 1: Add `Projektscoping.licensing` keys**

```json
{
  "Projektscoping": {
    "licensing": {
      "title": "Lizenzen",
      "empty": "Keine Lizenzen — füge welche hinzu",
      "addFromCatalog": "+ Aus Katalog",
      "addCustom": "+ Custom-Zeile",
      "summary": "{n} Zeilen · {monthly}/Jahr + {oneTime} einmalig",
      "table": {
        "name": "Lizenz",
        "qty": "Menge",
        "price": "Preis",
        "cycle": "Zyklus",
        "total": "Total",
        "actions": ""
      },
      "cycle": { "monthly": "monatlich", "one_time": "einmalig" },
      "rightPanel": {
        "title": "Lizenzen",
        "monthly": "monatlich",
        "annual": "jährlich (×12)",
        "oneTime": "einmalig",
        "year1": "Year-1 Lizenz",
        "grandTotal": "Implementation + Lizenzen",
        "grandTotalLabel": "Year-1 Gesamt"
      },
      "picker": {
        "title": "Lizenz aus Katalog wählen",
        "search": "Suchen...",
        "cancel": "Abbrechen"
      }
    }
  }
}
```

(English mirror with translated strings.)

- [ ] **Step 2: Commit**

```bash
git add messages/de.json messages/en.json
git commit -m "feat(projektscoping/3A): i18n keys for licensing"
```

---

## Task 9: Smoke-Test extension

**Files:** `test-projektscoping.mjs`

- [ ] **Step 1: Add section [7] — Add catalog license + verify Year-1 total**

After section [6] (archive) but BEFORE the archive runs (otherwise the project is gone), insert:

```javascript
// -- 7. Add a license + verify Year-1 total --
console.log('\n[7] Add license from catalog');
if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
    // Make sure we're on the detail page (in case the archive section moves us)
    await page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);

    // Click "+ Aus Katalog"
    const fromCatalogBtn = await page.$('button:has-text("Aus Katalog")');
    if (fromCatalogBtn) {
        await fromCatalogBtn.click();
        await page.waitForTimeout(500);
        // Picker should be open — click first license row
        const firstLicense = await page.$('[data-license-pick]');
        if (firstLicense) {
            await firstLicense.click();
            await page.waitForTimeout(1500); // let API + state settle

            // Verify the right-panel year-1 total appears
            const bodyText = await page.locator('body').innerText();
            const year1Match = bodyText.match(/Year-1 Lizenz[\s\S]{0,40}?[$€]([\d.,]+)(k?)/);
            check('Year-1 Lizenz appears in right panel', year1Match !== null,
                year1Match ? `matched: ${year1Match[0]}` : 'no Year-1 pattern');
        } else {
            check('catalog picker shows first license', false, 'picker opened but no [data-license-pick]');
        }
    } else {
        check('"+ Aus Katalog" button visible', false, 'button not found');
    }
}
```

Required: LicenseCatalogPicker rows must have `data-license-pick` attribute on each row for the test selector.

- [ ] **Step 2: Run local smoke test**

```bash
node test-projektscoping.mjs http://localhost:3000
```

Expected: 10/10 PASS.

- [ ] **Step 3: Commit**

```bash
git add test-projektscoping.mjs
git commit -m "test(projektscoping/3A): smoke assert for catalog license add + year-1 total"
```

---

## Task 10: Push, deploy, run migration on prod, verify

- [ ] **Step 1: Push + PR**

```bash
git push -u origin feature/projektscoping-phase3a-licensing
npm run pr
```

- [ ] **Step 2: After merge, deploy + migrate**

```bash
gh workflow run deploy.yml -f environment=production
# wait for deploy to finish, then:
curl -s -X POST "https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate?file=049_projektscoping_licensing.sql"
```

- [ ] **Step 3: Smoke test against prod**

```bash
PROD_TEST_PW=$(az keyvault secret show --vault-name kv-rsm-solution-nexus --name TEST-ACCOUNT-PASSWORD --query value -o tsv)
node test-projektscoping.mjs https://rsm-nxs-prd-8r2.azurewebsites.net "$PROD_TEST_PW"
```

Expected: 10/10 PASS.

- [ ] **Step 4: Update memory**

Update `project_projektscoping_status.md` to flag Phase 3A as live.
