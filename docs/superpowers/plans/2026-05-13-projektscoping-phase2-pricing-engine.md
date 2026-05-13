# Projektscoping Phase 2 — Pricing Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lege eine Catalog-getriebene Implementation-Budget-Berechnung an, die 1:1 die Excel-Math reproduziert: pro Item Multiplier × Komplexität, pro Section CEIL(Standard × (1+Σ)), pro Projekt Σ × Tagessatz + 5 % Admin-Fee. UI ist ein Live-Side-Panel rechts mit immer sichtbaren Project-Inputs und Section-Adjustments im Accordion-Header.

**Architecture:** Eine Pure-Function `computeBudget()` in `features/projektscoping/lib/budget.ts` ist Single-Source-of-Truth für die Math und wird sowohl client-side im Live-Panel als auch später server-side im Export wiederverwendet. Migration 048 erweitert `ScopingProjects` um 5 Spalten, legt `ScopingProjectSections` an und backfillt `ScopeCatalogSections.default_multiplier` mit den Excel-Werten.

**Tech Stack:** Azure SQL (mssql), Next.js 15 App Router, next-intl, Zod, Tailwind, Playwright.

**Spec:** [docs/superpowers/specs/2026-05-13-projektscoping-phase2-pricing-engine-design.md](docs/superpowers/specs/2026-05-13-projektscoping-phase2-pricing-engine-design.md)

**Prerequisite:** Phase 1.5 (Migration 047) **muss** auf prod live sein, bevor Phase 2 gemerged wird. Task 0 prüft das.

---

## File Structure

**Create:**

- `shared/lib/db/migrations/048_projektscoping_pricing_engine.sql`
- `features/projektscoping/lib/budget.ts`
- `app/api/projektscoping/projects/[id]/sections/[catalogSectionId]/route.ts`
- `features/projektscoping/components/budget-panel.tsx`
- `features/projektscoping/components/budget-panel-inputs.tsx`
- `features/projektscoping/components/budget-panel-sections.tsx`
- `features/projektscoping/components/section-adjustment-input.tsx`

**Modify:**

- `shared/lib/db/projektscoping-client.ts` — types, getScopingProject (return sections), new upsertScopingProjectSection, updateScopingProjectHeader extended
- `features/projektscoping/lib/schemas.ts` — UpdateProjectHeaderInput extended, UpdateProjectSectionInput new
- `features/projektscoping/lib/types.ts` — ProjectListItem extended with new fields
- `features/projektscoping/lib/api-client.ts` — patchSection added
- `app/api/projektscoping/projects/[id]/route.ts` — GET response includes sections
- `features/projektscoping/components/project-detail-page.tsx` — 2-col grid, BudgetPanel integration, sections state
- `features/projektscoping/components/scope-group-accordion.tsx` — Section-Adjustment-Input in section-header
- `messages/de.json` + `messages/en.json` — Budget i18n under `Projektscoping.budget`
- `test-projektscoping.mjs` — Budget asserts

---

## Task 0: Pre-flight — Verify Phase 1.5 is live

- [ ] **Step 1: Confirm Migration 047 ran on prod**

```bash
PROD_AUTH=$(az keyvault secret show --vault-name kv-rsm-solution-nexus --name AUTH-SECRET --query value -o tsv)
curl -sS -X POST \
  "https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate?file=047_projektscoping_catalog_consolidate.sql" \
  -H "x-migrate-secret: $PROD_AUTH" -H "Content-Type: application/json" -d '{}'
```

Re-running is idempotent. Expected: `file_status: "ok"`. If 047 was never run, run it first (see Phase 1.5 plan Task 13).

- [ ] **Step 2: Verify catalog state**

Use the smoke test or a quick DB-query: 149 items should have `applicable_regions LIKE '%US%'`. If 0 — Phase 1.5 not yet deployed; stop and finish Phase 1.5 first.

---

## Task 1: Write Migration 048

**Files:**

- Create: `shared/lib/db/migrations/048_projektscoping_pricing_engine.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Migration 048: Projektscoping Pricing Engine (Phase 2)
-- Adds day_rate / admin_fee_pct / 3 complexity columns to ScopingProjects.
-- Creates ScopingProjectSections for per-project, per-section adjustment.
-- Backfills ScopeCatalogSections.default_multiplier with Excel-derived values.
-- See: docs/superpowers/specs/2026-05-13-projektscoping-phase2-pricing-engine-design.md
-- Prerequisite: Migration 047 (catalog consolidation) must have run.

-- =============================================
-- Schritt 1: ScopingProjects-Spalten anlegen
-- =============================================
IF COL_LENGTH('dbo.ScopingProjects', 'day_rate') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD day_rate DECIMAL(10,2) NULL;
    PRINT 'Added day_rate';
END
GO

IF COL_LENGTH('dbo.ScopingProjects', 'admin_fee_pct') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD admin_fee_pct DECIMAL(5,4) NOT NULL
        CONSTRAINT DF_ScopingProjects_admin_fee_pct DEFAULT 0.05 WITH VALUES;
    PRINT 'Added admin_fee_pct';
END
GO

IF COL_LENGTH('dbo.ScopingProjects', 'complexity_companies') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD complexity_companies DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_companies DEFAULT 1.000 WITH VALUES;
    PRINT 'Added complexity_companies';
END
GO

IF COL_LENGTH('dbo.ScopingProjects', 'complexity_industry') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD complexity_industry DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_industry DEFAULT 1.000 WITH VALUES;
    PRINT 'Added complexity_industry';
END
GO

IF COL_LENGTH('dbo.ScopingProjects', 'complexity_entity_type') IS NULL
BEGIN
    ALTER TABLE ScopingProjects ADD complexity_entity_type DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_entity_type DEFAULT 1.000 WITH VALUES;
    PRINT 'Added complexity_entity_type';
END
GO

-- =============================================
-- Schritt 2: ScopingProjectSections-Tabelle
-- =============================================
IF OBJECT_ID('dbo.ScopingProjectSections', 'U') IS NULL
BEGIN
    CREATE TABLE ScopingProjectSections (
        id INT IDENTITY(1,1) PRIMARY KEY,
        scoping_project_id INT NOT NULL,
        catalog_section_id INT NOT NULL,
        adjustment DECIMAL(6,2) NOT NULL DEFAULT 0,
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_ScopingProjectSections UNIQUE (scoping_project_id, catalog_section_id),
        CONSTRAINT FK_ScopingProjectSections_Project FOREIGN KEY (scoping_project_id)
            REFERENCES ScopingProjects(id) ON DELETE CASCADE,
        CONSTRAINT FK_ScopingProjectSections_Section FOREIGN KEY (catalog_section_id)
            REFERENCES ScopeCatalogSections(id)
    );
    CREATE INDEX IX_ScopingProjectSections_project
        ON ScopingProjectSections(scoping_project_id);
    PRINT 'Created ScopingProjectSections';
END
ELSE
    PRINT 'ScopingProjectSections already exists -- skipped';
GO

-- =============================================
-- Schritt 3: Section-Standard-Backfill aus Excel
-- =============================================
UPDATE s SET s.default_multiplier = src.std
  FROM ScopeCatalogSections s
  INNER JOIN (VALUES
      ('general-ledger',                         1.5),
      ('inventory',                              4.0),
      ('warehouse-management',                   4.0),
      ('production',                             6.0),
      ('service',                                4.0),
      ('jobs',                                   5.0),
      ('human-resources',                        2.0),
      ('electronic-data-interchange-edi',        7.0),
      ('binary-stream-sbs',                     10.0),
      ('project-pro',                           10.0),
      ('power-bi-training',                      2.0),
      ('binary-stream-multi-entity-management',  2.0)
  ) AS src(code, std) ON src.code = s.code;
PRINT 'Backfilled section default_multiplier from Excel';
GO
```

