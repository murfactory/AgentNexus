# Projektscoping Phase 3C — Technical (Modifications) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Pro Projekt eine Liste von Technical-Modifications (Custom-Dev-Zeilen) mit `name`/`type`/`days`/`description`. Days addieren sich zum Implementation-Budget; Admin-Fee wirkt × 1.05. Eigenes Tab `/projektscoping/[id]/technical`.

**Architecture:** Migration 050 (additive 1-Tabelle). Pure-Function `computeModificationsTotals()` analog zu `licensing.ts`. Neue Sub-Route + ProjectTabs-Nav-Component. Right-Panel auf Technical-Tab zeigt eigenen Modifications-Block + Combined Year-1-Total.

**Tech Stack:** Azure SQL, Next.js 15 App Router, next-intl, Zod, Tailwind, Playwright, vitest.

**Spec:** [docs/superpowers/specs/2026-05-18-projektscoping-phase3c-technical-design.md](docs/superpowers/specs/2026-05-18-projektscoping-phase3c-technical-design.md)

**Prerequisite:** Phase 3A live auf prod ✅

---

## File Structure

**Create:**
- `shared/lib/db/migrations/050_projektscoping_modifications.sql`
- `features/projektscoping/lib/modifications.ts` + `__tests__/modifications.test.ts`
- `features/projektscoping/lib/format.ts` — shared fmtCurrency with K/M suffix
- `app/api/projektscoping/projects/[id]/modifications/route.ts` (GET, POST)
- `app/api/projektscoping/projects/[id]/modifications/[modId]/route.ts` (PATCH, DELETE)
- `app/[locale]/projektscoping/[id]/technical/page.tsx`
- `features/projektscoping/components/project-tabs.tsx` — small Link-based tab nav
- `features/projektscoping/components/project-technical-page.tsx` — main component for Technical-tab
- `features/projektscoping/components/modifications-table.tsx`
- `features/projektscoping/components/modification-row.tsx`
- `features/projektscoping/components/budget-panel-technical.tsx`

**Modify:**
- `shared/lib/db/projektscoping-client.ts` — type `ScopingProjectModificationRow`, helpers `listScopingProjectModifications`/`insert`/`update`/`delete`, `getScopingProject` returns `modifications`
- `features/projektscoping/lib/types.ts` — `Modification`, `ModificationType`
- `features/projektscoping/lib/schemas.ts` — `CreateModificationInput`, `UpdateModificationInput`
- `features/projektscoping/lib/api-client.ts` — `modificationsApi`
- `features/projektscoping/lib/budget.ts` — accept optional `modificationDays` and add into `subtotal_days` + `subtotal_cost`
- `features/projektscoping/components/project-detail-page.tsx` — render `<ProjectTabs activeTab="scope" />` above header
- `features/projektscoping/components/budget-panel-sections.tsx` + `budget-panel-licensing.tsx` — switch to shared `fmtCurrency` from `lib/format.ts`
- `messages/de.json` + `messages/en.json` — `Projektscoping.technical` namespace
- `test-projektscoping.mjs` — add section [8] Technical-Tab

---

## Task 1: Migration 050

**Files:** `shared/lib/db/migrations/050_projektscoping_modifications.sql`

```sql
IF OBJECT_ID('dbo.ScopingProjectModifications', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.ScopingProjectModifications (
        id                  INT IDENTITY(1,1) PRIMARY KEY,
        scoping_project_id  INT NOT NULL,
        name                NVARCHAR(200) NOT NULL,
        type                NVARCHAR(32) NOT NULL,
        days                DECIMAL(8,2) NOT NULL DEFAULT 0,
        description         NVARCHAR(1000) NULL,
        sort_order          INT NOT NULL DEFAULT 0,
        created_at          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ScopingProjectModifications_project FOREIGN KEY (scoping_project_id)
            REFERENCES dbo.ScopingProjects(id) ON DELETE CASCADE,
        CONSTRAINT CHK_Modification_Type CHECK (type IN ('modification','integration','customization','configuration')),
        CONSTRAINT CHK_Modification_Days CHECK (days >= 0)
    );
    CREATE INDEX IX_ScopingProjectModifications_project ON dbo.ScopingProjectModifications (scoping_project_id, sort_order);
END;
GO
```

---

## Task 2: Pure function + tests + shared formatter

**Files:**
- `features/projektscoping/lib/modifications.ts`
- `features/projektscoping/lib/__tests__/modifications.test.ts`
- `features/projektscoping/lib/format.ts`

**format.ts:**

```typescript
export function fmtCurrency(value: number | null, region: 'US' | 'DE'): string {
    if (value === null) return '—';
    const symbol = region === 'US' ? '$' : '€';
    const abs = Math.abs(value);
    if (value === 0) return `${symbol}0`;
    if (abs >= 1_000_000) return `${symbol}${(value / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000)     return `${symbol}${(value / 1_000).toFixed(1)}k`;
    return `${symbol}${value.toFixed(0)}`;
}
```

**modifications.ts:** see spec §2 — `computeModificationsTotals(mods, dayRate)`.

**Tests:** 6 cases — empty, single-mod, mixed-types, day_rate=null, large days (>1000 → check fmtCurrency in caller, function returns raw number), edge case days=0 included.

---

## Task 3: Extend `computeBudget()` with `modificationDays`

**Files:** `features/projektscoping/lib/budget.ts`

Add optional input `modificationDays?: number` (default 0). After computing `subtotal_days` from sections, **add `modificationDays`** to it. Recompute `subtotal_cost` and the rest accordingly. Existing tests must continue to pass.

---

## Task 4: DB helpers

**Files:** `shared/lib/db/projektscoping-client.ts`, `features/projektscoping/lib/types.ts`

Add `ScopingProjectModificationRow` (id, scoping_project_id, name, type, days, description, sort_order, updated_at). Add helpers: `listScopingProjectModifications(projectId)`, `insertScopingProjectModification`, `updateScopingProjectModification(projectId, modId, patch)`, `deleteScopingProjectModification(projectId, modId)`. Extend `getScopingProject` to fetch + return `modifications`.

---

## Task 5: API routes

**Files:**
- `app/api/projektscoping/projects/[id]/modifications/route.ts` (GET, POST)
- `app/api/projektscoping/projects/[id]/modifications/[modId]/route.ts` (PATCH, DELETE)
- `features/projektscoping/lib/schemas.ts` — `CreateModificationInput`, `UpdateModificationInput`

Follow Phase 3A licenses-route patterns exactly — `requireTileAccess('projektscoping')` + Zod.

---

## Task 6: API client

**Files:** `features/projektscoping/lib/api-client.ts`

`modificationsApi.{list,create,patch,delete}` analog `licensesApi`.

---

## Task 7: ProjectTabs nav

**Files:** `features/projektscoping/components/project-tabs.tsx`

```typescript
'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

