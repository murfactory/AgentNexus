# Projektscoping Phase 4C — Timeline Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Gantt-Style Timeline-Tab `/timeline` mit 7 Phasen × N Monaten. Pure-Aggregation, kein DB-State.

**Architecture:** Pure-Function `computeTimeline()` mappt Total-One-Time-Cost auf Bracket + Phasen-Dauern. Eine neue Sub-Route, Tab-Nav-Extension, 2 UI-Komponenten (Page + Gantt).

**Spec:** [docs/superpowers/specs/2026-05-19-projektscoping-phase4c-timeline-design.md](docs/superpowers/specs/2026-05-19-projektscoping-phase4c-timeline-design.md)

**Prerequisite:** Phase 4A+4B live ✅

---

## File Structure

**Create:**
- `features/projektscoping/lib/timeline.ts` — pure function + types
- `features/projektscoping/lib/__tests__/timeline.test.ts` — 5 vitest cases
- `features/projektscoping/components/timeline-gantt.tsx` — Gantt-table renderer
- `features/projektscoping/components/project-timeline-page.tsx` — main page
- `app/[locale]/projektscoping/[id]/timeline/page.tsx` — server route

**Modify:**
- `features/projektscoping/components/project-tabs.tsx` — 5. Tab
- `messages/de.json` + `messages/en.json` — `Projektscoping.timeline` + `tabs.timeline`
- `test-projektscoping.mjs` — Section [12]

---

## Task 1 — Pure function + tests

VERBATIM aus Spec §1. Tests:

```typescript
import { describe, it, expect } from 'vitest';
import { computeTimeline } from '../timeline';

describe('computeTimeline', () => {
    it('returns null for null cost', () => {
        expect(computeTimeline(null)).toBeNull();
    });

    it('returns null for $0 cost', () => {
        expect(computeTimeline(0)).toBeNull();
    });

    it('small project ($100k) → bracket 3, staffing+5 phases+MAS', () => {
        const r = computeTimeline(100_000, 2)!;
        expect(r.bracket).toBe(3);
        const staff = r.segments.find(s => s.key === 'staffing');
        expect(staff?.start_month).toBe(1);
        expect(staff?.end_month).toBe(2);
        const mob = r.segments.find(s => s.key === 'mobilize');
        expect(mob?.start_month).toBe(3);
        // 2 staffing + 1 mob + 2 impl + 1 dep + 1 go = 7, +3 MAS = 10
        expect(r.total_months).toBe(10);
    });

    it('large project ($800k) → bracket 6, longer implementation', () => {
        const r = computeTimeline(800_000, 2)!;
        expect(r.bracket).toBe(6);
        const impl = r.segments.find(s => s.key === 'implementation')!;
        expect(impl.end_month - impl.start_month + 1).toBe(4); // 4 months impl
    });

    it('staffing_delay=0 → no staffing segment', () => {
        const r = computeTimeline(100_000, 0)!;
        expect(r.segments.find(s => s.key === 'staffing')).toBeUndefined();
        const mob = r.segments.find(s => s.key === 'mobilize')!;
        expect(mob.start_month).toBe(1);
    });

    it('phases are sequential', () => {
        const r = computeTimeline(300_000, 2)!;
        const mob = r.segments.find(s => s.key === 'mobilize')!;
        const impl = r.segments.find(s => s.key === 'implementation')!;
        const dep = r.segments.find(s => s.key === 'deployment')!;
        const go = r.segments.find(s => s.key === 'go_live')!;
        expect(impl.start_month).toBe(mob.end_month + 1);
        expect(dep.start_month).toBe(impl.end_month + 1);
        expect(go.start_month).toBe(dep.end_month + 1);
    });
});
```

Run `npx vitest run features/projektscoping/lib/__tests__/timeline.test.ts` — expect 5/5 PASS.

---

## Task 2 — Tab Nav extension to 5 tabs

MODIFY `features/projektscoping/components/project-tabs.tsx`:

```typescript
const isTimeline = path.endsWith('/timeline');
const isSummary = path.endsWith('/summary') && !isTimeline;
const isMigration = path.endsWith('/migration') && !isSummary && !isTimeline;
const isTechnical = path.endsWith('/technical') && !isMigration && !isSummary && !isTimeline;
const isScope = !isSummary && !isMigration && !isTechnical && !isTimeline;
```

Render order: Scope / Technical / Migration / Summary / Timeline.

---

## Task 3 — Gantt component

CREATE `features/projektscoping/components/timeline-gantt.tsx`:

