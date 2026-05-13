# Projektscoping (Neues Projekt) — Phase 2 Design

**Datum:** 2026-05-13
**Status:** Draft → User-Review
**Scope:** Pricing-Engine — Implementations-Aufwand und -Kosten aus dem Scope-Catalog ableiten, Excel-Parität zur `Scope & Estimate - v20.xlsm`
**Prerequisite:** Phase 1.5 (Catalog-Konsolidierung) muss zuerst gemergt + deployed sein. Phase 2 setzt voraus, dass der Catalog ohne `region`-Spalte vorliegt.

---

## 1. Motivation

Phase 1 hat die Erfassungs-Grundlage geliefert (Catalog mit 149 US + 15 DE Items, In-Scope-Toggles, Comments). Was fehlt: die Übersetzung „welche Items sind in-scope" → „wieviele Implementations-Tage und wieviel Euro/Dollar bedeutet das".

Excel `Scope & Estimate - v20.xlsm` macht das heute über zwei Sheets:

- **Scope Sheet:** pro Item ein `multiplier` und ein `In Scope`-X-Marker. Formel: `IF(in_scope == "X", multiplier × project_complexity, 0)`.
- **Detail Budget:** aggregiert pro Section: `days = IF(Σ > 0, CEIL(Standard × (1 + Σ)), 0)`, `cost = (days + adjustment) × rate`. Plus 5 % Admin-Fee aufs Grand Total.

Integration- und Standard-Workflow-Spalten existieren im Excel als Klassifizierungs-Tags — sie gehen mathematisch **nicht** in die Kostenberechnung ein. Diese Phase übernimmt die Excel-Math 1:1.

Phase 2 liefert damit den ersten Echt-Wert der App gegenüber dem Excel-Workflow: **Live-Feedback beim Item-Toggle** — der PM sieht in Echtzeit, wie sich ein Item auf den Gesamt-Aufwand auswirkt.

## 2. Phase-2-Scope

**In Scope:**

- Schema-Erweiterung: 5 neue Spalten auf `ScopingProjects` (day_rate, admin_fee_pct, 3× complexity), neue Tabelle `ScopingProjectSections` für per-Section-Adjustment, Backfill von `ScopeCatalogSections.default_multiplier` mit Excel-Werten.
- Math-Engine: Pure-Function `computeBudget()` in `features/projektscoping/lib/budget.ts`, identisch zu Excel-Formel.
- UI: Live-Side-Panel rechts im Projekt-Detail mit Project-Inputs (always visible), Section-by-Section-Aufschlüsselung, Grand Total. Per-Section-Adjustment-Input direkt im Accordion-Section-Header.
- API: bestehender `PATCH /projects/[id]` um neue Header-Felder erweitert, **neuer** `PATCH /projects/[id]/sections/[catalogSectionId]` für Adjustments. `GET /projects/[id]` liefert zusätzlich `sections`-Array.
- Smoke-Test erweitert um Budget-Asserts.

**Out of Scope (für spätere Phasen):**

- Lizenzen-Tabelle (D365 BC Lizenzen pro User/Rolle) — Phase 3
- Accelerators-Pricing (ISV-Add-On-Preise) — Phase 3
- Technical-Sheet (Modifications, Reports, Integrations) — Phase 3
- Migration-Plan — Phase 3
- 5-Year-TCO (recurring Licensing × 5 + One-Time) — Phase 4
- Timeline / Gantt — Phase 4
- PPTX/PDF-Export — Phase 4 (re-used `computeBudget()`)
- Cross-Feature-Brücken (Projektplaner, Resource-Planner) — Phase 5
- Currency-Conversion (FX zwischen USD/EUR) — kommt nie, Anzeige bleibt in Projekt-Currency
- Hours-per-Day per Region (Excel hat USA=8) — wir bleiben bei Tagen, der PM rechnet Stunden manuell

## 3. Architektur-Übersicht

