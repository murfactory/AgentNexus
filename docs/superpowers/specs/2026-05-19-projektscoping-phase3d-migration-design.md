# Projektscoping Phase 3D — Migration-Plan Design

**Status:** Spec — 2026-05-19
**Sequence:** 1 ✅ → 1.5 ✅ → 2 ✅ → 3A ✅ → 3C ✅ → 3B ✅ → **3D (this)** = letztes Stück Phase 3

## Goal

Excel-Parity der "Migration"-Sheet: eine read-only Liste der Daten-Elemente die migriert werden müssen, abgeleitet aus den in-scope Catalog-Sections. User sieht: pro Daten-Element entweder "Import" (in Scope) oder Leerzeichen (out of Scope). Output für Kunden-Gespräche und Migrations-Planung.

## Architecture

- **Kein DB-State.** Die Migration-Plan-Definition ist eine **statische TypeScript-Konstante** in `features/projektscoping/lib/migration-plan.ts` mit den ~30 Daten-Elementen aus der Excel-Migration-Sheet.
- **Trigger-Logik:** jedes Element hat einen `trigger`: `'always_in' | 'always_out' | 'section_has_items'` mit optionalem section-code. Die Pure-Function `computeMigrationPlan(catalog, tree)` evaluiert jeden Trigger gegen den in-scope-Status der Tree-Items.
- **UI:** Drittes Tab `/projektscoping/[id]/migration` auf der Projekt-Detail-Seite. Tabelle mit Kategorie-Gruppierung (Set-Up / Master / Transactional / Historical). Status pro Zeile: "Import" wenn in scope, sonst "—".
- **Kein neuer API-Endpoint nötig** — Daten kommen aus dem bereits-vorhandenen `projectsApi.detail` (items + sections).

---

## §1 Migration Catalog (statisch in TS)

```typescript
// features/projektscoping/lib/migration-plan.ts

export type MigrationCategory = 'setup' | 'master' | 'transactional' | 'historical';

export type MigrationTrigger =
    | { kind: 'always_in' }
    | { kind: 'always_out' }
    | { kind: 'section_has_items'; section_code: string };

export type MigrationEntry = {
    name: string;
    category: MigrationCategory;
    trigger: MigrationTrigger;
    approach: string;             // 'Import' / 'Configuration Package' / etc.
    migration_process: string;
};

export const MIGRATION_CATALOG: MigrationEntry[] = [
    // Set-Up
    { name: 'RVM Package', category: 'setup', trigger: { kind: 'always_in' }, approach: 'Import', migration_process: 'Configuration Package' },

    // Master Data
    { name: 'Chart of Accounts',          category: 'master', trigger: { kind: 'section_has_items', section_code: 'general-ledger' },     approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Customers, Customer Addresses', category: 'master', trigger: { kind: 'section_has_items', section_code: 'sales-ar' },          approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Vendors, Vendor Addresses',  category: 'master', trigger: { kind: 'section_has_items', section_code: 'purchasing-ap' },       approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Contacts',                   category: 'master', trigger: { kind: 'section_has_items', section_code: 'crm' },                 approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Sales Prices',               category: 'master', trigger: { kind: 'section_has_items', section_code: 'sales-ar' },            approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Purchase Prices',            category: 'master', trigger: { kind: 'section_has_items', section_code: 'purchasing-ap' },       approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Warehouse Locations',        category: 'master', trigger: { kind: 'section_has_items', section_code: 'warehouse-management' },approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Items',                      category: 'master', trigger: { kind: 'section_has_items', section_code: 'inventory' },           approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Variants',                   category: 'master', trigger: { kind: 'section_has_items', section_code: 'inventory' },           approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Bills of Material',          category: 'master', trigger: { kind: 'section_has_items', section_code: 'production' },         approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Routes',                     category: 'master', trigger: { kind: 'section_has_items', section_code: 'production' },         approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Resources (Work Centers)',   category: 'master', trigger: { kind: 'section_has_items', section_code: 'production' },         approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Employees',                  category: 'master', trigger: { kind: 'section_has_items', section_code: 'human-resources' },     approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Fixed Assets',               category: 'master', trigger: { kind: 'section_has_items', section_code: 'fixed-assets' },        approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Jobs',                       category: 'master', trigger: { kind: 'section_has_items', section_code: 'jobs' },                approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Job Tasks',                  category: 'master', trigger: { kind: 'section_has_items', section_code: 'jobs' },                approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Job Planning Lines',         category: 'master', trigger: { kind: 'section_has_items', section_code: 'jobs' },                approach: 'Import', migration_process: 'Configuration Package' },

    // Transactional Data
    { name: 'Open Sales Orders',          category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'sales-ar' },           approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open Purchase Orders',       category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'purchasing-ap' },      approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open Production Orders',     category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'production' },        approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'On Hand Inventory Balances', category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'inventory' },          approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open AR Invoices',           category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'sales-ar' },           approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open AP Invoices',           category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'purchasing-ap' },      approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Warehouse Transfer Orders',  category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'warehouse-management' },approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Open Bank Transactions',     category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'cash-mgmt' },          approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Fixed Asset Book Value',     category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'fixed-assets' },       approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Fixed Asset Net Depreciation', category: 'transactional', trigger: { kind: 'section_has_items', section_code: 'fixed-assets' },     approach: 'Import', migration_process: 'Configuration Package' },

    // Historical Data
    { name: 'Month-End G/L Balances (2 Years)', category: 'historical', trigger: { kind: 'section_has_items', section_code: 'general-ledger' }, approach: 'Import', migration_process: 'Configuration Package' },
    { name: 'Detailed AR History',              category: 'historical', trigger: { kind: 'always_out' }, approach: '—', migration_process: '—' },
    { name: 'Detailed AP History',              category: 'historical', trigger: { kind: 'always_out' }, approach: '—', migration_process: '—' },
    { name: 'Detailed Inventory Transactional History', category: 'historical', trigger: { kind: 'always_out' }, approach: '—', migration_process: '—' },
];
```

