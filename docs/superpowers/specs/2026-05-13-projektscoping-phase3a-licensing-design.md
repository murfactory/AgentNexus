# Projektscoping Phase 3A — Licensing Design

**Status:** Spec — 2026-05-13
**Sequence:** Phase 1 ✅ → 1.5 ✅ → 2 ✅ → **3A (this)** → 3C (Technical-Sheet) → 3B (Accelerators) → 3D (Migration)

## Goal

Excel-Parity der Lizenz-Kalkulation: Pro Projekt eine Liste von Lizenz-Positionen (aus Katalog oder Custom) mit Menge, Preis und Billing-Zyklus. Year-1-Total separat zum Implementation-Cost — beide stehen als zwei eigene Cost-Blocks im Right-Panel.

## Architecture

- **Katalog-Tabelle** (`ScopeLicenseCatalog`) mit Stamm-Lizenzen (BC Essential, Premium, Team Member etc.) — **ein globaler Katalog**, Preise in USD. Wartbar via DB-Seed, später optional via Admin-UI. Konsistent mit Phase-1.5-Entscheidung: ein einziger Scope-Katalog, Region steuert nur das Currency-Display.
- **Projekt-Lizenzen** (`ScopingProjectLicenses`) als Junction-Tabelle mit FK auf Katalog ODER Custom-Name (mutually exclusive via CHECK).
- **Pure-Function** `computeLicensingTotals()` in `features/projektscoping/lib/licensing.ts` — analog zu `budget.ts`. Client- und Server-reuse.
- **UI**: Lizenzen-Section unten im Scope-Accordion (gleiche Optik, grün abgesetzt). Inline-Edit pro Zeile mit Debounce 500ms. Katalog-Picker als Modal mit Suche.
- **Right-Panel**: neuer Lizenzen-Summary-Block (monthly / annual×12 / one-time → Year-1) **unterhalb** des Implementation-Blocks. Kein Auto-Merge in `subtotal_cost`.

---

## §1 Datenmodell

### Migration 049 — Tabellen + Seed

#### ScopeLicenseCatalog

```sql
CREATE TABLE ScopeLicenseCatalog (
    id              INT IDENTITY(1,1) PRIMARY KEY,
    code            NVARCHAR(64) NOT NULL,
    name            NVARCHAR(200) NOT NULL,
    unit_price      DECIMAL(10,2) NOT NULL,          -- USD listenpreis (single source of truth)
    billing_cycle   NVARCHAR(16) NOT NULL,           -- 'monthly' | 'one_time'
    description     NVARCHAR(1000) NULL,
    sort_order      INT NOT NULL DEFAULT 0,
    is_active       BIT NOT NULL DEFAULT 1,
    created_at      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_ScopeLicenseCatalog_code UNIQUE (code),
    CONSTRAINT CHK_ScopeLicenseCatalog_billing CHECK (billing_cycle IN ('monthly','one_time'))
);
CREATE INDEX IX_ScopeLicenseCatalog_active ON ScopeLicenseCatalog (is_active, sort_order);
```

**Region-Modell:** Ein globaler Katalog, Preise in USD. Konsistent mit Phase 1.5 (ein Scope-Katalog für alle Regionen). DE-Projekte zeigen `€` statt `$` im Display, aber die Zahlen sind identisch — keine FX-Konvertierung in Phase 3A.

#### ScopingProjectLicenses

```sql
CREATE TABLE ScopingProjectLicenses (
    id                   INT IDENTITY(1,1) PRIMARY KEY,
    scoping_project_id   UNIQUEIDENTIFIER NOT NULL,
    catalog_license_id   INT NULL,
    custom_name          NVARCHAR(200) NULL,
    qty                  INT NOT NULL DEFAULT 0,
    unit_price_override  DECIMAL(10,2) NULL,
    billing_cycle        NVARCHAR(16) NOT NULL,      -- 'monthly' | 'one_time' — copied from catalog for catalog rows, free for custom rows
    comments             NVARCHAR(500) NULL,
    sort_order           INT NOT NULL DEFAULT 0,
    created_at           DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at           DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_ScopingProjectLicenses_project FOREIGN KEY (scoping_project_id)
        REFERENCES ScopingProjects(id) ON DELETE CASCADE,
    CONSTRAINT FK_ScopingProjectLicenses_catalog FOREIGN KEY (catalog_license_id)
        REFERENCES ScopeLicenseCatalog(id) ON DELETE NO ACTION,
    CONSTRAINT CHK_License_CatalogOrCustom CHECK (
        (catalog_license_id IS NOT NULL AND custom_name IS NULL) OR
        (catalog_license_id IS NULL AND custom_name IS NOT NULL)
    ),
    CONSTRAINT CHK_License_Qty CHECK (qty >= 0),
    CONSTRAINT CHK_License_Billing CHECK (billing_cycle IN ('monthly','one_time'))
);
CREATE INDEX IX_ScopingProjectLicenses_project ON ScopingProjectLicenses (scoping_project_id, sort_order);
```