Drei Schichten, inkremental auf Phase 1 + Phase 1.5:

1. **DB:** Migration 048 fügt 5 Spalten zu `ScopingProjects`, erstellt `ScopingProjectSections`, UPDATEt `ScopeCatalogSections.default_multiplier` mit Excel-Werten.
2. **API:** Bestehende Endpunkte werden erweitert (PATCH /projects/[id], GET /projects/[id]); ein neuer Endpunkt für Section-Adjustments.
3. **UI:** Neue Komponente `<BudgetPanel />` als rechte Spalte im Projekt-Detail-Grid. Section-Adjustment-Input wird in den existierenden Group-Accordion eingehängt. Math läuft **client-side** über Pure-Function — Live-Feedback ohne Server-Roundtrip.

Die Pure-Function ist intentional in einer eigenen Datei (`lib/budget.ts`) und nicht React-gebunden, damit sie später vom Server-Side-Export (Phase 4) wiederverwendet werden kann.

## 4. Datenmodell

### 4.1 Schema-Erweiterungen

**Neue Spalten auf `ScopingProjects`:**

```sql
ALTER TABLE ScopingProjects ADD
    day_rate DECIMAL(10,2) NULL,                        -- USD/EUR per Projekt-Region, NULL = noch nicht gesetzt
    admin_fee_pct DECIMAL(5,4) NOT NULL
        CONSTRAINT DF_ScopingProjects_admin_fee_pct DEFAULT 0.05,
    complexity_companies DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_companies DEFAULT 1.000,
    complexity_industry DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_industry DEFAULT 1.000,
    complexity_entity_type DECIMAL(6,3) NOT NULL
        CONSTRAINT DF_ScopingProjects_complexity_entity_type DEFAULT 1.000;
```

- `day_rate NULL` statt 0 erlaubt der UI ein „Tagessatz eintragen"-Placeholder. Sobald gesetzt: required forever (Form-Validation, nicht DB-Constraint).
- Composites Default 1.0 — bei unverändertem Wert ist das Verhalten identisch zum Excel-Default.
- Admin-Fee Default 0.05 (5 %) — identisch zum Excel-Wert in `Scope Sheet F13`.

**Neue Tabelle `ScopingProjectSections`:**

```sql
CREATE TABLE ScopingProjectSections (
    id INT IDENTITY(1,1) PRIMARY KEY,
    scoping_project_id INT NOT NULL,
    catalog_section_id INT NOT NULL,
    adjustment DECIMAL(6,2) NOT NULL DEFAULT 0,         -- Tage, kann negativ sein
    updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_ScopingProjectSections UNIQUE (scoping_project_id, catalog_section_id),
    CONSTRAINT FK_ScopingProjectSections_Project FOREIGN KEY (scoping_project_id)
        REFERENCES ScopingProjects(id) ON DELETE CASCADE,
    CONSTRAINT FK_ScopingProjectSections_Section FOREIGN KEY (catalog_section_id)
        REFERENCES ScopeCatalogSections(id)
);
CREATE INDEX IX_ScopingProjectSections_project
    ON ScopingProjectSections(scoping_project_id);
```

Lazy-Materialisierung wie `ScopingProjectItems`: Row entsteht nur, wenn der PM einen Adjustment ≠ 0 setzt. Bei `adjustment = 0` darf die Row trotzdem persistiert bleiben (für Audit-Trail über `updated_at`); die UI behandelt fehlende Rows als 0.

### 4.2 Section-Standard-Backfill

`ScopeCatalogSections.default_multiplier` ist heute überall 1.0 (Phase-1-Seed-Default). Die Excel hat aber pro Section unterschiedliche Standard-Werte, die in `Detail Budget` Spalte D liegen:

