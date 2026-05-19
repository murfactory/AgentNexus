# Projektscoping Phase 3D — Migration-Plan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Read-only Migration-Plan-Tabelle auf eigenem Tab. Daten-Elemente aus statischer TS-Konstante. Trigger pro Element gegen scope-tree evaluiert.

**Architecture:** Reine UI-Phase. Keine DB-Migration, kein neuer API-Endpoint. Eine Pure-Function (`computeMigrationPlan`) + eine neue Sub-Route + Tab-Nav-Extension. ScopeItemRow → Section-Mapping über `code` field.

**Spec:** [docs/superpowers/specs/2026-05-19-projektscoping-phase3d-migration-design.md](docs/superpowers/specs/2026-05-19-projektscoping-phase3d-migration-design.md)

**Prerequisite:** Phase 3A + 3B + 3C live ✅

---

## File Structure

**Create:**
- `features/projektscoping/lib/migration-plan.ts` — MIGRATION_CATALOG const + computeMigrationPlan pure function
- `features/projektscoping/lib/__tests__/migration-plan.test.ts` — 4 vitest cases
- `app/[locale]/projektscoping/[id]/migration/page.tsx` — server component shell
- `features/projektscoping/components/project-migration-page.tsx` — main client component
- `features/projektscoping/components/migration-table.tsx` — table per-category

**Modify:**
- `features/projektscoping/components/project-tabs.tsx` — third tab "Migration"
- `messages/de.json` + `messages/en.json` — `Projektscoping.migration` namespace + `tabs.migration`
- `test-projektscoping.mjs` — Section [10]

---

## Task 1 — Migration-Plan Pure Function + Tests

**Files:**
- `features/projektscoping/lib/migration-plan.ts` — VERBATIM aus Spec §1 + §2.
- `features/projektscoping/lib/__tests__/migration-plan.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { computeMigrationPlan, MIGRATION_CATALOG } from '../migration-plan';
import type { ScopeTreeNode } from '../types';

function emptyTree(): ScopeTreeNode[] {
    return [];
}

function treeWithSalesArInScope(): ScopeTreeNode[] {
    return [{
        id: 1, code: 'order-to-cash', name: 'O2C', sort_order: 0,
        sections: [{
            id: 1, code: 'sales-ar', name: 'Sales / AR', group_id: 1, sort_order: 0,
            default_multiplier: 1, is_active: true,
            items: [{
                id: 1, section_id: 1, code: 'CUSTOMER_MGMT', name: 'Customer Management',
                multiplier: 0.2, default_in_scope: false, is_active: true, sort_order: 0,
                applicable_regions: 'US' as const, monthly_price: null, is_accelerator: false,
                description: null, created_at: '', updated_at: '',
                state: { in_scope: true, integration: false, standard_workflow: false, comments: null, deprecated: false },
            } as any],
        } as any],
    }] as any;
}

describe('computeMigrationPlan', () => {
    it('empty tree: only always_in entries are in_scope', () => {
        const plan = computeMigrationPlan(emptyTree());
        // 'RVM Package' (always_in) is the only true
        const allEntries = [...plan.setup, ...plan.master, ...plan.transactional, ...plan.historical];
        const inScope = allEntries.filter(e => e.in_scope);
        expect(inScope).toHaveLength(1);
        expect(inScope[0].name).toBe('RVM Package');
    });

    it('always_out entries always false', () => {
        const plan = computeMigrationPlan(treeWithSalesArInScope());
        const alwaysOut = plan.historical.filter(e => e.trigger.kind === 'always_out');
        expect(alwaysOut.every(e => !e.in_scope)).toBe(true);
    });

    it('sales-ar in scope → Customers, Sales Prices, Open SO, Open AR Invoices in_scope', () => {
        const plan = computeMigrationPlan(treeWithSalesArInScope());
        const names = [...plan.master, ...plan.transactional].filter(e => e.in_scope).map(e => e.name);
        expect(names).toContain('Customers, Customer Addresses');
        expect(names).toContain('Sales Prices');
        expect(names).toContain('Open Sales Orders');
        expect(names).toContain('Open AR Invoices');
    });

    it('catalog has all 4 categories', () => {
        const cats = new Set(MIGRATION_CATALOG.map(e => e.category));
        expect(cats.size).toBe(4);
    });
});
```

