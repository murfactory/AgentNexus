# Projektscoping Phase 4A + 4B — Executive Summary + 5-Year-TCO Design

**Status:** Spec — 2026-05-19
**Sequence:** Phase 3 (komplett) → **4A + 4B (this)** → 4C (Timeline) → 4D (Export)

## Goal

Excel-Parity der **Summarized Budget** + **5-Year-TCO**-Sicht. Eine kompakte Executive-Summary für Sales-Gespräche mit Kunden:
- **One-Time-Services aggregiert** in 5-6 Buckets (Solution Verification / Implementation-Functional / Implementation-Technical / Deployment / Go-Live / Project Management)
- **Year-1-Costs** kombiniert (One-Time + Year-1 Lizenzen + Year-1 Accelerators)
- **5-Year-Total** (Year-1 + 4 × Annual-Recurring)

## Architecture

- **Kein neuer DB-State.** Reine Aggregation aus bestehenden Berechnungen (`computeBudget`, `computeLicensingTotals`, `computeAcceleratorsTotals`, `computeModificationsTotals`).
- **Pure-Function** `computeSummary(...)` in `features/projektscoping/lib/summary.ts` — sammelt alle Phase-2/3-Totale und gibt strukturierte Buckets zurück.
- **UI**: 4. Tab `/projektscoping/[id]/summary` mit zwei Bereichen:
    1. **One-Time-Services** Tabelle (6 Zeilen + Total)
    2. **5-Year-TCO** Tabelle (Year 1 / 2 / 3 / 4 / 5 + Cumulative)

---

## §1 Math — `computeSummary()`

### Excel-Buckets-Mapping

Excel "Summarized Budget" hat 6 Buckets, jeder = Σ Tage × Unit-Price. Da unser `computeBudget` nicht nach Phase-Typ aufschlüsselt (Solution Verification / Functional / etc.), simplifizieren wir auf **3 Buckets** die wir aus existierenden Daten ableiten können:

| Bucket | Source |
|---|---|
| **Implementation (Functional)** | Σ section.cost aus `BudgetResult.sections` (das ist das Scope-Toggle-Total) |
| **Implementation (Technical)** | `modificationsTotals.total_cost` |
| **Project Management** | (Excel hat eine `Type` "Project Management" in der Section-Tabelle — wir haben das nicht; deshalb wird PM als **15 % von Functional + Technical** geschätzt — Standard-Faustregel) |

Plus die existierenden:
- **Subtotal** = Functional + Technical + PM
- **Admin Fee** = Subtotal × `admin_fee_pct`
- **One-Time-Services Total** = Subtotal + Admin Fee

### Year-1 + 5-Year-TCO

```typescript
year_1_total = one_time_services + licensing_year_1 + accelerators_year_1
recurring_annual = licensing_annual_only + accelerators_annual
year_n_for_n_in_2_3_4_5 = recurring_annual
five_year_total = year_1_total + 4 × recurring_annual
```

Note: `licensing_year_1 = monthly × 12 + one_time` und `licensing_annual_only = monthly × 12` (also one_time wird nur in Jahr 1 gezählt).

### Pure Function