| Section-Code (Slug aus extract-Skript) | Excel-Standard |
| --- | --- |
| general-ledger | 1.5 |
| inventory | 4.0 |
| warehouse-management | 4.0 |
| production | 6.0 |
| service | 4.0 |
| jobs | 5.0 |
| human-resources | 2.0 |
| electronic-data-interchange-edi | 7.0 |
| binary-stream-sbs | 10.0 |
| project-pro | 10.0 |
| power-bi-training | 2.0 |
| binary-stream-multi-entity-management | 2.0 |
| (alle übrigen — crm, sales-ar, purchasing-ap, cash-mgmt, budgeting, administration, fixed-assets, d365-crm, d365-hr) | 1.0 (kein UPDATE) |

Die vollständige Liste wird **zur Implementation-Plan-Zeit** frisch aus Excel via [scripts/extract-scope-catalog.py](scripts/extract-scope-catalog.py)-Erweiterung gelesen statt aus diesem Spec-Memo abgeschrieben — Source-of-Truth bleibt das Excel.

Backfill-SQL (Skizze):

```sql
UPDATE s SET s.default_multiplier = src.std
  FROM ScopeCatalogSections s
  INNER JOIN (VALUES
      ('general-ledger',      1.5),
      ('inventory',           4.0),
      ('production',          6.0)
      -- … aus extract-Skript generiert
  ) AS src(code, std) ON src.code = s.code;
```

Match per `code` reicht, weil Phase 1.5 vorab den Catalog konsolidiert hat (`code` ist UQ-eindeutig pro Section, sowohl Group-übergreifend ist Section-Code in einem Group eindeutig).

### 4.3 Bestehende Tabellen — unverändert

- `ScopingProjectItems` (in_scope/integration/standard_workflow/comments) — keine Änderung. Integration und Std.-Workflow bleiben **mathematisch unbeteiligt**, nur als Klassifizierungs-Tags für künftige Reports.
- `ScopeCatalogItems.multiplier` — bleibt, wird zur Berechnung gelesen.
- `ScopeCatalogSections.default_multiplier` — bleibt strukturell, wird durch 4.2 nur datenmäßig befüllt.

### 4.4 Migration 048

Reihenfolge in der SQL-Datei:

```sql
-- 1. ScopingProjects-Spalten anlegen (idempotent per IF COL_LENGTH IS NULL guard)
ALTER TABLE ScopingProjects ADD day_rate ... ;

-- 2. ScopingProjectSections-Tabelle anlegen (IF OBJECT_ID IS NULL)
CREATE TABLE ScopingProjectSections ( ... );

-- 3. Section-Standard-Backfill
UPDATE s SET s.default_multiplier = src.std FROM ScopeCatalogSections s INNER JOIN (VALUES ...);
```

Trennung per `GO` für Per-Batch-Reporting im `/api/migrate?file=`-Endpoint.

## 5. Math-Formel (Excel-Port)

Identisch zu Scope-Sheet + Detail-Budget aus `Scope & Estimate - v20.xlsm`.

**Pro Item:**

```text
project_complexity = project.complexity_companies × complexity_industry × complexity_entity_type
item_total_i       = item.multiplier × project_complexity                  (nur wenn in_scope=true)
```

**Pro Section:**

```text
Σ_section     = Σ_(items in section wo in_scope=true) item_total_i
days_section  = IF(Σ_section > 0, CEIL(catalog_section.default_multiplier × (1 + Σ_section)), 0)
cost_section  = (days_section + project_section_adjustment) × project.day_rate
```

**Grand Total:**

```text
subtotal_days = Σ days_section
subtotal_cost = Σ cost_section
admin_fee_amt = subtotal_cost × project.admin_fee_pct
total_cost    = subtotal_cost + admin_fee_amt
```

**Beispiel** (Excel-verifizierbar):

- `day_rate=800`, alle Complexity=1.0, Admin-Fee=5%.
- Section `general-ledger` mit `default_multiplier=1.5`. User toggelt 4 Items in_scope mit Multipliern 0.1+0.2+0.1+0.1 = 0.5.
- `Σ = 0.5 × 1.0 = 0.5`
- `days = CEIL(1.5 × (1 + 0.5)) = CEIL(2.25) = 3`
- `cost = (3 + 0) × 800 = 2.400 USD`

