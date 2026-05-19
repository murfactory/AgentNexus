# Projektscoping Phase 4A + 4B — Summary + 5-Year-TCO Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** 4. Tab `/projektscoping/[id]/summary` mit Executive-Summary-Tabelle + 5-Year-TCO-Tabelle. Pure-Aggregation, kein DB-State.

**Architecture:** Pure-Function `computeSummary()` sammelt alle Phase-2/3-Totale + leitet 3 Buckets (Functional / Technical / PM) + Year-1 + 5-Year-TCO ab. Eine neue Sub-Route, Tab-Nav-Extension, 2 UI-Komponenten.

**Spec:** [docs/superpowers/specs/2026-05-19-projektscoping-phase4ab-summary-tco-design.md](docs/superpowers/specs/2026-05-19-projektscoping-phase4ab-summary-tco-design.md)

**Prerequisite:** Phase 3 komplett live ✅

---

## File Structure

**Create:**
- `features/projektscoping/lib/summary.ts` — pure function `computeSummary` + types
- `features/projektscoping/lib/__tests__/summary.test.ts` — 4 vitest cases
- `features/projektscoping/components/summary-table-onetime.tsx` — Section 1 (One-Time Services)
- `features/projektscoping/components/summary-table-tco.tsx` — Section 2 (5-Year TCO)
- `features/projektscoping/components/project-summary-page.tsx` — main client page
- `app/[locale]/projektscoping/[id]/summary/page.tsx` — server route

**Modify:**
- `features/projektscoping/components/project-tabs.tsx` — 4. Tab "Summary"
- `messages/de.json` + `messages/en.json` — `Projektscoping.summary` namespace + `tabs.summary`
- `test-projektscoping.mjs` — Section [11]

---

## Task 1 — Pure function + tests

**Files:**
- `features/projektscoping/lib/summary.ts` VERBATIM from Spec §1
- `features/projektscoping/lib/__tests__/summary.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { computeSummary } from '../summary';
import type { BudgetResult } from '../budget';
import type { LicensingTotals } from '../licensing';
import type { AcceleratorsTotals } from '../accelerators';
import type { ModificationsTotals } from '../modifications';

const emptyBudget = (subtotal_cost: number | null = null, subtotal_days = 0): BudgetResult => ({
    sections: [],
    subtotal_days,
    subtotal_cost,
    admin_fee_amt: null,
    total_cost: null,
});

const emptyLic: LicensingTotals = {
    lines: [],
    total_monthly: 0,
    total_annual: 0,
    total_one_time: 0,
    year_1_total: 0,
    currency: 'USD',
};

const emptyAcc: AcceleratorsTotals = {
    lines: [],
    total_monthly: 0,
    total_annual: 0,
    discount_pct: 0,
    currency: 'USD',
};

const emptyMods: ModificationsTotals = {
    total_days: 0,
    by_type: { modification: 0, integration: 0, customization: 0, configuration: 0 },
    total_cost: null,
};

describe('computeSummary', () => {
    it('day_rate=null → all costs null', () => {
        const r = computeSummary({
            budget: emptyBudget(null),
            licensing: emptyLic,
            accelerators: emptyAcc,
            modifications: emptyMods,
            adminFeePct: 0.05,
            region: 'US',
        });
        expect(r.one_time_services_total).toBeNull();
        expect(r.year_1_total).toBeNull();
        expect(r.currency).toBe('USD');
    });

    it('functional only — PM is 15% of functional, admin fee on (F+T+PM)', () => {
        // Budget: 18 days × $800 = $14,400 functional
        const budget = emptyBudget(14400, 18);
        const r = computeSummary({
            budget,
            licensing: emptyLic,
            accelerators: emptyAcc,
            modifications: emptyMods,
            adminFeePct: 0.05,
            region: 'US',
        });
        const functional = r.buckets.find(b => b.label === 'implementation_functional')!;
        const pm = r.buckets.find(b => b.label === 'project_management')!;
        expect(functional.cost).toBe(14400);
        expect(pm.cost).toBeCloseTo(14400 * 0.15);
        // subtotal = F + T + PM = 14400 + 0 + 2160 = 16560
        // admin_fee = 16560 * 0.05 = 828
        // one_time_total = 17388
        expect(r.one_time_services_subtotal).toBeCloseTo(16560);
        expect(r.one_time_services_total).toBeCloseTo(17388);
    });

    it('with mods + lic + acc → year_1 + 5-year compose correctly', () => {
        const budget = emptyBudget(20000, 25);
        const mods: ModificationsTotals = {
            total_days: 5,
            by_type: { modification: 0, integration: 5, customization: 0, configuration: 0 },
            total_cost: 4000,
        };
        const lic: LicensingTotals = {
            lines: [{ id: 1, name: 'Essential', effective_price: 70, qty: 10, billing_cycle: 'monthly', is_custom: false, is_override: false, line_total: 700 }],
            total_monthly: 700,
            total_annual: 8400,
            total_one_time: 2000,
            year_1_total: 10400,
            currency: 'USD',
        };
        const acc: AcceleratorsTotals = {
            lines: [],
            total_monthly: 0,
            total_annual: 1200,
            discount_pct: 0,
            currency: 'USD',
        };
        const r = computeSummary({
            budget,
            licensing: lic,
            accelerators: acc,
            modifications: mods,
            adminFeePct: 0.05,
            region: 'US',
        });
        // functional = 20000 - 4000 = 16000
        // technical = 4000
        // pm = (16000+4000) * 0.15 = 3000
        // subtotal = 23000
        // admin_fee = 1150
        // one_time_total = 24150
        expect(r.one_time_services_total).toBeCloseTo(24150);
        // year_1 = 24150 + 10400 + 1200 = 35750
        expect(r.year_1_total).toBeCloseTo(35750);
        // recurring annual = 8400 + 1200 = 9600
        expect(r.recurring_annual).toBe(9600);
        // 5-year:
        //   y1: oneTime = 24150 + 2000 = 26150, recurring = 8400 + 1200 = 9600, total = 35750
        //   y2-5: 9600 each → 4 × 9600 = 38400
        //   5-year-total = 35750 + 38400 = 74150
        expect(r.five_year_total).toBeCloseTo(74150);
        expect(r.five_year[0].total).toBeCloseTo(35750);
        expect(r.five_year[1].total).toBe(9600);
        expect(r.five_year[4].cumulative).toBeCloseTo(74150);
    });

    it('DE region → currency EUR', () => {
        const r = computeSummary({
            budget: emptyBudget(0, 0),
            licensing: emptyLic,
            accelerators: emptyAcc,
            modifications: emptyMods,
            adminFeePct: 0.05,
            region: 'DE',
        });
        expect(r.currency).toBe('EUR');
    });
});
```

