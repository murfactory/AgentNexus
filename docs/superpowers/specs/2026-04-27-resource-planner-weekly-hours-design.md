# Resource Planner — Wochenstunden-Auslastung (Issue #147)

**Status:** Design
**Datum:** 2026-04-27
**Issue:** [#147](https://github.com/RSM-DS-GER/Nexus-App/issues/147) (split aus #136)
**Scope:** Single-PR-Feature. Tagesbasis → Stundenbasis im Resource Planner; Soll/Ist-Auslastungsbalken pro Wochen-Cell; User-Sheet mit Kapazitäts-Edit.

## Problem

Der Resource Planner zeigt Allocations heute in Halbtagen ohne Bezug zur tatsächlichen Wochenkapazität pro Person. Overbooking-Erkennung ist hardcoded auf `> 5.0 Tage/Woche` und ignoriert die existierende Spalte `WorkspaceTeamMembers.weekly_capacity_hours`. Für realistische Auslastungsplanung fehlen sowohl die feinere Stunden-Granularität als auch die Soll-Kapazität pro Person als Vergleichsbasis.

## Konstraints

- **Keine Live-Daten** in `ResourceAllocations` (User bestätigt). Hartcut auf neues Schema ohne Backfill akzeptabel.
- Existierender Allocation-Type-Katalog (`project`, `vacation`, `sick`, `holiday`, `training`, `internal`) bleibt erhalten — Urlaub wird weiterhin als Allocation modelliert, nicht als separate Tabelle.
- `WorkspaceTeamMembers.weekly_capacity_hours` (DECIMAL, Default 40) bleibt die Quelle der Wahrheit für Soll-Kapazität — keine neue User-Tabelle.
- Page-Layout-Contract aus repo-CLAUDE.md gilt: Shell rendert keine eigenen Header-Aktionen, volle Seitenbreite.
- Schema-Overlap mit Projektplaner V2 (Session 3): Keiner. Capacity sitzt auf User-Roster, Projektplaner teilt sich nur `Projects` + `ProjectTeamMembers`.

## Scope

### In-Scope (V1)
- Hart-Cut von Tagen → Stunden in `ResourceAllocations` (Spalte + alle Constraints + alle API/Frontend-Felder).
- Quarter-Hour-Granularität (0.25 h Raster).
- Soll/Ist-Auslastungsbalken pro Wochen-Cell mit Ampel-Färbung.
- Dynamische Overbooking-Schwelle (per-User-Capacity statt hardcoded 5.0).
- User-Sheet rechts mit Anzeige + Edit für `weekly_capacity_hours` und `team_role`. Klick auf Info-Icon neben User-Name öffnet Sheet.

### Out-of-Scope
- Per-Week-Capacity-Override (Teilzeit-Phasen, Urlaubswochen mit reduzierter Soll-Kapazität).
- Dedizierte `Absences`-Tabelle (Vacation läuft weiter über `ResourceAllocations.allocation_type='vacation'`).
- Bulk-Capacity-Editor im Header.
- Backfill bestehender Allocations (keine Live-Daten vorhanden).

## Lösung

### Schema-Migration

Eine SQL-Migration in `shared/lib/db/migrations/`. **Migrationsnummer wird beim Implementieren neu bestimmt** (nächste freie Nummer in der Reihe, da parallele Claude-Sessions ggf. 030/031/032 belegen). Die Migration ist konfliktfrei: einzige berührte Tabelle ist `ResourceAllocations`, andere Sessions arbeiten an Projects/Projektplaner/UI.

**Migrationsschritte (idempotent geguarded):**
1. FKs und CHECK-Constraints auf `ResourceAllocations` droppen.
2. `TRUNCATE ResourceAllocations` (kein Backfill).
3. Spalte `days DECIMAL(3,1)` droppen, `hours DECIMAL(5,2) NOT NULL DEFAULT 0` hinzufügen.
4. FKs/Constraints zurück:
   - `FK_Alloc_User`, `FK_Alloc_Creator`, `FK_Alloc_Project` unverändert.
   - `CK_Alloc_Hours`: `hours >= 0.25 AND hours <= 60.0` (Obergrenze pro Eintrag, blockiert Fingerfehler à la 400 statt 40, lässt aber Sonderfälle zu).
   - `CK_Alloc_HoursQtr`: `hours * 4 = FLOOR(hours * 4)` (Viertelstunden-Raster, deterministisch bei `DECIMAL(5,2)`).
   - `CK_Alloc_Monday`, `CK_Alloc_Type`, `CK_Alloc_ProjectId` unverändert.

**Indizes** (`IX_Alloc_UserWeek`, `IX_Alloc_ProjectWeek`, `IX_Alloc_Group`) bleiben unverändert — sie referenzieren nicht die `days`-Spalte.

`WorkspaceTeamMembers` bleibt unverändert; `weekly_capacity_hours` ist bereits `DECIMAL(5,2)`.

### Backend

**`features/resource-planner/lib/allocations-repo.ts`:**
- Alle Felder/Spalten umbenennen `days` → `hours`, inkl. `AssignmentCreateInput.days_per_week` → `hours_per_week`.
- `computeOverbookings`: Join über `WorkspaceUsers` ↔ `WorkspaceTeamMembers` per `email` und Capacity dynamisch ziehen:
  ```sql
  SELECT a.user_id, a.week_start, SUM(a.hours) AS total_hours,
         COALESCE(tm.weekly_capacity_hours, 40) AS capacity_hours
  FROM ResourceAllocations a
  LEFT JOIN WorkspaceUsers wu       ON wu.id = a.user_id
  LEFT JOIN WorkspaceTeamMembers tm ON tm.user_email = wu.email
  WHERE a.week_start BETWEEN @from AND @to
  GROUP BY a.user_id, a.week_start, tm.weekly_capacity_hours
  HAVING SUM(a.hours) > COALESCE(tm.weekly_capacity_hours, 40)
  ```
- Neue Aggregations-Query `computeWeeklyUsage(from, to)` für Soll/Ist-Daten aller User × Wochen (auch unter Capacity), die der Frontend-Balken braucht. Liefert `{ user_id, week_start, used_hours }[]`. Capacity wird im Frontend aus `users[]` gemerged.

**API-Routen:**
- Bisheriger Users-Fetch nutzt `/api/workspace/users-list` — dort werden nur `id`/`email`/`display_name` zurückgegeben. Diesen Endpoint **nicht** anfassen (wird auch von Workspace „Meine Woche" genutzt).
- `GET /api/resource-planner/users` (**neu**): liefert User-Liste mit `id`, `email`, `display_name`, `weekly_capacity_hours`, `team_role`. Implementiert als LEFT JOIN `WorkspaceUsers` ↔ `WorkspaceTeamMembers` per Email; bei fehlender Member-Zeile werden `weekly_capacity_hours = 40` und `team_role = 'consultant'` als Fallback geliefert (kein Auto-Upsert beim Read; Upsert passiert erst beim ersten Edit). Frontend wechselt von `/api/workspace/users-list` auf diesen neuen Endpoint.
- `PATCH /api/resource-planner/users/[id]` (**neu**): admin/manager-only via existierender `loadActor`/`isManagerOrAdmin`. Body `{ weekly_capacity_hours?, team_role? }`. Implementierung: per `id` Email aus `WorkspaceUsers` ziehen, dann `upsertTeamMember(email, display_name, weekly_capacity_hours, team_role, hourly_rate)` (existiert bereits in `workspace-client.ts`) — last-write-wins, idempotent. Bestehende Felder (`hourly_rate`, etc.) bleiben unverändert, falls nicht im Body.
- `GET /api/resource-planner/allocations` (existiert): zusätzlich `weeklyUsage` neben `overbookings` zurückgeben — eine Round-Trip statt zwei.

### Frontend

**`features/resource-planner/lib/use-planner-state.ts`:**
- `WorkspaceUserLite`-Type um `weekly_capacity_hours` und `team_role` erweitern.
- `PlannerView` um `weekUsageByUser: Map<"userId|week", { used: number; capacity: number }>` erweitern für O(1)-Cell-Lookup. Capacity kommt pro User-Row aus `users[]`.

**`features/resource-planner/components/week-cell.tsx`:**
- Allocation-Chips: Format `4h`, `4.5h`, `4.25h` statt `Yd`.
- Neuer 3 px Balken am unteren Cell-Rand (`absolute bottom-0 left-0 right-0`), Breite = `min(1, used/capacity) * 100%`.
- Mini-Label darüber rechts: `12 / 40h` (klein, `text-[10px] text-slate-400`).
- Färbung: `< 100%` = `bg-emerald-500`, `= 100%` = `bg-amber-500`, `> 100%` = `bg-rose-500`.
- Cell wird ~12 px höher; akzeptabel für Soll/Ist-on-glance.

**`features/resource-planner/components/assignment-dialog.tsx`:**
- Eingabefeld `days_per_week` → `hours_per_week`. `<input type="number" step="0.25" min="0.25" max="60">`.

**`features/resource-planner/components/allocation-details-popover.tsx`:**
- Liste in Stunden, Summenzeile inkl. Soll-Vergleich: `Σ 12.5h / 40h Soll`.

**`features/resource-planner/components/gantt-grid.tsx`:**
- Neben `display_name` in der User-Spalte ein kleines `<Info>`-Icon (Lucide). Klick öffnet `<UserDetailSheet userId={...} onClose={...} />`.

**Neu: `features/resource-planner/components/user-detail-sheet.tsx`:**
- Side-Sheet rechts (Radix Dialog mit `data-side="right"` oder existierendes Sheet-Pattern aus `shared/components/ui/`).
- Inhalt:
  - Display-Name + E-Mail (read-only)
  - Rolle: Select mit `pm`/`po`/`consultant`/`dev`/`tester` (Werte aus [team-members/route.ts:7](Nexus-App/app/api/resource-planner/team-members/route.ts#L7))
  - Wochen-Kapazität (h): Number-Input, Step 0.25, Min 0, Max 168
  - "Speichern"-Button → `PATCH /api/resource-planner/users/[id]` → `reload()`.
- Edit nur für `admin`/`manager` (RBAC im Sheet via `useActor`-Hook oder Fetch-Response). Für andere: Fields `disabled`.

### RBAC

Edit-Recht auf Capacity = bestehendes `isManagerOrAdmin` aus `features/resource-planner/lib/rbac.ts`. Konsistent mit dem heutigen Edit-Recht für Allocations.

### Page-Layout-Contract

Erfüllt. Keine eigenen Header-Aktionen, der Info-Button liegt **innerhalb der Tabelle** in der User-Spalte (kein Page-Header-Element). Sheet ist Modal-Layer, nicht Header. Volle Seitenbreite bleibt.

## Tests / Verifikation

Manuelle Browser-Verifikation lokal mit `SKIP_AUTH=true`:

1. Migration lokal gegen Prod-DB fahren — Tabelle ist leer, daher unkritisch.
2. `/de/resource-planner` öffnen.
3. Range-Assignment mit `4.25h` und `40h` anlegen — beide Werte erscheinen korrekt in Cells, Backend-CHECK akzeptiert.
4. User mit Default-Capacity 40 h auf Wochensumme > 40 h buchen → roter Balken in Cell.
5. User-Sheet öffnen, Capacity auf 30 h reduzieren, speichern, reload → Balken-Schwelle wandert mit (vorher rot bei 35 h, jetzt rot).
6. Vacation-Allocation 4 h anlegen → zählt in Soll/Ist-Balken mit, kein Project-FK-Fehler (Allocation-Type-CHECK greift).
7. Als nicht-admin (Member-Rolle) einloggen → User-Sheet ist read-only, Capacity-Input disabled.
8. Eingabe `0.3` (kein Viertelstunden-Raster) im Assignment-Dialog → DB-Constraint blockiert, Frontend zeigt Fehler.

## Rollout

- Worktree `.worktrees/resource-planner-weekly` von `origin/main` (bereits angelegt).
- Branch `improve/resource-planner-weekly-hours`.
- 1 PR.
- Nach Merge: Migration via `POST /api/migrate` zuerst gegen Staging (falls Quota-Free-Tier wieder verfügbar — laut Memory aktuell ausgeschöpft; ggf. überspringen) und dann Prod. Direkt danach `gh workflow run deploy.yml -f environment=production`.

## Risiken & Offene Punkte

- **`WorkspaceTeamMembers`-Auto-Upsert beim Edit:** Idempotent (last-write-wins), keine Race-Probleme.
- **Andere Sessions parallel:** Falls eine andere Session ebenfalls eine Migration-Nummer benötigt, wird beim Implementieren die nächste freie Nummer gewählt (031/032). Inhaltlich konfliktfrei.
- **Bestehende Endpunkte für Allocation-Erstellung:** `assignments/day-range/route.ts` muss umbenannt werden (oder zumindest Body-Felder von `days_per_week` → `hours_per_week`). Pfadname `day-range` ist unschön, aber Umbenennen ist Out-of-Scope für V1 — Body-Field reicht. Pfad bleibt zunächst, kosmetischer Folgefix möglich.