**Währung-Anzeige:**

- US-Projekt → `$` (USD)
- DE-Projekt → `€` (EUR)
- Keine FX-Umrechnung; Zahlen leben in der Projekt-Region-Currency.

## 6. Compute-Strategie

Math lebt in einer **Pure-Function**, nicht in der React-Komponente:

```ts
// features/projektscoping/lib/budget.ts

export interface BudgetInput {
    project: {
        day_rate: number | null;
        admin_fee_pct: number;
        complexity_companies: number;
        complexity_industry: number;
        complexity_entity_type: number;
    };
    tree: ScopeTreeNode[];          // gemerged catalog × items × sections
    sectionAdjustments: Map<number, number>;  // catalog_section_id → adjustment
}

export interface BudgetSectionRow {
    catalog_section_id: number;
    section_name: string;
    sigma: number;                  // Σ item_totals
    standard: number;               // catalog_section.default_multiplier
    days: number;
    adjustment: number;
    cost: number | null;            // null wenn day_rate=NULL
}

export interface BudgetResult {
    sections: BudgetSectionRow[];
    subtotal_days: number;
    subtotal_cost: number | null;   // null wenn day_rate=NULL
    admin_fee_amt: number | null;
    total_cost: number | null;
}

export function computeBudget(input: BudgetInput): BudgetResult;
```

Frontend ruft die Function im Render der `<BudgetPanel />`-Komponente direkt auf — keine memoization nötig bei <200 Items.

Server-seitige Wiederverwendung (Phase 4 Export, Tests): identische Datei.

## 7. API

### 7.1 Erweiterungen bestehender Endpunkte

`PATCH /api/projektscoping/projects/[id]`:

```ts
// UpdateProjectHeaderInput (in features/projektscoping/lib/schemas.ts)
{
    name?: string,                       // unverändert
    status?: ProjectStatus,              // unverändert
    day_rate?: number | null,            // NEU
    admin_fee_pct?: number,              // NEU
    complexity_companies?: number,       // NEU
    complexity_industry?: number,        // NEU
    complexity_entity_type?: number,     // NEU
}
```

`GET /api/projektscoping/projects/[id]` Response-Erweiterung:

```ts
{
    project: { ...existing, day_rate, admin_fee_pct, complexity_* },
    items: [ ...existing ],
    sections: [                          // NEU
        { catalog_section_id: number, adjustment: number }
    ]
}
```

### 7.2 Neuer Endpunkt

```text
PATCH /api/projektscoping/projects/[id]/sections/[catalogSectionId]
Body:  { adjustment: number }
Auth:  requireTileAccess('projektscoping')
```

UPSERT-Semantik auf `ScopingProjectSections`. Validation via Zod `UpdateProjectSectionInput`:

```ts
export const UpdateProjectSectionInput = z.object({
    adjustment: z.number().min(-999.99).max(999.99),
});
```

DB-Helper in `shared/lib/db/projektscoping-client.ts`:

```ts
export async function upsertScopingProjectSection(input: {
    scoping_project_id: number;
    catalog_section_id: number;
    adjustment: number;
}): Promise<void>;
```

SQL: `MERGE INTO ScopingProjectSections ... USING (VALUES (@sp, @cs, @adj))` mit `WHEN MATCHED THEN UPDATE` / `WHEN NOT MATCHED THEN INSERT`. Atomar in einem Statement, kein Transaction-Wrapping nötig.

### 7.3 API-Client-Ergänzung