```typescript
// features/projektscoping/lib/summary.ts

import type { BudgetResult } from './budget';
import type { LicensingTotals } from './licensing';
import type { ModificationsTotals } from './modifications';
import type { AcceleratorsTotals } from './accelerators';

export type SummaryBucket = {
    label: 'implementation_functional' | 'implementation_technical' | 'project_management' | 'admin_fee';
    days: number | null;       // null when not applicable (admin_fee, etc.)
    cost: number | null;
};

export type FiveYearRow = {
    year: number;              // 1..5
    one_time: number;
    recurring: number;
    total: number;
    cumulative: number;
};

export type SummaryResult = {
    buckets: SummaryBucket[];
    one_time_services_subtotal: number | null;   // F + T + PM, pre admin-fee
    one_time_services_total: number | null;      // Σ above × (1 + admin_fee)
    year_1_total: number | null;                 // one_time + lic_year_1 + acc_year_1
    recurring_annual: number;                    // lic_annual + acc_annual
    five_year: FiveYearRow[];
    five_year_total: number | null;
    currency: 'USD' | 'EUR';
};

const PM_RATIO = 0.15;          // 15% of (Functional + Technical)

export function computeSummary({
    budget,
    licensing,
    accelerators,
    modifications,
    adminFeePct,
    region,
}: {
    budget: BudgetResult;
    licensing: LicensingTotals | null;
    accelerators: AcceleratorsTotals;
    modifications: ModificationsTotals;
    adminFeePct: number;
    region: 'US' | 'DE';
}): SummaryResult {
    // budget.subtotal_cost already includes Functional (scope items) + Technical (modificationDays).
    // We need to split:
    //   functional = budget.subtotal_cost - modifications.total_cost
    //   technical  = modifications.total_cost
    // Then PM = (functional + technical) × PM_RATIO
    // Then admin_fee = (functional + technical + PM) × adminFeePct
    // Then one_time_services_total = functional + technical + PM + admin_fee

    const functional_cost = budget.subtotal_cost === null
        ? null
        : Math.max(0, budget.subtotal_cost - (modifications.total_cost ?? 0));
    const technical_cost = modifications.total_cost;
    const has_money = functional_cost !== null && technical_cost !== null;
    const pm_cost = has_money
        ? (functional_cost! + technical_cost!) * PM_RATIO
        : null;
    const ft_pm_subtotal = has_money
        ? functional_cost! + technical_cost! + pm_cost!
        : null;
    const admin_fee_cost = ft_pm_subtotal === null
        ? null
        : ft_pm_subtotal * adminFeePct;
    const one_time_services_total = ft_pm_subtotal === null
        ? null
        : ft_pm_subtotal + admin_fee_cost!;

    const functional_days = budget.subtotal_days - modifications.total_days;
    const technical_days = modifications.total_days;
    const pm_days_estimate = Math.ceil((functional_days + technical_days) * PM_RATIO);

    const buckets: SummaryBucket[] = [
        { label: 'implementation_functional', days: functional_days, cost: functional_cost },
        { label: 'implementation_technical', days: technical_days, cost: technical_cost },
        { label: 'project_management', days: pm_days_estimate, cost: pm_cost },
        { label: 'admin_fee', days: null, cost: admin_fee_cost },
    ];

    const lic_year_1 = licensing?.year_1_total ?? 0;
    const lic_annual = licensing?.total_annual ?? 0;     // monthly × 12 (excludes one_time)
    const acc_annual = accelerators.total_annual;
    const recurring_annual = lic_annual + acc_annual;

    const year_1_total = one_time_services_total === null
        ? null
        : one_time_services_total + lic_year_1 + acc_annual;

    // 5-year rows
    const five_year: FiveYearRow[] = [];
    let cumulative = 0;
    for (let y = 1; y <= 5; y++) {
        const oneTime = y === 1 ? (one_time_services_total ?? 0) + (licensing?.total_one_time ?? 0) : 0;
        const recurring = y === 1
            ? lic_annual + acc_annual           // year 1: full lic_year_1 minus one_time (= lic_annual) + acc_annual
            : recurring_annual;
        const total = oneTime + recurring;
        cumulative += total;
        five_year.push({ year: y, one_time: oneTime, recurring, total, cumulative });
    }
    const five_year_total = cumulative;

    return {
        buckets,
        one_time_services_subtotal: ft_pm_subtotal,
        one_time_services_total,
        year_1_total,
        recurring_annual,
        five_year,
        five_year_total,
        currency: region === 'US' ? 'USD' : 'EUR',
    };
}
```

---

## §2 UI — `/projektscoping/[id]/summary`

