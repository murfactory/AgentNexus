# Resource Planner — Wochenstunden Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resource Planner schaltet von Tagen auf Stunden um (Quarter-Hour-Raster) und zeigt pro Wochen-Cell einen Soll/Ist-Auslastungsbalken; User-Sheet erlaubt admin/manager das Editieren von `weekly_capacity_hours` und `team_role` ohne Verlassen des Planners.

**Architecture:** Single-PR-Feature auf Branch `improve/resource-planner-weekly-hours`. Ein hartcut Schema-Change in `ResourceAllocations` (DB ist leer, kein Backfill). Bestehende Endpoints behalten ihre Pfade, Body-Felder werden umbenannt (`days*` → `hours*`). Neue Endpoints `GET/PATCH /api/resource-planner/users` für Capacity. Frontend übernimmt die Daten und rendert pro Cell einen Soll/Ist-Balken; Klick auf Info-Icon neben User-Name öffnet ein neues `<UserDetailSheet>`.

**Tech Stack:** Next.js 15 App Router · TypeScript · MSSQL via `mssql`-Pool · Tailwind CSS v4 · Lucide Icons · existing RBAC helpers (`features/resource-planner/lib/rbac.ts`)

---

## File Structure

**Create:**
- `shared/lib/db/migrations/<NNN>_resource_allocations_hours.sql` — Schema-Migration. NNN wird beim Implementieren bestimmt (siehe Task 1).
- `app/api/resource-planner/users/route.ts` — GET-Liste mit Capacity.
- `app/api/resource-planner/users/[id]/route.ts` — PATCH für Capacity & Role.
- `features/resource-planner/components/user-detail-sheet.tsx` — Side-Sheet rechts mit User-Info + Edit.

**Modify:**
- `features/resource-planner/types/index.ts` — Felder `days` → `hours`, neue Felder auf `WorkspaceUserLite` und `OverbookingEntry`, neue `WeeklyUsageEntry`.
- `features/resource-planner/lib/allocations-repo.ts` — Spalten/Felder umbenennen, Capacity-aware Overbooking, neue `computeWeeklyUsage`.
- `app/api/resource-planner/allocations/route.ts` — auch `weeklyUsage` zurückgeben.
- `app/api/resource-planner/allocations/[id]/route.ts` — `days`-Patch → `hours`-Patch.
- `app/api/resource-planner/assignments/route.ts` — Body `days_per_week` → `hours_per_week` mit Quarter-Hour-Validation.
- `app/api/resource-planner/assignments/day-range/route.ts` — interne `days_per_week`-Berechnung in `hours_per_week` umstellen (8h pro Werktag, 4h bei half_day).
- `features/resource-planner/lib/use-planner-state.ts` — Users-Endpoint wechseln, neue `weeklyUsage` State, neuer `view.weekUsageByUser`-Map.
- `features/resource-planner/components/week-cell.tsx` — Chips zeigen Stunden, neuer Soll/Ist-Balken am unteren Rand.
- `features/resource-planner/components/assignment-dialog.tsx` — Stunden-Eingabe mit Step 0.25, Wechsel auf neuen Users-Endpoint.
- `features/resource-planner/components/allocation-details-popover.tsx` — Stunden-Format und PATCH-Body.
- `features/resource-planner/components/gantt-grid.tsx` — Info-Button neben User-Name, öffnet `UserDetailSheet`.

**Note:** Keine Test-Suite vorhanden ([CLAUDE.md](../../CLAUDE.md)). Verifikation läuft per Dev-Server und manuellen Browser-Tests in Task 16.

---

## Task 1: Schema-Migration für Stunden-Switch

**Files:**
- Create: `shared/lib/db/migrations/<NNN>_resource_allocations_hours.sql`

- [ ] **Step 1: Migrationsnummer bestimmen**

```bash
cd "$(git rev-parse --show-toplevel)" && ls shared/lib/db/migrations/ | sort | tail -5
```

Wähle die nächste freie 3-stellige Nummer nach der höchsten existierenden. Beispiel: höchste = `029_unify_projects.sql` → neue Nummer `030`. Falls eine andere Session bereits 030 belegt hat (Feature-Branches der parallelen Sessions): nächste freie nehmen (031, 032, …). Diese Nummer ersetzt `<NNN>` in allen weiteren Schritten dieses Tasks.

- [ ] **Step 2: Migrations-Datei anlegen**

Create `shared/lib/db/migrations/<NNN>_resource_allocations_hours.sql`:

```sql
-- Migration <NNN>: ResourceAllocations Tagen → Stunden
-- Hartcut: TRUNCATE + Spalte days (DECIMAL(3,1)) durch hours (DECIMAL(5,2)) ersetzen.
-- Quarter-Hour-Raster (CK_Alloc_HoursQtr). Obergrenze 60h pro Allocation als Sanity-Check.
-- User bestätigt: keine Live-Daten in ResourceAllocations, daher kein Backfill.
-- Idempotent geguarded — re-runs sind no-ops.

SET DATEFIRST 1;
GO

-- ============================================================
-- 1. Constraints + FKs droppen, falls vorhanden
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Days')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_Days;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_DaysHalf')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_DaysHalf;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Monday')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_Monday;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Type')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_Type;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_ProjectId')
    ALTER TABLE ResourceAllocations DROP CONSTRAINT CK_Alloc_ProjectId;
GO

-- ============================================================
-- 2. Tabelle leeren (kein Backfill)
-- ============================================================
IF OBJECT_ID('dbo.ResourceAllocations', 'U') IS NOT NULL
BEGIN
    TRUNCATE TABLE ResourceAllocations;
    PRINT 'Truncated ResourceAllocations';
END
GO

-- ============================================================
-- 3. Spalte days droppen, hours hinzufügen
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ResourceAllocations') AND name = 'days')
BEGIN
    ALTER TABLE ResourceAllocations DROP COLUMN days;
    PRINT 'Dropped ResourceAllocations.days';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ResourceAllocations') AND name = 'hours')
BEGIN
    ALTER TABLE ResourceAllocations ADD hours DECIMAL(5,2) NOT NULL CONSTRAINT DF_Alloc_Hours DEFAULT 0;
    PRINT 'Added ResourceAllocations.hours (DECIMAL(5,2))';
END
GO

-- ============================================================
-- 4. Constraints zurück (Quarter-Hour-Raster)
-- ============================================================
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Hours')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_Hours CHECK (hours >= 0.25 AND hours <= 60.0);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_HoursQtr')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_HoursQtr CHECK (hours * 4 = FLOOR(hours * 4));
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Monday')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_Monday CHECK (DATEDIFF(day, '2000-01-03', week_start) % 7 = 0);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_Type')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_Type CHECK (allocation_type IN ('project','vacation','sick','holiday','training','internal'));
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Alloc_ProjectId')
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT CK_Alloc_ProjectId CHECK (
            (allocation_type = 'project' AND project_id IS NOT NULL) OR
            (allocation_type <> 'project' AND project_id IS NULL)
        );
GO

PRINT 'Migration <NNN> complete: ResourceAllocations.days → hours.';
GO
```

Ersetze `<NNN>` im Datei-Inhalt durch die in Step 1 gewählte Nummer (z. B. `030`).

- [ ] **Step 3: Migration lokal gegen Prod-DB fahren**

```bash
node -e "
const sql = require('mssql');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });
(async () => {
  const conn = process.env.AZURE_SQL_CONNECTION_STRING;
  if (!conn) throw new Error('AZURE_SQL_CONNECTION_STRING fehlt in .env.local');
  const pool = await sql.connect(conn);
  const file = fs.readdirSync('shared/lib/db/migrations').sort().reverse().find(f => f.includes('resource_allocations_hours'));
  console.log('Running:', file);
  const sqlText = fs.readFileSync('shared/lib/db/migrations/' + file, 'utf8');
  for (const stmt of sqlText.split(/^GO\s*$/m)) {
    if (stmt.trim()) await pool.request().batch(stmt);
  }
  console.log('OK');
  await pool.close();
})().catch(e => { console.error(e); process.exit(1); });
"
```

Expected: `Migration <NNN> complete: ResourceAllocations.days → hours.` — keine Errors. Tabelle ist leer, also keine Daten verloren.

- [ ] **Step 4: Schema verifizieren**

```bash
node -e "
const sql = require('mssql');
require('dotenv').config({ path: '.env.local' });
(async () => {
  const pool = await sql.connect(process.env.AZURE_SQL_CONNECTION_STRING);
  const r = await pool.request().query(\`
    SELECT name, system_type_name = TYPE_NAME(system_type_id), precision, scale
    FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.ResourceAllocations') AND name IN ('days','hours')
  \`);
  console.table(r.recordset);
  await pool.close();
})();
"
```

Expected: Eine Zeile mit `name=hours, type=decimal, precision=5, scale=2`. Keine `days`-Zeile.

- [ ] **Step 5: Commit**

```bash
git add shared/lib/db/migrations/<NNN>_resource_allocations_hours.sql
git commit -m "feat(resource-planner): migration <NNN> ResourceAllocations days → hours"
```

---

## Task 2: Type-Definitionen umstellen

**Files:**
- Modify: `features/resource-planner/types/index.ts`

- [ ] **Step 1: Types umstellen**

Replace [features/resource-planner/types/index.ts](../../features/resource-planner/types/index.ts) komplett mit:

```typescript
export type AllocationType =
  | "project"
  | "vacation"
  | "sick"
  | "holiday"
  | "training"
  | "internal";

export const ABSENCE_ALLOCATION_TYPES: AllocationType[] = [
  "vacation",
  "sick",
  "holiday",
  "training",
  "internal",
];

export interface ResourceAllocation {
  id: string;
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  week_start: string; // YYYY-MM-DD (Monday)
  hours: number;       // 0.25 .. 60.0, Quarter-Hour-Raster
  assignment_group_id: string | null;
  note: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectPickerEntry {
  id: string;
  name: string;
  customer_name: string | null;
  color: string | null;
  status: "planned" | "active";
  is_team_member: boolean;
}

export interface ProjectTeamMemberEntry {
  project_id: string;
  user_id: number;
  project_role: "pm" | "po" | "consultant" | "dev" | "tester";
}

export interface ProjectMilestone {
  id: string;
  project_id: string;
  project_name: string;
  name: string;
  due_date: string;
  type: string;
}

export interface OverbookingEntry {
  user_id: number;
  week_start: string;
  total_hours: number;
  capacity_hours: number;
}

export interface WeeklyUsageEntry {
  user_id: number;
  week_start: string;
  used_hours: number;
}

export type ResourcePlannerUserRole = "pm" | "po" | "consultant" | "dev" | "tester";

export interface WorkspaceUserLite {
  id: number;
  email: string;
  display_name: string;
  weekly_capacity_hours: number;
  team_role: ResourcePlannerUserRole;
}

export interface AssignmentCreatePayload {
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  from_week: string;
  to_week: string;
  hours_per_week: number;
  note?: string;
}
```

- [ ] **Step 2: Type-Check (kein Commit, das passiert nach Repo-Update)**

```bash
npx tsc --noEmit 2>&1 | head -40
```

Expected: Mehrere Errors in `allocations-repo.ts`, `use-planner-state.ts`, components, API routes — sie referenzieren noch `days`/`total_days` und kennen die neuen Felder nicht. Diese werden in den nächsten Tasks gefixt. Notiere die Anzahl der Errors zur späteren Verifikation, dass alle gefixt sind.

---

## Task 3: allocations-repo.ts auf Stunden umstellen

**Files:**
- Modify: `features/resource-planner/lib/allocations-repo.ts`

- [ ] **Step 1: Repo-Datei komplett ersetzen**

Replace [features/resource-planner/lib/allocations-repo.ts](../../features/resource-planner/lib/allocations-repo.ts) mit:

```typescript
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type {
  ResourceAllocation,
  OverbookingEntry,
  WeeklyUsageEntry,
  AllocationType,
} from "../types";

export interface ListFilter {
  from: string;
  to: string;
  user_ids?: number[];
  project_ids?: (string | null)[];
}

function toIsoDateString(v: unknown): string {
  if (typeof v === "string") return v.slice(0, 10);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v);
}

function mapRow(r: Record<string, unknown>): ResourceAllocation {
  return {
    id: String(r.id),
    user_id: Number(r.user_id),
    project_id: r.project_id ? String(r.project_id) : null,
    allocation_type: r.allocation_type as AllocationType,
    week_start: toIsoDateString(r.week_start),
    hours: Number(r.hours),
    assignment_group_id: r.assignment_group_id ? String(r.assignment_group_id) : null,
    note: (r.note as string | null) ?? null,
    created_by: Number(r.created_by),
    created_at: toIsoDateString(r.created_at),
    updated_at: toIsoDateString(r.updated_at),
  };
}

export async function listAllocations(filter: ListFilter): Promise<ResourceAllocation[]> {
  const pool = await getPool();
  const req = pool
    .request()
    .input("from", sql.Date, filter.from)
    .input("to", sql.Date, filter.to);
  const clauses: string[] = ["week_start BETWEEN @from AND @to"];
  if (filter.user_ids?.length) {
    const params = filter.user_ids
      .map((id, i) => {
        req.input(`u${i}`, sql.Int, id);
        return `@u${i}`;
      })
      .join(",");
    clauses.push(`user_id IN (${params})`);
  }
  if (filter.project_ids?.length) {
    const nonNull = filter.project_ids.filter((p): p is string => p !== null);
    const allowsNull = filter.project_ids.some((p) => p === null);
    const params = nonNull
      .map((id, i) => {
        req.input(`p${i}`, sql.UniqueIdentifier, id);
        return `@p${i}`;
      })
      .join(",");
    if (params && allowsNull) clauses.push(`(project_id IN (${params}) OR project_id IS NULL)`);
    else if (params) clauses.push(`project_id IN (${params})`);
    else if (allowsNull) clauses.push(`project_id IS NULL`);
  }
  const res = await req.query(`
    SELECT id, user_id, project_id, allocation_type, week_start, hours,
           assignment_group_id, note, created_by, created_at, updated_at
    FROM ResourceAllocations
    WHERE ${clauses.join(" AND ")}
    ORDER BY user_id, week_start
  `);
  return res.recordset.map(mapRow);
}

/**
 * Compute overbookings against per-user weekly capacity.
 * Joins through WorkspaceUsers ↔ WorkspaceTeamMembers via email; falls back to 40h
 * when the user has no WorkspaceTeamMembers row yet.
 */
export async function computeOverbookings(from: string, to: string): Promise<OverbookingEntry[]> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("from", sql.Date, from)
    .input("to", sql.Date, to)
    .query(`
      SELECT a.user_id, a.week_start,
             SUM(a.hours) AS total_hours,
             COALESCE(tm.weekly_capacity_hours, 40) AS capacity_hours
      FROM ResourceAllocations a
      LEFT JOIN WorkspaceUsers wu       ON wu.id = a.user_id
      LEFT JOIN WorkspaceTeamMembers tm ON tm.user_email = wu.email
      WHERE a.week_start BETWEEN @from AND @to
      GROUP BY a.user_id, a.week_start, tm.weekly_capacity_hours
      HAVING SUM(a.hours) > COALESCE(tm.weekly_capacity_hours, 40)
    `);
  return res.recordset.map((r) => ({
    user_id: Number(r.user_id),
    week_start: toIsoDateString(r.week_start),
    total_hours: Number(r.total_hours),
    capacity_hours: Number(r.capacity_hours),
  }));
}

/**
 * Per-user-and-week sum of allocated hours in the range — for the Soll/Ist bar.
 * Capacity is left to the frontend (lives on users[]) so this query stays trivial.
 */
export async function computeWeeklyUsage(from: string, to: string): Promise<WeeklyUsageEntry[]> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("from", sql.Date, from)
    .input("to", sql.Date, to)
    .query(`
      SELECT user_id, week_start, SUM(hours) AS used_hours
      FROM ResourceAllocations
      WHERE week_start BETWEEN @from AND @to
      GROUP BY user_id, week_start
    `);
  return res.recordset.map((r) => ({
    user_id: Number(r.user_id),
    week_start: toIsoDateString(r.week_start),
    used_hours: Number(r.used_hours),
  }));
}

export interface AssignmentCreateInput {
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  weeks: string[];
  hours_per_week: number;
  note?: string;
  created_by: number;
}

export async function createAssignment(
  input: AssignmentCreateInput,
): Promise<{ group_id: string; allocation_ids: string[] }> {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const groupRes = await new sql.Request(tx).query(
      `SELECT LOWER(CONVERT(varchar(36), NEWID())) AS gid`,
    );
    const groupId: string = groupRes.recordset[0].gid;
    const ids: string[] = [];
    for (const wk of input.weeks) {
      const r = await new sql.Request(tx)
        .input("uid", sql.Int, input.user_id)
        .input("pid", sql.UniqueIdentifier, input.project_id)
        .input("atype", sql.NVarChar, input.allocation_type)
        .input("wk", sql.Date, wk)
        .input("hours", sql.Decimal(5, 2), input.hours_per_week)
        .input("gid", sql.UniqueIdentifier, groupId)
        .input("note", sql.NVarChar, input.note ?? null)
        .input("cb", sql.Int, input.created_by)
        .query(`
          DECLARE @id UNIQUEIDENTIFIER = NEWID();
          INSERT INTO ResourceAllocations
            (id, user_id, project_id, allocation_type, week_start, hours, assignment_group_id, note, created_by)
          VALUES (@id, @uid, @pid, @atype, @wk, @hours, @gid, @note, @cb);
          SELECT LOWER(CONVERT(varchar(36), @id)) AS id;
        `);
      ids.push(r.recordset[0].id);
    }
    await tx.commit();
    return { group_id: groupId, allocation_ids: ids };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

export async function updateAllocation(
  id: string,
  patch: { hours?: number; note?: string | null },
): Promise<void> {
  const pool = await getPool();
  const fields: string[] = [];
  const req = pool.request().input("id", sql.UniqueIdentifier, id);
  if (patch.hours !== undefined) {
    fields.push("hours = @hours");
    req.input("hours", sql.Decimal(5, 2), patch.hours);
  }
  if (patch.note !== undefined) {
    fields.push("note = @note");
    req.input("note", sql.NVarChar, patch.note);
  }
  if (fields.length === 0) return;
  fields.push("updated_at = GETUTCDATE()");
  await req.query(`UPDATE ResourceAllocations SET ${fields.join(", ")} WHERE id = @id`);
}

export async function deleteAllocation(id: string): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`DELETE FROM ResourceAllocations WHERE id = @id`);
}

export async function deleteAssignmentGroup(groupId: string): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("gid", sql.UniqueIdentifier, groupId)
    .query(`DELETE FROM ResourceAllocations WHERE assignment_group_id = @gid`);
}

export async function getAllocation(id: string): Promise<ResourceAllocation | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`
      SELECT id, user_id, project_id, allocation_type, week_start, hours,
             assignment_group_id, note, created_by, created_at, updated_at
      FROM ResourceAllocations WHERE id = @id
    `);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

export async function getAssignmentGroupHeader(
  groupId: string,
): Promise<{
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  first_week: string;
} | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("gid", sql.UniqueIdentifier, groupId)
    .query(`
      SELECT TOP 1 user_id, project_id, allocation_type,
             (SELECT MIN(week_start) FROM ResourceAllocations WHERE assignment_group_id = @gid) AS first_week
      FROM ResourceAllocations WHERE assignment_group_id = @gid
    `);
  const row = res.recordset[0];
  if (!row) return null;
  return {
    user_id: Number(row.user_id),
    project_id: row.project_id ? String(row.project_id) : null,
    allocation_type: row.allocation_type as AllocationType,
    first_week: toIsoDateString(row.first_week),
  };
}
```