```ts
// features/projektscoping/lib/api-client.ts
export const projectsApi = {
    ...existing,
    patchSection: (projectId: number, catalogSectionId: number, patch: { adjustment: number }) =>
        jsonFetch<{ ok: true }>(
            `/api/projektscoping/projects/${projectId}/sections/${catalogSectionId}`,
            { method: 'PATCH', body: JSON.stringify(patch) },
        ),
};
```

## 8. UI / Komponenten

### 8.1 Layout

Im Projekt-Detail wird der Body in ein zweispaltiges Grid umgebaut:

```text
┌──────────────────────────────────────────┬──────────────┐
│ Projekt-Header (Name, Status, Region)    │              │
├──────────────────────────────────────────┤ Budget-Panel │
│ Counter (X von Y Items in Scope)         │ (sticky)     │
├──────────────────────────────────────────┤              │
│ Accordion: Order to Cash [4/22 in Scope] │              │
│   Section Sales/AR  [Adj: 0]             │              │
│     ☐ Customer Mgmt   ☐ Int. ☐ Std.WF 💬 │              │
│     ☐ Sales Order Mgmt                   │              │
│   Section CRM       [Adj: 0]             │              │
│ Accordion: Procure to Pay                │              │
│ …                                        │              │
└──────────────────────────────────────────┴──────────────┘
```

Linke Spalte: existierender Accordion-Stack + Section-Adjustment-Input pro Section-Header.

Rechte Spalte (Side-Panel, sticky on scroll):

```text
💰 Budget
─────────
Tagessatz        [ 800 ] USD
Komplexität
  Companies      [ 1.0 ]
  Industry       [ 1.0 ]
  Entity Type    [ 1.0 ]
  → Composite    1.00
Admin Fee %      [ 5 ]
─────────
Sections
  Sales/AR       4d · $3.2k
  CRM            2d · $1.6k
  Inventory      —
  …
─────────
Subtotal        40d · $32.0k
Admin Fee            +$1.6k
Total                 $33.6k
```

Sections mit `days_section = 0` zeigen `—` statt `0d · $0`, damit der Blick nicht zumüllt.

### 8.2 Komponenten

```text
features/projektscoping/
  lib/
    budget.ts                     — Pure compute function
  components/
    project-detail-page.tsx       — neues 2-Spalten-Grid
    budget-panel.tsx              — Side-Panel-Wrapper
    budget-panel-inputs.tsx       — Tagessatz/Complexity/Admin-Fee
    budget-panel-sections.tsx     — Section-Row-Liste + Totals
    section-adjustment-input.tsx  — Inline-Adjustment im Accordion
    scope-group-accordion.tsx     — bekommt onAdjustmentChange prop
```

### 8.3 i18n-Strings (neu unter `Projektscoping.budget`)

```text
title: "Budget"
dayRate: "Tagessatz"
dayRatePlaceholder: "Tagessatz eintragen"
complexity: "Komplexität"
companies: "Companies"
industry: "Industry"
entityType: "Entity Type"
composite: "Composite"
adminFee: "Admin Fee"
sections: "Sections"
subtotal: "Subtotal"
total: "Total"
adjustment: "Adj"
adjustmentLabel: "Adjustment für diese Section (Tage)"
```

### 8.4 Auto-Save-Verhalten

| Input | Endpoint | Debounce |
| --- | --- | --- |
| Tagessatz, Admin-Fee, Complexity-Inputs | `PATCH /projects/[id]` | 500 ms nach letzter Eingabe |
| Section-Adjustment | `PATCH /projects/[id]/sections/[catalogSectionId]` | 500 ms |
| Item-Toggle (in_scope / integration / std_workflow) | `PATCH /projects/[id]/items/[catalogItemId]` (existiert) | sofort |
| Comments | wie bisher | 500 ms |

Optimistic-UI für alle Inputs; bei Server-Fehler → Toast + Re-Load des `GET /projects/[id]`.

### 8.5 Archived Project

Budget-Panel rendert vollständig im read-only-Modus (Inputs disabled, Section-Adjustment-Inputs disabled). Restore-Action aus Phase 1 reaktiviert sie automatisch.

