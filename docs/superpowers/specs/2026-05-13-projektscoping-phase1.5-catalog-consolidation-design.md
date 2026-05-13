# Projektscoping (Neues Projekt) — Phase 1.5 Design

**Datum:** 2026-05-13
**Status:** Draft → User-Review
**Scope:** Catalog-Konsolidierung — gemeinsamer Scope-Catalog für US und DE statt zwei getrennter Region-Catalogs
**Ursprung:** Erkenntnis während Phase-2-Brainstorm, dass die heutige Dual-Catalog-Struktur mehr Pflege erzwingt als sie Wert liefert. Phase 1.5 räumt das auf, bevor Phase 2 (Pricing-Engine) darauf aufsetzt.

---

## 1. Motivation

Phase 1 hat zwei getrennte Catalogs angelegt — einen mit `region='US'` (149 Items aus Excel `Scope & Estimate - v20.xlsm`) und einen mit `region='DE'` (15 Items minimal, ohne offizielle Excel-Referenz). Beide Catalogs duplizieren ~95 % derselben BC-Funktionen (Customer Management, Sales Order, Vendor Management etc.).

Die echte Regional-Trennung beschränkt sich auf eine Handvoll Items:

- **Nur US:** Sales Tax, 1099 Mgmt, einige US-spezifische Accelerators
- **Nur DE:** DATEV, UStVA, SEPA-Payment, evtl. ELSTER

Phase 1.5 ersetzt die Dual-Catalog-Struktur durch **einen gemeinsamen Catalog mit Region-Tag pro Item**. Dadurch:

- Items werden 1× gepflegt; neue BC-Funktionen erscheinen automatisch in beiden Regionen
- Admin-UI hat einen Tab statt einer Region-Auswahl
- Phase 2 (Pricing) muss nicht „pro Region" denken — Pricing-Math ist regionsunabhängig
- Cross-Region-Wiederverwendung wird trivial (DATEV taucht später ggf. auch in einem hybriden US/DE-Projekt auf — heute nicht möglich)

## 2. Phase-1.5-Scope

**In Scope:**

- Schema-Migration der drei Catalog-Tabellen: `region` raus, `applicable_regions` rein (nur Items)
- Daten-Merge der existierenden 149 US- + 15 DE-Items in einen gemeinsamen Catalog
- API-Anpassung: `GET /api/projektscoping/catalog` filtert weiterhin per Region (jetzt aber über `applicable_regions LIKE`), zusätzlich `?includeAllRegions=true` für Admin
- Admin-UI: Region-Tabs entfernen; neuer Region-Filter-Dropdown im Header; Item-Edit-Form bekommt Multi-Select „Applicable Regions"
- Projekt-Detail-View: Toggle „Alle Items anzeigen" als Escape-Hatch für hybride Projekte
- Migration testen, Phase-1-Funktionalität bleibt grün

**Out of Scope:**

- Neue Items über die existierenden 149+15 hinaus
- Currency-Conversion (Phase 2 zeigt USD/EUR — keine FX-Umrechnung)
- Neue Regionen (UK, FR, …) — Schema bleibt offen, aber nicht eingeführt
- Pricing-Logik (Phase 2)
- DE-Catalog inhaltlich anreichern — Phase-1.5-Acceptance läuft mit dem heutigen Minimum-Seed

## 3. Architektur-Übersicht

Drei Schichten, alle inkremental auf der existierenden Phase-1-Architektur:

1. **DB:** Migration 047 droppt `region`-Spalte aus Catalog-Tabellen, ersetzt UQ-Constraints, fügt `applicable_regions` auf Items hinzu, deduplicates DE-Daten gegen US.
2. **API:** Bestehende Catalog-Endpunkte parsen weiterhin `?region=US|DE`, intern aber als LIKE-Filter auf `applicable_regions`. Neuer Query-Parameter `?includeAllRegions=true` (Admin) und `?region=ANY` (Projekt-Toggle).
3. **UI:** Admin-Catalog-Übersicht entfernt Region-Tabs zugunsten eines Region-Filter-Dropdowns; Item-Edit-Form bekommt Region-Multi-Select. Projekt-Detail bekommt einen kleinen „Auch nicht-Region-Items zeigen"-Toggle.

## 4. Datenmodell

### 4.1 Schema-Änderung

**Vorher (Phase 1):**

