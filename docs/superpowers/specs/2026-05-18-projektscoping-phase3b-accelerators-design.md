# Projektscoping Phase 3B — Accelerators Pricing Design

**Status:** Spec — 2026-05-18
**Sequence:** 1 ✅ → 1.5 ✅ → 2 ✅ → 3A ✅ → 3C ✅ → **3B (this)** → 3D (Migration/Export)

## Goal

Excel-Parity der Accelerator-Pricing: Die 22 RSM-Industry-Accelerators (die im Scope-Catalog schon als toggle-bare Items existieren) bekommen einen `monthly_price`. Pro Projekt ein zusätzlicher `accelerator_discount_pct`. Monatliche und jährliche Accelerator-Kosten erscheinen im Right-Panel + im Year-1-Grand-Total.

## Architecture — Option A (Augment Existing)

- **Existing scope catalog items werden erweitert**: zwei neue Spalten auf `ScopeCatalogItems`:
    - `monthly_price DECIMAL(10,2) NULL` — null für non-accelerator items, set für accelerators
    - `is_accelerator BIT NOT NULL DEFAULT 0`
- **Per Projekt**: neue Spalte `accelerator_discount_pct DECIMAL(5,4) DEFAULT 0` auf `ScopingProjects`
- **Pure-function** `computeAcceleratorsTotals(items, region, project)` in `features/projektscoping/lib/accelerators.ts`
- **UI**: Im Right-Panel ein neuer "ACCELERATORS"-Block (analog Licensing/Technical). Im Scope-Accordion bekommen Accelerator-Items eine kleine Preis-Annotation neben dem Toggle. Discount-Input im Project-Header oder Right-Panel-Inputs.
- **Grand-Total-Card** extended um Accelerators: `Implementation + Technical + Accelerators + Lizenzen`

## §1 Datenmodell — Migration 051

```sql
-- Augment ScopeCatalogItems with accelerator pricing fields.
IF COL_LENGTH('dbo.ScopeCatalogItems', 'monthly_price') IS NULL
    ALTER TABLE dbo.ScopeCatalogItems ADD monthly_price DECIMAL(10,2) NULL;
IF COL_LENGTH('dbo.ScopeCatalogItems', 'is_accelerator') IS NULL
    ALTER TABLE dbo.ScopeCatalogItems ADD is_accelerator BIT NOT NULL DEFAULT 0 WITH VALUES;
GO

-- Flag the 22 accelerators (items in 'Enhanced Functionality (RSM Accelerators)' group).
UPDATE i SET i.is_accelerator = 1
FROM ScopeCatalogItems i
JOIN ScopeCatalogSections s ON s.id = i.section_id
JOIN ScopeCatalogGroups g ON g.id = s.group_id
WHERE g.code = 'rsm-accelerators';
GO

-- Add project-level discount.
IF COL_LENGTH('dbo.ScopingProjects', 'accelerator_discount_pct') IS NULL
    ALTER TABLE dbo.ScopingProjects ADD accelerator_discount_pct DECIMAL(5,4) NOT NULL DEFAULT 0 WITH VALUES;
GO
```

**Seed-Preise:** bewusst nicht im Migration. RSM fills in actual prices via DB-Update post-deploy or via Admin-UI later. UI handles `monthly_price = NULL` as "$0 / nicht konfiguriert".

## §2 Math — `computeAcceleratorsTotals()`

```typescript
// features/projektscoping/lib/accelerators.ts

export type AcceleratorLine = {
    catalog_item_id: number;
    name: string;
    monthly_price: number;          // pre-discount, from catalog
    in_scope: boolean;
};

export type AcceleratorsTotals = {
    lines: Array<AcceleratorLine & { effective_price: number; monthly_line: number }>;
    total_monthly: number;
    total_annual: number;             // monthly × 12
    discount_pct: number;
    currency: 'USD' | 'EUR';
};

export function computeAcceleratorsTotals(
    items: Array<{ catalog_item_id: number; name: string; monthly_price: number | null; in_scope: boolean }>,
    region: 'US' | 'DE',
    discountPct: number,
): AcceleratorsTotals {
    const lines = items
        .filter(i => i.monthly_price !== null && i.in_scope)
        .map(i => {
            const effective_price = (i.monthly_price ?? 0) * (1 - discountPct);
            return {
                catalog_item_id: i.catalog_item_id,
                name: i.name,
                monthly_price: i.monthly_price ?? 0,
                in_scope: i.in_scope,
                effective_price,
                monthly_line: effective_price, // qty implicit = 1 per accelerator
            };
        });
    const total_monthly = lines.reduce((s, l) => s + l.monthly_line, 0);
    return {
        lines,
        total_monthly,
        total_annual: total_monthly * 12,
        discount_pct: discountPct,
        currency: region === 'US' ? 'USD' : 'EUR',
    };
}
```

