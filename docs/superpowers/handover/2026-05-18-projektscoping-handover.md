# Projektscoping — Handover 2026-05-18

Übergabe an die nächste Session. Lesen, dann direkt los — alle Spec/Pläne und der WIP-Branch sind committed.

## TL;DR

**Phase 3B (Accelerators)** ist mittendrin auf Branch `feature/projektscoping-phase3b-accelerators`. Backend (4 von 9 Tasks) ist fertig + grün getestet, UI fehlt komplett.

Nächste Session: Tasks 5-9 abarbeiten (UI + i18n + Smoke + Deploy + Verify). Spec + Plan sind committed, jede Task hat darin verbatim-Code-Snippets — Subagents können direkt dispatched werden.

## Was heute live ging (alle auf prod)

| Phase | PR | Status |
|---|---|---|
| 3A — Licensing (vorher) | #282, #285 etc. | ✅ live |
| 3C — Technical Modifications | #292 | ✅ live |
| 3C — fix: McpContext.adoToken Build-Blocker | #293 | ✅ live |
| 3C — fix: Grand-Total-Card eigenständiges Component | #294 | ✅ live |
| 3C — fix: Technical-Tab lädt scope+licenses für Grand-Total | #295 | ✅ live |

Smoke gegen prod: **13/13 PASS**.
Pool-Smoke W1+W2 (manueller Deep-Test): **14/14 PASS** nach Fix-Iteration (#294 + #295).

## Aktueller WIP — Phase 3B Backend ist fertig

Branch: `feature/projektscoping-phase3b-accelerators` (von origin/main, gepusht).

Committed:
- `docs/superpowers/specs/2026-05-18-projektscoping-phase3b-accelerators-design.md`
- `docs/superpowers/plans/2026-05-18-projektscoping-phase3b-accelerators.md`
- **Task 1**: `shared/lib/db/migrations/051_projektscoping_accelerators.sql` — fügt `monthly_price` + `is_accelerator` auf `ScopeCatalogItems` + `accelerator_discount_pct` auf `ScopingProjects`. Flagged die 22 bestehenden RSM-Accelerator-Items via UPDATE.
- **Task 2**: `features/projektscoping/lib/accelerators.ts` — Pure-function `computeAcceleratorsTotals(items, region, discount)`. 6/6 vitest grün.
- **Tasks 3+4**: DB-Types (`ScopeCatalogItemRow`, `ScopingProjectRow`), `CatalogItem` + `ProjectListItem` extended, Zod-Schema in `UpdateProjectHeaderInput` (`accelerator_discount_pct: 0..0.5`), API-Client `patchHeader` extended.

TSC bei baseline 7 (unverändert). 20/20 projektscoping vitest grün, 129/129 total.

## Was die nächste Session machen muss — Tasks 5-9

Plan hat verbatim-Code für jedes. Empfehlung: pro Task einen Subagent dispatchen.

### Task 5 — UI: Inputs + Accordion-Badges + Right-Panel-Block
- `features/projektscoping/components/budget-panel-inputs.tsx` — neuer Debounced-Input für `accelerator_discount_pct` (Display als %, store als decimal)
- `features/projektscoping/components/scope-item-row.tsx` — `$X/mo`-Badge wenn `is_accelerator && monthly_price !== null`
- `features/projektscoping/components/budget-panel-accelerators.tsx` — NEU. Pro-Line + Subtotal + Discount + Annual. Renders nichts wenn `lines.length === 0`. Uses `fmtCurrency` aus `lib/format.ts`.

### Task 6 — Wire BudgetPanel + Grand-Total
- `budget-panel.tsx` — flatten tree → items, call `computeAcceleratorsTotals(items, region, project.accelerator_discount_pct)`, render `<BudgetPanelAccelerators>` zwischen Sections und Technical. Pass `acceleratorsAnnual` an `<BudgetPanelGrandTotal>`.
- `budget-panel-grand-total.tsx` — neue Prop `acceleratorsAnnual: number`, include in total, label-key auf `Projektscoping.accelerators.rightPanel.grandTotal`.

### Task 7 — i18n
Add `Projektscoping.accelerators` namespace in `messages/de.json` + `messages/en.json` (siehe Plan).

### Task 8 — Smoke-Test
`test-projektscoping.mjs` Section [9] — Accelerators-Block prüfen. **CAVEAT**: requires at least one seeded `monthly_price` in der DB — sonst assertion failt sauber mit "block not rendered (likely no monthly_price seeded)".

### Task 9 — Deploy + Verify
1. PR + merge + `gh workflow run deploy.yml -f environment=production`
2. Migrate via `/api/migrate?file=051_projektscoping_accelerators.sql` (Header `x-migrate-secret: $(az keyvault secret show --vault-name kv-rsm-solution-nexus --name AUTH-SECRET --query value -o tsv)`)
3. **One-off SQL seed** (RSM-controlled prices, beispiel — kein Code-Commit nötig):
   ```sql
   UPDATE ScopeCatalogItems
   SET monthly_price = 250.00
   WHERE is_accelerator = 1 AND code = 'INDUSTRY_ESSENTIALS_FOR_BC';  -- finde echten Code
   ```
4. Smoke gegen prod
5. Update `memory/project_projektscoping_status.md`

## Kontext für Wiedereinstieg

- **Single-source-of-truth Pattern für Phase 3B (Option A)**: Accelerators bleiben Items im Scope-Catalog (Toggle dort wie heute), nur 2 neue Spalten + 1 Project-Discount geben ihnen Preise. Excel macht's auch so (Toggle in Scope Sheet, Preis in Accelerators Sheet, verlinkt via Zeilennummer).
- **Pure-Function-Pattern**: `computeBudget`, `computeLicensingTotals`, `computeModificationsTotals`, `computeAcceleratorsTotals` — alle in `features/projektscoping/lib/*.ts`, alle vitest-getestet, alle client-side im Render aufgerufen (kein Server-Roundtrip per Toggle).
- **Currency-Formatter**: `fmtCurrency()` aus `features/projektscoping/lib/format.ts` — handles `$70`, `$1.6k`, `$2.1M`, `null → '—'`.
- **Grand-Total-Card-Architektur**: jetzt eigenständig in `budget-panel-grand-total.tsx`, rendered whenever `(impl + lic) > 0`. Bekommt in Phase 3B `acceleratorsAnnual` als weitere Summand-Prop.
- **Tab-Routing**: `/projektscoping/[id]` (Scope) + `/projektscoping/[id]/technical` — beide Pages laden full data (scope-tree, licenses, modifications) und teilen die Project-Inputs.

## Was NICHT zu tun

- **Nicht** die `BudgetPanelLicensing` / `BudgetPanelTechnical` / `BudgetPanelAccelerators` Components vereinigen — sie haben unterschiedliche Math-Semantik (Lic = monthly/annual/one_time, Tech = days × rate, Acc = monthly × 12 × discount).
- **Nicht** die Grand-Total-Card duplizieren — eine zentrale in `budget-panel-grand-total.tsx`.
- **Nicht** monthly_price im Seed setzen — RSM macht das via DB-Update post-deploy.
- **Nicht** Phase 3D (Migration/Export) anfangen bevor 3B durch ist — sonst zu viele lose Enden gleichzeitig.

## Reference

- Spec: [docs/superpowers/specs/2026-05-18-projektscoping-phase3b-accelerators-design.md](docs/superpowers/specs/2026-05-18-projektscoping-phase3b-accelerators-design.md)
- Plan: [docs/superpowers/plans/2026-05-18-projektscoping-phase3b-accelerators.md](docs/superpowers/plans/2026-05-18-projektscoping-phase3b-accelerators.md)
- Memory: `~/.claude/projects/c--Dev-Digital-Solutions-RSM-Solution-Nexus/memory/project_projektscoping_status.md`
- Smoke-Pattern: `node test-projektscoping.mjs https://rsm-nxs-prd-8r2.azurewebsites.net "$(az keyvault secret show --vault-name kv-rsm-solution-nexus --name TEST-ACCOUNT-PASSWORD --query value -o tsv)"`
- Pool-Smoke: invoke skill `pool-smoke-test`, 2 worker reichen für 3B (1× happy-path, 1× edge-cases incl. discount-math)

## Last verified prod state (2026-05-18, ~13:30 UTC)

```
[1] Login                ✅
[2] List page            ✅
[3] Button text          ✅
[4] Create US project    ✅
[5] 149 Items            ✅
[5b] Budget panel        ✅
[7] Licenses Year-1      ✅
[8] Technical tab        ✅
[6] Archive cleanup      ✅
```

Phase 3B fügt [9] hinzu. Erwartung: 14/14 PASS nach voller Implementation.