```sql
ScopeCatalogGroups   (id, region, code, name, sort_order, is_active, ...)
                     UNIQUE (region, code)

ScopeCatalogSections (id, group_id, code, name, sort_order, default_multiplier, is_active, ...)
                     UNIQUE (group_id, code)

ScopeCatalogItems    (id, section_id, code, name, description, multiplier, default_in_scope, is_active, sort_order, ...)
                     UNIQUE (section_id, code)
```

**Nachher (Phase 1.5):**

```sql
ScopeCatalogGroups   (id, code, name, sort_order, is_active, ...)
                     UNIQUE (code)

ScopeCatalogSections (id, group_id, code, name, sort_order, default_multiplier, is_active, ...)
                     UNIQUE (group_id, code)         -- unverändert

ScopeCatalogItems    (id, section_id, code, name, description, multiplier, default_in_scope,
                      is_active, sort_order, applicable_regions, ...)
                     UNIQUE (section_id, code)        -- unverändert
```

Neue Spalte: `ScopeCatalogItems.applicable_regions NVARCHAR(16) NOT NULL DEFAULT 'US,DE'`.

- Werteset: `'US'`, `'DE'`, `'US,DE'`. Comma-Liste in einer Spalte; nur 3 Permutationen, kein Bedarf für eine Junction-Tabelle.
- Default für neue Items über Admin-UI: `'US,DE'` (universal-by-default).
- Filterung in der API: `WHERE applicable_regions LIKE '%US%'` bzw. `'%DE%'`. Effizient genug bei <1000 Catalog-Items.

`ScopingProjects.region` bleibt unverändert — es ist jetzt ein reines Projekt-Attribut, das (a) den Default-Filter für die Catalog-Items steuert und (b) die Währungs-Anzeige bestimmt (`'US' → USD`, `'DE' → EUR`).

### 4.2 Daten-Merge-Strategie

Heutige Catalog-Population (Phase 1):

- 6 Groups × region=US
- 2 Groups × region=DE (`record-to-report`, `cash-and-bank`) — beide Codes existieren auch in US
- 16 Sections × region=US (verteilt auf die 6 Groups)
- ~3 Sections × region=DE
- 149 Items × region=US
- 15 Items × region=DE

**Hinweis zum Phase-1-Schema:** `region` existiert nur auf `ScopeCatalogGroups`. Sections und Items „erben" die Region implizit über ihren Parent-Group (via `section.group_id → group.region` bzw. `item.section_id → section.group_id → group.region`). Die Migration nutzt diese Joins, um zu unterscheiden, welche Sections/Items „DE-stämmig" sind, solange `Groups.region` noch existiert.

Die Migration deduplizziert in **bottom-up-Reihenfolge** (Items → Sections → Groups), damit jede Ebene saubere Eltern-Verweise vorfindet und UQ-Constraints nicht verletzt werden:

**Schritt 0 — Spalte anlegen und Initialwerte setzen:**

- `applicable_regions NVARCHAR(16) NOT NULL DEFAULT 'US'` auf `ScopeCatalogItems` (Bootstrap-Default für vor-existierende Rows).
- UPDATE auf alle DE-stämmigen Items (via `item → section → group.region = 'DE'`) → `applicable_regions='DE'`.

**Schritt 1 — Items (Twin-Merge):**

- Identifiziere Item-Twins: DE-stämmige Items deren `code` mit einem US-Item übereinstimmt, das im Group-Twin (gleicher Group-`code`) im Section-Twin (gleicher Section-`code`) liegt.
- Pro Twin-Paar:
  1. Setze `applicable_regions='US,DE'` auf der US-Twin.
  2. UPDATE alle `ScopingProjectItems.catalog_item_id` von DE-Item-ID auf US-Item-ID (FK-Schutz vor dem DELETE).
  3. DELETE DE-Item.
- DE-Items ohne US-Twin: bleiben bestehen, `applicable_regions='DE'` (in Schritt 0 schon gesetzt).

**Schritt 2 — Sections (Twin-Merge):**

- Identifiziere Section-Twins: DE-stämmige Sections deren `code` mit einer US-Section im Group-Twin übereinstimmt.
- Pro Twin-Paar:
  1. UPDATE alle verbleibenden Items (die ohne US-Item-Twin in Schritt 1) auf die US-Section-ID.
  2. DELETE DE-Section.
- DE-Sections ohne US-Twin: bleiben bestehen.

**Schritt 3 — Groups (Twin-Merge):**

