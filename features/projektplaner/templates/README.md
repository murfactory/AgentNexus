# Weekly Status Template

`weekly-status.pptx` is the master template used by the Projektplaner PPTX export
pipeline (`features/projektplaner/lib/export/pptx-generator.ts`).

## Origin

Copied as-is from `C:\Users\37761\Downloads\ProjektPlan_Template\RSM_Microsoft_Weekly_StatusReport.pptx`.
No placeholders were introduced programmatically — the file is the vanilla RSM
Microsoft Weekly Status Report design.

## Required manual preparation (before the first real export)

The export pipeline uses [`easy-template-x`](https://www.npmjs.com/package/easy-template-x),
which performs token replacement on `{placeholder}` strings anywhere in the
slide text frames. The following placeholders must be added by the PM inside
PowerPoint before the first real export:

### Slide 1 — Title

- `{projectName}`
- `{clientName}`
- `{reportDate}`
- `{reportWeek}`

### Slide 2 — Timeline

- `{timelineImage}` — text placeholder that will be replaced by the 768×220 PNG
  rendered by `timeline-renderer.ts`. Place a text box where the image should
  land; the image will be inserted at that position.

### Slide 3 — Traffic Light Table

Each row has three cells: an Area label (static text), a Note cell (text), and
a Status cell that gets a dynamically-coloured circle PNG.

**Area cells** — set static labels, not placeholders:
- `Overall` / `Schedule` / `Budget` / `Scope` / `Resources`

**Note cells** — token gets replaced with the note text:
- `{overallNote}` / `{scheduleNote}` / `{budgetNote}` / `{scopeNote}` / `{resourcesNote}`

**Status cells** — delete any hard-coded coloured circles in the template and
insert a small text box (~1 cm × 1 cm) per row, containing one of these
tokens. The token is replaced by a 32×32 PNG circle filled green/yellow/red
according to the actual status value:

- `{overallStatusDot}`
- `{scheduleStatusDot}`
- `{budgetStatusDot}`
- `{scopeStatusDot}`
- `{resourcesStatusDot}`

**Legacy text-only tokens** (still bound to the raw status string `green` /
`yellow` / `red`) are kept for backward compatibility but should NOT be used
on the visual table — they exist for cases where you want the literal word
somewhere off-table:
`{overallStatus}` / `{scheduleStatus}` / `{budgetStatus}` / `{scopeStatus}` / `{resourcesStatus}`

### Slide 4 — Completed / Upcoming Bullets

- `{#completed}{.}{/completed}` — bullet loop over completed items
- `{#upcoming}{.}{/upcoming}` — bullet loop over upcoming items

### Slide 5 — Activities Table

Row loop:

```
{#activities}{area}{title}{state}{assignee}{/activities}
```

### Slides 6 / 7 — Decisions

- `{#decisionsOpen}…{/decisionsOpen}` — row loop for open decisions
- `{#decisionsClosed}…{/decisionsClosed}` — row loop for closed decisions

### Slide 8 — Risks

- `{#risksOpen}…{/risksOpen}` — row loop for open risks

### Slide 9 — Budget

EUR-basierte Tokens (Default für Kunden-Reports):
- `{budgetAmount}` — z.B. `"50.000,00 EUR"` (formatiert nach DE-Locale; `"n/a"` wenn `Projects.budget_amount` nicht gesetzt)
- `{budgetUsed}` — Summe aller WorkspaceTimeEntries × hourly_rate, EUR-formatiert
- `{budgetRemaining}` — `budget_amount − used`, EUR-formatiert (`"n/a"` wenn Total nicht gesetzt)

Stunden-basierte Tokens (für interne Reports):
- `{budgetHoursTotal}` — z.B. `"500,0 Std"` (aus `Projects.budget_hours`)
- `{budgetHoursUsed}` — Summe `duration_minutes/60` aller TimeEntries
- `{budgetHoursRemaining}` — `budget_hours − used`

Alle Tokens fallen auf `"n/a"` zurück, wenn keine Zeiterfassungs-Daten oder kein Budget-Wert vorhanden.

## Robustness

The generator is **forgiving**: `easy-template-x` leaves text unchanged when a
placeholder is missing. Running the export against a freshly-copied template
(without any placeholders yet) will therefore still succeed — it just returns
the master design with no data injected. This is intentional for the MVP so
the PM can roll out placeholders incrementally.

## Saving

Keep the file as `.pptx` (Office Open XML) — **not** the legacy binary `.ppt`
format. `easy-template-x` only reads the modern container format.
