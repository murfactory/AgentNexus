# Projektscoping Phase 1.5 — Catalog Consolidation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Konsolidiere den dual US/DE Scope-Catalog in einen gemeinsamen Catalog mit per-Item `applicable_regions`-Tag — droppt `region`-Spalte aus Groups, deduplicates Items/Sections/Groups bottom-up, behält `ScopingProjects.region` als reines Projekt-Attribut für Currency + Default-Filter.

**Architecture:** Eine Migration 047 modifiziert das Schema und deduplicates Daten in einer Transaktion (bottom-up: Items → Sections → Groups, damit UQ-Constraints nicht brechen). API-Endpoints lesen weiter per Region (per LIKE-Filter auf `applicable_regions`). Admin-UI tauscht Region-Tabs gegen einen Filter-Dropdown.

**Tech Stack:** Azure SQL (mssql), Next.js 15 App Router, next-intl, Zod, Tailwind, Playwright (Smoke-Test).

**Spec:** [docs/superpowers/specs/2026-05-13-projektscoping-phase1.5-catalog-consolidation-design.md](docs/superpowers/specs/2026-05-13-projektscoping-phase1.5-catalog-consolidation-design.md)

---

## File Structure

**Create:**
- `shared/lib/db/migrations/047_projektscoping_catalog_consolidate.sql` — Migration

**Modify:**
- `app/api/projektscoping/catalog/route.ts` — Filter per applicable_regions, new `?includeAllRegions=true` param
- `app/api/projektscoping/catalog/groups/route.ts` — POST: kein `region`-Param mehr akzeptieren (silently ignore)
- `app/api/projektscoping/catalog/sections/route.ts` — unverändert (sections hatten nie ein region-Feld)
- `app/api/projektscoping/catalog/items/route.ts` — POST: `applicable_regions` validation
- `app/api/projektscoping/catalog/items/[id]/route.ts` — PATCH: `applicable_regions` Update
- `shared/lib/db/projektscoping-client.ts` — Drop `region` from `ScopeCatalogGroupRow`, add `applicable_regions` to `ScopeCatalogItemRow`; update queries; new param `includeAllRegions` in `getCatalogTree()`
- `features/projektscoping/lib/schemas.ts` — Drop `region` from `CreateCatalogGroupInput`/`UpdateCatalogGroupInput`, add `applicable_regions` to Item-Schemas
- `features/projektscoping/lib/types.ts` — Mirror DB-Type changes
- `features/projektscoping/lib/api-client.ts` — `catalogApi.tree()` signature
- `features/projektscoping/components/admin/catalog-overview.tsx` — Replace region-Tabs with filter-Dropdown
- `features/projektscoping/components/admin/catalog-items-tab.tsx` — Honor filter
- `features/projektscoping/components/admin/catalog-item-form.tsx` — Multi-select for applicable_regions
- `features/projektscoping/components/project-detail-page.tsx` — Toggle "Alle Items zeigen"
- `messages/de.json` + `messages/en.json` — new i18n strings under `Projektscoping.admin.regionFilter` and `Projektscoping.detail.showAllRegions`
- `test-projektscoping.mjs` — Smoke-Test bleibt grün, ggf. Region-Tabs durch Filter-Dropdown ersetzen

---

## Task 1: Write Migration 047

**Files:**

- Create: `shared/lib/db/migrations/047_projektscoping_catalog_consolidate.sql`

- [ ] **Step 1: Write the migration file**