Run `npx vitest run features/projektscoping/lib/__tests__/migration-plan.test.ts` — expect 4/4 PASS.

---

## Task 2 — Tab Navigation extension

Modify `features/projektscoping/components/project-tabs.tsx` to add third tab. Read the file first; current structure is two Links with active-state. Add a third Link to `${base}/migration` with the same pattern.

`isMigration = path.endsWith('/migration')`. Active state mutually exclusive.

---

## Task 3 — Migration Table Component

`features/projektscoping/components/migration-table.tsx`:

Props: `{ category: MigrationCategory; entries: ResolvedMigrationEntry[]; }`

Renders a labeled section:
- Header: `{categoryLabel} — {inScopeCount} von {totalCount} in Scope`
- Table with 4 columns: Name | Status | Approach | Migration-Process
- in_scope=true → emerald-400 text + ✓ icon
- in_scope=false → zinc-500 text + — placeholder

i18n labels via `useTranslations('Projektscoping.migration')`.

---

## Task 4 — Migration Page Component

`features/projektscoping/components/project-migration-page.tsx`:

```typescript
'use client';
// Imports + state pattern mirroring ProjectTechnicalPage (full load).
// useMemo: const plan = computeMigrationPlan(tree);
// Render: ProjectHeader + ProjectTabs + h2 "Migration Plan" + 4× <MigrationTable> per category.
```

Layout: single column (no Right-Panel needed — migration is data-only, no budget).

---

## Task 5 — Server route

`app/[locale]/projektscoping/[id]/migration/page.tsx`:

```typescript
import { ProjectMigrationPage } from '@/features/projektscoping/components/project-migration-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectMigrationPage projectId={Number(id)} />;
}
```

---

## Task 6 — i18n

Add to both `messages/de.json` + `messages/en.json` under `Projektscoping`:

```json
"tabs": { ..., "migration": "Migration" },   // ← add to existing tabs object
"migration": {
    "title": "Migration Plan",
    "categories": {
        "setup": "Set-Up Data",
        "master": "Master Data",
        "transactional": "Transactional Data",
        "historical": "Historical Data"
    },
    "table": {
        "name": "Daten-Element",
        "status": "Status",
        "approach": "Ansatz",
        "process": "Prozess"
    },
    "inScope": "In Scope",
    "outOfScope": "—",
    "summary": "{inScope} von {total} in Scope"
}
```

EN mirror.

---

## Task 7 — Smoke Section [10]

`test-projektscoping.mjs`. Insert AFTER section [9] Accelerators, BEFORE [6] Cleanup:

```javascript
    // -- 10. Migration tab — read-only plan derived from scope --
    console.log('\n[10] Migration tab');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/migration', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2500);
        const bodyText = await page.locator('body').innerText();
        check('Migration title visible', /Migration\s*Plan/i.test(bodyText), 'header check');
        // RVM Package = always_in → should appear as in-scope
        check('RVM Package shows In Scope', /RVM\s*Package[\s\S]{0,80}?(✓|In Scope|Import)/i.test(bodyText),
            'always_in entry visible');
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('migration-tab prerequisites', false, 'no detail page');
    }

```

---

## Task 8 — Deploy + verify

1. Push, PR, merge squash
2. `gh workflow run deploy.yml -f environment=production`
3. **Kein** Migration-Run (Phase 3D hat keine DB-Migration)
4. Smoke gegen prod → expect 15/15 PASS
5. Update memory `project_projektscoping_status.md`