```typescript
'use client';
import { useTranslations } from 'next-intl';
import type { TimelineResult, TimelineSegmentKey } from '../lib/timeline';

interface Props { result: TimelineResult; }

const SEGMENT_ORDER: TimelineSegmentKey[] = [
    'staffing', 'mobilize', 'implementation', 'deployment',
    'go_live', 'project_management', 'managed_app_services',
];

export function TimelineGantt({ result }: Props) {
    const t = useTranslations('Projektscoping.timeline');
    const months = Array.from({ length: result.total_months }, (_, i) => i + 1);

    return (
        <div className="rounded border border-[#2d3136] bg-[#1a1d21] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#2d3136] text-sm text-zinc-400">
                {t('info', { bracket: result.bracket, total: result.total_months })}
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-[#0f1419] text-xs uppercase text-zinc-500">
                        <tr>
                            <th className="px-3 py-2 text-left sticky left-0 bg-[#0f1419]">Phase</th>
                            {months.map(m => (
                                <th key={m} className="px-2 py-2 text-center min-w-[3rem]">M{m}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2d3136]">
                        {SEGMENT_ORDER.map(key => {
                            const seg = result.segments.find(s => s.key === key);
                            if (!seg) return null;
                            return (
                                <tr key={key} className="text-zinc-300">
                                    <td className="px-3 py-2 sticky left-0 bg-[#1a1d21] font-medium">{t(`phase.${key}`)}</td>
                                    {months.map(m => {
                                        const active = m >= seg.start_month && m <= seg.end_month;
                                        return (
                                            <td key={m} className="p-1 text-center">
                                                <div className={active
                                                    ? 'h-6 rounded bg-emerald-500/40 border border-emerald-500'
                                                    : 'h-6 rounded bg-zinc-800/30'} />
                                            </td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
```

---

## Task 4 — Timeline page

CREATE `features/projektscoping/components/project-timeline-page.tsx`:

Mirror ProjectSummaryPage's full-load pattern. Compute summary → use `summary.one_time_services_total` as input to `computeTimeline()`.

```typescript
'use client';
// imports + state mirror ProjectSummaryPage

export function ProjectTimelinePage({ projectId }: { projectId: number }) {
    // ... same load logic + summary computation ...
    const timeline = useMemo(() => {
        if (!project || !summary) return null;
        return computeTimeline(summary.one_time_services_total, 2);
    }, [project, summary]);

    if (loading || !project) return <div className="p-6 text-zinc-400">…</div>;

    return (
        <div className="space-y-4 p-6">
            <ProjectHeader project={project} onPatch={onHeaderPatch} />
            <ProjectTabs projectId={projectId} />
            <h2 className="text-base font-medium text-white">📅 {t('title')}</h2>
            {timeline ? (
                <TimelineGantt result={timeline} />
            ) : (
                <div className="rounded border border-amber-700/40 bg-[#1a1d21] p-4 text-sm text-amber-300">
                    {t('emptyHint')}
                </div>
            )}
        </div>
    );
}
```

---

## Task 5 — Server route

CREATE `app/[locale]/projektscoping/[id]/timeline/page.tsx`:

```typescript
import { ProjectTimelinePage } from '@/features/projektscoping/components/project-timeline-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ProjectTimelinePage projectId={Number(id)} />;
}
```

---

## Task 6 — i18n

Both `messages/de.json` + `messages/en.json` under `Projektscoping`:

```json
"tabs": { ..., "timeline": "Timeline" },
"timeline": {
    "title": "Projekt-Timeline",
    "emptyHint": "Setze einen Tagessatz und wähle Scope-Items, um die Timeline zu sehen.",
    "info": "Bracket: {bracket}-Monate-Klasse · Gesamtdauer: {total} Monate",
    "phase": {
        "staffing": "Staffing / Project Activation",
        "mobilize": "Mobilize / Solution Verification",
        "implementation": "Implementation",
        "deployment": "Deployment",
        "go_live": "Go Live",
        "project_management": "Project Management",
        "managed_app_services": "Managed Application Services"
    }
}
```

EN mirror with English phase names.

---

## Task 7 — Smoke section [12]

INSERT in `test-projektscoping.mjs` AFTER section [11] Summary, BEFORE [6]:

```javascript
    // -- 12. Timeline tab — Gantt with phases × months --
    console.log('\n[12] Timeline tab');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/timeline', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);
        const bodyText = await page.locator('body').innerText();
        check('Timeline header visible', /Projekt-Timeline/i.test(bodyText), 'header check');
        check('Implementation phase row visible', /Implementation/i.test(bodyText), 'phase row check');
        check('Month column header visible', /M1\b/.test(bodyText), 'M1 visible');
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('timeline-tab prerequisites', false, 'no detail page');
    }

```

---

## Task 8 — Deploy + verify

1. PR + merge
2. `gh workflow run deploy.yml -f environment=production`
3. Smoke gegen prod → expect 19 PASS (16 alt + 3 neu)
4. Memory + Handover update