export function ProjectTabs({ projectId }: { projectId: number }) {
    const path = usePathname();
    const t = useTranslations('Projektscoping.tabs');
    const isScope = !path.endsWith('/technical');
    const cls = (active: boolean) =>
        `border-b-2 px-3 py-2 text-sm ${active ? 'border-emerald-400 text-white' : 'border-transparent text-zinc-400 hover:text-zinc-100'}`;
    return (
        <nav className="border-b border-[#2d3136] flex gap-2" role="tablist">
            <Link href={`/projektscoping/${projectId}`} className={cls(isScope)} role="tab" aria-selected={isScope}>{t('scope')}</Link>
            <Link href={`/projektscoping/${projectId}/technical`} className={cls(!isScope)} role="tab" aria-selected={!isScope}>{t('technical')}</Link>
        </nav>
    );
}
```

Then render `<ProjectTabs projectId={n} />` in both project pages right under `<ProjectHeader>`.

---

## Task 8: Technical page

**Files:**
- `app/[locale]/projektscoping/[id]/technical/page.tsx` (Server Component — just delegates)
- `features/projektscoping/components/project-technical-page.tsx` (Client Component — main logic)
- `features/projektscoping/components/modifications-table.tsx`
- `features/projektscoping/components/modification-row.tsx`
- `features/projektscoping/components/budget-panel-technical.tsx`

`ProjectTechnicalPage`:
- Same 2-col grid layout as scope page
- Left: header + tabs + modifications-table
- Right: BudgetPanel variant showing project-inputs + technical-block + combined year-1 card

`ModificationsTable`: header + rows + `+ Zeile`-button.
`ModificationRow`: 4 debounced inputs (name, type, days, description) + delete.

`BudgetPanelTechnical`:
- Reuse `BudgetPanelInputs` for project header inputs
- Show modifications totals + by_type aggregation
- Show subtotal + admin-fee + total (technical-only, since Excel sums into impl budget — show both views)
- Combined Year-1 card: impl total + technical total + year-1 lic

---

## Task 9: i18n

**Files:** `messages/de.json`, `messages/en.json`

```json
"tabs": { "scope": "Scope", "technical": "Technical" },
"technical": {
    "title": "Technical Modifications",
    "empty": "Noch keine Modifikationen — füge welche hinzu",
    "addRow": "+ Zeile",
    "table": {
        "name": "Name",
        "type": "Typ",
        "days": "Tage",
        "description": "Beschreibung",
        "actions": ""
    },
    "type": {
        "modification": "Modification",
        "integration": "Integration",
        "customization": "Customization",
        "configuration": "Configuration"
    },
    "delete": "Zeile löschen",
    "deleteConfirm": "Diese Zeile wirklich löschen?",
    "rightPanel": {
        "title": "Technical",
        "modifications": "Modifications",
        "integrations": "Integrations",
        "customizations": "Customizations",
        "configurations": "Configurations",
        "subtotal": "Subtotal Technical",
        "adminFee": "Admin-Fee 5%",
        "total": "Total Technical",
        "year1All": "Year-1 Gesamt (Impl + Technical + Lic)"
    }
}
```

---

## Task 10: Smoke-Test

**Files:** `test-projektscoping.mjs`

Add `[8]` between `[7]` Licenses and `[6]` Archive:

```javascript
// -- 8. Technical tab — add modification + verify subtotal --
console.log('\n[8] Technical tab — add modification');
if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
    await page.goto(detailUrl + '/technical', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);
    const addBtn = await page.$('button:has-text("+ Zeile")');
    if (addBtn) {
        await addBtn.click();
        await page.waitForTimeout(1500);
        // Fill the new row's days input
        const daysInput = await page.$('input[data-mod-days]');
        if (daysInput) {
            await daysInput.fill('3');
            await page.waitForTimeout(1500); // debounce
            const bodyText = await page.locator('body').innerText();
            const totalMatch = bodyText.match(/Total\s*Technical[\s\S]{0,40}?[$€]([\d.,]+)(k?)/i);
            check('Technical subtotal appears > 0', totalMatch !== null,
                totalMatch ? totalMatch[0] : 'no match');
        }
    }
}
```

Required: `ModificationRow` must render `data-mod-days` attr on the days input.

---

## Task 11: Deploy + verify

1. Push branch → `gh pr create`
2. Merge squash → trigger prod deploy
3. After deploy: run migration 050 via `/api/migrate?file=050_projektscoping_modifications.sql`
4. Smoke against prod → expect 11+ PASS
5. Update memory `project_projektscoping_status.md`