- [ ] **Step 2: Type-Check für die geänderte Datei**

```bash
npx tsc --noEmit 2>&1 | grep "features/resource-planner/lib/allocations-repo" | head -10
```

Expected: keine Errors mehr für diese Datei. (Errors in Konsumenten kommen in den Folge-Tasks.)

- [ ] **Step 3: Commit**

```bash
git add features/resource-planner/types/index.ts features/resource-planner/lib/allocations-repo.ts
git commit -m "refactor(resource-planner): repo + types umstellen auf hours"
```

---

## Task 4: API-Endpoint /assignments umstellen

**Files:**
- Modify: `app/api/resource-planner/assignments/route.ts`

- [ ] **Step 1: Body-Felder & Validation auf Stunden umstellen**

Replace [app/api/resource-planner/assignments/route.ts](../../app/api/resource-planner/assignments/route.ts) komplett mit:

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
  loadActor,
  canPlanProject,
  canPlanOtherUser,
  canEditPastWeek,
} from "@/features/resource-planner/lib/rbac";
import { createAssignment } from "@/features/resource-planner/lib/allocations-repo";
import {
  mondayIsoFromString,
  weekRangeIso,
  currentMondayIso,
} from "@/features/resource-planner/lib/weeks";
import type { AllocationType } from "@/features/resource-planner/types";

