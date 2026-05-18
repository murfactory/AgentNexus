# Projektscoping Phase 3B — Accelerators Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Bestehenden 22 RSM-Accelerator-Items im Scope-Catalog Monthly-Pricing + Project-Discount hinzufügen. Right-Panel zeigt Accelerator-Monatskosten + Year-1, Grand-Total schließt sie ein.

**Architecture:** Augmentation der existierenden `ScopeCatalogItems`-Tabelle um 2 Spalten (`monthly_price` + `is_accelerator`) statt eines separaten Katalogs. Single source of truth: der Toggle bleibt im Scope, der Preis hängt als Column dran. Math-Logik in neuer pure-function `accelerators.ts`.

**Spec:** [docs/superpowers/specs/2026-05-18-projektscoping-phase3b-accelerators-design.md](docs/superpowers/specs/2026-05-18-projektscoping-phase3b-accelerators-design.md)

**Prerequisite:** Phase 3C live auf prod ✅

---

## File Structure

**Create:**
- `shared/lib/db/migrations/051_projektscoping_accelerators.sql`
- `features/projektscoping/lib/accelerators.ts` + `__tests__/accelerators.test.ts`
- `features/projektscoping/components/budget-panel-accelerators.tsx`

**Modify:**
- `shared/lib/db/projektscoping-client.ts` — `ScopeCatalogItemRow` gets `monthly_price: number | null` + `is_accelerator: boolean`; `updateScopingProjectHeader` accepts `accelerator_discount_pct`; `ScopingProjectRow` gets `accelerator_discount_pct: number`
- `features/projektscoping/lib/types.ts` — same additions on `CatalogItem` + `ProjectListItem`
- `features/projektscoping/lib/schemas.ts` — `UpdateProjectHeaderInput` adds `accelerator_discount_pct: z.number().min(0).max(0.5).optional()`
- `features/projektscoping/components/budget-panel.tsx` — compute & render Accelerators block; pass `acceleratorsAnnual` into GrandTotal
- `features/projektscoping/components/budget-panel-grand-total.tsx` — accept `acceleratorsAnnual`, include in sum, update label key
- `features/projektscoping/components/budget-panel-inputs.tsx` — add Discount-% input
- `features/projektscoping/components/scope-item-row.tsx` — show small `$X/mo` badge when `is_accelerator`
- `messages/de.json` + `messages/en.json` — `Projektscoping.accelerators` namespace
- `test-projektscoping.mjs` — Smoke-Section [9]

---

## Task 1 — Migration 051

**Files:** `shared/lib/db/migrations/051_projektscoping_accelerators.sql` (verbatim from Spec §1).

Verify after run:
```sql
SELECT COUNT(*) FROM ScopeCatalogItems WHERE is_accelerator = 1;
```

---

## Task 2 — Pure function + tests

**Files:**
- `features/projektscoping/lib/accelerators.ts` (verbatim from Spec §2)
- `features/projektscoping/lib/__tests__/accelerators.test.ts` — 5 cases:
    1. Empty input → totals 0
    2. Items with monthly_price=null are filtered out
    3. Items not in_scope are filtered out
    4. Discount applies: `price × (1 - 0.10)` for each line
    5. EUR region returns currency='EUR'

`npx vitest run features/projektscoping/lib/__tests__/accelerators.test.ts` — expect 5/5.

---

## Task 3 — DB types + Header-Update

**Files:**
- `shared/lib/db/projektscoping-client.ts`:
    - `ScopeCatalogItemRow` adds `monthly_price: number | null`, `is_accelerator: boolean`
    - All SELECTs of items now include `monthly_price, is_accelerator` columns
    - `ScopingProjectRow` adds `accelerator_discount_pct: number`
    - SELECT in `getScopingProject` includes that column
    - `updateScopingProjectHeader` accepts `accelerator_discount_pct` (Decimal(5,4)), mirror existing `admin_fee_pct` pattern

- `features/projektscoping/lib/types.ts`:
    - `CatalogItem` adds matching fields
    - `ProjectListItem` adds `accelerator_discount_pct`

Verify TSC stays at baseline.

---

## Task 4 — Zod schema + API client

