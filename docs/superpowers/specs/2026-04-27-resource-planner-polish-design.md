# Resource Planner — Polish (Modal-Block, Calendar-Kontrast, 1W-Zoom, krumme Daten)

**Status:** Design
**Datum:** 2026-04-27
**Folge-Iteration nach:** [PR #163 (Wochenstunden-Switch)](https://rsm-es-microsoft.ghe.com/RSM-Digital-Solutions/RSM-Solution-Nexus/pull/163)
**Scope:** Single-PR-Polish. Vier UX/Funktions-Verbesserungen am Resource Planner aus User-Feedback nach dem Hours-Rollout.

## Problem

Vier Beobachtungen aus dem ersten Live-Test des Stunden-Modus:

1. **Modal-Verhalten unzuverlässig:** Beim Versuch, den Inhalt eines Number-Inputs (z. B. Stunden pro Woche) per Drag zu selektieren, schließt sich das Modal teilweise — weil Mouse-Up außerhalb des Inner-Containers landet und der Backdrop-Click-Handler trotz `stopPropagation` triggert (Click-Event feuert auf gemeinsamem Vorfahren bei verschiedenen Mousedown-/Mouseup-Targets).
2. **Date-Picker schlecht lesbar:** `<input type="date">` zeigt im Dark-Theme ein schwarzes Calendar-Icon vor dunklem Hintergrund, plus das native Picker-Popup ist im Light-Theme — Kontrast-Bruch.
3. **Zoom-Stufen zu grob:** Nur 4W und 12W. Es fehlt 1W mit Tagesauflösung Mo–Fr — für die Detail-Sicht "wer macht was an welchem Tag dieser Woche".
4. **Datums-Eingabe blasenförmig:** "Von Woche / Bis Woche" normalisiert beliebige Datumsangaben auf den jeweiligen Wochenmontag und schreibt jede angeschnittene Woche als volle Woche. Eingabe "Mi 2026-04-15 → Fr 2026-04-24" wird zu zwei vollen Wochen `Mo–Fr` mit jeweils `hours_per_week` — der User wollte aber Mi–Fr in Woche 1 und Mo–Fr in Woche 2.

## Konstraints

- Single-PR, keine größere Refactor-Welle.
- Keine breaking changes für bestehende Allocations — die wenigen seit gestern (PR #163 + Migration 031) sollen automatisch das Default-Verhalten "Mo–Fr volle Werktagswoche" bekommen.
- Page-Layout-Contract aus repo-CLAUDE.md gilt weiter.
- Edit-Granularität bleibt **Wochen-basiert**. Kein Day-Edit; das wäre ein Schema-V2-Refactor (separate JSON-Spalte oder eigene Tabelle).

## Lösung

### Schema (Migration 032)

Zwei kleine Spalten auf `ResourceAllocations`, beide non-null mit Defaults — kein Backfill nötig, keine Datenverluste:

```sql
ALTER TABLE ResourceAllocations
  ADD workday_start TINYINT NOT NULL CONSTRAINT DF_Alloc_WdStart DEFAULT 1,
      workday_end   TINYINT NOT NULL CONSTRAINT DF_Alloc_WdEnd   DEFAULT 5;

ALTER TABLE ResourceAllocations
  ADD CONSTRAINT CK_Alloc_WorkdayRange CHECK (
      workday_start BETWEEN 1 AND 5
      AND workday_end BETWEEN 1 AND 5
      AND workday_start <= workday_end
  );
```

Werte:
- `1 = Mo, 2 = Di, 3 = Mi, 4 = Do, 5 = Fr` (1-basiert, matched dem `splitDateRangeByWeek`-Helper).
- Default `1, 5` = volle Werktagswoche → bestehende Rows verhalten sich wie bisher.
- Migrationsnummer wird beim Implementieren ggf. erhöht falls 032 belegt ist.

### Backend

**Repo (`features/resource-planner/lib/allocations-repo.ts`):**
- `ResourceAllocation`-Type um `workday_start: number` und `workday_end: number` erweitern.
- `mapRow` liest beide Spalten.
- `listAllocations`-`SELECT` liest beide Spalten.
- `getAllocation`-`SELECT` ebenso.
- `AssignmentCreateInput` erweitert sich nicht direkt — stattdessen wird die `weeks: string[]`-Form ersetzt durch `weeks: { week_start: string; workday_start: number; workday_end: number; hours: number }[]`. Damit kann die Hours-Pro-Rate pro Bucket variieren (Pflicht für angeschnittene Wochen).
- `createAssignment` nimmt diese Bucket-Liste und schreibt pro Bucket `(week_start, hours, workday_start, workday_end)`.

**API `/api/resource-planner/assignments` (POST):**
- Body-Felder umstellen: `from_week`/`to_week` → `from_date`/`to_date` (beliebige Wochentage akzeptiert).
- Validierung Mo–Fr-Mapping: liegt `from_date` auf Sa/So, fail-fast mit 400. Liegt `to_date` auf Sa/So, fail-fast mit 400. Wochenende-only-Range → 400.
- Bucket-Berechnung via `splitDateRangeByWeek` (existierender Helper). Pro Bucket:
  - `workday_start` = `min(workday_index)` der Tage im Range innerhalb dieser Woche.
  - `workday_end` = `max(workday_index)` ebenso.
  - `hours` = `hours_per_week × (workday_end − workday_start + 1) / 5`.
- Resultat als Bucket-Liste an `createAssignment`.

**API `/api/resource-planner/assignments/day-range` (POST, Vacation):**
- Bucket-Loop nutzt schon `splitDateRangeByWeek`. Erweitern: pro Bucket `workday_start`/`workday_end` aus den enthaltenen Tagen ableiten und mitgeben.
- Hours-Berechnung bleibt `workdays × 8h` (×0.5 bei half_day) — User-Verhalten unverändert.
- Da Buckets jetzt unterschiedliche `workday_start/end`-Werte haben, kann das bisherige Group-by-Hour-Count-Schema mehrere Gruppen erzeugen. Akzeptiert (gleiche Logik wie heute schon bei differierenden Werktagszahlen).

**API `/api/resource-planner/allocations/[id]` (PATCH):**
- Aktuell darf nur `hours` und `note` gepatcht werden. Bleibt so. Werktag-Range wird beim Anlegen festgeschrieben, nachträgliches Verschieben ist out-of-scope.

**`computeOverbookings` und `computeWeeklyUsage`:** unverändert — beide aggregieren `SUM(hours)` pro Woche, Werktag-Info ist hier irrelevant.

### Frontend

**Types (`features/resource-planner/types/index.ts`):**
- `ResourceAllocation` um `workday_start: number` und `workday_end: number`.
- `Zoom`-Type wird nicht hier geändert (in `use-planner-state.ts`).

**`use-planner-state.ts`:**
- `Zoom` von `4 | 12` auf `1 | 4 | 12` erweitern.
- `weeks`-Array für `zoom=1` enthält genau einen Eintrag (`anchorMonday`).
- `from`/`to` für Range-Berechnung: `from = anchorMonday`, `to = anchorMonday` (nur eine Woche).
- `weekUsageByUser` unverändert (gibt's in 1W-Modus auch — User-Tag-Cells leiten Soll/Ist-Werte aus dem einen Wocheneintrag ab und teilen durch Werktagszahl).

**`PlannerHeader`:**
- Toggle-Group erweitern um `1W`-Button vor `4W`/`12W`.
- `setZoom(1)` setzt den neuen Modus.

**`GanttGrid` (Conditional Rendering):**
- Wenn `zoom === 1`: Render 5 Tagesspalten Mo–Fr für die anchor-Woche statt einer Wochenspalte.
- Header: `Mo dd.MM` … `Fr dd.MM` mit Datum.
- Zellen: neue `<DayCell>`-Komponente.
- Sonst: unverändert (`<WeekCell>` × N Wochen).

**Neu: `DayCell` (`features/resource-planner/components/day-cell.tsx`):**
- Props: `allocations` (alle für User in dieser Woche), `dayIndex` (1–5), `projects`, `capacityHours`, `onClick`.
- Filter: zeigt nur Allocations, deren `[workday_start, workday_end]` den `dayIndex` enthält.
- Pro Allocation-Chip: Hours = `hours / (workday_end − workday_start + 1)`. Format wie `WeekCell`.
- Soll/Ist-Balken (3 px unten):
  - Soll = `capacityHours / 5`
  - Ist = Summe der gefilterten Per-Day-Hours
  - Färbung wie `WeekCell` (grün/gelb/rot).
- `onClick` öffnet `AssignmentDialog` mit `from_date = day_iso` und `to_date = day_iso` (bei leerer Cell), oder `AllocationDetailsPopover` für die Woche (bei Allocations).

**`AssignmentDialog`:**
- Backdrop-Click-Handler entfernen (`onClick={onClose}` raus). Inner-`stopPropagation` ebenfalls — wird obsolet.
- ESC-Listener: explizit nicht setzen. (Browser-Default reagiert nicht auf custom-Modals; falls doch, e.preventDefault.)
- "Von Woche" / "Bis Woche" → "Von Datum" / "Bis Datum". `value` und `onChange` ohne `mondayIsoFromString`-Normalisierung.
- Project-Preview rechnet pro-rated Hours aus `splitDateRangeByWeek` lokal nach (oder nutzt einen kleinen Client-Helper analog zur Server-Logik), zeigt korrekte Bucket-Liste mit unterschiedlichen Hours.
- POST-Body: `from_date`/`to_date` statt `from_week`/`to_week`.

**`AllocationDetailsPopover` und `UserDetailSheet`:**
- Backdrop-Click-Handler ebenfalls entfernen, analog. Konsistenz über alle Modals.

**`week-cell.tsx`:**
- Unverändert. Allocation-Chip zeigt Total-Hours der Woche, Werktag-Range ist im Tooltip optional erwähnt (`title={... `KW Mo–Fr` oder `KW Mi–Fr` ...}`) — minimaler Zusatz, damit der User in 4W/12W den krummen Range erkennt. Niedrige Priorität, kann auch weggelassen werden.

**Globales CSS (`app/globals.css`):**
```css
input[type="date"] {
  color-scheme: dark;
}
input[type="date"]::-webkit-calendar-picker-indicator {
  filter: invert(1) brightness(1.2);
  cursor: pointer;
}
```
App-weit gilt das automatisch für alle Date-Inputs (Resource Planner, Projektplaner, Workspace, Doc-Generator …) — gleicher Kontrast-Defekt überall, deshalb global statt Feature-scoped.

### Page-Layout-Contract

Erfüllt. Modals sind weiter Modal-Layer (kein Page-Header). Volle Seitenbreite bleibt. Tagesheader Mo–Fr sind innerhalb der Tabelle, kein Page-Header-Element.

## Tests / Verifikation

Manuelle Browser-Verifikation lokal mit `SKIP_AUTH=true`:

1. **Modal-Block:** "Neue Zuweisung" öffnen → mit der Maus auf die Stunden-Zahl klicken und nach links/rechts ziehen, Maus außerhalb des Modals loslassen → Modal bleibt offen. ESC drücken → Modal bleibt offen. Backdrop-Click → Modal bleibt offen. Nur X-Button und "Abbrechen" schließen. Selbiges für `AllocationDetailsPopover` und `UserDetailSheet`.
2. **Calendar-Icon:** Date-Inputs zeigen weißes Calendar-Icon. Native Picker öffnet sich im Dark-Mode.
3. **1W-Zoom:** Header zeigt `1W` als zusätzlichen Toggle. Klick darauf → Grid hat 5 Spalten Mo–Fr mit Datum. User-Zeilen zeigen Tageschips. Soll/Ist-Balken pro Tag in 5tel-Skalierung (8h Default).
4. **Krumme Daten:** "Neue Zuweisung" → Projekt-Modus → "Von Datum" Mi 2026-04-15, "Bis Datum" Fr 2026-04-24, `8h/Wo` → Save. In 1W-Ansicht (anchor = 2026-04-13): Mi/Do/Fr je 1.6h Chip, Mo/Di leer. Nächste Woche (anchor = 2026-04-20): Mo–Fr je 1.6h. In 4W/12W-Ansicht: Woche 1 Chip 4.8h (3/5), Woche 2 Chip 8h.
5. **Wochenende-only-Range:** "Von Sa, Bis So" → Frontend zeigt Fehler "Zeitraum enthält keine Werktage", Submit blockt.
6. **Bestehende Rows:** Existing Allocations (von vor Migration 032) zeigen Default `1/5` → in 1W-Ansicht über alle 5 Werktage gleichmäßig verteilt. Kein visueller Bruch.

## Rollout

- Branch `improve/resource-planner-polish`, Worktree `.worktrees/resource-planner-polish` von `origin/main` (bereits angelegt).
- 1 PR.
- Nach Merge: Migration 032 via `POST /api/migrate` gegen Prod (Staging-DB-Quota laut Memory tot, daher überspringen). Direkt danach `gh workflow run deploy.yml -f environment=production`.

## Risiken & Offene Punkte

- **Day-Edit nicht möglich:** User kann eine bestehende Wochen-Allocation nicht durch Klick auf einen Tag verändern. Workaround: Allocation löschen und neu anlegen mit krumem Datum. Akzeptabel für V1.
- **Native Date-Picker auf Firefox/Safari:** `::-webkit-calendar-picker-indicator` ist Webkit-spezifisch. Auf Firefox bleibt das Icon ggf. dunkel — `color-scheme: dark` allein hilft dort schon viel. Akzeptabel; falls Problem, Folge-Fix.
- **Migrationsnummer:** Falls 032 zwischenzeitlich vergeben (parallele Sessions), beim Implementieren auf nächste freie Nummer setzen. Konfliktfrei, weil ResourceAllocations isoliert ist.