const ALLOC_TYPES: AllocationType[] = [
  "project",
  "vacation",
  "sick",
  "holiday",
  "training",
  "internal",
];

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const {
    user_id,
    project_id,
    allocation_type,
    from_week,
    to_week,
    hours_per_week,
    note,
  } = body as Record<string, unknown>;

  if (typeof user_id !== "number") return NextResponse.json({ error: "user_id required (number)" }, { status: 400 });
  if (typeof allocation_type !== "string" || !ALLOC_TYPES.includes(allocation_type as AllocationType)) {
    return NextResponse.json({ error: "invalid allocation_type" }, { status: 400 });
  }
  if (typeof hours_per_week !== "number" || hours_per_week < 0.25 || hours_per_week > 60.0) {
    return NextResponse.json({ error: "hours_per_week out of range (0.25..60.0)" }, { status: 400 });
  }
  if (hours_per_week * 4 !== Math.floor(hours_per_week * 4)) {
    return NextResponse.json({ error: "hours_per_week must be 0.25 steps" }, { status: 400 });
  }
  if (typeof from_week !== "string" || typeof to_week !== "string") {
    return NextResponse.json({ error: "from_week/to_week required (YYYY-MM-DD)" }, { status: 400 });
  }

  const fromMon = mondayIsoFromString(from_week);
  const toMon = mondayIsoFromString(to_week);
  if (fromMon > toMon) return NextResponse.json({ error: "from_week > to_week" }, { status: 400 });

  if (allocation_type === "project" && !project_id) {
    return NextResponse.json({ error: "project_id required when allocation_type = project" }, { status: 422 });
  }
  if (allocation_type !== "project" && project_id) {
    return NextResponse.json({ error: "project_id must be null for non-project types" }, { status: 422 });
  }
  if (project_id !== null && project_id !== undefined && typeof project_id !== "string") {
    return NextResponse.json({ error: "project_id must be a string or null" }, { status: 400 });
  }

  const actor = await loadActor(me.id, me.role);

  if (user_id !== me.id && !canPlanOtherUser(actor)) {
    return NextResponse.json({ error: "forbidden: cannot plan other users" }, { status: 403 });
  }
  if (!canPlanProject(actor, (project_id as string | null) ?? null, allocation_type, user_id)) {
    return NextResponse.json({ error: "forbidden: not authorized for this project/user" }, { status: 403 });
  }

  const cm = currentMondayIso();
  if (!canEditPastWeek(actor, fromMon, cm)) {
    return NextResponse.json({ error: "cut-off: past weeks are read-only" }, { status: 409 });
  }

  const weeks = weekRangeIso(fromMon, toMon);
  const result = await createAssignment({
    user_id,
    project_id: (project_id as string | null) ?? null,
    allocation_type: allocation_type as AllocationType,
    weeks,
    hours_per_week,
    note: typeof note === "string" ? note : undefined,
    created_by: me.id,
  });
  return NextResponse.json({
    assignment_group_id: result.group_id,
    allocation_ids: result.allocation_ids,
    weeks_created: weeks.length,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/resource-planner/assignments/route.ts
git commit -m "refactor(resource-planner): /assignments POST nimmt hours_per_week"
```

---

## Task 5: API-Endpoint /assignments/day-range auf Stunden umstellen

**Files:**
- Modify: `app/api/resource-planner/assignments/day-range/route.ts`

Hintergrund: Dieser Endpoint nimmt Datumsbereich + `half_day` und schreibt pro Woche eine Allocation. Bislang Werktag-Anzahl × 1d (oder × 0.5d). Neu: Werktag-Anzahl × 8h (oder × 4h bei `half_day`). Pfadname `day-range` bleibt aus Scope-Gründen.

- [ ] **Step 1: Datei umstellen**

Replace [app/api/resource-planner/assignments/day-range/route.ts](../../app/api/resource-planner/assignments/day-range/route.ts) komplett mit:

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
  loadActor,
  canPlanProject,
  canPlanOtherUser,
  canEditPastWeek,
} from "@/features/resource-planner/lib/rbac";
import { createAssignment } from "@/features/resource-planner/lib/allocations-repo";
import {
  splitDateRangeByWeek,
  currentMondayIso,
} from "@/features/resource-planner/lib/weeks";
import type { AllocationType } from "@/features/resource-planner/types";

/**
 * POST /api/resource-planner/assignments/day-range
 *
 * Day-granular entry for absences (Urlaub/Krank/Feiertag/Training/Intern).
 * Server counts workdays per ISO week and creates one ResourceAllocations row
 * per week. Hours = workdays × 8 (or × 4 when half_day = true).
 */

const ABSENCE_TYPES: AllocationType[] = [
  "vacation",
  "sick",
  "holiday",
  "training",
  "internal",
];

const HOURS_PER_WORKDAY = 8;

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const { user_id, allocation_type, from_date, to_date, half_day, note } = body as Record<
    string,
    unknown
  >;

  if (typeof user_id !== "number") {
    return NextResponse.json({ error: "user_id required (number)" }, { status: 400 });
  }
  if (typeof allocation_type !== "string" || !ABSENCE_TYPES.includes(allocation_type as AllocationType)) {
    return NextResponse.json(
      { error: "allocation_type must be an absence type (vacation/sick/holiday/training/internal)" },
      { status: 400 },
    );
  }
  if (typeof from_date !== "string" || typeof to_date !== "string") {
    return NextResponse.json({ error: "from_date/to_date required (YYYY-MM-DD)" }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from_date) || !/^\d{4}-\d{2}-\d{2}$/.test(to_date)) {
    return NextResponse.json({ error: "date format must be YYYY-MM-DD" }, { status: 400 });
  }
  if (from_date > to_date) {
    return NextResponse.json({ error: "from_date > to_date" }, { status: 400 });
  }

  const halfDay = !!half_day;

  const actor = await loadActor(me.id, me.role);
  if (user_id !== me.id && !canPlanOtherUser(actor)) {
    return NextResponse.json({ error: "forbidden: cannot plan other users" }, { status: 403 });
  }
  if (!canPlanProject(actor, null, allocation_type, user_id)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const buckets = splitDateRangeByWeek(from_date, to_date);
  if (buckets.length === 0) {
    return NextResponse.json(
      { error: "date range contains no workdays (Mon–Fri)" },
      { status: 400 },
    );
  }

  const firstWeek = buckets[0].week_start;
  const cm = currentMondayIso();
  if (!canEditPastWeek(actor, firstWeek, cm)) {
    return NextResponse.json({ error: "cut-off: past weeks are read-only" }, { status: 409 });
  }

  // Group buckets by hours-per-week so all weeks with the same workday count
  // share one assignment_group_id. Common case (full weeks Mon-Fri) → single group.
  const byHourCount = new Map<number, string[]>();
  for (const b of buckets) {
    const hours = (halfDay ? b.workdays * 0.5 : b.workdays) * HOURS_PER_WORKDAY;
    const list = byHourCount.get(hours) ?? [];
    list.push(b.week_start);
    byHourCount.set(hours, list);
  }

  const created: { group_id: string; allocation_ids: string[]; weeks: string[]; hours_per_week: number }[] = [];
  for (const [hours, weeks] of byHourCount.entries()) {
    const res = await createAssignment({
      user_id,
      project_id: null,
      allocation_type: allocation_type as AllocationType,
      weeks,
      hours_per_week: hours,
      note: typeof note === "string" ? note : undefined,
      created_by: me.id,
    });
    created.push({
      group_id: res.group_id,
      allocation_ids: res.allocation_ids,
      weeks,
      hours_per_week: hours,
    });
  }

  return NextResponse.json({
    assignment_groups: created,
    total_rows: created.reduce((s, g) => s + g.allocation_ids.length, 0),
    from_date,
    to_date,
    half_day: halfDay,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/resource-planner/assignments/day-range/route.ts
git commit -m "refactor(resource-planner): day-range schreibt hours (8/4 pro Werktag)"
```

---

## Task 6: API-Endpoint /allocations/[id] PATCH auf Stunden umstellen

**Files:**
- Modify: `app/api/resource-planner/allocations/[id]/route.ts`

- [ ] **Step 1: PATCH-Body und Validation umstellen**

In [app/api/resource-planner/allocations/[id]/route.ts](../../app/api/resource-planner/allocations/[id]/route.ts), ersetze die `PATCH`-Funktion (Zeile 42–62) durch:

```typescript
export async function PATCH(req: Request, ctx: ParamCtx) {
  const { id } = await ctx.params;
  const a = await authorize(id);
  if ("err" in a) return a.err;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "invalid json" }, { status: 400 });
  const patch: { hours?: number; note?: string | null } = {};
  if ("hours" in body) {
    const h = (body as { hours: unknown }).hours;
    if (typeof h !== "number" || h < 0.25 || h > 60.0 || h * 4 !== Math.floor(h * 4)) {
      return NextResponse.json({ error: "hours invalid (0.25..60.0, 0.25 steps)" }, { status: 400 });
    }
    patch.hours = h;
  }
  if ("note" in body) {
    const n = (body as { note: unknown }).note;
    patch.note = typeof n === "string" ? n : n === null ? null : null;
  }
  await updateAllocation(id, patch);
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/resource-planner/allocations/[id]/route.ts
git commit -m "refactor(resource-planner): PATCH allocation nimmt hours"
```

---

## Task 7: API-Endpoint /allocations GET liefert weeklyUsage

**Files:**
- Modify: `app/api/resource-planner/allocations/route.ts`

- [ ] **Step 1: Endpoint erweitern**

Replace [app/api/resource-planner/allocations/route.ts](../../app/api/resource-planner/allocations/route.ts) komplett mit:

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
  listAllocations,
  computeOverbookings,
  computeWeeklyUsage,
} from "@/features/resource-planner/lib/allocations-repo";
import { loadActor, isManagerOrAdmin } from "@/features/resource-planner/lib/rbac";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!from || !to) return NextResponse.json({ error: "from/to required (YYYY-MM-DD, Monday)" }, { status: 400 });

  const reqUserIds = url.searchParams.get("user_ids")?.split(",").map((s) => Number(s)).filter((n) => Number.isFinite(n));
  const reqProjectIds = url.searchParams.get("project_ids")?.split(",").filter(Boolean);

  const actor = await loadActor(me.id, me.role);

  let userIdsFilter: number[] | undefined = reqUserIds;
  let projectIdsFilter: string[] | undefined = reqProjectIds;

  if (!isManagerOrAdmin(actor)) {
    if (actor.pmProjectIds.length === 0) {
      userIdsFilter = [me.id];
    } else {
      projectIdsFilter = (reqProjectIds ?? actor.pmProjectIds).filter((id) =>
        actor.pmProjectIds.includes(id),
      );
      if (projectIdsFilter.length === 0) projectIdsFilter = actor.pmProjectIds;
      userIdsFilter = reqUserIds;
    }
  }

  const allocations = await listAllocations({
    from,
    to,
    user_ids: userIdsFilter,
    project_ids: projectIdsFilter,
  });
  const overbookings = await computeOverbookings(from, to);
  const weeklyUsage = await computeWeeklyUsage(from, to);
  const scopedOverbookings = userIdsFilter
    ? overbookings.filter((o) => userIdsFilter!.includes(o.user_id))
    : overbookings;
  const scopedUsage = userIdsFilter
    ? weeklyUsage.filter((u) => userIdsFilter!.includes(u.user_id))
    : weeklyUsage;
  return NextResponse.json({
    allocations,
    overbookings: scopedOverbookings,
    weeklyUsage: scopedUsage,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/resource-planner/allocations/route.ts
git commit -m "feat(resource-planner): /allocations liefert weeklyUsage"
```

---

## Task 8: Neuer GET /api/resource-planner/users Endpoint

**Files:**
- Create: `app/api/resource-planner/users/route.ts`

- [ ] **Step 1: Endpoint anlegen**

Create `app/api/resource-planner/users/route.ts`:

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";

/**
 * GET /api/resource-planner/users
 *
 * Active WorkspaceUsers + their capacity / role from WorkspaceTeamMembers.
 * Capacity falls back to 40h and role to "consultant" when the user has no
 * WorkspaceTeamMembers row yet (no auto-upsert on read; first PATCH creates one).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const pool = await getPool();
  const res = await pool.request().query(`
    SELECT
      u.id,
      u.email,
      u.display_name,
      COALESCE(tm.weekly_capacity_hours, 40) AS weekly_capacity_hours,
      COALESCE(tm.team_role, 'consultant')   AS team_role
    FROM WorkspaceUsers u
    LEFT JOIN WorkspaceTeamMembers tm ON tm.user_email = u.email
    WHERE u.is_active = 1
    ORDER BY u.display_name
  `);
  const users = res.recordset.map((r: Record<string, unknown>) => ({
    id: Number(r.id),
    email: String(r.email),
    display_name: String(r.display_name ?? ""),
    weekly_capacity_hours: Number(r.weekly_capacity_hours),
    team_role: String(r.team_role) as "pm" | "po" | "consultant" | "dev" | "tester",
  }));
  return NextResponse.json({ users });
}
```

- [ ] **Step 2: Endpoint manuell aufrufen**

Im Browser (oder via curl gegen den lokalen Dev-Server):

```bash
npm run dev &
sleep 8
curl -s http://localhost:3000/api/resource-planner/users | head -300
kill %1 2>/dev/null
```

Expected: JSON mit `users`-Array, jeder Eintrag hat `weekly_capacity_hours` (40 default) + `team_role` (`consultant` default). Status 401 wenn `SKIP_AUTH=false` und kein Login — dann zuerst `SKIP_AUTH=true` setzen oder einloggen.

- [ ] **Step 3: Commit**

```bash
git add app/api/resource-planner/users/route.ts
git commit -m "feat(resource-planner): GET /users liefert capacity + role"
```

---

## Task 9: Neuer PATCH /api/resource-planner/users/[id] Endpoint

**Files:**
- Create: `app/api/resource-planner/users/[id]/route.ts`

- [ ] **Step 1: Endpoint anlegen**

Create `app/api/resource-planner/users/[id]/route.ts`:

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";
import {
  getUserByEmail,
  upsertTeamMember,
} from "@/shared/lib/db/workspace-client";
import { loadActor, isManagerOrAdmin } from "@/features/resource-planner/lib/rbac";

const ROLE_VALUES = ["pm", "po", "consultant", "dev", "tester"] as const;
type RPRole = (typeof ROLE_VALUES)[number];

type ParamCtx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: ParamCtx) {
  const { id } = await ctx.params;
  const userIdNum = Number(id);
  if (!Number.isFinite(userIdNum)) {
    return NextResponse.json({ error: "invalid user id" }, { status: 400 });
  }

  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const actor = await loadActor(me.id, me.role);
  if (!isManagerOrAdmin(actor)) {
    return NextResponse.json({ error: "forbidden: admin/manager only" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const { weekly_capacity_hours, team_role } = body as Record<string, unknown>;

  let nextHours: number | undefined;
  if (weekly_capacity_hours !== undefined) {
    if (
      typeof weekly_capacity_hours !== "number" ||
      weekly_capacity_hours < 0 ||
      weekly_capacity_hours > 168 ||
      weekly_capacity_hours * 4 !== Math.floor(weekly_capacity_hours * 4)
    ) {
      return NextResponse.json(
        { error: "weekly_capacity_hours invalid (0..168, 0.25 steps)" },
        { status: 400 },
      );
    }
    nextHours = weekly_capacity_hours;
  }

  let nextRole: RPRole | undefined;
  if (team_role !== undefined) {
    if (typeof team_role !== "string" || !(ROLE_VALUES as readonly string[]).includes(team_role)) {
      return NextResponse.json(
        { error: `team_role must be one of ${ROLE_VALUES.join(", ")}` },
        { status: 400 },
      );
    }
    nextRole = team_role as RPRole;
  }

  if (nextHours === undefined && nextRole === undefined) {
    return NextResponse.json({ error: "nothing to patch" }, { status: 400 });
  }

  // Resolve email + display_name from WorkspaceUsers; bail if user not found.
  const pool = await getPool();
  const userRes = await pool
    .request()
    .input("id", userIdNum)
    .query(`SELECT email, display_name FROM WorkspaceUsers WHERE id = @id`);
  if (!userRes.recordset[0]) {
    return NextResponse.json({ error: "user not found" }, { status: 404 });
  }
  const userEmail = String(userRes.recordset[0].email);
  const userDisplayName = String(userRes.recordset[0].display_name ?? userEmail);

  // Read current team-member row to keep untouched fields.
  const existing = await pool
    .request()
    .input("email", userEmail)
    .query(`SELECT weekly_capacity_hours, team_role, hourly_rate FROM WorkspaceTeamMembers WHERE user_email = @email`);
  const cur = existing.recordset[0] as
    | { weekly_capacity_hours: number; team_role: string; hourly_rate: number }
    | undefined;

  const finalHours = nextHours ?? Number(cur?.weekly_capacity_hours ?? 40);
  const finalRole = nextRole ?? (String(cur?.team_role ?? "consultant") as RPRole);
  const finalRate = Number(cur?.hourly_rate ?? 0);

  await upsertTeamMember(userEmail, userDisplayName, finalHours, finalRole, finalRate);

  return NextResponse.json({
    ok: true,
    user_id: userIdNum,
    weekly_capacity_hours: finalHours,
    team_role: finalRole,
  });
}
```

- [ ] **Step 2: Lokaler Smoke-Test mit Test-Account**

```bash
npm run dev &
sleep 8
# Login as test admin first via /api/auth/signin in browser, then:
curl -s -X PATCH http://localhost:3000/api/resource-planner/users/1 \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{"weekly_capacity_hours": 32, "team_role": "dev"}'
kill %1 2>/dev/null
```

Expected: `{"ok":true,"user_id":1,"weekly_capacity_hours":32,"team_role":"dev"}`. Falls 403: nicht eingeloggt als admin/manager. Falls 404: user_id existiert nicht in `WorkspaceUsers` — andere ID nehmen.

- [ ] **Step 3: Commit**

```bash
git add app/api/resource-planner/users/[id]/route.ts
git commit -m "feat(resource-planner): PATCH /users/[id] für capacity + role (admin/manager)"
```

---

## Task 10: use-planner-state.ts auf Stunden + neue Endpoints umstellen

**Files:**
- Modify: `features/resource-planner/lib/use-planner-state.ts`

- [ ] **Step 1: Hook umstellen**

Replace [features/resource-planner/lib/use-planner-state.ts](../../features/resource-planner/lib/use-planner-state.ts) komplett mit:

```typescript
"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ResourceAllocation,
  OverbookingEntry,
  WeeklyUsageEntry,
  ProjectPickerEntry,
  WorkspaceUserLite,
} from "../types";
import { addWeeksIso, toMondayIso, weekRangeIso } from "./weeks";

export type Zoom = 4 | 12;

export interface CellUsage {
  used: number;
  capacity: number;
}

export interface PlannerView {
  zoom: Zoom;
  anchorMonday: string;
  weeks: string[];
  from: string;
  to: string;
  allocations: ResourceAllocation[];
  overbookings: OverbookingEntry[];
  weeklyUsage: WeeklyUsageEntry[];
  weekUsageByUser: Map<string, CellUsage>;
  projects: ProjectPickerEntry[];
  users: WorkspaceUserLite[];
  loading: boolean;
  error: string | null;
}

export function usePlannerState() {
  const [zoom, setZoom] = useState<Zoom>(12);
  const [anchorMonday, setAnchor] = useState<string>(() => toMondayIso(new Date()));
  const [allocations, setAllocations] = useState<ResourceAllocation[]>([]);
  const [overbookings, setOverbookings] = useState<OverbookingEntry[]>([]);
  const [weeklyUsage, setWeeklyUsage] = useState<WeeklyUsageEntry[]>([]);
  const [projects, setProjects] = useState<ProjectPickerEntry[]>([]);
  const [users, setUsers] = useState<WorkspaceUserLite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  const { weeks, from, to } = useMemo(() => {
    const to = addWeeksIso(anchorMonday, zoom - 1);
    return { weeks: weekRangeIso(anchorMonday, to), from: anchorMonday, to };
  }, [anchorMonday, zoom]);

  const reload = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const [allocsRes, projectsRes, usersRes] = await Promise.all([
        fetch(`/api/resource-planner/allocations?from=${from}&to=${to}`),
        fetch("/api/resource-planner/projects-picker"),
        fetch("/api/resource-planner/users"),
      ]);
      if (!allocsRes.ok) throw new Error(`Allocations load failed: ${allocsRes.status}`);
      const allocsJson = await allocsRes.json();
      const projectsJson = projectsRes.ok ? await projectsRes.json() : { projects: [] };
      const usersJson = usersRes.ok ? await usersRes.json() : { users: [] };
      if (reqId !== reqIdRef.current) return;
      setAllocations(allocsJson.allocations || []);
      setOverbookings(allocsJson.overbookings || []);
      setWeeklyUsage(allocsJson.weeklyUsage || []);
      setProjects(projectsJson.projects || []);
      setUsers(usersJson.users || []);
    } catch (e) {
      if (reqId === reqIdRef.current) setError((e as Error).message);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const weekUsageByUser = useMemo(() => {
    const capacityByUser = new Map<number, number>();
    for (const u of users) capacityByUser.set(u.id, Number(u.weekly_capacity_hours));
    const m = new Map<string, CellUsage>();
    for (const w of weeklyUsage) {
      const cap = capacityByUser.get(w.user_id) ?? 40;
      m.set(`${w.user_id}|${w.week_start}`, { used: Number(w.used_hours), capacity: cap });
    }
    return m;
  }, [weeklyUsage, users]);

  const view: PlannerView = {
    zoom,
    anchorMonday,
    weeks,
    from,
    to,
    allocations,
    overbookings,
    weeklyUsage,
    weekUsageByUser,
    projects,
    users,
    loading,
    error,
  };

  return { view, setZoom, setAnchor, reload } as const;
}
```

- [ ] **Step 2: Commit**

```bash
git add features/resource-planner/lib/use-planner-state.ts
git commit -m "refactor(resource-planner): usePlannerState lädt /users + weeklyUsage"
```

---

## Task 11: WeekCell zeigt Stunden + Soll/Ist-Balken

**Files:**
- Modify: `features/resource-planner/components/week-cell.tsx`

- [ ] **Step 1: Cell umbauen**

Replace [features/resource-planner/components/week-cell.tsx](../../features/resource-planner/components/week-cell.tsx) komplett mit:

```typescript
"use client";
import type { ResourceAllocation, ProjectPickerEntry } from "../types";
import { allocationColor, allocationLabel } from "../lib/colors";

interface Props {
  allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  overbooked: boolean;
  capacityHours: number;
  onClick: () => void;
}

function fmtHours(h: number): string {
  // Zeige ganze Stunden ohne Nachkomma, sonst max. 2 Stellen ohne Trailing-Nullen.
  if (Number.isInteger(h)) return `${h}h`;
  return `${h.toFixed(2).replace(/\.?0+$/, "")}h`;
}

export function WeekCell({ allocations, projects, overbooked, capacityHours, onClick }: Props) {
  const total = allocations.reduce((s, a) => s + Number(a.hours), 0);
  const cap = capacityHours > 0 ? capacityHours : 40;
  const ratio = cap > 0 ? total / cap : 0;
  const fillPct = Math.min(100, ratio * 100);

  // Bar-Farbe per Soll/Ist-Verhältnis. Über 100 % rot, exakt 100 % gelb, sonst grün.
  const barColor =
    ratio > 1 ? "bg-rose-500" : ratio === 1 && total > 0 ? "bg-amber-500" : "bg-emerald-500";

  const hasEntries = allocations.length > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex h-28 w-full flex-col gap-1 px-2 pb-2.5 pt-1.5 text-left transition-colors hover:bg-white/5 ${
        overbooked ? "ring-1 ring-red-500/60" : ""
      }`}
      aria-label={`Allocations — ${total.toFixed(2)} / ${cap} h`}
    >
      <div className="flex h-4 items-center justify-between text-[10px]">
        {hasEntries ? (
          <>
            <span className="tabular-nums text-slate-400">
              {fmtHours(total)} / {fmtHours(cap)}
            </span>
            {overbooked ? (
              <span className="rounded bg-red-500/20 px-1 text-[9px] font-bold text-red-300">
                Überbucht
              </span>
            ) : ratio === 1 ? (
              <span className="text-[9px] text-amber-300">voll</span>
            ) : (
              <span className="text-[9px] text-slate-500">{fmtHours(Math.max(0, cap - total))} frei</span>
            )}
          </>
        ) : (
          <span className="text-[9px] italic text-slate-600">frei</span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 overflow-hidden">
        {allocations.map((a) => {
          const project = a.project_id ? projects.get(a.project_id) : null;
          const color = allocationColor(
            a.allocation_type,
            project?.color ?? null,
            project?.name ?? null,
            a.project_id,
          );
          const label = allocationLabel(a.allocation_type, project?.name ?? null);
          const widthPct = cap > 0 ? Math.min(100, (Number(a.hours) / cap) * 100) : 0;
          return (
            <div
              key={a.id}
              className="relative flex h-5 items-center overflow-hidden rounded-sm text-[10px] font-medium"
              title={`${label} — ${fmtHours(Number(a.hours))}${a.note ? ` (${a.note})` : ""}`}
            >
              <div
                className="absolute inset-y-0 left-0 rounded-sm"
                style={{ width: `${widthPct}%`, background: `${color}44` }}
              />
              <div
                className="relative z-10 flex w-full items-center gap-1 px-1.5"
                style={{ color }}
              >
                <span className="truncate">{label}</span>
                <span className="ml-auto tabular-nums">{fmtHours(Number(a.hours))}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Soll/Ist-Balken — 3 px am unteren Cell-Rand */}
      <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-white/5">
        <div
          className={`h-full ${barColor} transition-all`}
          style={{ width: `${fillPct}%` }}
          aria-hidden
        />
      </div>
    </button>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/resource-planner/components/week-cell.tsx
git commit -m "feat(resource-planner): WeekCell zeigt Stunden + Soll/Ist-Balken"
```

---

## Task 12: AssignmentDialog auf Stunden umstellen

**Files:**
- Modify: `features/resource-planner/components/assignment-dialog.tsx`

- [ ] **Step 1: Dialog auf Stunden + neuen Users-Endpoint umstellen**

In [features/resource-planner/components/assignment-dialog.tsx](../../features/resource-planner/components/assignment-dialog.tsx):

1. Ersetze die State-Initialisierung von `daysPerWeek` (Zeile 53):

```typescript
  const [hoursPerWeek, setHoursPerWeek] = useState<number>(8);
```

(8h ≈ ein Werktag — vernünftiger Default für ein Projekt-Standardpensum.)

2. Ersetze den Users-Fetch im `useEffect` (Zeile 66):

```typescript
      fetch("/api/resource-planner/users")
        .then((r) => (r.ok ? r.json() : { users: [] }))
        .then((d) => setUsers(d.users || []))
        .catch(() => setUsers([]));
```

3. Ersetze den `absencePreview`-Block (Zeilen 85–94):

```typescript
  const absencePreview = useMemo(() => {
    if (mode !== "absence" || fromDate > toDate) return [];
    const buckets = splitDateRangeByWeek(fromDate, toDate);
    return buckets.map((b) => ({
      ...b,
      hours: (halfDay ? b.workdays * 0.5 : b.workdays) * 8,
      iso_week: isoWeekOf(b.week_start).week,
    }));
  }, [mode, fromDate, toDate, halfDay]);
  const absenceTotalHours = absencePreview.reduce((s, r) => s + r.hours, 0);
```

4. Ersetze den `projectPreview`-Block (Zeilen 97–110):

```typescript
  const projectPreview = useMemo(() => {
    if (mode !== "project") return null;
    const fromMon = mondayIsoFromString(fromWeek);
    const toMon = mondayIsoFromString(toWeek);
    if (fromMon > toMon) return null;
    const msWeek = 7 * 86_400_000;
    const count =
      Math.round(
        (new Date(`${toMon}T00:00:00Z`).getTime() -
          new Date(`${fromMon}T00:00:00Z`).getTime()) /
          msWeek,
      ) + 1;
    return { fromMon, toMon, count, totalHours: count * hoursPerWeek };
  }, [mode, fromWeek, toWeek, hoursPerWeek]);
```

5. Ersetze die Validation in `submit` (Zeilen 119–125):

```typescript
      if (
        hoursPerWeek < 0.25 ||
        hoursPerWeek > 60.0 ||
        hoursPerWeek * 4 !== Math.floor(hoursPerWeek * 4)
      ) {
        return setError("Stunden pro Woche zwischen 0.25 und 60.0 in 0.25er-Schritten");
      }
```

6. Ersetze den POST-Body für `/assignments` (Zeile 149–157):

```typescript
          body: JSON.stringify({
            user_id: userId,
            project_id: projectId,
            allocation_type: "project",
            from_week: fromWeek,
            to_week: toWeek,
            hours_per_week: hoursPerWeek,
            note: note || undefined,
          }),
```

7. Ersetze das Eingabefeld "Tage pro Woche" (Zeilen 310–321):

```typescript
            <label className="block text-xs text-slate-400">
              Stunden pro Woche
              <input
                type="number"
                min={0.25}
                max={60}
                step={0.25}
                value={hoursPerWeek}
                onChange={(e) => setHoursPerWeek(Number(e.target.value))}
                className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
              />
            </label>
```

8. Ersetze den Info-Hinweis-Text (Zeilen 322–333):

```typescript
            <div className="flex items-start gap-2 rounded border border-slate-700/50 bg-slate-900/40 px-3 py-2 text-[11px] text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>
                Projekte werden auf ganze Wochen geplant — jeder ausgewählte Tag wird auf den
                Montag seiner KW normalisiert.
                {projectPreview
                  ? ` Anlegung: ${projectPreview.count} Woche${
                      projectPreview.count === 1 ? "" : "n"
                    } à ${hoursPerWeek}h = ${projectPreview.totalHours}h gesamt.`
                  : ""}
              </span>
            </div>
```

9. Ersetze das Halbtags-Label (Zeile 383):

```typescript
              Halbtags (4h pro Werktag)
```

10. Ersetze die Absence-Preview-Liste (Zeilen 391–404):

```typescript
                <ul className="space-y-0.5 text-[11px] text-slate-400">
                  {absencePreview.map((r) => (
                    <li key={r.week_start} className="flex justify-between">
                      <span>
                        KW {r.iso_week} (ab {r.week_start})
                      </span>
                      <span className="tabular-nums text-slate-200">{r.hours}h</span>
                    </li>
                  ))}
                  <li className="mt-1 flex justify-between border-t border-slate-700/50 pt-1 font-bold text-slate-200">
                    <span>Gesamt</span>
                    <span className="tabular-nums">{absenceTotalHours}h</span>
                  </li>
                </ul>
```

- [ ] **Step 2: Commit**

```bash
git add features/resource-planner/components/assignment-dialog.tsx
git commit -m "refactor(resource-planner): AssignmentDialog auf Stunden + neuer Users-Endpoint"
```

---

## Task 13: AllocationDetailsPopover auf Stunden umstellen

**Files:**
- Modify: `features/resource-planner/components/allocation-details-popover.tsx`

- [ ] **Step 1: Popover umstellen**

Replace [features/resource-planner/components/allocation-details-popover.tsx](../../features/resource-planner/components/allocation-details-popover.tsx) komplett mit:

```typescript
"use client";
import { Trash2, X } from "lucide-react";
import { useState } from "react";
import type { ResourceAllocation, ProjectPickerEntry } from "../types";
import { allocationColor, allocationLabel } from "../lib/colors";
import { isoWeekOf } from "../lib/weeks";

interface Props {
  week: string;
  allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  capacityHours: number;
  onClose: () => void;
  onMutate: () => void;
  canEdit: boolean;
}

export function AllocationDetailsPopover({
  week,
  allocations,
  projects,
  capacityHours,
  onClose,
  onMutate,
  canEdit,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const patchHours = async (id: string, hours: number) => {
    if (hours < 0.25 || hours > 60 || hours * 4 !== Math.floor(hours * 4)) {
      setErr("Stunden zwischen 0.25 und 60 in 0.25er-Schritten");
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/resource-planner/allocations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hours }),
    });
    if (!res.ok) setErr((await res.json().catch(() => ({})))?.error || "Fehler beim Speichern");
    setBusy(false);
    onMutate();
  };

  const del = async (id: string) => {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/resource-planner/allocations/${id}`, { method: "DELETE" });
    if (!res.ok) setErr((await res.json().catch(() => ({})))?.error || "Fehler beim Löschen");
    setBusy(false);
    onMutate();
  };

  const delGroup = async (gid: string) => {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/resource-planner/assignments/${gid}`, { method: "DELETE" });
    if (!res.ok) setErr((await res.json().catch(() => ({})))?.error || "Fehler beim Löschen");
    setBusy(false);
    onMutate();
  };

  const total = allocations.reduce((s, a) => s + Number(a.hours), 0);
  const iw = isoWeekOf(week);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md space-y-3 rounded-xl border border-white/10 bg-[#1a1d21] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">
            KW {iw.week} · {week}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-2">
          {allocations.length === 0 && (
            <div className="text-xs text-slate-500">Keine Einträge in dieser Woche.</div>
          )}
          {allocations.map((a) => {
            const project = a.project_id ? projects.get(a.project_id) : null;
            const color = allocationColor(
              a.allocation_type,
              project?.color ?? null,
              project?.name ?? null,
              a.project_id,
            );
            const label = allocationLabel(a.allocation_type, project?.name ?? null);
            return (
              <div
                key={a.id}
                className="flex items-center gap-2 rounded border border-white/5 bg-slate-900/50 p-2"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: color }}
                />
                <div className="flex-1 text-xs text-white">
                  <div>{label}</div>
                  {a.note && <div className="text-[10px] text-slate-500">{a.note}</div>}
                </div>
                {canEdit ? (
                  <input
                    type="number"
                    min={0.25}
                    max={60}
                    step={0.25}
                    defaultValue={Number(a.hours)}
                    onBlur={(e) => void patchHours(a.id, Number(e.target.value))}
                    className="w-20 rounded border border-white/10 bg-slate-950 px-1 py-0.5 text-xs text-white"
                    disabled={busy}
                  />
                ) : (
                  <span className="tabular-nums text-xs text-slate-300">{Number(a.hours)}</span>
                )}
                <span className="text-[10px] text-slate-500">h</span>
                {canEdit && (
                  <>
                    <button
                      onClick={() => void del(a.id)}
                      disabled={busy}
                      className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                      title="Nur diese Woche löschen"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    {a.assignment_group_id && (
                      <button
                        onClick={() => void delGroup(a.assignment_group_id!)}
                        disabled={busy}
                        className="text-[10px] text-slate-500 underline hover:text-red-400 disabled:opacity-50"
                        title="Ganze Zuweisung (alle Wochen) löschen"
                      >
                        Gruppe
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
        {allocations.length > 0 && (
          <div className="flex justify-between border-t border-white/5 pt-2 text-xs text-slate-300">
            <span>Σ Woche</span>
            <span className="tabular-nums">
              {total.toFixed(2).replace(/\.?0+$/, "")}h / {capacityHours}h Soll
            </span>
          </div>
        )}
        {err && <div className="text-xs text-red-400">{err}</div>}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/resource-planner/components/allocation-details-popover.tsx
git commit -m "refactor(resource-planner): Popover auf Stunden + Soll-Zeile"
```

---

## Task 14: UserDetailSheet anlegen

**Files:**
- Create: `features/resource-planner/components/user-detail-sheet.tsx`

- [ ] **Step 1: Sheet-Komponente anlegen**

Create `features/resource-planner/components/user-detail-sheet.tsx`:

```typescript
"use client";
import { useState } from "react";
import { X, Save } from "lucide-react";
import type { WorkspaceUserLite, ResourcePlannerUserRole } from "../types";

interface Props {
  user: WorkspaceUserLite;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const ROLE_OPTIONS: { value: ResourcePlannerUserRole; label: string }[] = [
  { value: "consultant", label: "Berater" },
  { value: "dev", label: "Entwickler" },
  { value: "pm", label: "Project Manager" },
  { value: "po", label: "Product Owner" },
  { value: "tester", label: "Tester" },
];

export function UserDetailSheet({ user, canEdit, onClose, onSaved }: Props) {
  const [role, setRole] = useState<ResourcePlannerUserRole>(user.team_role);
  const [hours, setHours] = useState<number>(user.weekly_capacity_hours);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = role !== user.team_role || hours !== user.weekly_capacity_hours;

  const submit = async () => {
    if (
      hours < 0 ||
      hours > 168 ||
      hours * 4 !== Math.floor(hours * 4)
    ) {
      setError("Wochen-Kapazität: 0–168h in 0.25er-Schritten");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/resource-planner/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekly_capacity_hours: hours, team_role: role }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Speichern fehlgeschlagen");
      }
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-sm flex-col gap-4 border-l border-white/10 bg-[#1a1d21] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">
              {user.display_name || user.email}
            </h2>
            <p className="text-[11px] text-slate-500">{user.email}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Schließen">
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="block text-xs text-slate-400">
          Rolle
          <select
            value={role}
            disabled={!canEdit || saving}
            onChange={(e) => setRole(e.target.value as ResourcePlannerUserRole)}
            className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white disabled:opacity-60"
          >
            {ROLE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs text-slate-400">
          Wochen-Kapazität (h)
          <input
            type="number"
            min={0}
            max={168}
            step={0.25}
            value={hours}
            disabled={!canEdit || saving}
            onChange={(e) => setHours(Number(e.target.value))}
            className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white disabled:opacity-60"
          />
          <span className="mt-1 block text-[10px] text-slate-500">
            Soll-Wert für Auslastungsbalken. Standard 40h, Teilzeit z. B. 32h oder 20h.
          </span>
        </label>

        {!canEdit && (
          <div className="rounded border border-amber-700/40 bg-amber-900/20 px-3 py-2 text-[11px] text-amber-300">
            Nur Admins und Manager können diese Werte ändern.
          </div>
        )}
        {error && <div className="text-xs text-red-400">{error}</div>}

        <div className="mt-auto flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
          >
            Schließen
          </button>
          {canEdit && (
            <button
              onClick={() => void submit()}
              disabled={!dirty || saving}
              className="flex items-center gap-1 rounded bg-amber-500 px-4 py-1.5 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Speichere…" : "Speichern"}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/resource-planner/components/user-detail-sheet.tsx
git commit -m "feat(resource-planner): UserDetailSheet (Rolle + Wochen-Kapazität)"
```

---

## Task 15: GanttGrid mit Info-Button + UserDetailSheet integrieren

**Files:**
- Modify: `features/resource-planner/components/gantt-grid.tsx`

Hintergrund: WeekCell hat eine neue `capacityHours`-Prop (Task 11), GanttGrid muss sie liefern. Außerdem wird ein Info-Button neben dem User-Namen ergänzt, der das UserDetailSheet öffnet. RBAC-Erkennung: Wir nutzen denselben Heuristik-Trick wie der existierende `canEdit`-Flag im Popover und ermitteln admin/manager über `/api/resource-planner/users/[me]/role` — vereinfacht: wir passen `canEdit` ans Sheet weiter, wo es das Frontend an die Disabled-Logik durchreicht. Da das existierende `canEdit` im Popover hardcoded `true` ist und der Backend-PATCH die Rolle ohnehin prüft, übergeben wir hier ebenfalls einfach `canEdit={true}` — wer nicht admin/manager ist, bekommt vom Server 403, der Sheet zeigt den Error.

Bessere Variante: User-Rolle einmalig laden über NextAuth-Session. Wir nutzen die existierende `useSession`-Anbindung von next-auth/react, falls vorhanden. Für diesen V1 reicht das gleiche Schema wie heute (`canEdit={true}`, Server entscheidet) — robust und konsistent mit dem Popover.

- [ ] **Step 1: GanttGrid umbauen**

Replace [features/resource-planner/components/gantt-grid.tsx](../../features/resource-planner/components/gantt-grid.tsx) komplett mit:

```typescript
"use client";
import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import type { PlannerView } from "../lib/use-planner-state";
import { WeekCell } from "./week-cell";
import { AllocationDetailsPopover } from "./allocation-details-popover";
import { AssignmentDialog } from "./assignment-dialog";
import { UserDetailSheet } from "./user-detail-sheet";
import { isoWeekOf } from "../lib/weeks";

interface Props {
  state: PlannerView;
  onMutate: () => void;
}

export function GanttGrid({ state, onMutate }: Props) {
  const { allocations, overbookings, projects, users, weeks, weekUsageByUser } = state;

  const [dialogFor, setDialogFor] = useState<
    | { userId: number | undefined; week: string | undefined }
    | null
  >(null);
  const [detailsFor, setDetailsFor] = useState<{ userId: number; week: string } | null>(null);
  const [sheetFor, setSheetFor] = useState<number | null>(null);

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const overbookedSet = useMemo(
    () => new Set(overbookings.map((o) => `${o.user_id}|${o.week_start}`)),
    [overbookings],
  );
  const userAllocMap = useMemo(() => {
    const m = new Map<string, typeof allocations>();
    for (const a of allocations) {
      const key = `${a.user_id}|${a.week_start}`;
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(a);
    }
    return m;
  }, [allocations]);

  const relevantUsers = useMemo(() => {
    const withAlloc = new Set(allocations.map((a) => a.user_id));
    if (users.length <= 25 || withAlloc.size === 0) return users;
    return users.filter((u) => withAlloc.has(u.id));
  }, [allocations, users]);

  const sheetUser = sheetFor != null ? users.find((u) => u.id === sheetFor) ?? null : null;

  if (state.loading && !allocations.length) {
    return <div className="p-6 text-sm text-slate-500">Lade…</div>;
  }
  if (state.error) {
    return <div className="p-6 text-sm text-red-400">{state.error}</div>;
  }

  const detailAllocations = detailsFor
    ? userAllocMap.get(`${detailsFor.userId}|${detailsFor.week}`) ?? []
    : [];
  const detailCapacity = detailsFor
    ? users.find((u) => u.id === detailsFor.userId)?.weekly_capacity_hours ?? 40
    : 40;

  return (
    <>
      <div className="scrollbar-thin overflow-auto rounded-xl border border-white/5 bg-slate-950/40">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-950/80">
              <th className="sticky left-0 z-10 w-56 border-b border-white/5 bg-slate-950/90 px-4 py-2 text-left font-bold text-slate-400">
                Mitarbeiter
              </th>
              {weeks.map((w) => {
                const iw = isoWeekOf(w);
                return (
                  <th
                    key={w}
                    className="min-w-[128px] border-b border-white/5 px-2 py-2 text-center font-bold text-slate-500"
                  >
                    <div>KW {iw.week}</div>
                    <div className="text-[9px] font-normal text-slate-600">{w.slice(5)}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {relevantUsers.map((u) => (
              <tr key={u.id} className="border-b border-white/5">
                <td className="sticky left-0 z-10 whitespace-nowrap bg-slate-900/90 px-4 py-1 font-medium text-white">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        setDialogFor({ userId: u.id, week: state.anchorMonday })
                      }
                      className="flex-1 text-left hover:text-amber-300"
                      title="Neue Zuweisung für diesen Mitarbeiter"
                    >
                      👤 {u.display_name || u.email}
                    </button>
                    <button
                      onClick={() => setSheetFor(u.id)}
                      className="text-slate-500 hover:text-amber-300"
                      title="Details + Wochen-Kapazität bearbeiten"
                      aria-label={`Details ${u.display_name || u.email}`}
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {Number(u.weekly_capacity_hours)}h
                    </span>
                  </div>
                </td>
                {weeks.map((w) => {
                  const key = `${u.id}|${w}`;
                  const allocs = userAllocMap.get(key) || [];
                  const usage = weekUsageByUser.get(key);
                  return (
                    <td key={w} className="border-l border-white/5 align-top">
                      <WeekCell
                        allocations={allocs}
                        projects={projectMap}
                        overbooked={overbookedSet.has(key)}
                        capacityHours={usage?.capacity ?? Number(u.weekly_capacity_hours) ?? 40}
                        onClick={() =>
                          allocs.length > 0
                            ? setDetailsFor({ userId: u.id, week: w })
                            : setDialogFor({ userId: u.id, week: w })
                        }
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
            {relevantUsers.length === 0 && (
              <tr>
                <td colSpan={weeks.length + 1} className="p-6 text-center text-sm text-slate-500">
                  Keine Mitarbeiter aktiv — prüfe <code>WorkspaceUsers</code>.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {dialogFor && (
        <AssignmentDialog
          initialUserId={dialogFor.userId}
          initialWeek={dialogFor.week}
          onClose={() => setDialogFor(null)}
          onSaved={() => {
            setDialogFor(null);
            onMutate();
          }}
        />
      )}
      {detailsFor && (
        <AllocationDetailsPopover
          week={detailsFor.week}
          allocations={detailAllocations}
          projects={projectMap}
          capacityHours={detailCapacity}
          onClose={() => setDetailsFor(null)}
          onMutate={() => {
            setDetailsFor(null);
            onMutate();
          }}
          canEdit
        />
      )}
      {sheetUser && (
        <UserDetailSheet
          user={sheetUser}
          canEdit
          onClose={() => setSheetFor(null)}
          onSaved={() => {
            setSheetFor(null);
            onMutate();
          }}
        />
      )}
    </>
  );
}
```

- [ ] **Step 2: Type-Check über das ganze Repo laufen lassen**

```bash
npx tsc --noEmit 2>&1 | grep -E "error TS" | head -40
```

Expected: **Keine** Errors mehr. Falls Errors auftreten — auflisten und in einem zusätzlichen Sub-Step fixen, bevor weitergemacht wird.

- [ ] **Step 3: Commit**

```bash
git add features/resource-planner/components/gantt-grid.tsx
git commit -m "feat(resource-planner): Info-Button + UserDetailSheet, Capacity-aware Cells"
```

---

## Task 16: Manuelle Browser-Verifikation

**Files:** keine — Verifikation am laufenden Dev-Server.

- [ ] **Step 1: Dev-Server starten**

```bash
SKIP_AUTH=true npm run dev
```

Warten, bis "Ready in …" erscheint. Im Browser `http://localhost:3000/de/resource-planner` öffnen.

- [ ] **Step 2: Verifikations-Liste durchgehen**

Alle Punkte abhaken — ein durchgefallener Punkt = Bug fixen, dann nochmal alle prüfen:

1. **Initial-Load:** Grid lädt User-Liste, jede Zeile zeigt rechts neben dem Namen die Wochen-Kapazität in `h` (z. B. `40h`). Cells ohne Allocations zeigen "frei".
2. **Range-Assignment in Stunden:** Auf eine leere Cell klicken → Dialog "Neue Zuweisung". Tab "Projekt", `Stunden pro Woche = 4.25` eingeben, Speichern. Cell zeigt einen Chip mit `4.25h` und der Soll/Ist-Balken (3 px unten) ist grün, etwa 11 % gefüllt (4.25 / 40).
3. **Range-Assignment 40h:** Selber Dialog, neue Cell, `40h` eingeben → Cell-Header zeigt "40h / 40h" + "voll", Balken gelb (100 %).
4. **Overbooking:** Im selben User × selber Woche zusätzlich Projekt mit `8h` eintragen → Cell zeigt rote Ring-Border, Header "Überbucht", Balken rot, > 100 %.
5. **Capacity-Edit über Sheet:** Info-Icon neben User-Name klicken → Sheet rechts öffnet, Rolle = "Berater", Kapazität = 40. Kapazität auf `30` setzen, Speichern. Sheet schließt, Grid lädt neu, der `30h`-Indikator neben dem Namen wandert auf 30, Balken in den vorhin angelegten Cells rutschen entsprechend (35h → 35/30 = rot).
6. **Vacation als Stunden:** Dialog → Tab "Abwesenheit" → Typ "Urlaub", `from_date` = morgen, `to_date` = morgen+4 Tage (eine 5-Werktag-Woche), `Halbtags` aus → Vorschau zeigt eine Zeile mit `40h`. Speichern. Cell zeigt einen Vacation-Chip `40h` + Balken voll.
7. **Halbtags-Vacation:** Selbe User, andere Woche, gleicher Range, `Halbtags` an → Vorschau `20h`, Speichern → Cell zeigt `20h`-Chip, Balken halb.
8. **Einzelnes Hours-Patch:** Auf eine Cell mit Allocation klicken → Popover. Im Hours-Input `4.5` setzen, Tab/Blur → Cell aktualisiert auf 4.5h.
9. **Quarter-Hour-Constraint:** Im Popover `0.3` eingeben → Frontend zeigt Fehler "Stunden zwischen 0.25 und 60 in 0.25er-Schritten" UND falls trotzdem gesendet: Server 400.
10. **Soll-Anzeige im Popover:** Wenn die Cell mehrere Allocations hat, zeigt die Summenzeile `Σ Woche  X.XXh / 40h Soll`.

- [ ] **Step 3: Server stoppen**

`Ctrl+C` im Terminal. (Kein Commit — Verifikation ist read-only.)

---

## Task 17: PR öffnen

**Files:** keine.

- [ ] **Step 1: Branch pushen**

```bash
git push -u origin improve/resource-planner-weekly-hours
```

- [ ] **Step 2: Falls Doc-Files (specs/plans) geändert wurden, graphify-Doc-Edges refreshen**

```bash
# Nur falls: docs/superpowers/specs/* oder docs/superpowers/plans/* in den Commits dieser Session
graphify update . 2>&1 | tail -5
git add graphify-out/ 2>&1 | head -3
git diff --cached --quiet graphify-out/ || git commit -m "chore(graphify): refresh doc edges"
git push 2>&1 | tail -3
```

(Falls nichts gestaged ist, fällt der Commit aus.)

- [ ] **Step 3: PR via `npm run pr` öffnen**

```bash
npm run pr -- \
  --title "Resource Planner: Stundenbasis + Soll/Ist-Auslastung" \
  --body "$(cat <<'EOF'
## Summary
- Hartcut: ResourceAllocations.days (DECIMAL(3,1)) → hours (DECIMAL(5,2)), Quarter-Hour-Raster. Tabelle war leer, kein Backfill.
- Pro Wochen-Cell ein Soll/Ist-Auslastungsbalken (grün/gelb/rot je nach Verhältnis), Cell-Header zeigt `Xh / Yh`.
- Overbooking-Schwelle dynamisch per `WorkspaceTeamMembers.weekly_capacity_hours` (Fallback 40h) — vorher hardcoded 5d.
- Neue Endpoints `GET /api/resource-planner/users` (mit Capacity + Rolle) und `PATCH /api/resource-planner/users/[id]` (admin/manager).
- Neuer `UserDetailSheet` rechts: Klick auf Info-Icon neben User-Name öffnet Edit für Rolle und Wochen-Kapazität.

## Test plan
- [ ] Migration auf Staging fahren (falls Quota verfügbar) und Prod via `/api/migrate`.
- [ ] Range-Assignment 4.25h und 40h erzeugen → Balken grün/gelb.
- [ ] Wochensumme > 40h → Cell-Border rot, Balken rot.
- [ ] Capacity über Sheet auf 30h reduzieren → Balken aktualisieren.
- [ ] Vacation Voll- und Halbtags → korrekte 40h / 20h-Chips.
- [ ] Quarter-Hour-Validation greift im Frontend und Server (`0.3` blockiert).
- [ ] Non-admin-User bekommt 403 beim PATCH /users/[id].

Issue: #147
EOF
)"
```

Expected: PR-URL wird ausgegeben.

- [ ] **Step 4: Memory-Notiz für den User**

PR-URL und das (deferred) Migration + Prod-Deploy in der finalen Antwort an den User aufführen — er braucht für den Roll-out:
- `gh workflow run deploy.yml -f environment=production` nach Merge
- Migration via `POST /api/migrate` gegen Prod (Staging laut Memory aktuell tot, daher auslassen)

---

## Self-Review (Plan vs. Spec)

**1. Spec coverage:**
- Schema-Migration → Task 1 ✓
- Quarter-Hour-Granularität → Task 1 (CK), Task 2 (Type), Task 4–6 (Validation), Task 11–14 (UI inputs) ✓
- Soll/Ist-Auslastungsbalken → Task 11 ✓
- Dynamische Overbooking-Schwelle → Task 3 (`computeOverbookings`-Join) ✓
- User-Sheet mit Edit für `weekly_capacity_hours` und `team_role` → Task 8 (GET), Task 9 (PATCH), Task 14 (Sheet), Task 15 (Trigger) ✓
- Out-of-Scope-Punkte (Per-Week-Override, Absences-Tabelle, Bulk-Editor) → werden nicht implementiert ✓
- Backend-Detail `computeWeeklyUsage` → Task 3 ✓
- Frontend-Detail `weekUsageByUser`-Map → Task 10 ✓
- API `assignments/day-range` umstellen → Task 5 ✓
- `WorkspaceTeamMembers`-Auto-Upsert beim Edit → Task 9 nutzt `upsertTeamMember` ✓
- Page-Layout-Contract — keine eigenen Header-Aktionen, Info-Button ist in der Tabellen-Spalte ✓

**2. Placeholder scan:**
- Alle Code-Blocks sind komplett, keine "TBD"/"TODO" im Plan-Inhalt.
- Step 1 von Task 1 ist ein Lookup-Step ("welche Nummer ist als nächste frei?") und liefert konkrete Ausgabe — das ist korrekt, nicht ein Placeholder.

**3. Type consistency:**
- `hours` (Spalte/Feld): überall durchgehend, nirgends mehr `days`/`days_per_week`/`total_days` (außer in Migration-Drop-Statements, wo es korrekt referenziert wird).
- `OverbookingEntry.{total_hours, capacity_hours}`: Task 2 definiert, Task 3 produziert, kein Konsument liest die alten Felder.
- `WeeklyUsageEntry`: Task 2 definiert, Task 3 produziert, Task 7 leitet weiter, Task 10 konsumiert.
- `WorkspaceUserLite.{weekly_capacity_hours, team_role}`: Task 2 definiert, Task 8 produziert, Task 10 konsumiert, Task 14 nutzt.
- `ResourcePlannerUserRole`: in Task 2 definiert, in Task 14 (`UserDetailSheet`) und Task 9 importiert/genutzt.

Keine Inkonsistenzen gefunden.