**Design-Entscheidungen:**
- `qty = 0` ist erlaubt (User kann eine Zeile "ausschalten" ohne sie zu löschen) — `computeLicensingTotals` filtert qty=0 nicht raus, multipliziert aber mit 0 → Total=0.
- `unit_price_override` NULL = Katalog-Preis verwenden. Bei Custom-Zeilen ist `unit_price_override` PFLICHT (über App-Logik validiert, nicht DB-CHECK — die DB würde `qty>0 && custom_name IS NOT NULL && override IS NULL` nicht effizient blocken können).
- `ON DELETE CASCADE` für Projekt-FK (Lizenzen gehen mit dem Projekt weg).
- `ON DELETE NO ACTION` für Katalog-FK (Katalog-Lizenz darf nicht gelöscht werden, wenn sie irgendwo referenziert ist — stattdessen via `is_active=0` deaktivieren).

### Seed-Daten (Bootstrap-Lizenzen)

```sql
INSERT INTO ScopeLicenseCatalog (code, name, unit_price, billing_cycle, sort_order, description) VALUES
('BC_ESSENTIAL',    'D365 BC Essential',     70.00, 'monthly',  10, 'Per-user license, full BC core'),
('BC_PREMIUM',      'D365 BC Premium',      100.00, 'monthly',  20, 'Adds Service Mgmt + Manufacturing'),
('BC_TEAM_MEMBER',  'D365 BC Team Member',    8.00, 'monthly',  30, 'Light-user license'),
('BC_DEVICE',       'D365 BC Device',        40.00, 'monthly',  40, 'Shared shop-floor device');
```

Preise sind Platzhalter / typische US-Listenpreise — finale Werte updated User später manuell in der Datenbank. Wichtig ist die Existenz des Katalogs für die Smoke-Test-Auswahl.

---

## §2 Math

```typescript
// features/projektscoping/lib/licensing.ts

export type LicenseBillingCycle = 'monthly' | 'one_time';

export type LicenseLine = {
    id: number;
    name: string;                                    // resolved: catalog.name OR custom_name
    qty: number;
    effective_price: number;                         // override ?? catalog.unit_price
    billing_cycle: LicenseBillingCycle;
    is_custom: boolean;
    is_override: boolean;                            // true if effective_price !== catalog.unit_price
};

export type LicensingTotals = {
    lines: Array<LicenseLine & { line_total: number }>;
    total_monthly: number;
    total_annual: number;                            // = total_monthly × 12
    total_one_time: number;
    year_1_total: number;                            // = total_annual + total_one_time
    currency: 'USD' | 'EUR';
};

export function computeLicensingTotals(
    lines: LicenseLine[],
    region: 'US' | 'DE'
): LicensingTotals { ... }
```

**Formeln:**

```
line_total      = qty × effective_price
total_monthly   = Σ line_total for billing_cycle='monthly'
total_annual    = total_monthly × 12
total_one_time  = Σ line_total for billing_cycle='one_time'
year_1_total    = total_annual + total_one_time
currency        = region === 'US' ? 'USD' : 'EUR'
```

**No auto-merge** in Phase-2 `subtotal_cost`. Implementation + Lizenzen bleiben zwei sichtbar getrennte Blöcke im Right-Panel. Ein "Grand Total Year-1" wird unten im Panel als reine Display-Aggregation gezeigt (`implementation_total + year_1_total`), aber NICHT in der DB persistiert.

---

## §3 API

### GET `/api/projektscoping/license-catalog`

Returns: `{ licenses: ScopeLicenseCatalogRow[] }` — filtered by `is_active=1`, sorted by `sort_order`.

### GET `/api/projektscoping/projects/[id]`

Extended response: includes `licenses: ScopingProjectLicenseRow[]` (joined with catalog for `name`, `unit_price`, default `billing_cycle`).

### POST `/api/projektscoping/projects/[id]/licenses`

Body (Zod-validated):
```typescript
// Either catalog or custom:
{ catalog_license_id: number, qty: number, unit_price_override?: number | null, comments?: string }
// OR
{ custom_name: string, qty: number, unit_price_override: number, billing_cycle: 'monthly' | 'one_time', comments?: string }
```

Response: `{ license: ScopingProjectLicenseRow }`

### PATCH `/api/projektscoping/projects/[id]/licenses/[lineId]`

Body: any subset of `{ qty, unit_price_override (nullable), billing_cycle, custom_name, comments }`. Refuses to change `catalog_license_id` (delete + recreate instead).

Response: `{ license: ScopingProjectLicenseRow }`

### DELETE `/api/projektscoping/projects/[id]/licenses/[lineId]`

Response: `{ success: true }`

All endpoints follow the same auth + ownership-check pattern as Phase 2's section-PATCH endpoint.

---

## §4 UI Layout

### Lizenzen-Section im Accordion