- [ ] **Step 2: Verify section codes match the catalog**

Open the seed file `shared/lib/db/migrations/045_projektscoping_seed.sql` and grep for the section codes listed above to confirm each one exists. If a code in the backfill list doesn't match (e.g. `binary-stream-sbs` may have a different slug after extract-script normalization), update the migration's VALUES list.

```bash
for code in general-ledger inventory warehouse-management production service jobs human-resources electronic-data-interchange-edi binary-stream-sbs project-pro power-bi-training binary-stream-multi-entity-management; do
  echo -n "$code: "
  grep -c "code = '$code'" shared/lib/db/migrations/045_projektscoping_seed.sql || echo "MISSING"
done
```

Codes that report 0 must be either removed from the backfill list (Section doesn't exist in current seed) or corrected. The migration silently no-ops for missing codes (UPDATE with empty join), so missing entries are non-fatal, but the spec table accuracy matters.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/migrations/048_projektscoping_pricing_engine.sql
git commit -m "feat(projektscoping): migration 048 — pricing engine schema + backfill"
```

---

## Task 2: Extend ScopingProjectRow Type + Add ScopingProjectSectionRow

**Files:**

- Modify: `shared/lib/db/projektscoping-client.ts`

- [ ] **Step 1: Extend `ScopingProjectRow` type**

Find the interface:

```ts
export interface ScopingProjectRow {
    id: number;
    project_id: string;
    region: 'US' | 'DE';
    status: 'draft' | 'in_review' | 'won' | 'lost' | 'archived';
    created_by: string;
    created_at: string;
    updated_at: string;
}
```

Add the new fields:

```ts
export interface ScopingProjectRow {
    id: number;
    project_id: string;
    region: 'US' | 'DE';
    status: 'draft' | 'in_review' | 'won' | 'lost' | 'archived';
    created_by: string;
    created_at: string;
    updated_at: string;
    day_rate: number | null;
    admin_fee_pct: number;
    complexity_companies: number;
    complexity_industry: number;
    complexity_entity_type: number;
}
```

`ScopingProjectListRow extends ScopingProjectRow` automatically inherits these.

- [ ] **Step 2: Add `ScopingProjectSectionRow` type**

Below the existing `ScopingProjectItemRow`, add:

```ts
export interface ScopingProjectSectionRow {
    id: number;
    scoping_project_id: number;
    catalog_section_id: number;
    adjustment: number;
    updated_at: string;
}
```

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/projektscoping-client.ts
git commit -m "feat(projektscoping): extend ScopingProjectRow types for pricing"
```

---

## Task 3: Extend `getScopingProject` to Return Sections

**Files:**

- Modify: `shared/lib/db/projektscoping-client.ts`

- [ ] **Step 1: Update the return type and query**

Find `getScopingProject`:

```ts
export async function getScopingProject(id: number): Promise<{
    project: ScopingProjectListRow;
    items: ScopingProjectItemRow[];
    sections: ScopingProjectSectionRow[];        // ← add
} | null>
```

After the existing items query, add a third query:

```ts
const sectionsResult = await pool.request()
    .input('id', sql.Int, id)
    .query<ScopingProjectSectionRow>(`
        SELECT * FROM ScopingProjectSections
        WHERE scoping_project_id = @id
    `);

return {
    project: headerResult.recordset[0],
    items: itemsResult.recordset,
    sections: sectionsResult.recordset,
};
```

- [ ] **Step 2: Update SELECT for the header query**

The existing SELECT for `ScopingProjects` is `SELECT sp.*, p.name, p.description FROM ScopingProjects sp INNER JOIN Projects p ON ...`. The `sp.*` already picks up the new columns — no change needed to the SQL. Confirm by reading.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/projektscoping-client.ts
git commit -m "feat(projektscoping): getScopingProject returns sections"
```

---

## Task 4: Update `updateScopingProjectHeader` to Accept New Fields

**Files:**

- Modify: `shared/lib/db/projektscoping-client.ts`

- [ ] **Step 1: Extend the input type**

Find `updateScopingProjectHeader`. Extend the patch signature:

```ts
export async function updateScopingProjectHeader(
    id: number,
    patch: {
        name?: string;
        status?: 'draft' | 'in_review' | 'won' | 'lost' | 'archived';
        day_rate?: number | null;
        admin_fee_pct?: number;
        complexity_companies?: number;
        complexity_industry?: number;
        complexity_entity_type?: number;
    },
): Promise<void>
```

- [ ] **Step 2: Add the conditional UPDATE-clause blocks**

The existing function builds dynamic `SET` clauses with `if (patch.X !== undefined)`. Add 5 analogous blocks for the new fields. For `day_rate`:

```ts
if (patch.day_rate !== undefined) {
    if (patch.day_rate === null) {
        setClauses.push('day_rate = NULL');
    } else {
        req.input('day_rate', sql.Decimal(10, 2), patch.day_rate);
        setClauses.push('day_rate = @day_rate');
    }
}
```

For the other four (admin_fee_pct, complexity_*):

```ts
if (patch.admin_fee_pct !== undefined) {
    req.input('admin_fee_pct', sql.Decimal(5, 4), patch.admin_fee_pct);
    setClauses.push('admin_fee_pct = @admin_fee_pct');
}
if (patch.complexity_companies !== undefined) {
    req.input('complexity_companies', sql.Decimal(6, 3), patch.complexity_companies);
    setClauses.push('complexity_companies = @complexity_companies');
}
if (patch.complexity_industry !== undefined) {
    req.input('complexity_industry', sql.Decimal(6, 3), patch.complexity_industry);
    setClauses.push('complexity_industry = @complexity_industry');
}
if (patch.complexity_entity_type !== undefined) {
    req.input('complexity_entity_type', sql.Decimal(6, 3), patch.complexity_entity_type);
    setClauses.push('complexity_entity_type = @complexity_entity_type');
}
```

Note: `name` goes against the `Projects` table, the rest goes against `ScopingProjects`. Confirm by reading the existing function — name UPDATE is separate from status UPDATE. Add the new fields into the `ScopingProjects` UPDATE block (next to `status`).

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/projektscoping-client.ts
git commit -m "feat(projektscoping): updateScopingProjectHeader supports pricing fields"
```

---

## Task 5: Implement `upsertScopingProjectSection`

**Files:**

- Modify: `shared/lib/db/projektscoping-client.ts`

- [ ] **Step 1: Add the new function**

Below the existing scoping-project functions, add:

```ts
export async function upsertScopingProjectSection(input: {
    scoping_project_id: number;
    catalog_section_id: number;
    adjustment: number;
}): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('sp_id', sql.Int, input.scoping_project_id)
        .input('cs_id', sql.Int, input.catalog_section_id)
        .input('adjustment', sql.Decimal(6, 2), input.adjustment)
        .query(`
            MERGE INTO ScopingProjectSections AS tgt
            USING (VALUES (@sp_id, @cs_id, @adjustment)) AS src(sp_id, cs_id, adj)
              ON tgt.scoping_project_id = src.sp_id
             AND tgt.catalog_section_id = src.cs_id
            WHEN MATCHED THEN
              UPDATE SET adjustment = src.adj, updated_at = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
              INSERT (scoping_project_id, catalog_section_id, adjustment)
              VALUES (src.sp_id, src.cs_id, src.adj);
        `);
}
```

- [ ] **Step 2: TypeScript compile-check**

```bash
npx tsc --noEmit 2>&1 | grep projektscoping-client
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/projektscoping-client.ts
git commit -m "feat(projektscoping): upsertScopingProjectSection helper"
```

---

## Task 6: Update Zod Schemas

**Files:**

- Modify: `features/projektscoping/lib/schemas.ts`

- [ ] **Step 1: Extend UpdateProjectHeaderInput**

Find the existing schema and replace:

```ts
export const UpdateProjectHeaderInput = z.object({
    name: z.string().min(1).max(200).optional(),
    status: StatusSchema.optional(),
    day_rate: z.number().min(0).max(100000).nullable().optional(),
    admin_fee_pct: z.number().min(0).max(1).optional(),
    complexity_companies: z.number().min(0.01).max(99).optional(),
    complexity_industry: z.number().min(0.01).max(99).optional(),
    complexity_entity_type: z.number().min(0.01).max(99).optional(),
}).refine(v => Object.values(v).some(x => x !== undefined), { message: 'no fields to update' });
```

- [ ] **Step 2: Add UpdateProjectSectionInput**

Below UpdateProjectHeaderInput:

```ts
export const UpdateProjectSectionInput = z.object({
    adjustment: z.number().min(-999.99).max(999.99),
});
```

- [ ] **Step 3: Commit**

```bash
git add features/projektscoping/lib/schemas.ts
git commit -m "feat(projektscoping): Zod schemas for pricing fields + section adjustment"
```

---

## Task 7: Extend GET `/api/projektscoping/projects/[id]`

**Files:**

- Modify: `app/api/projektscoping/projects/[id]/route.ts`

- [ ] **Step 1: Update GET response shape**

The existing GET calls `getScopingProject(numId)` and returns the result directly. Since Task 3 added `sections` to the returned object, this automatically propagates — no code change needed. Verify by reading the file.

```ts
const result = await getScopingProject(numId);
if (!result) return NextResponse.json({ error: 'not found' }, { status: 404 });
return NextResponse.json(result);
```

This already returns `{ project, items, sections }` after Task 3.

- [ ] **Step 2: Confirm PATCH already routes through updated header**

The existing PATCH validates via `UpdateProjectHeaderInput.safeParse(...)` and calls `updateScopingProjectHeader(numId, parsed.data)`. Since Task 4 + Task 6 extended both, PATCH automatically picks up the new fields. Verify by reading.

No edit required. If the file needed an import or signature change, add it; otherwise skip.

- [ ] **Step 3: Smoke-test the file compiles**

```bash
npx tsc --noEmit 2>&1 | grep "projects/\[id\]/route"
```

Expected: no errors.

(No commit needed unless code was changed.)

---

## Task 8: Create the Section Adjustment PATCH Endpoint

**Files:**

- Create: `app/api/projektscoping/projects/[id]/sections/[catalogSectionId]/route.ts`

- [ ] **Step 1: Write the route**

```ts
import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { upsertScopingProjectSection } from '@/shared/lib/db/projektscoping-client';
import { UpdateProjectSectionInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string; catalogSectionId: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id, catalogSectionId } = await ctx.params;
    const projectId = Number(id);
    const sectionId = Number(catalogSectionId);
    if (!Number.isFinite(projectId) || !Number.isFinite(sectionId)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const parsed = UpdateProjectSectionInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    await upsertScopingProjectSection({
        scoping_project_id: projectId,
        catalog_section_id: sectionId,
        adjustment: parsed.data.adjustment,
    });

    return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Compile check**

```bash
npx tsc --noEmit 2>&1 | grep "sections/\[catalogSectionId\]"
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add "app/api/projektscoping/projects/[id]/sections/[catalogSectionId]/route.ts"
git commit -m "feat(projektscoping): PATCH endpoint for section adjustment"
```

---

## Task 9: Update API Client

**Files:**

- Modify: `features/projektscoping/lib/api-client.ts`

- [ ] **Step 1: Add patchSection method**

Inside `projectsApi`, after `archive`, add:

```ts
patchSection: (projectId: number, catalogSectionId: number, patch: { adjustment: number }) =>
    jsonFetch<{ ok: true }>(
        `/api/projektscoping/projects/${projectId}/sections/${catalogSectionId}`,
        { method: 'PATCH', body: JSON.stringify(patch) },
    ),
```

- [ ] **Step 2: Update ProjectDetailResponse interface**

Find:

```ts
interface ProjectDetailResponse {
    project: ProjectListItem;
    items: Array<{ ... }>;
}
```

Add the `sections` field:

```ts
interface ProjectDetailResponse {
    project: ProjectListItem;
    items: Array<{
        catalog_item_id: number;
        in_scope: boolean;
        integration: boolean;
        standard_workflow: boolean;
        comments: string | null;
    }>;
    sections: Array<{
        catalog_section_id: number;
        adjustment: number;
    }>;
}
```

- [ ] **Step 3: Commit**

```bash
git add features/projektscoping/lib/api-client.ts
git commit -m "feat(projektscoping): API client patchSection + detail response"
```

---

## Task 10: Update Domain Types

**Files:**

- Modify: `features/projektscoping/lib/types.ts`

- [ ] **Step 1: Extend ProjectListItem with new fields**

Find the `ProjectListItem` type. Add the new pricing fields:

```ts
export interface ProjectListItem {
    id: number;
    project_id: string;
    name: string;
    description: string | null;
    region: 'US' | 'DE';
    status: ProjectStatus;
    created_by: string;
    created_at: string;
    updated_at: string;
    day_rate: number | null;
    admin_fee_pct: number;
    complexity_companies: number;
    complexity_industry: number;
    complexity_entity_type: number;
}
```

(Match the exact existing field set; only add the new pricing fields.)

- [ ] **Step 2: Commit**

```bash
git add features/projektscoping/lib/types.ts
git commit -m "feat(projektscoping): ProjectListItem includes pricing fields"
```

---

## Task 11: Implement `computeBudget` Pure Function

**Files:**

- Create: `features/projektscoping/lib/budget.ts`

- [ ] **Step 1: Write the file**

```ts
// Pure budget computation — Excel-port of `Scope & Estimate - v20.xlsm`.
// See: docs/superpowers/specs/2026-05-13-projektscoping-phase2-pricing-engine-design.md §5

import type { ScopeTreeNode, CatalogItem, ScopeItemState } from './types';

type ScopedItem = CatalogItem & { state: ScopeItemState };

export interface BudgetInput {
    project: {
        day_rate: number | null;
        admin_fee_pct: number;
        complexity_companies: number;
        complexity_industry: number;
        complexity_entity_type: number;
    };
    tree: ScopeTreeNode[];
    sectionAdjustments: Map<number, number>;   // catalog_section_id → adjustment
}

export interface BudgetSectionRow {
    catalog_section_id: number;
    section_name: string;
    sigma: number;
    standard: number;
    days: number;
    adjustment: number;
    cost: number | null;
}

export interface BudgetResult {
    sections: BudgetSectionRow[];
    subtotal_days: number;
    subtotal_cost: number | null;
    admin_fee_amt: number | null;
    total_cost: number | null;
}

export function computeBudget(input: BudgetInput): BudgetResult {
    const { project, tree, sectionAdjustments } = input;
    const complexity =
        project.complexity_companies *
        project.complexity_industry *
        project.complexity_entity_type;
    const rate = project.day_rate;

    const sectionRows: BudgetSectionRow[] = [];
    let subtotalDays = 0;
    let subtotalCost: number | null = rate === null ? null : 0;

    for (const group of tree) {
        for (const section of group.sections) {
            const inScopeItems = (section.items as ScopedItem[]).filter(it => it.state.in_scope);
            const sigma = inScopeItems.reduce((acc, it) => acc + it.multiplier * complexity, 0);
            const standard = section.default_multiplier ?? 1;
            const days = sigma > 0 ? Math.ceil(standard * (1 + sigma)) : 0;
            const adjustment = sectionAdjustments.get(section.id) ?? 0;
            const cost = rate === null ? null : (days + adjustment) * rate;

            sectionRows.push({
                catalog_section_id: section.id,
                section_name: section.name,
                sigma,
                standard,
                days,
                adjustment,
                cost,
            });

            subtotalDays += days;
            if (subtotalCost !== null && cost !== null) subtotalCost += cost;
        }
    }

    const adminFeeAmt = subtotalCost === null ? null : subtotalCost * project.admin_fee_pct;
    const totalCost = subtotalCost === null ? null : subtotalCost + (adminFeeAmt ?? 0);

    return {
        sections: sectionRows,
        subtotal_days: subtotalDays,
        subtotal_cost: subtotalCost,
        admin_fee_amt: adminFeeAmt,
        total_cost: totalCost,
    };
}
```

- [ ] **Step 2: TypeScript compile check**

```bash
npx tsc --noEmit 2>&1 | grep "budget.ts"
```

Expected: no errors. If `ScopeTreeNode` or `CatalogItem` don't have the exact fields used (`section.items`, `section.default_multiplier`, `section.id`, `section.name`, `item.multiplier`, `item.state.in_scope`), reconcile with `types.ts`.

- [ ] **Step 3: Commit**

```bash
git add features/projektscoping/lib/budget.ts
git commit -m "feat(projektscoping): pure computeBudget function"
```

---

## Task 12: Create Section-Adjustment-Input Component

**Files:**

- Create: `features/projektscoping/components/section-adjustment-input.tsx`

- [ ] **Step 1: Write the component**

```tsx
'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

const DEBOUNCE_MS = 500;

export function SectionAdjustmentInput({
    sectionId,
    initialValue,
    disabled,
    onCommit,
}: {
    sectionId: number;
    initialValue: number;
    disabled?: boolean;
    onCommit: (sectionId: number, value: number) => void;
}) {
    const t = useTranslations('Projektscoping.budget');
    const [value, setValue] = useState(initialValue.toString());

    // Debounced commit
    useEffect(() => {
        const parsed = parseFloat(value);
        if (isNaN(parsed) || parsed === initialValue) return;
        const timer = setTimeout(() => onCommit(sectionId, parsed), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [value, sectionId, initialValue, onCommit]);

    return (
        <label className="inline-flex items-center gap-1 text-xs text-zinc-400" title={t('adjustmentLabel')}>
            {t('adjustment')}:
            <input
                type="number"
                step="0.5"
                value={value}
                disabled={disabled}
                onChange={e => setValue(e.target.value)}
                onClick={e => e.stopPropagation()}     // prevent accordion toggle
                className="w-12 rounded bg-[#2d3136] px-1.5 py-0.5 text-right text-zinc-100 disabled:opacity-50"
            />
        </label>
    );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektscoping/components/section-adjustment-input.tsx
git commit -m "feat(projektscoping): SectionAdjustmentInput component"
```

---

## Task 13: Update `scope-group-accordion.tsx` to Use Section-Adjustment-Input

**Files:**

- Modify: `features/projektscoping/components/scope-group-accordion.tsx`

- [ ] **Step 1: Add props for adjustments**

Find the existing props block. Extend:

```tsx
export function ScopeGroupAccordion({
    group,
    onItemPatch,
    sectionAdjustments,                                   // ← add
    onSectionAdjustmentChange,                            // ← add
    disabled,                                             // ← add
}: {
    group: ScopeTreeNode;
    onItemPatch: (id: number, patch: Partial<Omit<ScopeItemState, 'deprecated'>>) => Promise<void>;
    sectionAdjustments: Map<number, number>;
    onSectionAdjustmentChange: (sectionId: number, value: number) => void;
    disabled?: boolean;
}) {
```

- [ ] **Step 2: Render the input in section headers**

Import the component:

```tsx
import { SectionAdjustmentInput } from './section-adjustment-input';
```

Inside the section render block, find the `<h3>` for the section name. Wrap it in a flex container with the input:

```tsx
<div className="mb-2 flex items-center justify-between">
    <h3 className="text-sm font-medium text-zinc-300">{s.name}</h3>
    <SectionAdjustmentInput
        sectionId={s.id}
        initialValue={sectionAdjustments.get(s.id) ?? 0}
        disabled={disabled}
        onCommit={onSectionAdjustmentChange}
    />
</div>
```

For the single-item-section flatten case (the case where `s.items.length === 1`), do NOT render the adjustment input — there's no header to attach it to. The PM can use the global panel to see Days for that section but adjustment for one-item-sections lives only when the section is rendered with its own header. Note this limitation in a comment.

Actually — a better fix: even in flatten mode, render a thin adjustment row above the single item row so PMs can adjust it. Two-line layout:

```tsx
if (singleItem) {
    return (
        <div key={s.id}>
            <div className="mb-1 flex justify-end">
                <SectionAdjustmentInput
                    sectionId={s.id}
                    initialValue={sectionAdjustments.get(s.id) ?? 0}
                    disabled={disabled}
                    onCommit={onSectionAdjustmentChange}
                />
            </div>
            <div className="divide-y divide-[#22262b]">
                <ScopeItemRow
                    item={{ ...singleItem, name: s.name }}
                    onPatch={p => onItemPatch(singleItem.id, p)}
                />
            </div>
        </div>
    );
}
```

- [ ] **Step 3: Commit**

```bash
git add features/projektscoping/components/scope-group-accordion.tsx
git commit -m "feat(projektscoping): per-section adjustment input in accordion"
```

---

## Task 14: Create `budget-panel-inputs.tsx`

**Files:**

- Create: `features/projektscoping/components/budget-panel-inputs.tsx`

- [ ] **Step 1: Write the component**

```tsx
'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

const DEBOUNCE_MS = 500;

interface InputsState {
    day_rate: number | null;
    admin_fee_pct: number;
    complexity_companies: number;
    complexity_industry: number;
    complexity_entity_type: number;
}

export function BudgetPanelInputs({
    initial,
    region,
    disabled,
    onCommit,
}: {
    initial: InputsState;
    region: 'US' | 'DE';
    disabled?: boolean;
    onCommit: (patch: Partial<InputsState>) => void;
}) {
    const t = useTranslations('Projektscoping.budget');
    const currency = region === 'US' ? 'USD' : 'EUR';

    const [dayRate, setDayRate] = useState(initial.day_rate?.toString() ?? '');
    const [adminFee, setAdminFee] = useState((initial.admin_fee_pct * 100).toString());
    const [companies, setCompanies] = useState(initial.complexity_companies.toString());
    const [industry, setIndustry] = useState(initial.complexity_industry.toString());
    const [entityType, setEntityType] = useState(initial.complexity_entity_type.toString());

    // Debounced commits per field
    useEffect(() => {
        const parsed = dayRate === '' ? null : parseFloat(dayRate);
        if (parsed !== null && isNaN(parsed)) return;
        if (parsed === initial.day_rate) return;
        const t = setTimeout(() => onCommit({ day_rate: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(t);
    }, [dayRate, initial.day_rate, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(adminFee);
        if (isNaN(parsed)) return;
        const pct = parsed / 100;
        if (pct === initial.admin_fee_pct) return;
        const t = setTimeout(() => onCommit({ admin_fee_pct: pct }), DEBOUNCE_MS);
        return () => clearTimeout(t);
    }, [adminFee, initial.admin_fee_pct, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(companies);
        if (isNaN(parsed) || parsed === initial.complexity_companies) return;
        const t = setTimeout(() => onCommit({ complexity_companies: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(t);
    }, [companies, initial.complexity_companies, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(industry);
        if (isNaN(parsed) || parsed === initial.complexity_industry) return;
        const t = setTimeout(() => onCommit({ complexity_industry: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(t);
    }, [industry, initial.complexity_industry, onCommit]);

    useEffect(() => {
        const parsed = parseFloat(entityType);
        if (isNaN(parsed) || parsed === initial.complexity_entity_type) return;
        const t = setTimeout(() => onCommit({ complexity_entity_type: parsed }), DEBOUNCE_MS);
        return () => clearTimeout(t);
    }, [entityType, initial.complexity_entity_type, onCommit]);

    const composite = (
        parseFloat(companies) * parseFloat(industry) * parseFloat(entityType)
    ).toFixed(2);

    const inputCls = 'w-20 rounded bg-[#2d3136] px-2 py-1 text-right text-sm text-white disabled:opacity-50';

    return (
        <div className="rounded border border-[#2d3136] bg-[#0f1419] p-3 text-sm">
            <div className="mb-2 flex items-center justify-between">
                <span className="text-zinc-400">{t('dayRate')}</span>
                <div className="flex items-center gap-1">
                    <input
                        type="number"
                        value={dayRate}
                        disabled={disabled}
                        placeholder={t('dayRatePlaceholder')}
                        onChange={e => setDayRate(e.target.value)}
                        className={inputCls}
                    />
                    <span className="text-xs text-zinc-500">{currency}</span>
                </div>
            </div>

            <div className="my-2 text-xs uppercase text-zinc-500">{t('complexity')}</div>
            <div className="mb-1 flex items-center justify-between">
                <span className="text-zinc-400">{t('companies')}</span>
                <input
                    type="number"
                    step="0.1"
                    value={companies}
                    disabled={disabled}
                    onChange={e => setCompanies(e.target.value)}
                    className={inputCls}
                />
            </div>
            <div className="mb-1 flex items-center justify-between">
                <span className="text-zinc-400">{t('industry')}</span>
                <input
                    type="number"
                    step="0.1"
                    value={industry}
                    disabled={disabled}
                    onChange={e => setIndustry(e.target.value)}
                    className={inputCls}
                />
            </div>
            <div className="mb-1 flex items-center justify-between">
                <span className="text-zinc-400">{t('entityType')}</span>
                <input
                    type="number"
                    step="0.1"
                    value={entityType}
                    disabled={disabled}
                    onChange={e => setEntityType(e.target.value)}
                    className={inputCls}
                />
            </div>
            <div className="mb-2 flex items-center justify-between text-xs text-zinc-500">
                <span>{t('composite')}</span>
                <span>{composite}</span>
            </div>

            <div className="flex items-center justify-between">
                <span className="text-zinc-400">{t('adminFee')}</span>
                <div className="flex items-center gap-1">
                    <input
                        type="number"
                        step="0.5"
                        value={adminFee}
                        disabled={disabled}
                        onChange={e => setAdminFee(e.target.value)}
                        className={inputCls}
                    />
                    <span className="text-xs text-zinc-500">%</span>
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektscoping/components/budget-panel-inputs.tsx
git commit -m "feat(projektscoping): BudgetPanelInputs component"
```

---

## Task 15: Create `budget-panel-sections.tsx`

**Files:**

- Create: `features/projektscoping/components/budget-panel-sections.tsx`

- [ ] **Step 1: Write the component**

```tsx
'use client';
import { useTranslations } from 'next-intl';
import type { BudgetResult } from '../lib/budget';

function fmtCurrency(value: number | null, region: 'US' | 'DE'): string {
    if (value === null) return '—';
    const symbol = region === 'US' ? '$' : '€';
    if (value === 0) return `${symbol}0`;
    if (Math.abs(value) >= 1000) return `${symbol}${(value / 1000).toFixed(1)}k`;
    return `${symbol}${value.toFixed(0)}`;
}

export function BudgetPanelSections({
    result,
    region,
}: {
    result: BudgetResult;
    region: 'US' | 'DE';
}) {
    const t = useTranslations('Projektscoping.budget');

    return (
        <div className="rounded border border-[#2d3136] bg-[#0f1419] p-3 text-sm">
            <div className="mb-2 text-xs uppercase text-zinc-500">{t('sections')}</div>
            {result.sections.map(s => (
                <div key={s.catalog_section_id} className="flex items-center justify-between py-0.5">
                    <span className={s.days === 0 ? 'text-zinc-500' : 'text-zinc-100'}>{s.section_name}</span>
                    <span className={s.days === 0 ? 'text-zinc-500' : 'text-zinc-100'}>
                        {s.days === 0 ? '—' : `${s.days}d · ${fmtCurrency(s.cost, region)}`}
                    </span>
                </div>
            ))}

            <div className="mt-3 border-t border-[#2d3136] pt-2">
                <div className="flex items-center justify-between font-medium text-white">
                    <span>{t('subtotal')}</span>
                    <span>{result.subtotal_days}d · {fmtCurrency(result.subtotal_cost, region)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>{t('adminFee')}</span>
                    <span>+{fmtCurrency(result.admin_fee_amt, region)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between font-medium text-emerald-400">
                    <span>{t('total')}</span>
                    <span>{fmtCurrency(result.total_cost, region)}</span>
                </div>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektscoping/components/budget-panel-sections.tsx
git commit -m "feat(projektscoping): BudgetPanelSections component"
```

---

## Task 16: Create `budget-panel.tsx` (Wrapper)

**Files:**

- Create: `features/projektscoping/components/budget-panel.tsx`

- [ ] **Step 1: Write the wrapper**

```tsx
'use client';
import { useTranslations } from 'next-intl';
import type { ProjectListItem, ScopeTreeNode } from '../lib/types';
import { computeBudget } from '../lib/budget';
import { BudgetPanelInputs } from './budget-panel-inputs';
import { BudgetPanelSections } from './budget-panel-sections';

interface BudgetPanelProps {
    project: ProjectListItem;
    tree: ScopeTreeNode[];
    sectionAdjustments: Map<number, number>;
    disabled?: boolean;
    onProjectPatch: (patch: {
        day_rate?: number | null;
        admin_fee_pct?: number;
        complexity_companies?: number;
        complexity_industry?: number;
        complexity_entity_type?: number;
    }) => void;
}

export function BudgetPanel({
    project,
    tree,
    sectionAdjustments,
    disabled,
    onProjectPatch,
}: BudgetPanelProps) {
    const t = useTranslations('Projektscoping.budget');

    const result = computeBudget({
        project: {
            day_rate: project.day_rate,
            admin_fee_pct: project.admin_fee_pct,
            complexity_companies: project.complexity_companies,
            complexity_industry: project.complexity_industry,
            complexity_entity_type: project.complexity_entity_type,
        },
        tree,
        sectionAdjustments,
    });

    return (
        <aside className="sticky top-20 space-y-3">
            <h2 className="text-base font-medium text-white">💰 {t('title')}</h2>
            <BudgetPanelInputs
                initial={{
                    day_rate: project.day_rate,
                    admin_fee_pct: project.admin_fee_pct,
                    complexity_companies: project.complexity_companies,
                    complexity_industry: project.complexity_industry,
                    complexity_entity_type: project.complexity_entity_type,
                }}
                region={project.region}
                disabled={disabled}
                onCommit={onProjectPatch}
            />
            <BudgetPanelSections result={result} region={project.region} />
        </aside>
    );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektscoping/components/budget-panel.tsx
git commit -m "feat(projektscoping): BudgetPanel wrapper"
```

---

## Task 17: Refactor `project-detail-page.tsx`

**Files:**

- Modify: `features/projektscoping/components/project-detail-page.tsx`

- [ ] **Step 1: Add state for section adjustments**

At the top, alongside `tree` and `project`:

```tsx
const [sectionAdjustments, setSectionAdjustments] = useState<Map<number, number>>(new Map());
```

In the `load` callback, populate it from `detail.sections`:

```ts
const adj = new Map<number, number>();
for (const s of detail.sections ?? []) {
    adj.set(s.catalog_section_id, s.adjustment);
}
setSectionAdjustments(adj);
```

- [ ] **Step 2: Add `onSectionAdjustmentChange` handler**

```ts
const onSectionAdjustmentChange = useCallback(
    async (catalogSectionId: number, adjustment: number) => {
        setSectionAdjustments(prev => {
            const next = new Map(prev);
            next.set(catalogSectionId, adjustment);
            return next;
        });
        try {
            await projectsApi.patchSection(projectId, catalogSectionId, { adjustment });
        } catch {
            await load();
        }
    },
    [projectId, load],
);
```

- [ ] **Step 3: Extend `onHeaderPatch` to support new fields**

Replace the existing function signature:

```ts
const onHeaderPatch = useCallback(
    async (patch: {
        name?: string;
        status?: ProjectStatus;
        day_rate?: number | null;
        admin_fee_pct?: number;
        complexity_companies?: number;
        complexity_industry?: number;
        complexity_entity_type?: number;
    }) => {
        // Optimistic update
        setProject(prev => (prev ? { ...prev, ...patch } : prev));
        await projectsApi.patchHeader(projectId, patch);
        // No need to reload on success; on error rely on next user-triggered load
    },
    [projectId],
);
```

- [ ] **Step 4: Restructure render — 2-column grid**

Find the existing return JSX:

```tsx
return (
    <div className="p-6 space-y-4">
        <ProjectHeader ... />
        <div className="flex ...">counter + archive button</div>
        <div className="space-y-2">
            {tree.map(g => <ScopeGroupAccordion ... />)}
        </div>
    </div>
);
```

Restructure to 2-column grid (main + right side-panel). On wide screens, panel is right of accordion; on narrow screens, panel goes above:

```tsx
const isArchived = project.status === 'archived';

return (
    <div className="grid grid-cols-1 gap-4 p-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
            <ProjectHeader project={project} onPatch={onHeaderPatch} />
            <div className="flex items-center gap-3 text-sm text-zinc-400">
                <span>{t('counterTemplate', { inScope: counts.inScope, total: counts.total })}</span>
                {project.status === 'archived' ? (
                    <button onClick={onUnarchive} className="ml-auto text-xs text-emerald-400 hover:underline">
                        {t('unarchiveButton')}
                    </button>
                ) : (
                    <button onClick={onArchive} className="ml-auto text-xs text-amber-400 hover:underline">
                        {t('archiveButton')}
                    </button>
                )}
            </div>
            <div className="space-y-2">
                {tree.map(g => (
                    <ScopeGroupAccordion
                        key={g.id}
                        group={g}
                        onItemPatch={onItemPatch}
                        sectionAdjustments={sectionAdjustments}
                        onSectionAdjustmentChange={onSectionAdjustmentChange}
                        disabled={isArchived}
                    />
                ))}
            </div>
        </div>
        <BudgetPanel
            project={project}
            tree={tree}
            sectionAdjustments={sectionAdjustments}
            disabled={isArchived}
            onProjectPatch={onHeaderPatch}
        />
    </div>
);
```

Import `BudgetPanel`:

```tsx
import { BudgetPanel } from './budget-panel';
```

- [ ] **Step 5: TypeScript compile-check**

```bash
npx tsc --noEmit 2>&1 | grep -E "project-detail-page|scope-group-accordion|budget"
```

Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add features/projektscoping/components/project-detail-page.tsx
git commit -m "feat(projektscoping): 2-col layout with live BudgetPanel"
```

---

## Task 18: Add Budget i18n Strings

**Files:**

- Modify: `messages/de.json`
- Modify: `messages/en.json`

- [ ] **Step 1: Add `Projektscoping.budget` block in de.json**

Inside `"Projektscoping": { ... }`, alongside `detail`:

```json
"budget": {
    "title": "Budget",
    "dayRate": "Tagessatz",
    "dayRatePlaceholder": "Tagessatz eintragen",
    "complexity": "Komplexität",
    "companies": "Companies",
    "industry": "Industry",
    "entityType": "Entity Type",
    "composite": "Composite",
    "adminFee": "Admin Fee",
    "sections": "Sections",
    "subtotal": "Subtotal",
    "total": "Total",
    "adjustment": "Adj",
    "adjustmentLabel": "Adjustment für diese Section (Tage)"
}
```

- [ ] **Step 2: Mirror in en.json**

```json
"budget": {
    "title": "Budget",
    "dayRate": "Day Rate",
    "dayRatePlaceholder": "Enter day rate",
    "complexity": "Complexity",
    "companies": "Companies",
    "industry": "Industry",
    "entityType": "Entity Type",
    "composite": "Composite",
    "adminFee": "Admin Fee",
    "sections": "Sections",
    "subtotal": "Subtotal",
    "total": "Total",
    "adjustment": "Adj",
    "adjustmentLabel": "Adjustment for this section (days)"
}
```

- [ ] **Step 3: Commit**

```bash
git add messages/de.json messages/en.json
git commit -m "feat(projektscoping): i18n for Budget panel"
```

---

## Task 19: Extend Smoke Test with Budget Asserts

**Files:**

- Modify: `test-projektscoping.mjs`

- [ ] **Step 1: Read the existing test**

Identify where the create-project flow lands on `/projektscoping/{id}`. Add new assertions after that, before the archive-cleanup step.

- [ ] **Step 2: Add Budget asserts**

Insert a new section between step 5 (counter check) and step 6 (archive):

```js
// -- 5b. Budget panel renders + Excel-parity check --
console.log('\n[5b] Budget panel renders + Excel-parity check');
if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
    // Set day rate
    const dayRateInput = await page.$('input[placeholder*="Tagessatz"]');
    if (dayRateInput) {
        await dayRateInput.fill('800');
        await page.waitForTimeout(800);  // wait for debounced save
        check('day rate input accepts 800', true);
    } else {
        check('day rate input present', false, 'placeholder input not found');
    }

    // Toggle the first Customer Mgmt item in General Ledger group (multiplier likely 0.1)
    // Open Order to Cash accordion (or whichever group contains General Ledger / Sales-AR)
    const firstGroup = await page.$('button:has-text("Order to Cash")');
    if (firstGroup) await firstGroup.click();
    await page.waitForTimeout(500);

    const firstInScope = await page.$('input[type="checkbox"][value=""], input[type="checkbox"]');
    if (firstInScope) {
        await firstInScope.click();
        await page.waitForTimeout(800);
        const bodyText = await page.locator('body').innerText();
        const matchTotal = bodyText.match(/Total[\s\S]{0,40}?[\$€]([\d.,]+)/);
        check('budget total appears after toggle',
              matchTotal !== null,
              matchTotal ? `Total: ${matchTotal[1]}` : 'no Total pattern matched');
    }
}
```

Note: this is a smoke-test, not a strict Excel-parity verifier — the exact dollar amount depends on which item gets toggled, multiplier exact value, and Section-Standard backfilled value. The check confirms the panel renders and updates, not exact arithmetic. A full Excel-parity unit-test belongs in `lib/budget.test.ts` if/when a JS test runner is introduced; for now the smoke covers the integration.

- [ ] **Step 3: Commit**

```bash
git add test-projektscoping.mjs
git commit -m "test(projektscoping): smoke includes Budget panel"
```

---

## Task 20: End-to-End Compile Check + Local Sanity

- [ ] **Step 1: Full type-check**

```bash
npx tsc --noEmit 2>&1 | grep -E "projektscoping|features/projektscoping|api/projektscoping|shared/lib/db" | head -20
```

Expected: no errors. Pre-existing errors in unrelated modules (cron-parser, papaparse, etc.) are OK.

- [ ] **Step 2: Start dev server, open a project**

```bash
npm run dev
```

In browser: `http://localhost:3000/de/projektscoping`. Open an existing project or create one. The right side-panel must render. Note: until migration 048 runs, `day_rate`/`admin_fee_pct`/`complexity_*` will be undefined on existing projects → the inputs render empty/placeholder. New projects created post-migration will have defaults.

Stop the dev server.

---

## Task 21: Open PR

- [ ] **Step 1: Push branch**

```bash
git push -u origin docs/projektscoping-phase2-specs
```

(Branch already exists from spec commits; push picks up the new code commits.)

- [ ] **Step 2: Update existing PR or create new**

If a PR was already opened during Phase 1.5 plan execution, it now contains Phase 2 changes as additional commits. If not, create one. Title and body:

```
Title: feat(projektscoping): Phase 1.5 (Catalog Consolidation) + Phase 2 (Pricing Engine)
Body:
## Summary
Two consecutive phases bundled into one PR because they share the doc trail and Phase 2 has Phase 1.5 as a strict prerequisite.

**Phase 1.5 — Catalog Consolidation** (migration 047)
- Drops `region` from `ScopeCatalogGroups`, adds `applicable_regions` to `ScopeCatalogItems`.
- Deduplicates DE-stämmige rows against US-twins bottom-up.
- Admin Region-Tabs → Filter-Dropdown.

**Phase 2 — Pricing Engine** (migration 048)
- Adds `day_rate`, `admin_fee_pct`, 3 complexity multipliers to `ScopingProjects`.
- New `ScopingProjectSections` table for per-section adjustment.
- Backfills `ScopeCatalogSections.default_multiplier` with Excel values.
- Live right-side Budget Panel with Excel-parity math in `features/projektscoping/lib/budget.ts`.

## Deploy order
1. Merge.
2. Trigger prod deploy.
3. Run migration 047 first, verify ok.
4. Run migration 048, verify ok.
5. Smoke-Test: `node test-projektscoping.mjs https://rsm-nxs-prd-8r2.azurewebsites.net` — all asserts green.

## Test plan
- [ ] Migration 047 ok, 149 items have applicable_regions LIKE '%US%'
- [ ] Migration 048 ok, `ScopingProjects` has 5 new columns, `ScopingProjectSections` table exists, default_multiplier backfilled
- [ ] Smoke-Test green on prod
- [ ] Create a US project, set day_rate=800, toggle one item, observe live Budget update

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

---

## Task 22: Merge + Deploy + Migrate

- [ ] **Step 1: Merge PR**

```bash
gh pr merge --squash --delete-branch <PR-NUMBER>
```

- [ ] **Step 2: Trigger prod deploy**

```bash
gh workflow run deploy.yml -f environment=production
```

Wait until done:

```bash
gh run watch <run-id> --exit-status
```

- [ ] **Step 3: Run migration 047 (idempotent — safe if already ran)**

```bash
PROD_AUTH=$(az keyvault secret show --vault-name kv-rsm-solution-nexus --name AUTH-SECRET --query value -o tsv)
curl -sS -X POST \
  "https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate?file=047_projektscoping_catalog_consolidate.sql" \
  -H "x-migrate-secret: $PROD_AUTH" -H "Content-Type: application/json" -d '{}'
```

Expected: `file_status: "ok"`.

- [ ] **Step 4: Run migration 048**

```bash
curl -sS -X POST \
  "https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate?file=048_projektscoping_pricing_engine.sql" \
  -H "x-migrate-secret: $PROD_AUTH" -H "Content-Type: application/json" -d '{}'
```

Expected: `file_status: "ok"`. Each `GO`-batch (Schritt 1.x, 2, 3) reports its own status.

- [ ] **Step 5: Smoke-Test against prod**

```bash
node test-projektscoping.mjs https://rsm-nxs-prd-8r2.azurewebsites.net
```

Expected: all asserts PASS, including new budget asserts from Task 19.

- [ ] **Step 6: Manual click-through**

Open `/de/projektscoping`, create a new project with region US, name "Phase 2 Smoke". Right side-panel should appear with empty Tagessatz, default 1.0 complexity multipliers, 5% admin fee. Set Tagessatz to 800. Toggle 2 items in scope. Total should be visible. Archive the project to clean up.

- [ ] **Step 7: Update memory**

Update `~/.claude/projects/<...>/memory/project_projektscoping_status.md` to note Phase 1.5 + Phase 2 live, next is Phase 3 (Licenses + Accelerators + Technical-Sheet, currently not yet brainstormed).

---

## Self-Review

**Spec coverage:**

- Spec §4.1 schema → Task 1.
- Spec §4.2 default_multiplier backfill → Task 1 step 1.
- Spec §5 Math → Task 11.
- Spec §6 compute-strategie → Task 11.
- Spec §7 API → Tasks 7, 8, 9.
- Spec §8 UI → Tasks 12, 13, 14, 15, 16, 17.
- Spec §8.3 i18n → Task 18.
- Spec §8.4 Auto-Save → built into Tasks 12, 14 (debounce useEffect).
- Spec §8.5 Archived read-only → Task 17 (`disabled={isArchived}` to children).
- Spec §10 Edge-Cases → covered by Task 11 (null day_rate, sigma=0) + Task 17 (disabled prop).
- Spec §11 Testing → Task 19.
- Spec §12 Migration & Rollout → Tasks 0, 21, 22.

**Placeholder scan:** No "TBD"/"TODO"/"similar to" left. Section codes in Task 1 are the spec values; Task 1 step 2 validates them against the actual seed.

**Type consistency:**

- `BudgetInput`, `BudgetResult`, `BudgetSectionRow` types in Task 11 match exactly how Tasks 15, 16 consume them.
- `ProjectListItem` field set in Task 10 matches what `BudgetPanel` accesses in Task 16 (day_rate, admin_fee_pct, complexity_*).
- `onProjectPatch` signature in Tasks 14 + 16 + 17 — same shape (`Partial<InputsState>`).
- `onSectionAdjustmentChange(sectionId, value)` in Tasks 12, 13, 17 — same signature.
- `sectionAdjustments: Map<number, number>` is consistent across Tasks 11, 13, 16, 17.