## §3 API

- `PATCH /api/projektscoping/projects/[id]` Body extended um optionales `{ accelerator_discount_pct: number }` (Range 0..0.5 z.B.).
- `GET /api/projektscoping/projects/[id]` Response: `items` enthalten bereits `catalog_item_id` und (über Join) `monthly_price` + `is_accelerator`. → Backend-Helpers + Frontend-Types erweitern, kein neuer Endpoint nötig.
- **Admin-UI** für Preis-Pflege: Phase-1-Catalog-Admin-Page bekommt zwei neue editierbare Felder pro Item (`monthly_price`, `is_accelerator`). Optional in dieser Phase — falls Zeit knapp, Preise via DB-Update setzen.

## §4 UI

### Right-Panel (auf Scope + Technical Tab gleich)

Neuer Block zwischen "Sections" und "Technical" (Reihenfolge: Sections → Accelerators → Technical → Licensing → Grand-Total):

```
─── ACCELERATORS ───
Industry Essentials     $250/mo
Trade Management        $150/mo
Quality Management      $200/mo
...
─────────────────
Subtotal monatlich      $600
Discount 10%            -$60
Jährlich (×12)          $6.5k
```

Renders nichts wenn `total_monthly === 0`.

### Scope-Accordion

Items mit `is_accelerator=true`: ein kleines `$X/mo`-Badge rechts neben dem Toggle (subtle, `text-xs text-zinc-500`).

### Discount-Input

Im `BudgetPanelInputs` zusätzlicher Slider/Input "Accelerator Discount %" (0..50%, default 0%, Decimal-Input). Sync mit `accelerator_discount_pct` analog admin_fee_pct.

### Grand-Total-Card

Erweitert von "Implementation + Technical + Lizenzen" → "Implementation + Technical + Accelerators + Lizenzen" und nimmt `acceleratorsTotals.total_annual` mit in die Summe.

## §5 Edge Cases

| Case | Verhalten |
|---|---|
| Accelerator-Item ohne `monthly_price` | Item bleibt toggle-bar im Scope, aber zählt 0 in Accelerator-Math. Kein Badge. |
| Discount = 0 | Voller Preis. Discount-Zeile im Right-Panel versteckt. |
| Discount > 0 aber keine Accelerators aktiv | Block versteckt. Discount-Value bleibt persistiert. |
| Negative Discount | API-Reject (Zod min 0). |

## §6 Out of Scope

- **Mengen** pro Accelerator (Excel: implicit qty=1)
- **Per-Accelerator-Discount-Override** (alle bekommen denselben %)
- **One-Time-Fee für Accelerators** (Excel hat's nicht — alle monatlich)
- **Admin-UI für Catalog-Preis-Editing** kann auf eine Folge-PR — Initial-Seed via SQL-Update reicht

## §7 Testing

- Unit-Tests für `computeAcceleratorsTotals` — empty, mixed in_scope, discount-application, region-currency
- Smoke-Test [9] auf prod — Accelerator-Item togglen, Right-Panel-Block sehen, Discount setzen, Total updated

## §8 Migration

Migration 051 ist additiv (2 neue Spalten auf bestehender Tabelle, 1 neue Spalte auf ScopingProjects). UPDATE flagged die bestehenden 22 Accelerator-Items. Rollout-safe.

Smoke nach Migration:
```sql
SELECT COUNT(*) FROM ScopeCatalogItems WHERE is_accelerator = 1;  -- expect: ~22
```
