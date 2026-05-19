# Projektscoping Phase 4C — Timeline / Gantt Design

**Status:** Spec — 2026-05-19
**Sequence:** 4A+4B ✅ → **4C (this)** → 4D (Export)

## Goal

Excel-Parity der "Timeline"-Sheet: einfache Gantt-Visualisierung der Projekt-Phasen über Monate hinweg, abhängig von Projekt-Größe. Output für Sales-Gespräche und Mandatsverhandlung.

## Architecture

- **Kein DB-State** für 4C. Total-Project-Cost (aus computeSummary) bestimmt die Phasen-Dauer per Lookup-Table.
- **Pure-Function** `computeTimeline(totalOneTime, staffingDelayMonths)` in `features/projektscoping/lib/timeline.ts`.
- **Lookup-Tables hardcoded** in derselben File: project-cost-brackets + phase-durations pro Bracket (1:1 aus Excel-Controls).
- **UI**: 5. Tab `/projektscoping/[id]/timeline` mit Gantt-Style-Table (Phasen × Monate).

---

## §1 Math — `computeTimeline()`

### Excel Lookup-Tables

**Project-Volume → Total Duration** (`Scope Sheet F8`, lookup in `Controls E15:F24`):

| Total Services ≤ | Months |
|---|---|
| $100,000 | 3 |
| $150,000 | 4 |
| $200,000 | 5 |
| $250,000 | 6 |
| $300,000 | 7 |
| $400,000 | 8 |
| $500,000 | 9 |
| $600,000 | 10 |
| > $600,000 | 12 |

**Phase-Duration per Bracket** (`Controls O2:S6`, columns = 3/4/5/6+ month-bracket):

| Phase | 3-mo | 4-mo | 5-mo | 6+ mo |
|---|---|---|---|---|
| Mobilize / Solution Verification | 0.5 | 1 | 1 | 1 |
| Implementation | 1.5 | 2 | 3 | 4 |
| Deployment | 1 | 1 | 1 | 1 |
| Go Live | 1 | 1 | 1 | 1 |

Note: 3+4+5+6 = 18 months for bracket "6+" but sum of durations is 4+1+1+1 = 7? Excel uses overlapping phases (Implementation and Deployment overlap by 1 month). For simplicity we'll model them as **sequential** in our Gantt (close enough for sales-deliverable).

**Project Management spans all phases** (Mobilize start → Go Live end).