Run `npx vitest run features/projektscoping/lib/__tests__/summary.test.ts` — expect 4/4 PASS.

---

## Task 2 — Tab Nav extension

MODIFY `features/projektscoping/components/project-tabs.tsx`:

Add 4. Link "Summary". Update bool detection:

```typescript
const isSummary = path.endsWith('/summary');
const isMigration = path.endsWith('/migration') && !isSummary;
const isTechnical = path.endsWith('/technical') && !isMigration && !isSummary;
const isScope = !isTechnical && !isMigration && !isSummary;
```

Render `<Link href={`${base}/summary`} ...>{t('summary')}</Link>` after Migration.

---

## Task 3 — UI components

**SummaryTableOnetime** (`features/projektscoping/components/summary-table-onetime.tsx`):

Renders the "One-Time Services Estimate" table.

Props: `{ buckets: SummaryBucket[]; subtotal: number | null; adminFeeAmt: number | null; total: number | null; region: 'US'|'DE'; }`

Renders a 3-column table (Item / Days / Cost). Sections:
- Row for each bucket with label from i18n + days + fmtCurrency(cost, region)
- Separator
- Subtotal row
- Admin Fee row (no days)
- Total row (emerald bold)

If `total === null`, render an empty-state hint "Setze einen Tagessatz auf dem Scope-Tab..."

**SummaryTableTco** (`features/projektscoping/components/summary-table-tco.tsx`):

Renders the "5-Year TCO" table.

Props: `{ rows: FiveYearRow[]; total: number | null; region: 'US'|'DE'; }`

Renders a 5-column table (Year / One-Time / Recurring / Total / Cumulative). Rows for years 1-5. Separator. Total row.

If `total === null`, hidden (parent shows empty state).

**ProjectSummaryPage** (`features/projektscoping/components/project-summary-page.tsx`):

Mirror ProjectMigrationPage's full-load pattern (scope-tree + licenses + modifications). Compute all totals (computeBudget with modifications, computeLicensingTotals, computeAcceleratorsTotals, computeModificationsTotals), then `computeSummary({...})`. Render:

```typescript
<div className="space-y-4 p-6">
  <ProjectHeader ... />
  <ProjectTabs projectId={projectId} />
  <h2>📊 {t('title')}</h2>
  <SummaryTableOnetime ... />
  <SummaryTableTco ... />
</div>
```

---

## Task 4 — Server route

CREATE `app/[locale]/projektscoping/[id]/summary/page.tsx`:

```typescript
import { ProjectSummaryPage } from '@/features/projektscoping/components/project-summary-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectSummaryPage projectId={Number(id)} />;
}
```

---

## Task 5 — i18n

Add to `messages/de.json` + `messages/en.json` under `Projektscoping`:

```json
"tabs": { ..., "summary": "Summary" },
"summary": {
    "title": "Executive Summary",
    "emptyHint": "Setze einen Tagessatz auf dem Scope-Tab, um die Summary zu sehen.",
    "onetime": {
        "title": "One-Time Services Estimate",
        "item": "Item",
        "days": "Tage",
        "cost": "Kosten",
        "buckets": {
            "implementation_functional": "Implementation – Functional",
            "implementation_technical": "Implementation – Technical",
            "project_management": "Project Management (≈ 15%)",
            "admin_fee": "Admin Fee {pct}%"
        },
        "subtotal": "Subtotal",
        "total": "Total One-Time"
    },
    "tco": {
        "title": "5-Year Total Cost of Ownership",
        "year": "Jahr",
        "oneTime": "Einmalig",
        "recurring": "Wiederkehrend",
        "yearTotal": "Total",
        "cumulative": "Kumuliert",
        "fiveYearTotal": "5-Year Total"
    }
}
```

EN-mirror.

---

## Task 6 — Smoke section [11]

INSERT in `test-projektscoping.mjs` AFTER section [10] Migration, BEFORE [6] Cleanup:

```javascript
    // -- 11. Summary tab — One-Time + 5-Year-TCO --
    console.log('\n[11] Summary tab');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/summary', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);
        const bodyText = await page.locator('body').innerText();
        check('Executive Summary header visible', /Executive\s*Summary/i.test(bodyText), 'header check');
        check('5-Year TCO header visible', /5-Year/i.test(bodyText), 'tco section check');
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('summary-tab prerequisites', false, 'no detail page');
    }

```

---

## Task 7 — Deploy + verify

1. Push, PR, merge
2. `gh workflow run deploy.yml -f environment=production`
3. Kein Migration-Run
4. Smoke gegen prod → expect 17 PASS (15 alt + 2 neu)
5. Memory + Handover update