- Identifiziere Group-Twins: DE-Groups (`region='DE'`) deren `code` mit einer US-Group übereinstimmt.
- Pro Twin-Paar:
  1. UPDATE alle verbleibenden Sections (die ohne US-Section-Twin in Schritt 2) auf die US-Group-ID. Kollisionen können hier nicht mehr auftreten, weil Section-Code-Konflikte in Schritt 2 bereits aufgelöst wurden.
  2. DELETE DE-Group.
- DE-Groups ohne US-Twin: bleiben bestehen.

**Schritt 4 — Schema-Cleanup:**

- DROP `UQ_ScopeCatalogGroups_region_code`, DROP `region`-Spalte, ADD `UQ_ScopeCatalogGroups_code`.
- DROP des Bootstrap-Default-Constraints `'US'` auf `applicable_regions`, ADD neues Default `'US,DE'` für künftige neue Items aus dem Admin-UI.

**ScopingProjectItems-FK-Schutz:**

- Heute (kurz nach Phase-1-Release) gibt es vermutlich noch keine produktiven `ScopingProjectItems`-Rows. Die Migration ist trotzdem defensiv geschrieben — Schritt 1.2 biegt die FK auf die US-Twin um, *bevor* die DE-Twin gelöscht wird.

### 4.3 Migration 047 — SQL-Skizze

Die Migration folgt der bottom-up-Reihenfolge aus §4.2. SQL ist konzeptuell, nicht 1:1 copy-paste; der Implementierungs-Plan spezifiziert die exakten Statements inkl. Idempotenz-Guards und `GO`-Batch-Grenzen.

```sql
-- Schritt 0: Spalte anlegen + DE-Items markieren
ALTER TABLE ScopeCatalogItems
  ADD applicable_regions NVARCHAR(16) NOT NULL
  CONSTRAINT DF_ScopeCatalogItems_applicable_regions_bootstrap DEFAULT 'US' WITH VALUES;

UPDATE i SET i.applicable_regions = 'DE'
  FROM ScopeCatalogItems i
  INNER JOIN ScopeCatalogSections s ON s.id = i.section_id
  INNER JOIN ScopeCatalogGroups   g ON g.id = s.group_id
  WHERE g.region = 'DE';

-- Schritt 1: Item-Twins mergen (US-Twin behalten, DE-Twin löschen)
WITH item_twins AS (
    SELECT de_i.id AS de_id, us_i.id AS us_id
    FROM ScopeCatalogItems de_i
    INNER JOIN ScopeCatalogSections de_s ON de_s.id = de_i.section_id
    INNER JOIN ScopeCatalogGroups   de_g ON de_g.id = de_s.group_id AND de_g.region = 'DE'
    INNER JOIN ScopeCatalogGroups   us_g ON us_g.code = de_g.code AND us_g.region = 'US'
    INNER JOIN ScopeCatalogSections us_s ON us_s.group_id = us_g.id AND us_s.code = de_s.code
    INNER JOIN ScopeCatalogItems    us_i ON us_i.section_id = us_s.id AND us_i.code = de_i.code
)
UPDATE i SET i.applicable_regions = 'US,DE'
  FROM ScopeCatalogItems i INNER JOIN item_twins t ON i.id = t.us_id;

UPDATE pi SET pi.catalog_item_id = t.us_id
  FROM ScopingProjectItems pi INNER JOIN item_twins t ON pi.catalog_item_id = t.de_id;

DELETE i FROM ScopeCatalogItems i INNER JOIN item_twins t ON i.id = t.de_id;

-- Schritt 2: Section-Twins mergen (verbleibende DE-Items auf US-Section umpointen, DE-Section löschen)
WITH section_twins AS (
    SELECT de_s.id AS de_id, us_s.id AS us_id
    FROM ScopeCatalogSections de_s
    INNER JOIN ScopeCatalogGroups   de_g ON de_g.id = de_s.group_id AND de_g.region = 'DE'
    INNER JOIN ScopeCatalogGroups   us_g ON us_g.code = de_g.code AND us_g.region = 'US'
    INNER JOIN ScopeCatalogSections us_s ON us_s.group_id = us_g.id AND us_s.code = de_s.code
)
UPDATE i SET i.section_id = t.us_id
  FROM ScopeCatalogItems i INNER JOIN section_twins t ON i.section_id = t.de_id;

DELETE s FROM ScopeCatalogSections s INNER JOIN section_twins t ON s.id = t.de_id;

-- Schritt 3: Group-Twins mergen (verbleibende DE-Sections auf US-Group umpointen, DE-Group löschen)
WITH group_twins AS (
    SELECT de_g.id AS de_id, us_g.id AS us_id
    FROM ScopeCatalogGroups de_g
    INNER JOIN ScopeCatalogGroups us_g ON us_g.code = de_g.code AND us_g.region = 'US'
    WHERE de_g.region = 'DE'
)
UPDATE s SET s.group_id = t.us_id
  FROM ScopeCatalogSections s INNER JOIN group_twins t ON s.group_id = t.de_id;

DELETE g FROM ScopeCatalogGroups g INNER JOIN group_twins t ON g.id = t.de_id;

-- Schritt 4: Schema-Cleanup
ALTER TABLE ScopeCatalogGroups DROP CONSTRAINT UQ_ScopeCatalogGroups_region_code;
ALTER TABLE ScopeCatalogGroups DROP COLUMN region;
ALTER TABLE ScopeCatalogGroups ADD CONSTRAINT UQ_ScopeCatalogGroups_code UNIQUE (code);

-- Default-Constraint umbenennen: Bootstrap 'US' → produktiv 'US,DE' für neue Items
ALTER TABLE ScopeCatalogItems
  DROP CONSTRAINT DF_ScopeCatalogItems_applicable_regions_bootstrap;
ALTER TABLE ScopeCatalogItems
  ADD CONSTRAINT DF_ScopeCatalogItems_applicable_regions DEFAULT 'US,DE' FOR applicable_regions;
```

