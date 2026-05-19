# Projektscoping Phase 4D — PPTX Export Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Server-side PPTX-Generation mit 6 Slides, downloadable via "PPTX herunterladen"-Button auf neuem `/export`-Tab.

**Architecture:** API-Route `POST /api/projektscoping/projects/[id]/export` ruft `buildPptx()` aus neuer `features/projektscoping/lib/export/pptx-builder.ts` auf. Builder mirror'd Projektplaner-Pattern (`features/projektplaner/lib/export/pptx-builder.ts`).

**Spec:** [docs/superpowers/specs/2026-05-19-projektscoping-phase4d-pptx-export-design.md](docs/superpowers/specs/2026-05-19-projektscoping-phase4d-pptx-export-design.md)

**Prerequisite:** Phase 4A+4B+4C live ✅. `pptxgenjs ^4.0.1` schon in package.json.

---

## File Structure

**Create:**
- `features/projektscoping/lib/export/pptx-builder.ts` — Main builder + 6 slide functions
- `features/projektscoping/lib/export/build-input.ts` — Helper to assemble full computed state from raw project data
- `app/api/projektscoping/projects/[id]/export/route.ts` — POST API
- `features/projektscoping/components/project-export-page.tsx` — UI page
- `app/[locale]/projektscoping/[id]/export/page.tsx` — server route

**Modify:**
- `features/projektscoping/components/project-tabs.tsx` — 6. Tab "Export"
- `messages/de.json` + `messages/en.json` — `Projektscoping.export` namespace + `tabs.export`
- `test-projektscoping.mjs` — Section [13]

---

## Task 1 — Build-Input helper

`features/projektscoping/lib/export/build-input.ts`:

Assembles the complete `BuildInput` shape needed by `buildPptx()`. Takes raw DB rows (`detail.project`, `detail.items`, `detail.sections`, `detail.licenses`, `detail.modifications`) plus the merged catalog tree. Returns:

```typescript
export type BuildInput = {
    project: ScopingProjectListRow;        // includes name, region, day_rate, complexity, etc.
    tree: ScopeTreeNode[];
    budget: BudgetResult;
    licensing: LicensingTotals;
    accelerators: AcceleratorsTotals;
    modifications: ModificationsTotals;
    summary: SummaryResult;
    timeline: TimelineResult | null;
    migration: MigrationPlanByCategory;
};

export function assembleBuildInput({ detail, tree }: { detail: GetScopingProjectResult; tree: ScopeTreeNode[]; }): BuildInput {
    // Compute all the totals using pure functions, return assembled input.
}
```

Use the same logic as `ProjectSummaryPage` for assembling — but server-side, so call DB helpers directly to get the tree.

---

## Task 2 — PPTX Builder (main file)

`features/projektscoping/lib/export/pptx-builder.ts`:

Read `features/projektplaner/lib/export/pptx-builder.ts` FIRST to understand the brand constants + patterns. Mirror its structure.

**Brand-Constants** (1:1 copy):
```typescript
const BRAND_BLUE = "0099CC";
const BRAND_BLUE_DARK = "0077A3";
const TEXT_DARK = "1A1A1A";
const TEXT_MUTED = "595959";
const BORDER_GREY = "D9D9D9";
const FOOTER_GREY = "8C8C8C";
const FONT_FAMILY = "Arial";

const FS_STRAPLINE = 10;
const FS_PAGE_TITLE = 30;
const FS_PAGE_FOOTER = 9;
const FS_TABLE_HEADER = 12;
const FS_TABLE_BODY = 11;
const FS_KPI = 18;
const FS_DISCLAIMER = 7;
```

**Main entry:**

```typescript
export async function buildPptx(input: BuildInput): Promise<Buffer> {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.author = 'RSM Solution Nexus';
    pptx.title = `Scoping ${input.project.name}`;

    addTitleSlide(pptx, input, 1);
    addSummarySlide(pptx, input, 2);
    addScopeSlide(pptx, input, 3);
    addTimelineSlide(pptx, input, 4);
    addLicensingSlide(pptx, input, 5);
    addMigrationSlide(pptx, input, 6);

    const buf = await pptx.write({ outputType: 'nodebuffer' });
    return buf as Buffer;
}
```

**Slide functions** — each adds a slide with the spec §1 content. Use `pptx.addSlide()`, `slide.addText()`, `slide.addTable()`, and `slide.addShape()` for backgrounds/dividers.

Use the same `pageHeader()`, `pageFooter()`, `pageTitle()` patterns from projektplaner-builder where applicable.

For the **Timeline slide**: render the gantt as a `slide.addTable()` with cells. Active cells get `fill: { color: '22C55E' }` (emerald-500). Inactive cells stay transparent.

For the **Migration slide**: split into 4 sub-tables per category. Use `fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY`. In-scope rows in `TEXT_DARK`, out-of-scope in `FOOTER_GREY`.

Currency formatting: copy `fmtCurrency` from `features/projektscoping/lib/format.ts` (already exists). Use `pptx.charts` or just `addText` for numeric values.

---

## Task 3 — API Route

`app/api/projektscoping/projects/[id]/export/route.ts`:

```typescript
import { NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { getScopingProject, listCatalogTree } from '@/shared/lib/db/projektscoping-client';
import { mergeCatalogWithState } from '@/features/projektscoping/lib/catalog-merge';
import { assembleBuildInput } from '@/features/projektscoping/lib/export/build-input';
import { buildPptx } from '@/features/projektscoping/lib/export/pptx-builder';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await params;
    const projectId = Number(id);
    if (!Number.isFinite(projectId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });

    const detail = await getScopingProject(projectId);
    if (!detail) return NextResponse.json({ error: 'not found' }, { status: 404 });

    // Build the catalog tree server-side. Use the same fn as the catalog API.
    const flat = await listCatalogTree(detail.project.region, false, false);
    const merged = mergeCatalogWithState(flat, detail.items);

    const input = assembleBuildInput({ detail, tree: merged });

    let buf: Buffer;
    try {
        buf = await buildPptx(input);
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return NextResponse.json({ error: 'export failed', detail: msg }, { status: 500 });
    }

    const slug = detail.project.name.replace(/[^a-zA-Z0-9]/g, '_');
    return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'Content-Disposition': `attachment; filename="Scoping_${slug}.pptx"`,
        },
    });
}
```

NOTE on `listCatalogTree`: check the actual function-name in `shared/lib/db/projektscoping-client.ts`. May be called `getCatalogTree` or similar. Use whatever's there.

---

## Task 4 — UI Page

`features/projektscoping/components/project-export-page.tsx`:

```typescript
'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
// ... usual imports

export function ProjectExportPage({ projectId }: { projectId: number }) {
    const t = useTranslations('Projektscoping.export');
    const [project, setProject] = useState<ProjectListItem | null>(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // load project header for name display + tabs/header
    const load = useCallback(async () => {
        try {
            const detail = await projectsApi.detail(projectId);
            setProject(detail.project);
        } finally { setLoading(false); }
    }, [projectId]);
    useEffect(() => { void load(); }, [load]);

    const onExport = useCallback(async () => {
        setExporting(true);
        setError(null);
        try {
            const r = await fetch(`/api/projektscoping/projects/${projectId}/export`, { method: 'POST' });
            if (!r.ok) {
                const j = await r.json().catch(() => ({}));
                throw new Error(j.detail ?? j.error ?? 'export failed');
            }
            const blob = await r.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Scoping_${project?.name?.replace(/[^a-zA-Z0-9]/g, '_') ?? 'export'}.pptx`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setExporting(false);
        }
    }, [projectId, project]);

    if (loading || !project) return <div className="p-6 text-zinc-400">…</div>;

    return (
        <div className="space-y-4 p-6">
            <ProjectHeader project={project} onPatch={async () => {}} />
            <ProjectTabs projectId={projectId} />
            <h2 className="text-base font-medium text-white">📥 {t('title')}</h2>
            <p className="text-sm text-zinc-400">{t('description')}</p>
            <button
                onClick={onExport}
                disabled={exporting}
                className="rounded bg-emerald-600 px-6 py-3 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
                {exporting ? t('exporting') : t('button')}
            </button>
            {error && (
                <div className="rounded border border-red-700/40 bg-red-900/20 p-3 text-sm text-red-300">
                    {t('error')}: {error}
                </div>
            )}
        </div>
    );
}
```

`onHeaderPatch` is no-op stub — Export page is read-only.

---

## Task 5 — Server route + Tab Nav

CREATE `app/[locale]/projektscoping/[id]/export/page.tsx`:

```typescript
import { ProjectExportPage } from '@/features/projektscoping/components/project-export-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectExportPage projectId={Number(id)} />;
}
```

MODIFY `features/projektscoping/components/project-tabs.tsx`: add 6. tab. Add `isExport = path.endsWith('/export')` + Link.

---

## Task 6 — i18n

Add to `messages/de.json` + `messages/en.json` under `Projektscoping`:

```json
"tabs": { ..., "export": "Export" },
"export": {
    "title": "Export als PowerPoint",
    "description": "Lade den Scoping-Deliverable als .pptx herunter. Enthält Title, Executive Summary, Scope, Timeline, Lizenzen und Migration.",
    "button": "PPTX herunterladen",
    "exporting": "Generiere PPTX …",
    "error": "Fehler beim Export"
}
```

EN mirror.

---

## Task 7 — Smoke section [13]

```javascript
    // -- 13. Export tab — PPTX download endpoint --
    console.log('\n[13] Export tab');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/export', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);
        const bodyText = await page.locator('body').innerText();
        check('Export header visible', /Export\s*als\s*PowerPoint|Export\s*as\s*PowerPoint/i.test(bodyText), 'header check');
        check('Download button visible', /PPTX\s*herunterladen|Download\s*PPTX/i.test(bodyText), 'button check');
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('export-tab prerequisites', false, 'no detail page');
    }
```

---

## Task 8 — Deploy + verify

1. PR + merge + deploy
2. Smoke gegen prod → expect ~18 PASS (15 alt + 2 neue)
3. Manual: click "PPTX herunterladen" auf prod, verify Datei wird heruntergeladen + öffnet in PowerPoint
4. Memory + Handover update — **Phase 3 + Phase 4 komplett**