## §2 Pure Function — `computeMigrationPlan()`

```typescript
export type ResolvedMigrationEntry = MigrationEntry & {
    in_scope: boolean;
};

export type MigrationPlanByCategory = Record<MigrationCategory, ResolvedMigrationEntry[]>;

export function computeMigrationPlan(
    tree: ScopeTreeNode[],
): MigrationPlanByCategory {
    // Collect set of section-codes that have any in-scope item.
    const sectionsWithItems = new Set<string>();
    for (const group of tree) {
        for (const section of group.sections) {
            if ((section.items as ScopedItem[]).some(it => it.state.in_scope)) {
                sectionsWithItems.add(section.code);
            }
        }
    }

    const resolved = MIGRATION_CATALOG.map(entry => {
        let in_scope = false;
        if (entry.trigger.kind === 'always_in') in_scope = true;
        else if (entry.trigger.kind === 'section_has_items') {
            in_scope = sectionsWithItems.has(entry.trigger.section_code);
        }
        // 'always_out' stays false
        return { ...entry, in_scope };
    });

    // Group by category
    return {
        setup: resolved.filter(e => e.category === 'setup'),
        master: resolved.filter(e => e.category === 'master'),
        transactional: resolved.filter(e => e.category === 'transactional'),
        historical: resolved.filter(e => e.category === 'historical'),
    };
}
```

## §3 UI

### Tab-Nav extended

`ProjectTabs` zeigt jetzt 3 Tabs: Scope / Technical / **Migration**. Reihenfolge: Scope → Technical → Migration.

### Migration-Tab `/projektscoping/[id]/migration`

Layout: derselbe 2-col-Grid wie Scope/Technical-Tab, aber Right-Panel zeigt nur Stammdaten-Recap (kein Budget weil Migration kein Math-Block).

Body ist eine Table mit 4 Kategorie-Sektionen (Set-Up / Master Data / Transactional Data / Historical Data). Pro Sektion eine Tabelle:

| Daten-Element | Status | Ansatz | Migration-Prozess |
|---|---|---|---|
| Customers | ✓ In Scope | Import | Configuration Package |
| Vendors | ✗ — | — | — |
| ...

Visuell: in-scope rows mit `text-emerald-400` Statusspalte + Häkchen-Icon, out-of-scope rows in `text-zinc-500`.

Header pro Sektion zeigt Counter: "Master Data — 8 von 16 in Scope".

### Empty state

Wenn keine Sections in scope → nur Set-Up-Sektion (RVM Package = always in) sichtbar mit "Wähle Scope-Items aus dem Scope-Tab".

## §4 Edge Cases

| Case | Verhalten |
|---|---|
| Section existiert nicht im Catalog (alter section_code) | Trigger evaluiert zu false. Element bleibt out-of-scope. Kein Crash. |
| Projekt ist `archived` | Tab bleibt sichtbar + lesbar. Keine Inputs sowieso, weil read-only. |
| Region-spezifische Items | Kein Sonderfall — Section-Trigger funktioniert über alle Regionen gleich. |

## §5 Out of Scope (für 3D)

- **Item-spezifische Trigger** (Excel hat einige `IF('Scope Sheet'!C20="X","X","")` die auf einzelne Items zeigen). Wir vereinfachen auf Section-Ebene — gut genug für initial deliverable.
- **PPTX-/PDF-Export** der Migration-Liste → Phase 4
- **Editierbare Migration-Catalog** (z.B. Admin-UI) → nicht heute, hard-code reicht
- **Custom-Daten-Elemente pro Projekt** (User addiert "Custom CRM data") → nicht heute

## §6 Testing

- Unit-Tests in `migration-plan.test.ts`:
    - Empty tree → only always_in entries are in_scope, rest false
    - Tree with 1 in-scope item in `sales-ar` → "Customers", "Sales Prices", "Open Sales Orders", "Open AR Invoices" all in_scope
    - `always_out` entries always stay false regardless

- Smoke-Test [10] auf prod: nach License-Add navigate zu `/migration`, prüfe dass "RVM Package" (always_in) als ✓ angezeigt wird, plus mindestens eine section-getriggerter Eintrag basierend auf Section-Toggle aus [5b].

## §7 Migration / Rollout

**Keine DB-Migration**. Reine Code-Auslieferung. Rollout-safe.