Idempotenz im Implementierungs-Plan: Schritt 0 wird durch `IF COL_LENGTH('dbo.ScopeCatalogItems','applicable_regions') IS NULL` geschützt; alle anderen Schritte sind durch die Twin-Selektion (joint nur was existiert) natürlich idempotent. Schritte werden durch `GO` separiert für Per-Batch-Reporting.

## 5. API

Bestehende Routes bleiben in Signatur und Verhalten kompatibel:

```text
GET /api/projektscoping/catalog?region=US
  → liefert Items wo applicable_regions LIKE '%US%'

GET /api/projektscoping/catalog?region=DE
  → liefert Items wo applicable_regions LIKE '%DE%'

GET /api/projektscoping/catalog?region=US&includeAllRegions=true
  → liefert ALLE Items (für Projekt-Detail-Toggle „Alle Items zeigen")

GET /api/projektscoping/catalog?includeInactive=true
  → unverändert (Admin)
```

Admin-Catalog-Endpunkte (`/catalog/groups`, `/catalog/sections`, `/catalog/items`) ignorieren den `region`-Param weiterhin oder nutzen ihn nicht — sie operieren auf der ganzen Tabelle, gefiltert nur durch `is_active`.

`POST /catalog/items` und `PATCH /catalog/items/[id]` akzeptieren das neue Feld `applicable_regions`:

```text
applicable_regions: z.enum(['US', 'DE', 'US,DE']).default('US,DE')
```

`POST /catalog/groups` und `POST /catalog/sections` haben **keinen** `region`-Param mehr — Groups und Sections sind regions-unabhängige Struktur. (Backwards-compat: wenn der Param kommt, wird er still ignoriert.)

## 6. UI / Komponenten

### 6.1 Admin Catalog-Übersicht (`/settings/scope-catalog`)

- **Vorher:** Region-Tabs (US | DE) oben.
- **Nachher:** Kein Region-Tab. Stattdessen ein Filter-Dropdown im Header neben „Inaktive anzeigen": **„Region-Filter: US | DE | Universal | Alle"** (Default: Alle).
  - „US" → Items mit `applicable_regions LIKE '%US%'`
  - „DE" → Items mit `applicable_regions LIKE '%DE%'`
  - „Universal" → Items mit `applicable_regions = 'US,DE'`
  - „Alle" → kein Filter

### 6.2 Admin Item-Edit-Form

Neues Feld: **„Applicable Regions"** als Checkbox-Gruppe oder Multi-Select:

```text
☐ US    ☐ DE
```

Mindestens eine muss gewählt sein (Zod-Validation). Mapping:
- nur US → `'US'`
- nur DE → `'DE'`
- beide → `'US,DE'`
- keine → Validation-Fehler

### 6.3 Projekt-Detail-View

- Standardverhalten unverändert: Catalog wird nach `project.region` gefiltert.
- Neuer kleiner Toggle im Header-Strip (rechts neben dem Counter): **„Alle Items zeigen"** — schaltet das Filtering aus, alle Catalog-Items werden gerendert (Escape-Hatch für hybride Projekte).
- Items mit nicht-passender Region bekommen einen kleinen „[andere Region]"-Badge.

### 6.4 i18n-Strings

