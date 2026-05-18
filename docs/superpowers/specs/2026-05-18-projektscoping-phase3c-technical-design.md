# Projektscoping Phase 3C — Technical (Modifications) Design

**Status:** Spec — 2026-05-18
**Sequence:** 1 ✅ → 1.5 ✅ → 2 ✅ → 3A ✅ → **3C (this)** → 3B (Accelerators) → 3D (Migration/Export)

## Goal

Excel-Parity der **Technical-Modifications-Liste**: Eine Liste von Custom-Development-Zeilen pro Projekt (z.B. "Flat file mapping", "Salesforce integration"), jede mit `name` / `days` / `type` / `description`. Die Days addieren sich zum Implementation-Budget und unterliegen derselben Admin-Fee-Math wie alle anderen Tage.

## Architecture

- **Eine neue Tabelle** `ScopingProjectModifications` (additive Migration 050).
- **Pure-Function** `computeModificationsTotals()` in `features/projektscoping/lib/modifications.ts`.
- **Math-Integration:** Total-Mod-Days fließen ins `subtotal_days` ein → Admin-Fee × 1.05 wirkt drauf wie auf Scope-Items.
- **UI:** Separates **Tab** über URL-Sub-Route `/projektscoping/[id]/technical`. Ein einfacher Link-basierter Tab-Switcher ("Scope" / "Technical") am Top der Detail-Seite.
- **Inline-Edit** mit Debounce 500ms (gleicher Pattern wie Phase 2 Section-Adjustment + Phase 3A Licensing).
- **Bewusst out-of-scope:** Die Excel-"General Interface Updates"-Auto-Row (= Σ Funktional-Tage × Industry-Technical-%) wird hier NICHT gebaut. Voraussetzung wäre Industry als Dropdown (Variante B), das ist ein eigenes Refactor.

---

## §1 Datenmodell — Migration 050

```sql
CREATE TABLE ScopingProjectModifications (
    id                  INT IDENTITY(1,1) PRIMARY KEY,
    scoping_project_id  INT NOT NULL,
    name                NVARCHAR(200) NOT NULL,
    type                NVARCHAR(32) NOT NULL,         -- 'modification' | 'integration' | 'customization' | 'configuration'
    days                DECIMAL(8,2) NOT NULL DEFAULT 0,
    description         NVARCHAR(1000) NULL,
    sort_order          INT NOT NULL DEFAULT 0,
    created_at          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_ScopingProjectModifications_project FOREIGN KEY (scoping_project_id)
        REFERENCES ScopingProjects(id) ON DELETE CASCADE,
    CONSTRAINT CHK_Modification_Type CHECK (type IN ('modification','integration','customization','configuration')),
    CONSTRAINT CHK_Modification_Days CHECK (days >= 0)
);
CREATE INDEX IX_ScopingProjectModifications_project ON ScopingProjectModifications (scoping_project_id, sort_order);
```

**Decisions:**
- `type` als CHECK-Constraint statt eigene Lookup-Tabelle — kleine, stabile Auswahl, 4 Excel-Werte.
- `days >= 0` enforced, aber `days = 0` erlaubt (Zeile als TBD-Platzhalter halten).
- Keine Default-Modifications gesellt (anders als Phase 3A Licensing) — User starten mit leerer Liste pro Projekt.

---

## §2 Math — `computeModificationsTotals()`

```typescript
// features/projektscoping/lib/modifications.ts

export type ModificationType = 'modification' | 'integration' | 'customization' | 'configuration';

export type Modification = {
    id: number;
    name: string;
    type: ModificationType;
    days: number;
    description: string | null;
    sort_order: number;
};

export type ModificationsTotals = {
    total_days: number;                 // Σ days
    by_type: Record<ModificationType, number>;
    total_cost: number | null;          // = total_days × day_rate (null when day_rate null)
};

export function computeModificationsTotals(
    mods: Modification[],
    dayRate: number | null,
): ModificationsTotals { ... }
```

