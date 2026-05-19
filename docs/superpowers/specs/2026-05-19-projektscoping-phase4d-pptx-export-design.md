# Projektscoping Phase 4D — PPTX Export Design

**Status:** Spec — 2026-05-19
**Sequence:** 4A ✅ → 4B ✅ → 4C ✅ → **4D (this)** = letztes Stück Phase 4

## Goal

PPTX-Export der gesamten Scoping-Deliverable für Sales-Gespräche. Server-side PPTX-Generation mit RSM Ebner Stolz Branding, 6 Slides die alle existing Tabs zusammenfassen.

## Architecture

- **Server-side rendering** (Node.js runtime) — analog `features/projektplaner/lib/export/pptx-builder.ts`. Verwendet `pptxgenjs` (schon installiert ^4.0.1).
- **API**: `POST /api/projektscoping/projects/[id]/export` — lädt Projekt-State + alle Pure-Function-Totale, übergibt an Builder, returned PPTX-Buffer mit korrekten Content-Disposition headers.
- **UI**: 6. Tab `/projektscoping/[id]/export` mit "PPTX herunterladen"-Button + Preview/Status-Bereich.
- **Branding** 1:1 wie Projektplaner: `BRAND_BLUE = "0099CC"`, Font `Arial`, 16:9 widescreen.

---

## §1 6-Slides Plan

### Slide 1 — Title

- RSM-Branded Header (blue bar oben)
- Projektname (groß)
- Region (US/DE) + Currency
- Datum
- Footer: "RSM Ebner Stolz | Pre-Sale Scoping | 1"

### Slide 2 — Executive Summary

Title: "Executive Summary"
- Table 1: **One-Time Services Estimate** (3 Buckets: Functional/Technical/PM + Admin Fee + Total)
- Table 2: **5-Year TCO** (Year 1-5 × One-Time/Recurring/Total/Cumulative)
- Caption: Tagessatz $X verwendet

### Slide 3 — Scope Detail

Title: "Scope"
- Pro Group eine kleine Sub-Header-Zeile (z.B. "Order to Cash")
- Pro Group: in-scope Items als Liste (Bullet-Liste oder Tabelle, je 2-spaltig wenn viele)
- Out-of-scope sections mit `(none)` markieren
- Wenn zu viele Items → Top-20 zeigen + "...und X weitere"

### Slide 4 — Timeline

Title: "Project Timeline"
- Visualisierung der `computeTimeline()`-Output: 7 Phasen × N Monate
- Als Tabelle mit ausgefüllten Zellen (PPTX-Cell-Fill via Background-Color emerald-500)
- Info-Banner mit Bracket + Total-Months
- Caption mit Start-Annahmen (Staffing-Delay 2 Monate)

### Slide 5 — Licensing & Accelerators

Title: "Licensing & Accelerators"
- Table 1: **Project Licenses** (Lizenz-Name | Qty | Preis | Cycle | Total)
- Table 2: **Accelerators** (Nur die monthly_price > 0 + in_scope)
- Footer: "Year-1 License: $X.Xk · Annual recurring: $Y.Yk"

### Slide 6 — Migration Plan

Title: "Migration Plan"
- 4 Sub-Sections (Set-Up / Master Data / Transactional / Historical)
- Pro Section: Tabelle mit (Name | Status | Approach | Process)
- Out-of-scope rows greyed out

### Slide 7 (optional, falls Platz) — Disclaimer

Title: "Notes"
- Standard-Disclaimer-Text "Preliminary estimate based on initial scope discussion..."
- RSM Footer-Branding

---

## §2 API Endpoint

```typescript
// app/api/projektscoping/projects/[id]/export/route.ts

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await params;
    const projectId = Number(id);
    if (!Number.isFinite(projectId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });

    const detail = await getScopingProject(projectId);
    if (!detail) return NextResponse.json({ error: 'not found' }, { status: 404 });

    // Build full computed state: budget, licensing, accelerators, modifications, summary, timeline
    // [delegate to a helper to assemble the buildPptx input]

    const buf: Buffer = await buildPptx({ project: detail.project, items: detail.items, ... });

    const slug = detail.project.name.replace(/[^a-zA-Z0-9]/g, "_");
    return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
            "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "Content-Disposition": `attachment; filename="Scoping_${slug}.pptx"`,
        },
    });
}
```

---

## §3 Builder

`features/projektscoping/lib/export/pptx-builder.ts`:

```typescript
import PptxGenJS from 'pptxgenjs';
// ... import all pure-function results

export async function buildPptx(input: BuildInput): Promise<Buffer> {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';   // 16:9
    pptx.author = 'RSM Solution Nexus';

    addTitleSlide(pptx, input);
    addSummarySlide(pptx, input);
    addScopeSlide(pptx, input);
    addTimelineSlide(pptx, input);
    addLicensingSlide(pptx, input);
    addMigrationSlide(pptx, input);

    const buf = await pptx.write({ outputType: 'nodebuffer' });
    return buf as Buffer;
}
```

Branding-Konstanten + Slide-Funktionen mirror'n den Projektplaner-Builder.

---

## §4 UI — `/projektscoping/[id]/export`

### Tab-Nav extended

`ProjectTabs` jetzt 6 Tabs: Scope / Technical / Migration / Summary / Timeline / **Export**.

### Page Layout

Single-column.

```
📥 Export

Lade den Scoping-Deliverable als PowerPoint herunter.
Enthält: Title, Executive Summary, Scope, Timeline, Lizenzen, Migration.

[ PPTX herunterladen ]

Status: bereit
```

Button startet einen `fetch('/api/projektscoping/projects/{id}/export', { method: 'POST' })` → erhält Blob → triggert Download via `<a download>`.

While downloading: button-state "Generiere PPTX...".

Wenn Fehler: "Fehler — siehe Browser-Console" + retry-Option.

---

## §5 Edge Cases

| Case | Verhalten |
|---|---|
| day_rate = null | PPTX generiert sich trotzdem — Summary-Slide zeigt "—" überall |
| Keine Scope-Items | Scope-Slide: "Keine Items in Scope" Placeholder |
| Keine Lizenzen + keine Accelerators | Slide 5 zeigt "Keine Lizenzen erfasst" |
| Sehr viele Scope-Items (>50) | Top-N pro Group + "...und X weitere" |
| Archived Project | Export funktioniert, aber Watermark "ARCHIVIERT" auf Title-Slide |

---

## §6 Out of Scope

- **PDF-Export** — kommt später wenn Sales-Bedarf konkret
- **Editierbares Template** (Logo / Branding pro Kunde) — fix RSM Ebner Stolz
- **Slide-Preview im Browser** vor Download
- **Email-Versand** des PPTX
- **Server-side Excel-Export** (.xlsx)

---

## §7 Testing

- Unit-Test: stubbed `buildPptx()` mit Mock-Input, verify Buffer not-empty + > 5KB
- Integration: API endpoint mock, verify Status 200 + Content-Type
- Smoke [13]: Click "PPTX herunterladen" → erwartet Download-Header oder zumindest 200-Response

---

## §8 Migration / Rollout

Keine DB-Migration. Reine Code-Auslieferung.