## 9. Permissions

Unverändert gegenüber Phase 1.

## 10. Edge-Cases

- **`day_rate = NULL`**: Cost-Spalten zeigen `—`. Days werden trotzdem korrekt berechnet. PM kann togglen, sieht aber keine Euro/Dollar bis er den Satz setzt.
- **`complexity_composite` mit `0`**: Validation lässt 0 nicht zu (Zod `min(0.01)`). Würde sonst alle Σ auf 0 → alle Days auf 0 setzen (Excel-konform, aber nutzlos).
- **Deprecated Catalog-Item in_scope**: rechnet weiter mit `multiplier`. Phase-1-`(deprecated)`-Badge bleibt.
- **Archived Project**: Budget read-only (siehe §8.5).
- **Soft-deleted Catalog-Section mit Adjustment-Row in `ScopingProjectSections`**: Section rendert nicht mehr, Adjustment bleibt als orphan in DB. Bei Reaktivierung der Section taucht der Wert wieder auf — Feature, kein Bug.
- **Standard-Werte ändern sich nachträglich** (Admin pflegt Catalog): Bestehende Project-Adjustments unverändert; Days/Cost recompute live. Kein Snapshot (Phase-1-Designentscheidung).
- **Concurrent-Edit**: Last-Write-Wins per `updated_at`. Bei Phase-1-Frequenz akzeptabel; in Phase 5 evtl. Versionierung.
- **Currency-Mismatch**: kommt nicht vor, weil Currency aus `project.region` abgeleitet wird, nicht eingebbar.

## 11. Testing & Verifikation

Erweiterung von [test-projektscoping.mjs](test-projektscoping.mjs):

1. Projekt-Anlage wie bisher (US, Smoke Test).
2. Tagessatz auf 800 setzen im Budget-Panel-Input → Panel zeigt `0d · $0` (keine Items in_scope).
3. Item togglen mit `multiplier=0.1` in Section `general-ledger`.
4. Assert: Panel-Section-Row `general-ledger` zeigt `2d` (CEIL(1.5 × 1.1) = 2) und Cost `$1.6k`.
5. Section-Adjustment auf 1 setzen → Cost steigt auf `$2.4k`.
6. Admin-Fee greift: prüfe dass `Total = Subtotal × 1.05`.
7. Project archivieren → Panel-Inputs sind disabled.

Smoke-Test wird damit zur **Excel-Parity-Verifikation** — wir verifizieren dass Browser-Output mit Excel-Formel übereinstimmt.

## 12. Migration & Rollout

1. **Phase 1.5 (Migration 047)** muss zuerst gemergt + deployed + ausgeführt sein. Phase 2 setzt voraus, dass `region`-Spalten weg sind und Section-Codes UQ-eindeutig (post-merge).
2. **Migration 048** schreiben, gegen lokale DB testen.
3. **PR Phase 2** mit Code-Änderungen (Schema, API, UI, i18n, Tests).
4. **Merge + Prod-Deploy** über `gh workflow run deploy.yml -f environment=production`.
5. **Migrate auf Prod** per `POST /api/migrate?file=048_projektscoping_pricing_engine.sql`.
6. **Smoke-Test** gegen Prod muss grün durchlaufen.
7. **Memory** `project_projektscoping_status.md` updaten: Phase 2 live, Phase 3+ noch zu spezifizieren.

## 13. Folgende Phasen (Referenz)

- **Phase 3:** Lizenzen-Tabelle + Accelerators-Pricing + Technical-Sheet + Migration-Plan.
- **Phase 4:** 5-Year-TCO, Timeline / Gantt, PPTX/PDF-Export (re-used `computeBudget()` aus Phase 2).
- **Phase 5:** Cross-Feature-Brücken (DevOps-Push, Projektplaner-Übergabe, Resource-Planner, Knowledge-Lookup pro Item).