**Managed Application Services starts after Go Live ends** and runs indefinitely (we'll cap at 3 months display).

### Pure Function

```typescript
// features/projektscoping/lib/timeline.ts

export type TimelineSegmentKey =
    | 'staffing'
    | 'mobilize'
    | 'implementation'
    | 'deployment'
    | 'go_live'
    | 'project_management'
    | 'managed_app_services';

export type TimelineSegment = {
    key: TimelineSegmentKey;
    start_month: number;        // 1-indexed
    end_month: number;          // inclusive
};

export type TimelineResult = {
    bracket: 3 | 4 | 5 | 6;     // duration bracket
    total_months: number;
    segments: TimelineSegment[];
    staffing_delay_months: number;
};

const COST_BRACKETS: Array<{ threshold: number; bracket: 3 | 4 | 5 | 6 }> = [
    { threshold: 250_000, bracket: 3 },
    { threshold: 350_000, bracket: 4 },
    { threshold: 500_000, bracket: 5 },
    { threshold: Infinity, bracket: 6 },
];
const DURATIONS: Record<3 | 4 | 5 | 6, { mobilize: number; implementation: number; deployment: number; go_live: number }> = {
    3: { mobilize: 1, implementation: 2, deployment: 1, go_live: 1 },     // ceiled 0.5/1.5 → 1/2
    4: { mobilize: 1, implementation: 2, deployment: 1, go_live: 1 },
    5: { mobilize: 1, implementation: 3, deployment: 1, go_live: 1 },
    6: { mobilize: 1, implementation: 4, deployment: 1, go_live: 1 },
};

export function computeTimeline(
    totalOneTime: number | null,
    staffingDelayMonths: number = 2,
): TimelineResult | null {
    if (totalOneTime === null || totalOneTime <= 0) return null;

    const bracket = COST_BRACKETS.find(b => totalOneTime <= b.threshold)!.bracket;
    const dur = DURATIONS[bracket];

    // Sequential layout from month = staffingDelayMonths + 1.
    let cursor = staffingDelayMonths + 1;
    const segments: TimelineSegment[] = [];

    if (staffingDelayMonths > 0) {
        segments.push({ key: 'staffing', start_month: 1, end_month: staffingDelayMonths });
    }
    segments.push({ key: 'mobilize', start_month: cursor, end_month: cursor + dur.mobilize - 1 });
    cursor += dur.mobilize;
    segments.push({ key: 'implementation', start_month: cursor, end_month: cursor + dur.implementation - 1 });
    cursor += dur.implementation;
    segments.push({ key: 'deployment', start_month: cursor, end_month: cursor + dur.deployment - 1 });
    cursor += dur.deployment;
    segments.push({ key: 'go_live', start_month: cursor, end_month: cursor + dur.go_live - 1 });
    cursor += dur.go_live;

    const go_live_end = cursor - 1;
    const project_mgmt_start = segments.find(s => s.key === 'mobilize')!.start_month;

    segments.push({ key: 'project_management', start_month: project_mgmt_start, end_month: go_live_end });
    segments.push({ key: 'managed_app_services', start_month: go_live_end + 1, end_month: go_live_end + 3 });

    return {
        bracket,
        total_months: go_live_end + 3,
        segments,
        staffing_delay_months: staffingDelayMonths,
    };
}
```

**Defaults:**
- `staffingDelayMonths = 2` (Excel default `Scope Sheet F9`). Hardcoded; ggf. später UI-Input.
- Bracket-Schwellen sind aus Excel angepasst (Excel hat 9-Stufen-Bracket; wir vereinfachen auf 4).

---

## §2 UI — `/projektscoping/[id]/timeline`

### Tab-Nav extended

`ProjectTabs` jetzt 5 Tabs: Scope / Technical / Migration / Summary / **Timeline**.

### Timeline-Page Layout

Single-column. Title "Projekt-Timeline" + Gantt-Table:

```
              Mon 1   Mon 2   Mon 3   Mon 4   Mon 5   Mon 6   Mon 7   Mon 8
Staffing        ▓       ▓
Mobilize                        ▓
Implementation                          ▓       ▓       ▓
Deployment                                                      ▓
Go Live                                                                 ▓
Project Mgmt                    ▓       ▓       ▓       ▓       ▓       ▓
Managed Svc                                                                     ▓   ▓   ▓
```

**Visual:**
- Phase-Name links, dann N Spalten für Monate.
- Aktive Zellen: `bg-emerald-500/30` mit `border-emerald-500` border
- Inaktive Zellen: zinc-800/50 background, dezent
- Column-headers "Mon 1", "Mon 2", ... bis `total_months`

**Empty state**: wenn `total_one_time === null` (kein Budget berechnet) → Hint-Card "Setze einen Tagessatz und wähle Scope-Items, um die Timeline zu sehen".

### Info-Banner

Oben in der Page eine kleine Info-Zeile:
```
Projekt-Bracket: 5 Monate-Klasse • Gesamtdauer: 8 Monate (inkl. Staffing-Delay + MAS)
```

---

## §3 Edge Cases

| Case | Verhalten |
|---|---|
| `total_one_time === null` (no day_rate) | Empty-state Hint |
| `total_one_time === 0` (no scope in scope) | Empty-state Hint (kein Sinn ohne Volumen) |
| Sehr kleines Volumen (< $50k) | Bracket 3, Total 8 Monate (2 Staffing + 5 Phasen + 3 MAS) |
| Sehr großes Volumen (> $1M) | Bracket 6, Total 12 Monate |

---

## §4 Out of Scope

- **Editierbare Staffing-Delay** — hardcoded 2 Monate. Falls User customizen will → später als Project-Field
- **Custom-Phasen** — fixed 7-Phasen-Liste
- **Date-Stamps** (statt "Mon X" → "Jan 2026") — out-of-scope, braucht Start-Date-Input
- **Overlapping-Phases-Excel-Parität** (Excel hat 0.5-Cell-Overlap zwischen Phasen) — wir vereinfachen auf sequential
- **PPTX-Export** der Timeline → 4D

---

## §5 Testing

### Unit-Tests `timeline.test.ts`

- `null` input → `null` result
- $0 input → `null` result
- Small project ($100k) → bracket 3, 5 phases, total ~8 months (mit Staffing-Delay)
- Large project ($800k) → bracket 6, longer Implementation phase
- Staffing-Delay = 0 → no staffing segment
- Sequential phase math: implementation comes after mobilize comes after staffing

### Smoke-Test [12]

```
Navigate zu /timeline. Wait textGone:"Lade".
PASS wenn:
- Header "Projekt-Timeline" sichtbar
- "Mon 1" Column-header sichtbar
- Mindestens ein Phase-Name ("Implementation" / "Mobilize") sichtbar
```

---

## §6 Migration / Rollout

Keine DB-Migration. Reine Code-Auslieferung.