```sql
-- Migration 047: Projektscoping Catalog Consolidation (Phase 1.5)
-- Drops region column from Groups, adds applicable_regions to Items,
-- deduplicates DE-stämmige rows against US-twins bottom-up
-- (Items → Sections → Groups) to avoid UQ violations.
-- See: docs/superpowers/specs/2026-05-13-projektscoping-phase1.5-catalog-consolidation-design.md

-- =============================================
-- Schritt 0: Spalte anlegen + DE-Items markieren
-- =============================================
IF COL_LENGTH('dbo.ScopeCatalogItems', 'applicable_regions') IS NULL
BEGIN
    ALTER TABLE ScopeCatalogItems
      ADD applicable_regions NVARCHAR(16) NOT NULL
      CONSTRAINT DF_ScopeCatalogItems_applicable_regions_bootstrap DEFAULT 'US' WITH VALUES;
    PRINT 'Added applicable_regions column';
END
ELSE
    PRINT 'applicable_regions already exists -- skipped';
GO

IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
BEGIN
    UPDATE i SET i.applicable_regions = 'DE'
      FROM ScopeCatalogItems i
      INNER JOIN ScopeCatalogSections s ON s.id = i.section_id
      INNER JOIN ScopeCatalogGroups   g ON g.id = s.group_id
      WHERE g.region = 'DE';
    PRINT 'Marked DE-only items';
END
GO

-- =============================================
-- Schritt 1: Item-Twins mergen
-- =============================================
IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
BEGIN
    DECLARE @item_twins TABLE (de_id INT, us_id INT);
    INSERT INTO @item_twins (de_id, us_id)
        SELECT de_i.id, us_i.id
        FROM ScopeCatalogItems de_i
        INNER JOIN ScopeCatalogSections de_s ON de_s.id = de_i.section_id
        INNER JOIN ScopeCatalogGroups   de_g ON de_g.id = de_s.group_id AND de_g.region = 'DE'
        INNER JOIN ScopeCatalogGroups   us_g ON us_g.code = de_g.code AND us_g.region = 'US'
        INNER JOIN ScopeCatalogSections us_s ON us_s.group_id = us_g.id AND us_s.code = de_s.code
        INNER JOIN ScopeCatalogItems    us_i ON us_i.section_id = us_s.id AND us_i.code = de_i.code;

    UPDATE i SET i.applicable_regions = 'US,DE'
      FROM ScopeCatalogItems i INNER JOIN @item_twins t ON i.id = t.us_id;

    UPDATE pi SET pi.catalog_item_id = t.us_id
      FROM ScopingProjectItems pi INNER JOIN @item_twins t ON pi.catalog_item_id = t.de_id;

    DELETE i FROM ScopeCatalogItems i INNER JOIN @item_twins t ON i.id = t.de_id;
    PRINT 'Merged item-twins';
END
GO

-- =============================================
-- Schritt 2: Section-Twins mergen
-- =============================================
IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
BEGIN
    DECLARE @section_twins TABLE (de_id INT, us_id INT);
    INSERT INTO @section_twins (de_id, us_id)
        SELECT de_s.id, us_s.id
        FROM ScopeCatalogSections de_s
        INNER JOIN ScopeCatalogGroups   de_g ON de_g.id = de_s.group_id AND de_g.region = 'DE'
        INNER JOIN ScopeCatalogGroups   us_g ON us_g.code = de_g.code AND us_g.region = 'US'
        INNER JOIN ScopeCatalogSections us_s ON us_s.group_id = us_g.id AND us_s.code = de_s.code;

    UPDATE i SET i.section_id = t.us_id
      FROM ScopeCatalogItems i INNER JOIN @section_twins t ON i.section_id = t.de_id;

    DELETE s FROM ScopeCatalogSections s INNER JOIN @section_twins t ON s.id = t.de_id;
    PRINT 'Merged section-twins';
END
GO

-- =============================================
-- Schritt 3: Group-Twins mergen
-- =============================================
IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
BEGIN
    DECLARE @group_twins TABLE (de_id INT, us_id INT);
    INSERT INTO @group_twins (de_id, us_id)
        SELECT de_g.id, us_g.id
        FROM ScopeCatalogGroups de_g
        INNER JOIN ScopeCatalogGroups us_g ON us_g.code = de_g.code AND us_g.region = 'US'
        WHERE de_g.region = 'DE';

    UPDATE s SET s.group_id = t.us_id
      FROM ScopeCatalogSections s INNER JOIN @group_twins t ON s.group_id = t.de_id;

    DELETE g FROM ScopeCatalogGroups g INNER JOIN @group_twins t ON g.id = t.de_id;
    PRINT 'Merged group-twins';
END
GO

-- =============================================
-- Schritt 4: Schema-Cleanup
-- =============================================
IF EXISTS (SELECT 1 FROM sys.objects WHERE name = 'UQ_ScopeCatalogGroups_region_code' AND type = 'UQ')
    ALTER TABLE ScopeCatalogGroups DROP CONSTRAINT UQ_ScopeCatalogGroups_region_code;

IF COL_LENGTH('dbo.ScopeCatalogGroups', 'region') IS NOT NULL
    ALTER TABLE ScopeCatalogGroups DROP COLUMN region;

IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE name = 'UQ_ScopeCatalogGroups_code' AND type = 'UQ')
    ALTER TABLE ScopeCatalogGroups ADD CONSTRAINT UQ_ScopeCatalogGroups_code UNIQUE (code);
GO

-- =============================================
-- Schritt 5: Default-Constraint von 'US' auf 'US,DE' umstellen
-- =============================================
IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_ScopeCatalogItems_applicable_regions_bootstrap')
    ALTER TABLE ScopeCatalogItems DROP CONSTRAINT DF_ScopeCatalogItems_applicable_regions_bootstrap;

IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_ScopeCatalogItems_applicable_regions')
    ALTER TABLE ScopeCatalogItems
      ADD CONSTRAINT DF_ScopeCatalogItems_applicable_regions DEFAULT 'US,DE' FOR applicable_regions;
GO
```

