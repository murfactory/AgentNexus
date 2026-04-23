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

Each row carries a status cell (traffic light color, static design) + a note
cell (text). Add these placeholders in the note cells:

| Dimension | Status key | Note key |
|-----------|------------|----------|
| Overall | `{overallStatus}` | `{overallNote}` |
| Schedule | `{scheduleStatus}` | `{scheduleNote}` |
| Budget | `{budgetStatus}` | `{budgetNote}` |
| Scope | `{scopeStatus}` | `{scopeNote}` |
| Resources | `{resourcesStatus}` | `{resourcesNote}` |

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

- `{budgetAmount}`
- `{budgetUsed}`
- `{budgetRemaining}`

## Robustness

The generator is **forgiving**: `easy-template-x` leaves text unchanged when a
placeholder is missing. Running the export against a freshly-copied template
(without any placeholders yet) will therefore still succeed — it just returns
the master design with no data injected. This is intentional for the MVP so
the PM can roll out placeholders incrementally.

## Saving

Keep the file as `.pptx` (Office Open XML) — **not** the legacy binary `.ppt`
format. `easy-template-x` only reads the modern container format.