### Tab-Nav extended

`ProjectTabs` jetzt 4 Tabs: Scope / Technical / Migration / **Summary**. Reihenfolge so.

### Summary-Page Layout

Single-column (kein Right-Panel — eh schon Aggregation). Zwei Hauptsektionen:

#### Sektion 1: One-Time Services Estimate

```
┌─ One-Time Services Estimate ──────────────────┐
│ Item                       Days     Cost       │
├────────────────────────────────────────────────┤
│ Implementation – Functional  18d    $14.4k     │
│ Implementation – Technical    5d     $4.0k     │
│ Project Management            4d     $2.8k     │
├────────────────────────────────────────────────┤
│ Subtotal                     27d    $21.2k     │
│ Admin Fee 5%                          $1.1k    │
│ TOTAL                                 $22.3k   │
└────────────────────────────────────────────────┘
```

#### Sektion 2: 5-Year Total Cost of Ownership

```
┌─ 5-Year Total Cost of Ownership ───────────────────────────┐
│ Year   One-Time     Recurring     Total     Cumulative     │
├────────────────────────────────────────────────────────────┤
│ 1      $22.3k       $15.2k        $37.5k    $37.5k         │
│ 2      —            $15.2k        $15.2k    $52.7k         │
│ 3      —            $15.2k        $15.2k    $67.9k         │
│ 4      —            $15.2k        $15.2k    $83.1k         │
│ 5      —            $15.2k        $15.2k    $98.3k         │
├────────────────────────────────────────────────────────────┤
│ 5-Year Total                                $98.3k         │
└────────────────────────────────────────────────────────────┘
```

Visual: emerald accent für die Total-Zeile, zinc-300 für die normalen Zeilen, zinc-500 für leere Zellen (`—`).

### Empty state

Wenn `budget.subtotal_cost === null` (kein day_rate gesetzt) → eine Hint-Card:
> "Setze einen Tagessatz auf dem Scope-Tab, um die Summary zu sehen."

---

## §3 Edge Cases

| Case | Verhalten |
|---|---|
| `day_rate = null` | Alle costs null → Empty-State Hint |
| Keine in-scope items | functional_cost = 0, technical_cost = 0, PM = 0 → Tabellen zeigen $0 |
| Keine Lizenzen / Accelerators | year_1 + recurring trotzdem berechnet (= $0 für die Felder) |
| Archived project | View ist read-only, nur lesbar (keine Inputs) |

---

## §4 Out of Scope

- **Aufschlüsselung pro Modul** (Excel hat in Detail Budget eine F-Spalte pro Section — wir bleiben aggregiert)
- **Editierbare PM-Ratio** — fixed bei 15 % als Standard-Faustregel. Falls User customizen will → später als Project-Field
- **Discount auf Year-1-Total** (Sales-Discount-Verhandlung) → später
- **Inflation-Adjustment** auf Year-2-5 Recurring → später
- **PPTX-Export** dieser Sektionen → Phase 4D

---

## §5 Testing

### Unit-Tests `summary.test.ts`

- Empty input (day_rate=null) → alle Buckets cost=null
- Functional-only (kein Technical, keine Lic, keine Acc) → PM = functional × 0.15, year_1 = Subtotal × 1.05
- Mit Modifications + Lic + Acc → year_1 = one_time + lic_year_1 + acc_annual; 5-year = year_1 + 4 × (lic_annual + acc_annual)
- Currency-Mapping

### Smoke-Test [11]

Nach Section [10] Migration, vor [6] Cleanup:

```
Navigate zu /summary. Wait textGone:"Lade".
PASS wenn:
- Header "One-Time Services" sichtbar
- Header "5-Year Total Cost of Ownership" sichtbar
- Mindestens eine Zeile mit $X.Xk-Pattern
```

---

## §6 Migration / Rollout

**Keine DB-Migration**. Reine Code-Auslieferung. Rollout-safe.