- [ ] **Step 2: Verify SQL syntax locally**

Open the file in SQL Server Management Studio or Azure Data Studio, syntax-check (don't execute yet). Or run a dry validation: paste the content into `sqlcmd -i -` with a comment-out wrapper if available. Expected: zero parser errors.

- [ ] **Step 3: Commit migration**

```bash
git add shared/lib/db/migrations/047_projektscoping_catalog_consolidate.sql
git commit -m "feat(projektscoping): migration 047 — catalog consolidation"
```

---

## Task 2: Update DB-Helper Types and Queries

**Files:**

- Modify: `shared/lib/db/projektscoping-client.ts`

- [ ] **Step 1: Update `ScopeCatalogGroupRow` type — drop region**

Locate the interface:

```ts
export interface ScopeCatalogGroupRow {
    id: number;
    region: 'US' | 'DE';   // ← remove this line
    code: string;
    name: string;
    sort_order: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}
```

Remove the `region` field. The type should now have id/code/name/sort_order/is_active/created_at/updated_at only.

- [ ] **Step 2: Update `ScopeCatalogItemRow` — add applicable_regions**

Locate the interface and add the field:

```ts
export interface ScopeCatalogItemRow {
    id: number;
    section_id: number;
    code: string;
    name: string;
    description: string | null;
    multiplier: number;
    default_in_scope: boolean;
    is_active: boolean;
    sort_order: number;
    applicable_regions: 'US' | 'DE' | 'US,DE';   // ← add this
    created_at: string;
    updated_at: string;
}
```

- [ ] **Step 3: Update `getCatalogTree()` signature and queries**

Find `getCatalogTree(region, includeInactive)`. Change signature:

```ts
export async function getCatalogTree(
    region: 'US' | 'DE',
    includeInactive: boolean = false,
    includeAllRegions: boolean = false,
): Promise<{
    groups: ScopeCatalogGroupRow[];
    sections: ScopeCatalogSectionRow[];
    items: ScopeCatalogItemRow[];
}>
```

Rewrite the three SQL queries to not filter by `g.region = @region` anymore. Replace with:

- Groups query: drop the `WHERE g.region = @region` clause entirely. All groups are universal. Result: pull all active groups (filtered by `is_active` only).
- Sections query: same, no region filter.
- Items query: add `applicable_regions` filter unless `includeAllRegions` is true:

```ts
const regionClause = includeAllRegions ? '' : `AND i.applicable_regions LIKE '%' + @region + '%'`;
```

The full Items query becomes:

```ts
const itemsResult = await pool.request()
    .input('region', sql.NVarChar(8), region)
    .query<ScopeCatalogItemRow>(`
        SELECT i.*
        FROM ScopeCatalogItems i
        INNER JOIN ScopeCatalogSections s ON s.id = i.section_id
        INNER JOIN ScopeCatalogGroups g ON g.id = s.group_id
        WHERE 1=1
          ${includeInactive ? '' : 'AND i.is_active = 1'}
          ${regionClause}
        ORDER BY i.sort_order ASC, i.id ASC
    `);
```

- [ ] **Step 4: Update `createCatalogGroup()` — drop region**

Find the function:

```ts
export async function createCatalogGroup(input: {
    region: 'US' | 'DE';   // ← remove
    code: string;
    name: string;
    sort_order: number;
}): Promise<ScopeCatalogGroupRow>
```

Remove the `region` field from input. Drop the `.input('region', ...)` line and the column from the INSERT statement.

- [ ] **Step 5: Update `createCatalogItem()` — add applicable_regions**

Add the field to input and the INSERT statement:

```ts
export async function createCatalogItem(input: {
    section_id: number;
    code: string;
    name: string;
    description: string | null;
    multiplier: number;
    default_in_scope: boolean;
    sort_order: number;
    applicable_regions: 'US' | 'DE' | 'US,DE';   // ← add
}): Promise<ScopeCatalogItemRow>
```

In the `pool.request()` chain add `.input('applicable_regions', sql.NVarChar(16), input.applicable_regions)`. Add `applicable_regions` to the INSERT column list and the VALUES.

- [ ] **Step 6: Update `updateCatalogItem()` — support applicable_regions patch**

Find the existing pattern with `if (patch.code !== undefined) { ... }`. Add an analogous block:

```ts
if (patch.applicable_regions !== undefined) {
    req.input('applicable_regions', sql.NVarChar(16), patch.applicable_regions);
    setClauses.push('applicable_regions = @applicable_regions');
}
```

Also update the `Partial<Pick<...>>` type-narrowing to include `applicable_regions`.

- [ ] **Step 7: TypeScript compile-check**

Run: `npx tsc --noEmit 2>&1 | grep projektscoping-client`
Expected: no errors in `projektscoping-client.ts`. Other unrelated errors in the repo are OK to ignore.

- [ ] **Step 8: Commit**

```bash
git add shared/lib/db/projektscoping-client.ts
git commit -m "feat(projektscoping): drop region from catalog, add applicable_regions"
```

---

## Task 3: Update Zod Schemas

**Files:**

- Modify: `features/projektscoping/lib/schemas.ts`

- [ ] **Step 1: Add ApplicableRegionsSchema**

Below the existing `RegionSchema` constant, add:

```ts
export const ApplicableRegionsSchema = z.enum(['US', 'DE', 'US,DE']);
```

- [ ] **Step 2: Drop region from CreateCatalogGroupInput / UpdateCatalogGroupInput**

Find:

```ts
export const CreateCatalogGroupInput = z.object({
    region: RegionSchema,           // ← remove this line
    code: z.string().min(1).max(128).regex(CodeRegex),
    name: z.string().min(1).max(255),
    sort_order: z.number().int().min(0).default(0),
});
```

Remove the `region` field. `UpdateCatalogGroupInput` doesn't have region — leave it.

- [ ] **Step 3: Add applicable_regions to CreateCatalogItemInput / UpdateCatalogItemInput**

```ts
export const CreateCatalogItemInput = z.object({
    section_id: z.number().int().positive(),
    code: z.string().min(1).max(128).regex(CodeRegex),
    name: z.string().min(1).max(255),
    description: z.string().nullable().optional(),
    multiplier: z.number().min(0).max(10),
    default_in_scope: z.boolean().default(false),
    sort_order: z.number().int().min(0).default(0),
    applicable_regions: ApplicableRegionsSchema.default('US,DE'),   // ← add
});

export const UpdateCatalogItemInput = z.object({
    code: z.string().min(1).max(128).regex(CodeRegex).optional(),
    name: z.string().min(1).max(255).optional(),
    description: z.string().nullable().optional(),
    multiplier: z.number().min(0).max(10).optional(),
    default_in_scope: z.boolean().optional(),
    sort_order: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    section_id: z.number().int().positive().optional(),
    applicable_regions: ApplicableRegionsSchema.optional(),   // ← add
});
```

- [ ] **Step 4: Commit**

```bash
git add features/projektscoping/lib/schemas.ts
git commit -m "feat(projektscoping): Zod schemas for applicable_regions"
```

---

## Task 4: Update API-Client Types and Catalog Tree Endpoint

**Files:**

- Modify: `features/projektscoping/lib/types.ts`
- Modify: `features/projektscoping/lib/api-client.ts`
- Modify: `app/api/projektscoping/catalog/route.ts`

- [ ] **Step 1: Mirror type changes in `features/projektscoping/lib/types.ts`**

Read the existing file. Find `CatalogGroup` — drop `region` if present. Find `CatalogItem` — add `applicable_regions: 'US' | 'DE' | 'US,DE'`.

- [ ] **Step 2: Update `catalogApi.tree()` signature in `api-client.ts`**

```ts
tree: (region: Region, includeInactive = false, includeAllRegions = false) =>
    jsonFetch<{
        groups: Array<Omit<CatalogGroup, 'sections'>>;
        sections: Array<Omit<CatalogSection, 'items'>>;
        items: CatalogItem[];
    }>(
        `/api/projektscoping/catalog?region=${region}` +
        (includeInactive ? '&includeInactive=true' : '') +
        (includeAllRegions ? '&includeAllRegions=true' : ''),
    ),
```

- [ ] **Step 3: Update `app/api/projektscoping/catalog/route.ts` GET-handler**

```ts
import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { getCatalogTree } from '@/shared/lib/db/projektscoping-client';

export async function GET(req: NextRequest) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const region = req.nextUrl.searchParams.get('region');
    if (region !== 'US' && region !== 'DE') {
        return NextResponse.json({ error: 'region must be US or DE' }, { status: 400 });
    }
    const includeInactive = req.nextUrl.searchParams.get('includeInactive') === 'true';
    const includeAllRegions = req.nextUrl.searchParams.get('includeAllRegions') === 'true';
    const tree = await getCatalogTree(region, includeInactive, includeAllRegions);
    return NextResponse.json(tree);
}
```

- [ ] **Step 4: Update `app/api/projektscoping/catalog/groups/route.ts` POST**

Read the existing POST. The Zod schema no longer has `region`, so parsed.data won't carry it. Drop the `.input('region', ...)` and the column from the `createCatalogGroup` call (already done in Task 2). Verify the route still passes parsed.data correctly without errors.

- [ ] **Step 5: TypeScript compile-check**

Run: `npx tsc --noEmit 2>&1 | grep -E "projektscoping|api/projektscoping"`
Expected: no errors in projektscoping files.

- [ ] **Step 6: Commit**

```bash
git add features/projektscoping/lib/types.ts features/projektscoping/lib/api-client.ts app/api/projektscoping/catalog/route.ts app/api/projektscoping/catalog/groups/route.ts
git commit -m "feat(projektscoping): catalog API + client honor applicable_regions"
```

---

## Task 5: Update Admin Catalog UI — Filter-Dropdown

**Files:**

- Modify: `features/projektscoping/components/admin/catalog-overview.tsx`
- Modify: `features/projektscoping/components/admin/catalog-items-tab.tsx`

- [ ] **Step 1: Replace region-Tabs with filter-Dropdown in `catalog-overview.tsx`**

Read the existing file. Locate the region-tab block. Replace with a select-based filter:

```tsx
// State at top of component:
const [regionFilter, setRegionFilter] = useState<'all' | 'US' | 'DE' | 'universal'>('all');

// In the header row (where the tabs used to be):
<div className="flex items-center gap-2">
    <label className="text-sm text-zinc-400">{t('admin.regionFilter.label')}:</label>
    <select
        value={regionFilter}
        onChange={e => setRegionFilter(e.target.value as 'all' | 'US' | 'DE' | 'universal')}
        className="rounded border border-[#2d3136] bg-[#1a1d21] px-2 py-1 text-sm text-white"
    >
        <option value="all">{t('admin.regionFilter.all')}</option>
        <option value="US">{t('admin.regionFilter.us')}</option>
        <option value="DE">{t('admin.regionFilter.de')}</option>
        <option value="universal">{t('admin.regionFilter.universal')}</option>
    </select>
</div>
```

Remove the existing `region` state variable that drove the tabs. Pass `regionFilter` to child tabs as a prop.

- [ ] **Step 2: Honor filter in `catalog-items-tab.tsx`**

Read the file. The current fetch probably uses `catalogApi.tree(region, ...)`. Change to fetch with `?includeAllRegions=true` (Admin sees everything) and filter client-side:

```ts
const allItems = await catalogApi.tree('US', includeInactive, true);   // 'US' arg ignored due to includeAllRegions
```

Then in the render, filter the items array based on `regionFilter`:

```ts
const filteredItems = items.filter(it => {
    if (regionFilter === 'all') return true;
    if (regionFilter === 'universal') return it.applicable_regions === 'US,DE';
    return it.applicable_regions.includes(regionFilter);
});
```

Render `filteredItems` instead of `items`.

- [ ] **Step 3: Commit**

```bash
git add features/projektscoping/components/admin/catalog-overview.tsx features/projektscoping/components/admin/catalog-items-tab.tsx
git commit -m "feat(projektscoping): admin region-filter dropdown"
```

---

## Task 6: Add Applicable-Regions Multi-Select to Item-Edit-Form

**Files:**

- Modify: `features/projektscoping/components/admin/catalog-item-form.tsx`

- [ ] **Step 1: Add Multi-Select-Checkboxes for applicable_regions**

Read the existing file. Locate where other form fields are rendered. Add a new field group:

```tsx
// Add to form-state initialization (e.g. useState):
const [appliesUS, setAppliesUS] = useState(initialItem?.applicable_regions?.includes('US') ?? true);
const [appliesDE, setAppliesDE] = useState(initialItem?.applicable_regions?.includes('DE') ?? true);

// In the JSX, alongside other form fields:
<div className="mb-3">
    <label className="block text-sm font-medium text-zinc-300 mb-1">
        {t('admin.applicableRegions.label')}
    </label>
    <div className="flex gap-4">
        <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
                type="checkbox"
                checked={appliesUS}
                onChange={e => setAppliesUS(e.target.checked)}
            />
            {t('admin.applicableRegions.us')}
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
                type="checkbox"
                checked={appliesDE}
                onChange={e => setAppliesDE(e.target.checked)}
            />
            {t('admin.applicableRegions.de')}
        </label>
    </div>
    {!appliesUS && !appliesDE && (
        <p className="mt-1 text-xs text-red-400">
            Mindestens eine Region muss gewählt sein.
        </p>
    )}
</div>
```

- [ ] **Step 2: Compose applicable_regions string on save**

In the save handler:

```ts
const applicable_regions: 'US' | 'DE' | 'US,DE' =
    appliesUS && appliesDE ? 'US,DE' :
    appliesUS ? 'US' :
    appliesDE ? 'DE' : 'US,DE';   // safety fallback, save-button is disabled when both off
```

Disable the save button when `!appliesUS && !appliesDE`. Add `applicable_regions` to the patch/create payload.

- [ ] **Step 3: Commit**

```bash
git add features/projektscoping/components/admin/catalog-item-form.tsx
git commit -m "feat(projektscoping): item edit form applicable_regions multi-select"
```

---

## Task 7: Project Detail "Alle Items zeigen" Toggle

**Files:**

- Modify: `features/projektscoping/components/project-detail-page.tsx`

- [ ] **Step 1: Add state for show-all-regions toggle**

Read the existing file. Near the top of the component:

```tsx
const [showAllRegions, setShowAllRegions] = useState(false);
```

- [ ] **Step 2: Pass the flag to catalog fetch**

Find `catalogApi.tree(detail.project.region)` and pass the flag:

```ts
const flat = await catalogApi.tree(detail.project.region, false, showAllRegions);
```

Add `showAllRegions` to the `load` callback's dependency array.

- [ ] **Step 3: Add a small toggle in the header strip**

Locate the counter-strip JSX (where "X von Y Items in Scope" lives). Add next to it:

```tsx
<label className="ml-4 flex items-center gap-1.5 text-xs text-zinc-400">
    <input
        type="checkbox"
        checked={showAllRegions}
        onChange={e => setShowAllRegions(e.target.checked)}
    />
    {t('showAllRegions')}
</label>
```

- [ ] **Step 4: Show region badge for off-region items in scope-item-row.tsx**

Edit `features/projektscoping/components/scope-item-row.tsx`. The item gets a new prop `projectRegion`:

```tsx
export function ScopeItemRow({
    item,
    onPatch,
    projectRegion,   // ← add
}: {
    item: CatalogItem & { state: ScopeItemState };
    onPatch: (p: Partial<Omit<ScopeItemState, 'deprecated'>>) => void;
    projectRegion: 'US' | 'DE';   // ← add
}) {
```

In the name span, after the deprecated badge, add:

```tsx
{!item.applicable_regions.includes(projectRegion) && (
    <span className="ml-2 text-xs text-blue-400">{t('otherRegionBadge')}</span>
)}
```

Update `scope-group-accordion.tsx` to pass `projectRegion` down.

- [ ] **Step 5: Commit**

```bash
git add features/projektscoping/components/project-detail-page.tsx features/projektscoping/components/scope-item-row.tsx features/projektscoping/components/scope-group-accordion.tsx
git commit -m "feat(projektscoping): show-all-regions toggle + off-region badge"
```

---

## Task 8: Add i18n Strings

**Files:**

- Modify: `messages/de.json`
- Modify: `messages/en.json`

- [ ] **Step 1: Add new strings to `de.json`**

Locate the `Projektscoping` block. Add under existing children:

```json
"admin": {
    "regionFilter": {
        "label": "Region",
        "all": "Alle",
        "us": "US",
        "de": "DE",
        "universal": "Universal"
    },
    "applicableRegions": {
        "label": "Applicable Regions",
        "us": "US",
        "de": "DE"
    }
}
```

And inside `detail`:

```json
"showAllRegions": "Alle Items zeigen",
"otherRegionBadge": "andere Region"
```

- [ ] **Step 2: Mirror in `en.json`**

Same structure with English values:

```json
"admin": {
    "regionFilter": {
        "label": "Region",
        "all": "All",
        "us": "US",
        "de": "DE",
        "universal": "Universal"
    },
    "applicableRegions": {
        "label": "Applicable Regions",
        "us": "US",
        "de": "DE"
    }
}
```

```json
"showAllRegions": "Show all items",
"otherRegionBadge": "other region"
```

- [ ] **Step 3: Commit**

```bash
git add messages/de.json messages/en.json
git commit -m "feat(projektscoping): i18n for region filter + show-all toggle"
```

---

## Task 9: Sanity Check the Smoke-Test

**Files:**

- Modify (optional): `test-projektscoping.mjs`

- [ ] **Step 1: Read the existing test**

Open `test-projektscoping.mjs`. Verify that no step references region-Tabs in the admin section that no longer exist. The test currently navigates to `/de/settings/scope-catalog` and screenshots — this still works because the region-tabs got replaced by a filter-dropdown, but the page still renders.

- [ ] **Step 2: If needed, adjust the screenshot for the admin page**

If the test asserts on text like "US" or "DE" tabs, replace with the filter-dropdown label. Otherwise leave alone — the existing PASS asserts will still pass (149 US-Items still rendered on project-detail, the bug-regression-check still works).

- [ ] **Step 3: Commit if changed**

```bash
git add test-projektscoping.mjs
git commit -m "test(projektscoping): smoke test holds after consolidation"
```

(Skip commit if no changes.)

---

## Task 10: TypeScript End-to-End Compile Check

- [ ] **Step 1: Run full type-check**

```bash
npx tsc --noEmit 2>&1 | grep -E "projektscoping|features/projektscoping|api/projektscoping" | head -20
```

Expected: no errors in projektscoping-related files. Pre-existing errors in unrelated modules (cron-parser, papaparse, etc.) are OK.

- [ ] **Step 2: If errors, fix them and re-commit**

If any projektscoping file has type errors, fix and amend the relevant commit (or create a new "fix" commit).

---

## Task 11: Local Smoke

- [ ] **Step 1: Start dev server**

```bash
npm run dev
```

In a browser, log in (SKIP_AUTH=true makes this transparent locally). Navigate to `http://localhost:3000/de/projektscoping`. The list renders (empty or with existing projects).

- [ ] **Step 2: Open Admin Catalog**

Navigate to `http://localhost:3000/de/settings/scope-catalog`. Verify:

- No region tabs visible
- A filter-dropdown shows "Alle / US / DE / Universal"
- Items list shows all (since migration 047 not yet run locally, items still have implicit region via group; but the consolidation isn't fully active until DB migration runs)

Note: until migration 047 runs locally (against prod DB), the UI changes are partially testable. The full test happens after deploy + migrate.

- [ ] **Step 3: Stop dev server**

Ctrl+C the dev server.

---

## Task 12: Open PR

- [ ] **Step 1: Push branch**

```bash
git push -u origin docs/projektscoping-phase2-specs
```

- [ ] **Step 2: Open PR with `gh`**

Per CLAUDE.md, normally `npm run pr` is used, but this PR is doc-heavy + code; use `npm run pr` if the branch was clean, otherwise `gh pr create` is fine. Title and body:

```
Title: feat(projektscoping): Phase 1.5 Catalog Consolidation
Body:
## Summary
- Drops `region` column from `ScopeCatalogGroups`, adds `applicable_regions` to `ScopeCatalogItems`.
- Migration 047 deduplicates DE-rows against US-twins bottom-up.
- Admin UI tauscht Region-Tabs gegen Filter-Dropdown; Item-Edit-Form bekommt Region-Multi-Select.
- Projekt-Detail kriegt einen `Alle Items zeigen`-Toggle.

## Test plan
- [ ] After merge + prod deploy, run migration 047 via `POST /api/migrate?file=047_projektscoping_catalog_consolidate.sql`
- [ ] Verify `SELECT COUNT(*) FROM ScopeCatalogItems WHERE applicable_regions LIKE '%US%'` returns 149
- [ ] Smoke-Test gegen prod: `node test-projektscoping.mjs https://rsm-nxs-prd-8r2.azurewebsites.net` — green

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

---

## Task 13: Merge + Prod Deploy + Migrate

- [ ] **Step 1: Merge PR**

```bash
gh pr merge --squash --delete-branch <PR-NUMBER>
```

- [ ] **Step 2: Trigger prod deploy**

```bash
gh workflow run deploy.yml -f environment=production
```

Wait for completion (~3 min):

```bash
gh run watch <run-id> --exit-status
```

- [ ] **Step 3: Run migration 047 on prod**

```bash
PROD_AUTH=$(az keyvault secret show --vault-name kv-rsm-solution-nexus --name AUTH-SECRET --query value -o tsv)
curl -sS -X POST \
  "https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate?file=047_projektscoping_catalog_consolidate.sql" \
  -H "x-migrate-secret: $PROD_AUTH" \
  -H "Content-Type: application/json" -d '{}'
```

Expected response:

```json
{"results":[{"file":"047_projektscoping_catalog_consolidate.sql","file_status":"ok","batches":[{"index":0,"status":"ok"},...]}],"total":1}
```

`file_status` must be `ok`. Any `error` means rollback discussion needed.

- [ ] **Step 4: Verify**

```bash
node test-projektscoping.mjs https://rsm-nxs-prd-8r2.azurewebsites.net
```

Expected: all asserts PASS, including "counter shows von 149 Items".

- [ ] **Step 5: Update memory**

Update `~/.claude/projects/<...>/memory/project_projektscoping_status.md` to note Phase 1.5 live.

---

## Self-Review

**Spec coverage:**

- Spec §2 In-Scope items → Tasks 1, 2, 3, 4, 5, 6, 7, 8 cover them all.
- Spec §4.3 Migration 047 SQL → Task 1.
- Spec §5 API → Tasks 2, 4.
- Spec §6 UI → Tasks 5, 6, 7.
- Spec §8 Zod → Task 3.
- Spec §10 Rollout → Tasks 12, 13.

**Placeholder scan:** No "TBD"/"TODO"/"similar to" found.

**Type consistency:**

- `applicable_regions` is `'US' | 'DE' | 'US,DE'` everywhere (DB-row, Zod, frontend type).
- `getCatalogTree()` signature `(region, includeInactive, includeAllRegions)` consistent in Tasks 2, 4.
- `regionFilter` UI-state type `'all' | 'US' | 'DE' | 'universal'` consistent across overview and items-tab (Task 5).