Neue Strings unter `Projektscoping.admin`:

```text
regionFilter.label: "Region"
regionFilter.all: "Alle"
regionFilter.us: "US"
regionFilter.de: "DE"
regionFilter.universal: "Universal"
applicableRegions.label: "Applicable Regions"
applicableRegions.us: "US"
applicableRegions.de: "DE"
```

Neue Strings unter `Projektscoping.detail`:

```text
showAllRegions: "Alle Items zeigen"
otherRegionBadge: "andere Region"
```

## 7. Permissions

Unverändert. Phase 1 Permissions-Model gilt 1:1.

## 8. Edge-Cases

- **Existierende `ScopingProjectItems`-Rows verweisen auf eine DE-Item-Row, die per Merge gelöscht wird:** Die Migration biegt die FK vorher um (siehe §4.3 Schritt 1).
- **Admin setzt ein Item versehentlich auf 0 Regionen:** Zod-Validation lehnt ab (`min(1)`).
- **PM aktiviert „Alle Items zeigen" und togglt ein DE-Item in einem US-Projekt:** Wird wie jedes andere Item behandelt — gespeichert in `ScopingProjectItems`, im Counter mitgezählt. Sinnvoll für hybride Projekte; kein Fehlverhalten.
- **Catalog-Item-Soft-Delete:** weiterhin per `is_active=0`. Region-Status davon unabhängig.

## 9. Testing & Verifikation

- Smoke-Test `test-projektscoping.mjs` läuft unverändert grün. Erwartet 149 Items auf US-Projekt (die `US`+`US,DE`-Items zusammen).
- **Spezifische Manual-Test-Checkliste:**
  1. Vor Migration: DB-Snapshot der Catalog-Tabellen (Item-Count pro Region, Group/Section-Count).
  2. Migration ausführen, Erfolg = 0 Errors in Migrate-Response.
  3. `SELECT COUNT(*) FROM ScopeCatalogItems WHERE applicable_regions LIKE '%US%'` → erwartet 149.
  4. `SELECT COUNT(*) FROM ScopeCatalogItems WHERE applicable_regions LIKE '%DE%'` → erwartet 15 (oder mehr, wenn US-Items mit DE-Twin als 'US,DE' gemerged wurden — wahrscheinlich aber 0 Twins bei der heutigen DE-Seed-Auswahl).
  5. `GET /api/projektscoping/catalog?region=US` liefert 149 Items.
  6. `GET /api/projektscoping/catalog?region=DE` liefert die 15 DE-Items.
  7. Admin-Page zeigt einheitlichen Catalog mit Region-Filter im Header.
  8. Item-Edit-Form speichert `applicable_regions` korrekt.
  9. Projekt-Detail-Toggle „Alle Items zeigen" zeigt zusätzliche Items + Badge.

## 10. Migration & Rollout

1. **Migration 047** schreiben, lokal gegen `nexus-prod` (CLAUDE.md: lokal nutzt prod-DB) testen.
2. **PR mit Code-Änderungen** (Admin-UI, API-Filter, i18n).
3. **Merge + Prod-Deploy.**
4. **Migrate auf Prod** per `POST /api/migrate?file=047_projektscoping_catalog_consolidate.sql`.
5. **Verify** über Smoke-Test (`test-projektscoping.mjs https://rsm-nxs-prd-8r2.azurewebsites.net`).
6. Phase 2 (Pricing) baut darauf auf — keine `region`-Verzweigungen mehr nötig.

## 11. Zod-Schema-Anpassungen

```ts
// features/projektscoping/lib/schemas.ts

export const ApplicableRegionsSchema = z.enum(['US', 'DE', 'US,DE']);

// Existing schemas adjusted:
export const CreateCatalogItemInput = z.object({
    section_id: z.number().int().positive(),
    code: z.string().min(1).max(128).regex(CodeRegex),
    name: z.string().min(1).max(255),
    description: z.string().nullable().optional(),
    multiplier: z.number().min(0).max(10),
    default_in_scope: z.boolean().default(false),
    sort_order: z.number().int().min(0).default(0),
    applicable_regions: ApplicableRegionsSchema.default('US,DE'),
});

// Remove region from CreateCatalogGroupInput entirely.
```

## 12. Folgende Phasen (Referenz)

- **Phase 2:** Pricing-Engine — Tagessatz pro Projekt, Section-Standard + Adjustment, Complexity-Multiplier, Admin Fee.
- **Phase 3+:** Wie in Phase-1-Spec §14.