**Math:**
- `total_days = Σ mods.days` (kein Multiplier, keine Complexity — Excel macht's auch nicht für Technical-Zeilen)
- `by_type[t] = Σ mods.days where mods.type === t` (für die Right-Panel-Aufschlüsselung)
- `total_cost = total_days × day_rate` (null wenn day_rate null)

**Integration mit `computeBudget()`:**
Die Modifications-Days fließen als zusätzliche Sektion ins bestehende `BudgetResult` ein — entweder
- (a) als virtuelle Section in `result.sections` (auf gleicher Stufe wie "Sales / AR" etc.) — Admin-Fee wirkt automatisch, oder
- (b) als separater Block, der explizit ins `subtotal_days` / `subtotal_cost` summiert wird.

→ Decision: **(b)** — sauberer separat, weil Modifications keine Catalog-Section sind und keine Complexity-Multiplier haben. `computeBudget` bekommt einen optionalen `modificationDays`-Parameter, der zum subtotal addiert wird. Admin-Fee wirkt darauf (× 1.05).

---

## §3 API

### GET `/api/projektscoping/projects/[id]/modifications`

Returns: `{ modifications: ModificationRow[] }`.

### POST `/api/projektscoping/projects/[id]/modifications`

Body (Zod):
```typescript
{
    name: z.string().min(1).max(200),
    type: z.enum(['modification','integration','customization','configuration']),
    days: z.number().min(0).max(9999.99),
    description: z.string().max(1000).nullable().optional(),
}
```

Response: `{ modification: ModificationRow }`.

### PATCH `/api/projektscoping/projects/[id]/modifications/[modId]`

Body: any subset of `{ name, type, days, description }`. Response: `{ modification }`.

### DELETE `/api/projektscoping/projects/[id]/modifications/[modId]`

Response: `{ ok: true }`.

### Existing GET `/api/projektscoping/projects/[id]` extended

`getScopingProject` returns `{ project, items, sections, licenses, modifications }`.

---

## §4 UI Layout

### Tab-Navigation

Auf beiden Tabs (Scope + Technical) wird oben — direkt unter `<ProjectHeader>` — eine Link-basierte Tab-Leiste gerendert:

```
┌─ Stammdaten / Header ─┐
│ Project: ABC          │
└───────────────────────┘
┌─ Scope │ Technical ───┐    ← Tabs (Active-Tab unterstrichen, emerald-400)
└───────────────────────┘
```

Implementation: ein kleines `<ProjectTabs activeTab="scope" projectId={n} />`-Component, das zwei `<Link>`s rendert mit Active-State via `usePathname()`.

### Technical-Tab (`/projektscoping/[id]/technical`)

Layout analog Scope-Tab, aber Body ist eine Tabelle:

| Name | Type | Days | Description | ⋯ |
|---|---|---|---|---|
| Flat file mapping | Integration | 2 | "Optimize Edit-in-Excel flat file mappings…" | 🗑 |
| Power BI dashboard | Customization | 5 | "Custom Sales dashboards for…" | 🗑 |

- **Name:** Inline-Edit, Freitext (Debounce 500ms).
- **Type:** `<select>` mit 4 Werten (Modification / Integration / Customization / Configuration).
- **Days:** Number-Input, Decimal, Debounce 500ms.
- **Description:** Inline-Edit Freitext (oder Popover für mehrzeilig — analog zu existing `ScopeCommentPopover`).
- **⋯:** Delete-Button mit `confirm()`-Dialog.

Footer: ein "**+ Zeile**"-Button (anders als Phase 3A: ein Button reicht, weil's keinen Katalog gibt). Default-Werte: name="Neue Modifikation", type="modification", days=0.

### Right-Panel auf Technical-Tab

Sticky-Aside (gleiche Höhe/Position wie Scope-Tab) mit:
- Project-Inputs (Tagessatz / Complexity / Admin-Fee) — **synced** mit Scope-Tab
- "Technical-Modifications"-Block:
  ```
  ─── TECHNICAL ───
  Modifications:    2d   $1.6k
  Integrations:     5d   $4.0k
  ──────────
  Subtotal:         7d   $5.6k
  Admin-Fee 5%:           $280
  ──────────
  Total Technical:  7d   $5.88k
  ```
- **Combined Year-1-Total**-Card am Boden:
  ```
  ┌───────────────────────────────┐
  │ YEAR-1 GESAMT                 │
  │ Implementation + Technical +  │
  │ Lizenzen              $X.Xk   │
  └───────────────────────────────┘
  ```

### Cross-Tab-Sync

Beide Tabs sehen dieselben Project-Header-Inputs (Tagessatz/Complexity). Wenn User auf Tab "Scope" Tagessatz=800 setzt und zurück zu "Technical" geht, ist es persistiert. Wird natürlich serverseitig getragen — kein Cross-Tab-Live-Sync nötig (Tab-Switch lädt frisch).

---

## §5 Edge Cases

| Case | Verhalten |
|---|---|
| Leere Modifications-Liste | Right-Panel-Technical-Block wird **versteckt** (wie Lizenzen-Block bei `licenses.length === 0`). Keine Tab-Anzeige verändert sich. |
| `days = 0` | Erlaubt — Zeile als Platzhalter ("noch zu schätzen"). Total bleibt korrekt. |
| Sehr großer `days` (z.B. 500) | Erlaubt (CHECK ≥ 0 only). UI zeigt's mit Standard-Formatter. Day-Rate × 500 könnte > $999k werden → Formatter muss "$X.XM" können (Phase 3A endete bei "$X.Xk"). |
| Name leer | API rejected (Zod min 1). UI markiert das Feld rot. |
| Type ungültig | API rejected. UI hat festen Dropdown — kein Free-Input. |

**$X.XM-Formatter:** Erweitere `fmtCurrency` in einer gemeinsamen Helper-Datei (z.B. `features/projektscoping/lib/format.ts`), damit alle Right-Panel-Blocks (Scope, Technical, Licensing) konsistent sind. Refactor-Risiko: minimal, betrifft 3 Files.

---

## §6 Out of Scope (für 3C)

- **Auto-Row "General Interface Updates"** (= Σ Funktional-Tage × Industry-Technical-%) — braucht erst Industry-Dropdown (Variante B in der Brainstorm-Diskussion).
- **Modifications-Catalog** (vordefinierte Templates, analog Lizenzen-Katalog) — nicht in Excel vorhanden, User tippt frei.
- **Hours-Spalte** (Excel hat eine Hours-Column = days × 8). Wir zeigen nur Days, weil Day-Rate die natürliche Currency-Achse ist und Hours redundant wäre.
- **Type-spezifische Multiplier** (z.B. "Integration ist teurer") — Excel macht's nicht.

---

## §7 Testing

### Unit-Tests (`modifications.test.ts`)

- Empty input → total_days=0, total_cost=0 (oder null bei day_rate null), by_type alle 0
- Mixed types → correct by_type aggregation
- day_rate=null → total_cost=null
- Negative days nicht erlaubt (DB CHECK fängt's, aber Function tolerates 0+)

### Smoke-Test (`test-projektscoping.mjs` erweitert)

Neue Section nach [7] Licenses, vor [6] Archive:

```
[8] Technical-Tab — add modification + verify subtotal increase
  - Navigate zu /projektscoping/[id]/technical
  - "+ Zeile" → leere Row appears
  - Set name="Smoke-Test-Mod", type="integration", days=3
  - Verify Right-Panel-Block "Technical" zeigt 3d × $800 = $2.4k
  - Verify Combined Year-1-Total card zeigt höheren Wert als auf Scope-Tab
  - Cleanup: zurück zu Scope-Tab, archive
```

Erweitert auf 11+ PASS-Asserts.

---

## §8 Migration / Rollout

Migration 050 ist additiv: eine neue Tabelle, kein bestehendes Schema modifiziert. Rollout-safe.

Smoke nach Migration:
```sql
SELECT COUNT(*) FROM ScopingProjectModifications;  -- expect: 0 (no seed)
```