- Unten im Scope-Accordion als zusätzlicher Eintrag mit grünem Border (`border-emerald-600`) zur visuellen Abgrenzung.
- Header zeigt Summary: `"4 Zeilen · $14.4k/Jahr + $2.0k einmalig"` (formatiert wie das Right-Panel).
- Body ist eine Tabelle:
  - Spalten: Lizenz-Name | Menge | Preis | Zyklus | Total | ⋯-Menü (Löschen)
  - **Inline-Edit** mit Debounce 500ms — gleicher Pattern wie [section-adjustment-input.tsx](features/projektscoping/components/section-adjustment-input.tsx)
  - Override-Preise gelb (`text-amber-400`) wenn `effective_price !== catalog.unit_price`
  - Custom-Zeilen mit Icon-Prefix (⚙) und freiem Namens-Feld
- Footer hat zwei Buttons:
  - **"+ Aus Katalog"** öffnet Modal-Picker mit Suche (Liste der aktiven Katalog-Lizenzen, Klick = Add mit qty=1, default-Preis, default-Zyklus)
  - **"+ Custom-Zeile"** appendet eine leere Inline-Row mit Focus auf Name-Input

### Right-Panel Summary-Block

Unter dem bestehenden Implementation-Block:

```
─────── LIZENZEN ───────
monatlich          $1.26k
jährlich (×12)     $15.2k
einmalig           $2.0k
─────────────────
Year-1 Lizenz      $17.2k

┌───────────────────────┐
│ YEAR-1 GESAMT         │
│ Impl. + Lizenzen $27.1k│
└───────────────────────┘
```

Wenn `licenses.length === 0` → ganzen Lizenz-Block ausblenden, Grand-Total nicht zeigen.

### State-Management

`ProjectDetailPage` State extended:
- `licenses: ScopingProjectLicenseRow[]`
- Callbacks: `addLicense`, `patchLicense(id, partial)`, `deleteLicense(id)` — alle hinten optimistisch (analog Section-Adjustment), bei Fehler `load()` zurück.

Licensing-Totals werden im Parent berechnet (`computeLicensingTotals(licenses, project.region)`) und sowohl an die Accordion-Section als auch an das Right-Panel als Prop übergeben.

---

## §5 Edge Cases

| Case | Verhalten |
|---|---|
| Katalog-Lizenz wird `is_active=0` gesetzt während Projekt sie referenziert | Zeile bleibt sichtbar (Read der vorhandenen Daten unverändert), aber im "+ Aus Katalog"-Picker erscheint sie nicht mehr |
| Region-Wechsel des Projekts | Trivial — Katalog ist global, nur das Currency-Symbol (`$` ↔ `€`) im Display ändert sich. Zahlen bleiben gleich |
| Custom-Zeile mit leerem Namen | API rejected (Zod `min(1)`), UI markiert das Feld rot |
| qty=0 | Erlaubt. Zeile bleibt sichtbar mit Total=0. Im Summary nicht versteckt |
| `unit_price_override` < 0 | API rejected (Zod `min(0)`) |
| Sehr große qty (z.B. 99999) | Erlaubt, aber Totals werden mit dem Currency-Formatter angezeigt (`$5.6m` → `$5599930` falls > 999k, fallback) |
| Delete während offline | Optimistisches UI-Update, bei API-Fail `load()` |

---

## §6 Out of Scope (für 3A)

- **FX-Konvertierung** zwischen Regions
- **Lizenz-Berechtigungsmatrix** (welche Lizenz erlaubt welches Modul) — Excel hat das auch nicht
- **Discount-Spalte** — kann via `unit_price_override` simuliert werden
- **PDF/Excel-Export** der Lizenz-Liste — kommt in Phase 3D (Migration/Export)
- **Multi-Currency-Projekte** (z.B. US-Implementation + DE-Lizenzen) — ein Projekt = eine Region = eine Currency
- **Lizenz-Validity-Period / Renewal-Dates** — out of scope, ist Sales/Mandat, nicht Scoping

---

## §7 Testing

### Unit-Tests

- `licensing.test.ts` — alle Math-Pfade (monthly-only, mixed, one_time-only, empty, qty=0, override)

### Smoke-Test (test-projektscoping.mjs erweitern)

Neue Asserts nach dem Budget-Check:

```
[7] Add catalog license + verify Year-1 total
  - Click "+ Aus Katalog" → Picker öffnet → klick erste Zeile → Modal schließt
  - Warte auf Lizenzen-Section: "1 Zeile · $X/Jahr"
  - Right-Panel: "Year-1 Lizenz" zeigt qty × price × 12
  - Edit qty → 5 → debounce → Total updated
  - Cleanup: Delete-Button
```

Erweitert auf 10 PASS-Asserts.

---

## §8 Migration

Migration 049 ist additiv: zwei neue Tabellen + Seed-Daten. Kein bestehendes Schema wird modifiziert. Rollout-safe.

Smoke-Test nach Migration:
```sql
SELECT COUNT(*) FROM ScopeLicenseCatalog;          -- expect: 4
SELECT * FROM ScopingProjectLicenses;              -- expect: 0 rows initially
```