**Files:**
- `features/projektscoping/lib/schemas.ts` — `UpdateProjectHeaderInput` adds `accelerator_discount_pct: z.number().min(0).max(0.5).optional()`
- `features/projektscoping/lib/api-client.ts` — `patchHeader` body accepts `accelerator_discount_pct?`

---

## Task 5 — UI: Inputs + Accordion Badges + Right-Panel Block

**Files:**
- `features/projektscoping/components/budget-panel-inputs.tsx` — extra debounced input for `accelerator_discount_pct` (display as %, store as decimal 0..0.5)
- `features/projektscoping/components/scope-item-row.tsx` — when `item.is_accelerator && item.monthly_price !== null`, show `$XX/mo` badge in `text-xs text-zinc-500` next to the item name
- `features/projektscoping/components/budget-panel-accelerators.tsx` — new component:
    ```typescript
    Props: { totals: AcceleratorsTotals; region; }
    Renders nothing if totals.lines.length === 0.
    Otherwise: per-line breakdown + subtotal_monthly + discount + total_annual.
    Use fmtCurrency from lib/format.
    ```

---

## Task 6 — Wire BudgetPanel + Grand-Total

**Files:**
- `features/projektscoping/components/budget-panel.tsx`:
    - Flatten tree → items list, pass to `computeAcceleratorsTotals(items, region, project.accelerator_discount_pct)`
    - Render `<BudgetPanelAccelerators>` between Sections and Technical
    - Pass `acceleratorsAnnual={acceleratorsTotals.total_annual}` to GrandTotal
- `features/projektscoping/components/budget-panel-grand-total.tsx`:
    - Add `acceleratorsAnnual: number` prop
    - Include in `total = impl + acc + lic`
    - Update label key → `Projektscoping.accelerators.rightPanel.grandTotal` = "Implementation + Technical + Accelerators + Lizenzen"

---

## Task 7 — i18n

**Files:** `messages/de.json`, `messages/en.json`:

```json
"accelerators": {
    "rightPanel": {
        "title": "Accelerators",
        "subtotal": "Subtotal monatlich",
        "discount": "Discount {pct}%",
        "annual": "Jährlich (×12)",
        "grandTotal": "Implementation + Technical + Accelerators + Lizenzen"
    },
    "discount": "Accelerator Discount",
    "monthlySuffix": "/mo"
}
```

---

## Task 8 — Smoke-Test extension

**Files:** `test-projektscoping.mjs`:

After section [8], before [6] Cleanup, add:

```javascript
// -- 9. Accelerator pricing — toggle item + verify Right-Panel block --
console.log('\n[9] Accelerator pricing');
if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
    await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2500);
    // Open Accelerators group
    const accGroupBtn = await page.$('button:has-text("RSM Accelerators")');
    if (accGroupBtn) {
        await accGroupBtn.click();
        await page.waitForTimeout(800);
        // Find the first checkbox of an accelerator item — preflight requires monthly_price seeded
        // (Spec §1 says seed prices via DB update post-deploy; smoke test may need to seed
        // at least one accelerator with monthly_price before running this assert)
        const bodyText = await page.locator('body').innerText();
        const hasAcceleratorsBlock = /ACCELERATORS[\s\S]{0,100}?(monatlich|annual)/i.test(bodyText);
        check('Accelerators block appears in right panel', hasAcceleratorsBlock,
            hasAcceleratorsBlock ? 'visible' : 'not rendered (likely no monthly_price seeded)');
    } else {
        check('"RSM Accelerators" group button visible', false, 'group not found');
    }
}
```

**NOTE:** This smoke assert may FAIL until at least one accelerator has a `monthly_price` set in the DB. Document in test-section comment.

---

## Task 9 — Deploy + verify

1. Push + PR + merge
2. `gh workflow run deploy.yml -f environment=production`
3. Run migration 051 via `/api/migrate?file=051_projektscoping_accelerators.sql`
4. **One-off SQL:** seed example prices via DB-Update (RSM-controlled):
    ```sql
    UPDATE ScopeCatalogItems
    SET monthly_price = 250.00
    WHERE is_accelerator = 1 AND code IN ('RSM_INDUSTRY_ESSENTIALS', 'RSM_TRADE_MGMT');  -- example
    ```
5. Run smoke
6. Update memory
