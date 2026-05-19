// features/projektscoping/lib/export/pptx-builder.ts
// Builds the Pre-Sale Scoping PPTX deck.  Brand constants mirror
// features/projektplaner/lib/export/pptx-builder.ts exactly.

import PptxGenJS from 'pptxgenjs';
import { fmtCurrency } from '../format';
import type { BuildInput } from './build-input';

// ──────────────────────────────────────────────────────────────
// RSM Ebner Stolz brand (mirrored from projektplaner builder)
// ──────────────────────────────────────────────────────────────

const BRAND_BLUE  = '0099CC';
const TEXT_DARK   = '1A1A1A';
const TEXT_MUTED  = '595959';
const BORDER_GREY = 'D9D9D9';
const FOOTER_GREY = '8C8C8C';
const FONT_FAMILY = 'Arial';

const FS_PAGE_TITLE    = 30;
const FS_PAGE_FOOTER   = 9;
const FS_TABLE_BODY    = 11;
const FS_TABLE_BODY_SM = 10;

const SLIDE_W = 13.333; // LAYOUT_WIDE in inches
const SLIDE_H = 7.5;

// ──────────────────────────────────────────────────────────────
// Layout helpers
// ──────────────────────────────────────────────────────────────

function pageHeader(slide: PptxGenJS.Slide, title: string, pageNo: number): void {
    // Top blue bar 0.3 in tall
    slide.addShape('rect', {
        x: 0, y: 0, w: SLIDE_W, h: 0.3,
        fill: { color: BRAND_BLUE }, line: { color: BRAND_BLUE },
    });
    // Page title
    slide.addText(title, {
        x: 0.4, y: 0.5, w: SLIDE_W - 0.8, h: 0.6,
        fontSize: FS_PAGE_TITLE, fontFace: FONT_FAMILY, color: BRAND_BLUE, bold: false,
    });
    // Page footer
    slide.addText(`RSM Ebner Stolz | ${pageNo}`, {
        x: SLIDE_W - 2.5, y: SLIDE_H - 0.35, w: 2.3, h: 0.3,
        fontSize: FS_PAGE_FOOTER, fontFace: FONT_FAMILY, color: FOOTER_GREY, align: 'right',
    });
}

// ──────────────────────────────────────────────────────────────
// Slide 1 — Cover
// ──────────────────────────────────────────────────────────────

function addTitleSlide(pptx: PptxGenJS, input: BuildInput, pageNo: number): void {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };

    // Big blue bar at top
    slide.addShape('rect', {
        x: 0, y: 0, w: SLIDE_W, h: 1.5,
        fill: { color: BRAND_BLUE }, line: { color: BRAND_BLUE },
    });
    slide.addText('Pre-Sale Scoping', {
        x: 0.5, y: 0.5, w: SLIDE_W - 1, h: 0.6,
        fontSize: 16, fontFace: FONT_FAMILY, color: 'FFFFFF',
    });

    // Project name (big)
    slide.addText(input.project.name, {
        x: 0.5, y: 2.2, w: SLIDE_W - 1, h: 1.5,
        fontSize: 48, fontFace: FONT_FAMILY, color: TEXT_DARK, bold: true,
    });

    // Subline: region + date
    const now = new Date();
    const dateStr = now.toLocaleDateString('de-DE', { year: 'numeric', month: 'long', day: 'numeric' });
    slide.addText(`Region: ${input.project.region}  ·  ${dateStr}`, {
        x: 0.5, y: 3.8, w: SLIDE_W - 1, h: 0.5,
        fontSize: 16, fontFace: FONT_FAMILY, color: TEXT_MUTED,
    });

    slide.addText('RSM Ebner Stolz', {
        x: SLIDE_W - 2.5, y: SLIDE_H - 0.5, w: 2.3, h: 0.3,
        fontSize: FS_PAGE_FOOTER, fontFace: FONT_FAMILY, color: BRAND_BLUE, bold: true, align: 'right',
    });

    void pageNo; // title slide has no numbered footer
}

// ──────────────────────────────────────────────────────────────
// Slide 2 — Executive Summary
// ──────────────────────────────────────────────────────────────

function addSummarySlide(pptx: PptxGenJS, input: BuildInput, pageNo: number): void {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    pageHeader(slide, 'Executive Summary', pageNo);

    const { summary, project } = input;

    // ── Table 1: One-Time breakdown ──────────────────────────
    const onetimeRows: any[] = [
        [
            { text: 'Position',  options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Tage',      options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Kosten',    options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
        ],
    ];

    const bucketLabels: Record<string, string> = {
        implementation_functional: 'Implementation — Functional',
        implementation_technical:  'Implementation — Technical',
        project_management:        'Project Management (≈ 15 %)',
    };

    for (const b of summary.buckets.filter(b => b.label !== 'admin_fee')) {
        onetimeRows.push([
            { text: bucketLabels[b.label] ?? b.label, options: { color: TEXT_DARK } },
            { text: b.days !== null ? `${b.days}d` : '—', options: { color: TEXT_DARK, align: 'right' } },
            { text: fmtCurrency(b.cost, project.region), options: { color: TEXT_DARK, align: 'right' } },
        ]);
    }
    onetimeRows.push([
        { text: 'Subtotal', options: { bold: true, color: TEXT_DARK } },
        { text: '—', options: { align: 'right' } },
        { text: fmtCurrency(summary.one_time_services_subtotal, project.region), options: { bold: true, align: 'right' } },
    ]);
    onetimeRows.push([
        { text: `Admin Fee ${Math.round(project.admin_fee_pct * 100)} %`, options: { color: TEXT_MUTED, fontSize: FS_TABLE_BODY_SM } },
        { text: '—', options: { align: 'right' } },
        {
            text: `+${fmtCurrency((summary.one_time_services_total ?? 0) - (summary.one_time_services_subtotal ?? 0), project.region)}`,
            options: { color: TEXT_MUTED, align: 'right', fontSize: FS_TABLE_BODY_SM },
        },
    ]);
    onetimeRows.push([
        { text: 'Total One-Time', options: { bold: true, fill: { color: '22C55E' }, color: 'FFFFFF' } },
        { text: '—',              options: { bold: true, fill: { color: '22C55E' }, color: 'FFFFFF', align: 'right' } },
        { text: fmtCurrency(summary.one_time_services_total, project.region), options: { bold: true, fill: { color: '22C55E' }, color: 'FFFFFF', align: 'right' } },
    ]);

    slide.addTable(onetimeRows, {
        x: 0.4, y: 1.4, w: 6.2, h: 3.4,
        fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY,
        border: { type: 'solid', pt: 0.5, color: BORDER_GREY },
        colW: [3.5, 1.0, 1.7],
    });

    // ── Table 2: 5-Year TCO ──────────────────────────────────
    const tcoRows: any[] = [
        [
            { text: 'Jahr',          options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Einmalig',      options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Wiederkehrend', options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Total',         options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Kumuliert',     options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
        ],
    ];
    for (const row of summary.five_year) {
        tcoRows.push([
            { text: String(row.year),    options: { color: TEXT_DARK } },
            { text: row.one_time > 0 ? fmtCurrency(row.one_time, project.region) : '—', options: { align: 'right' } },
            { text: fmtCurrency(row.recurring,   project.region), options: { align: 'right' } },
            { text: fmtCurrency(row.total,       project.region), options: { align: 'right' } },
            { text: fmtCurrency(row.cumulative,  project.region), options: { align: 'right' } },
        ]);
    }
    tcoRows.push([
        { text: '5-Year Total', options: { bold: true, fill: { color: '22C55E' }, color: 'FFFFFF' } },
        { text: '',             options: { fill: { color: '22C55E' } } },
        { text: '',             options: { fill: { color: '22C55E' } } },
        { text: '',             options: { fill: { color: '22C55E' } } },
        { text: fmtCurrency(summary.five_year_total, project.region), options: { bold: true, fill: { color: '22C55E' }, color: 'FFFFFF', align: 'right' } },
    ]);

    slide.addTable(tcoRows, {
        x: 6.8, y: 1.4, w: 6.2, h: 3.4,
        fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY,
        border: { type: 'solid', pt: 0.5, color: BORDER_GREY },
        colW: [0.6, 1.2, 1.4, 1.2, 1.8],
    });

    // Caption
    if (project.day_rate !== null) {
        slide.addText(
            `Tagessatz: ${fmtCurrency(project.day_rate, project.region)} · Komplexität: ${(project.complexity_companies * project.complexity_industry * project.complexity_entity_type).toFixed(2)}`,
            {
                x: 0.4, y: 5.0, w: SLIDE_W - 0.8, h: 0.3,
                fontSize: FS_TABLE_BODY_SM, fontFace: FONT_FAMILY, color: TEXT_MUTED,
            },
        );
    }
}

// ──────────────────────────────────────────────────────────────
// Slide 3 — Scope
// ──────────────────────────────────────────────────────────────

function addScopeSlide(pptx: PptxGenJS, input: BuildInput, pageNo: number): void {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    pageHeader(slide, 'Scope', pageNo);

    const groupLines: string[] = [];
    for (const g of input.tree) {
        const inScopeItems: string[] = [];
        for (const s of g.sections) {
            for (const it of (s.items as Array<{ name: string; state: { in_scope: boolean } }>)) {
                if (it.state?.in_scope) inScopeItems.push(it.name);
            }
        }
        if (inScopeItems.length > 0) {
            groupLines.push(
                `${g.name}:  ${inScopeItems.slice(0, 6).join(', ')}${inScopeItems.length > 6 ? ` … (+${inScopeItems.length - 6} weitere)` : ''}`,
            );
        }
    }

    if (groupLines.length === 0) {
        slide.addText('Keine Items in Scope.', {
            x: 0.4, y: 1.4, w: SLIDE_W - 0.8, h: 0.4,
            fontSize: FS_TABLE_BODY, fontFace: FONT_FAMILY, color: TEXT_MUTED,
        });
    } else {
        slide.addText(groupLines.join('\n\n'), {
            x: 0.4, y: 1.4, w: SLIDE_W - 0.8, h: 5,
            fontSize: FS_TABLE_BODY, fontFace: FONT_FAMILY, color: TEXT_DARK, valign: 'top',
        });
    }
}

// ──────────────────────────────────────────────────────────────
// Slide 4 — Project Timeline
// ──────────────────────────────────────────────────────────────

function addTimelineSlide(pptx: PptxGenJS, input: BuildInput, pageNo: number): void {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    pageHeader(slide, 'Project Timeline', pageNo);

    if (!input.timeline) {
        slide.addText('Timeline kann nicht berechnet werden (kein Tagessatz oder kein Scope).', {
            x: 0.4, y: 1.4, w: SLIDE_W - 0.8, h: 0.4,
            fontSize: FS_TABLE_BODY, fontFace: FONT_FAMILY, color: TEXT_MUTED,
        });
        return;
    }

    const phases = [
        ['staffing',             'Staffing'],
        ['mobilize',             'Mobilize'],
        ['implementation',       'Implementation'],
        ['deployment',           'Deployment'],
        ['go_live',              'Go Live'],
        ['project_management',   'Project Management'],
        ['managed_app_services', 'Managed App Services'],
    ] as const;

    const tl = input.timeline;
    const months = Array.from({ length: tl.total_months }, (_, i) => i + 1);

    const headerRow: any[] = [
        { text: 'Phase', options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
    ];
    for (const m of months) {
        headerRow.push({ text: `M${m}`, options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF', align: 'center' } });
    }

    const rows: any[] = [headerRow];
    for (const [key, label] of phases) {
        const seg = tl.segments.find(s => s.key === key);
        if (!seg) continue;
        const row: any[] = [
            { text: label, options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        ];
        for (const m of months) {
            const active = m >= seg.start_month && m <= seg.end_month;
            row.push({ text: '', options: active ? { fill: { color: '22C55E' } } : { fill: { color: 'F4F4F5' } } });
        }
        rows.push(row);
    }

    slide.addTable(rows, {
        x: 0.4, y: 1.4, w: SLIDE_W - 0.8, h: 4.5,
        fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM,
        border: { type: 'solid', pt: 0.5, color: BORDER_GREY },
    });

    slide.addText(
        `Bracket: ${tl.bracket}-Monate-Klasse · Gesamtdauer: ${tl.total_months} Monate (inkl. ${tl.staffing_delay_months}m Staffing + 3m Managed Services)`,
        {
            x: 0.4, y: 6.2, w: SLIDE_W - 0.8, h: 0.3,
            fontSize: FS_TABLE_BODY_SM, fontFace: FONT_FAMILY, color: TEXT_MUTED,
        },
    );
}

// ──────────────────────────────────────────────────────────────
// Slide 5 — Licensing & Accelerators
// ──────────────────────────────────────────────────────────────

function addLicensingSlide(pptx: PptxGenJS, input: BuildInput, pageNo: number): void {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    pageHeader(slide, 'Licensing & Accelerators', pageNo);

    const { licensing, accelerators, project } = input;

    // ── Licensing table ──────────────────────────────────────
    const licRows: any[] = [
        [
            { text: 'Lizenz', options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Qty',    options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Preis',  options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Cycle',  options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Total',  options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
        ],
    ];
    if (licensing.lines.length === 0) {
        licRows.push([{ text: 'Keine Lizenzen erfasst.', options: { color: TEXT_MUTED, colspan: 5 } as any }]);
    } else {
        for (const l of licensing.lines) {
            licRows.push([
                { text: l.name },
                { text: String(l.qty),                                     options: { align: 'right' } },
                { text: fmtCurrency(l.effective_price, project.region),   options: { align: 'right' } },
                { text: l.billing_cycle === 'monthly' ? 'monatl.' : 'einmalig' },
                { text: fmtCurrency(l.line_total, project.region),        options: { align: 'right' } },
            ]);
        }
    }
    slide.addTable(licRows, {
        x: 0.4, y: 1.4, w: SLIDE_W - 0.8, h: 2.5,
        fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM,
        border: { type: 'solid', pt: 0.5, color: BORDER_GREY },
    });

    // ── Accelerators table ───────────────────────────────────
    const accRows: any[] = [
        [
            { text: 'Accelerator',   options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Listpreis/mo',  options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
            { text: 'Effektiv',      options: { bold: true, fill: { color: BRAND_BLUE }, color: 'FFFFFF' } },
        ],
    ];
    if (accelerators.lines.length === 0) {
        accRows.push([{ text: 'Keine Accelerators aktiv (oder noch keine Preise gesetzt).', options: { color: TEXT_MUTED, colspan: 3 } as any }]);
    } else {
        for (const a of accelerators.lines) {
            accRows.push([
                { text: a.name },
                { text: fmtCurrency(a.monthly_price,   project.region), options: { align: 'right' } },
                { text: fmtCurrency(a.effective_price, project.region), options: { align: 'right' } },
            ]);
        }
    }
    slide.addTable(accRows, {
        x: 0.4, y: 4.1, w: SLIDE_W - 0.8, h: 2.0,
        fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM,
        border: { type: 'solid', pt: 0.5, color: BORDER_GREY },
    });

    slide.addText(
        `Year-1 License: ${fmtCurrency(licensing.year_1_total, project.region)} · Annual recurring: ${fmtCurrency(licensing.total_annual + accelerators.total_annual, project.region)}`,
        {
            x: 0.4, y: 6.3, w: SLIDE_W - 0.8, h: 0.3,
            fontSize: FS_TABLE_BODY_SM, fontFace: FONT_FAMILY, color: TEXT_MUTED,
        },
    );
}

// ──────────────────────────────────────────────────────────────
// Slide 6 — Migration Plan
// ──────────────────────────────────────────────────────────────

function addMigrationSlide(pptx: PptxGenJS, input: BuildInput, pageNo: number): void {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    pageHeader(slide, 'Migration Plan', pageNo);

    const m = input.migration;
    const cats = [
        ['setup',         'Set-Up Data',       m.setup]         ,
        ['master',        'Master Data',        m.master]        ,
        ['transactional', 'Transactional Data', m.transactional] ,
        ['historical',    'Historical Data',    m.historical]    ,
    ] as const;

    const lines: string[] = [];
    for (const [, label, entries] of cats) {
        const inScope = entries.filter(e => e.in_scope);
        lines.push(`${label} (${inScope.length}/${entries.length} in scope):`);
        if (inScope.length === 0) {
            lines.push('  —');
        } else {
            for (const e of inScope.slice(0, 6)) {
                lines.push(`  ✓ ${e.name}`);
            }
            if (inScope.length > 6) lines.push(`  …und ${inScope.length - 6} weitere`);
        }
        lines.push('');
    }

    slide.addText(lines.join('\n'), {
        x: 0.4, y: 1.4, w: SLIDE_W - 0.8, h: 5.5,
        fontSize: FS_TABLE_BODY_SM, fontFace: FONT_FAMILY, color: TEXT_DARK, valign: 'top',
    });
}

// ──────────────────────────────────────────────────────────────
// Public API
// ──────────────────────────────────────────────────────────────

export async function buildPptx(input: BuildInput): Promise<Buffer> {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.author = 'RSM Solution Nexus';
    pptx.title  = `Scoping ${input.project.name}`;

    addTitleSlide(pptx, input, 1);
    addSummarySlide(pptx, input, 2);
    addScopeSlide(pptx, input, 3);
    addTimelineSlide(pptx, input, 4);
    addLicensingSlide(pptx, input, 5);
    addMigrationSlide(pptx, input, 6);

    const buf = await pptx.write({ outputType: 'nodebuffer' });
    return buf as Buffer;
}
