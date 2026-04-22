# Resource Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Neues Manager-Tile `resource-planner` mit Wochen-Gantt (4/12W) für Tages-Allokationen auf Projekte/Abwesenheiten, plus fünf Read-only-Konsument-Integrationen im bestehenden Workspace-Feature.

**Architecture:** Next.js 15 App Router, Azure SQL via `mssql` Singleton-Pool. Neue Tabelle `ResourceAllocations` (Migration 025) hängt an `WorkspaceUsers.id` (INT) und `Projects.id` (UNIQUEIDENTIFIER, Migration 024 via Projektplaner-Session). Stub-Modus über `RESOURCE_PLANNER_USE_STUB=1` erlaubt Entwicklung vor Migration 024. Gantt rendert als virtualized Grid (Zeilen = Mitarbeiter, Spalten = Wochen). Überbuchung als serverseitig berechnete Soft-Warning, Cut-Off = Montag der laufenden Woche read-only (außer admin).

**Tech Stack:** Next.js 15 + React 19, TypeScript, Tailwind CSS v4, Radix UI, `mssql`, next-intl, NextAuth v5.

**Test-Strategie:** Das Projekt hat keine Test-Suite (CLAUDE.md). Pro Task definiert Verifikation via `npm run dev` auf `localhost:3000` mit `SKIP_AUTH=true` oder Test-Account + Browser-Check.

**Spec:** [docs/superpowers/specs/2026-04-22-resource-planner-design.md](../specs/2026-04-22-resource-planner-design.md)

---

## Milestone 1 — Foundation (DB + Stub + Tile-Registry)

### Task 1: Migration 025 (ResourceAllocations + Tile-Seed)

**Files:**
- Create: `shared/lib/db/migrations/025_resource_allocations.sql`

- [ ] **Step 1: Schema + Indexe + Seed schreiben**

```sql
-- Migration 025: Resource Planner
-- Creates ResourceAllocations table (half-day granularity, weekly, with assignment grouping)
-- Seeds WorkspaceTilePermissions for the new 'resource-planner' tile (admin/manager default visible)

IF OBJECT_ID('dbo.ResourceAllocations', 'U') IS NULL
BEGIN
    CREATE TABLE ResourceAllocations (
        id                  UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id             INT NOT NULL,
        project_id          UNIQUEIDENTIFIER NULL,
        allocation_type     NVARCHAR(32) NOT NULL DEFAULT 'project',
        week_start          DATE NOT NULL,
        days                DECIMAL(3,1) NOT NULL,
        assignment_group_id UNIQUEIDENTIFIER NULL,
        note                NVARCHAR(500) NULL,
        created_by          INT NOT NULL,
        created_at          DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at          DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_Alloc_User    FOREIGN KEY (user_id)    REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
        CONSTRAINT FK_Alloc_Creator FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_Alloc_Days       CHECK (days >= 0.5 AND days <= 5.0),
        CONSTRAINT CK_Alloc_DaysHalf   CHECK (days * 2 = FLOOR(days * 2)),
        CONSTRAINT CK_Alloc_Monday     CHECK (DATEDIFF(day, '2000-01-03', week_start) % 7 = 0),
        CONSTRAINT CK_Alloc_Type       CHECK (allocation_type IN ('project','vacation','sick','holiday','training','internal')),
        CONSTRAINT CK_Alloc_ProjectId  CHECK (
            (allocation_type = 'project' AND project_id IS NOT NULL) OR
            (allocation_type <> 'project' AND project_id IS NULL)
        )
    );
    CREATE INDEX IX_Alloc_UserWeek    ON ResourceAllocations(user_id, week_start);
    CREATE INDEX IX_Alloc_ProjectWeek ON ResourceAllocations(project_id, week_start) WHERE project_id IS NOT NULL;
    CREATE INDEX IX_Alloc_Group       ON ResourceAllocations(assignment_group_id) WHERE assignment_group_id IS NOT NULL;
    PRINT 'Created ResourceAllocations';
END
ELSE
BEGIN
    PRINT 'ResourceAllocations already exists — skipped';
END
GO

-- FK Projects (only if Projects table exists; Migration 024 from Projektplaner session)
IF OBJECT_ID('dbo.Projects', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Alloc_Project')
BEGIN
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT FK_Alloc_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE;
    PRINT 'Added FK_Alloc_Project';
END
GO

-- Seed tile permissions: admin + manager get visible+enabled, others default to 0/0
MERGE WorkspaceTilePermissions AS t
USING (
    SELECT u.id AS user_id,
           CASE WHEN u.role IN ('admin','manager') THEN 1 ELSE 0 END AS enabled
    FROM WorkspaceUsers u
) AS s
ON (t.user_id = s.user_id AND t.tile_key = 'resource-planner')
WHEN NOT MATCHED THEN
    INSERT (user_id, tile_key, is_enabled, is_visible)
    VALUES (s.user_id, 'resource-planner', s.enabled, s.enabled);
GO
```

- [ ] **Step 2: Commit**

```bash
git add shared/lib/db/migrations/025_resource_allocations.sql
git commit -m "feat(resource-planner): add migration 025 for ResourceAllocations + tile seed"
```

---

### Task 2: TypeScript types

**Files:**
- Create: `features/resource-planner/types/index.ts`

- [ ] **Step 1: Define shared types**

```ts
export type AllocationType =
  | 'project'
  | 'vacation'
  | 'sick'
  | 'holiday'
  | 'training'
  | 'internal';

export interface ResourceAllocation {
  id: string;
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  week_start: string; // YYYY-MM-DD (Monday)
  days: number;       // 0.5 .. 5.0, steps of 0.5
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
  status: 'planned' | 'active';
  is_team_member: boolean;
}

export interface ProjectTeamMember {
  project_id: string;
  user_id: number;
  project_role: 'pm' | 'po' | 'consultant' | 'dev' | 'tester';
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
  total_days: number;
}

export interface AssignmentCreatePayload {
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  from_week: string; // YYYY-MM-DD Monday
  to_week: string;   // YYYY-MM-DD Monday
  days_per_week: number;
  note?: string;
}
```

- [ ] **Step 2: Commit**

```bash
git add features/resource-planner/types/index.ts
git commit -m "feat(resource-planner): add TypeScript types"
```

---

### Task 3: Stub layer for Projects/ProjectTeamMembers/ProjectMilestones

**Files:**
- Create: `features/resource-planner/lib/projects-source.ts`
- Create: `features/resource-planner/lib/stubs/projects-stub.ts`

**Rationale:** Migration 024 may not be live yet. `projects-source.ts` dispatches to either DB or stub based on `RESOURCE_PLANNER_USE_STUB`.

- [ ] **Step 1: Write stub data**

```ts
// features/resource-planner/lib/stubs/projects-stub.ts
import type { ProjectPickerEntry, ProjectTeamMember, ProjectMilestone } from '../../types';

export const STUB_PROJECTS: ProjectPickerEntry[] = [
  { id: '00000000-0000-0000-0000-000000000001', name: 'Sparkasse BC Upgrade',   customer_name: 'Sparkasse',   color: '#38bdf8', status: 'active',  is_team_member: false },
  { id: '00000000-0000-0000-0000-000000000002', name: 'Drenker ERP Rollout',    customer_name: 'Drenker',     color: '#f59e0b', status: 'active',  is_team_member: false },
  { id: '00000000-0000-0000-0000-000000000003', name: 'MicroTec Mobilization',  customer_name: 'MicroTec',    color: '#a855f7', status: 'planned', is_team_member: false },
  { id: '00000000-0000-0000-0000-000000000004', name: 'Internal — Solution Nexus', customer_name: null,       color: '#22c55e', status: 'active',  is_team_member: true  },
];

export const STUB_TEAM_MEMBERS: ProjectTeamMember[] = [];

export const STUB_MILESTONES: ProjectMilestone[] = [];
```

- [ ] **Step 2: Write dispatch source**

```ts
// features/resource-planner/lib/projects-source.ts
import { getSqlClient } from '@/shared/lib/db/sql-client';
import type { ProjectPickerEntry, ProjectTeamMember, ProjectMilestone } from '../types';
import { STUB_PROJECTS, STUB_TEAM_MEMBERS, STUB_MILESTONES } from './stubs/projects-stub';

const USE_STUB = process.env.RESOURCE_PLANNER_USE_STUB === '1';

export async function listPlannableProjects(userId: number): Promise<ProjectPickerEntry[]> {
  if (USE_STUB) {
    return STUB_PROJECTS.map(p => ({ ...p, is_team_member: p.is_team_member || false }));
  }
  const pool = await getSqlClient();
  const res = await pool.request()
    .input('user_id', userId)
    .query(`
      SELECT p.id, p.name, c.name AS customer_name, p.color, p.status,
             CAST(CASE WHEN ptm.user_id IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS is_team_member
      FROM Projects p
      LEFT JOIN Customers c ON c.id = p.customer_id
      LEFT JOIN ProjectTeamMembers ptm ON ptm.project_id = p.id AND ptm.user_id = @user_id
      WHERE p.status IN ('planned','active')
      ORDER BY p.name
    `);
  return res.recordset.map(r => ({
    id: r.id, name: r.name, customer_name: r.customer_name, color: r.color, status: r.status,
    is_team_member: !!r.is_team_member,
  }));
}

export async function isTeamMember(projectId: string, userId: number): Promise<boolean> {
  if (USE_STUB) {
    return STUB_TEAM_MEMBERS.some(m => m.project_id === projectId && m.user_id === userId);
  }
  const pool = await getSqlClient();
  const res = await pool.request()
    .input('pid', projectId).input('uid', userId)
    .query(`SELECT 1 AS hit FROM ProjectTeamMembers WHERE project_id = @pid AND user_id = @uid`);
  return res.recordset.length > 0;
}

export async function upsertTeamMember(projectId: string, userId: number, role = 'consultant'): Promise<void> {
  if (USE_STUB) {
    if (!STUB_TEAM_MEMBERS.some(m => m.project_id === projectId && m.user_id === userId)) {
      STUB_TEAM_MEMBERS.push({ project_id: projectId, user_id: userId, project_role: role as ProjectTeamMember['project_role'] });
    }
    return;
  }
  const pool = await getSqlClient();
  await pool.request()
    .input('pid', projectId).input('uid', userId).input('role', role)
    .query(`
      IF NOT EXISTS (SELECT 1 FROM ProjectTeamMembers WHERE project_id = @pid AND user_id = @uid)
        INSERT INTO ProjectTeamMembers (project_id, user_id, project_role) VALUES (@pid, @uid, @role);
    `);
}

export async function getPmProjectIds(userId: number): Promise<string[]> {
  if (USE_STUB) return STUB_PROJECTS.filter(() => false).map(p => p.id); // stub: no PM assignments
  const pool = await getSqlClient();
  const res = await pool.request()
    .input('uid', userId)
    .query(`SELECT project_id FROM ProjectTeamMembers WHERE user_id = @uid AND project_role = 'pm'`);
  return res.recordset.map(r => r.project_id);
}

export async function getUpcomingMilestones(userId: number, days: number): Promise<ProjectMilestone[]> {
  if (USE_STUB) return STUB_MILESTONES;
  const pool = await getSqlClient();
  const res = await pool.request()
    .input('uid', userId).input('days', days)
    .query(`
      SELECT m.id, m.project_id, p.name AS project_name, m.name, m.due_date, m.type
      FROM ProjectMilestones m
      JOIN Projects p ON p.id = m.project_id
      WHERE m.due_date BETWEEN CAST(GETUTCDATE() AS DATE) AND DATEADD(day, @days, CAST(GETUTCDATE() AS DATE))
        AND (
          EXISTS (SELECT 1 FROM ProjectTeamMembers ptm WHERE ptm.project_id = m.project_id AND ptm.user_id = @uid)
          OR EXISTS (SELECT 1 FROM ResourceAllocations ra WHERE ra.project_id = m.project_id AND ra.user_id = @uid)
        )
      ORDER BY m.due_date ASC
    `);
  return res.recordset;
}

export async function getProjectsForUser(userId: number): Promise<ProjectPickerEntry[]> {
  if (USE_STUB) {
    return STUB_PROJECTS.filter(p =>
      STUB_TEAM_MEMBERS.some(m => m.project_id === p.id && m.user_id === userId)
    );
  }
  const pool = await getSqlClient();
  const res = await pool.request()
    .input('uid', userId)
    .query(`
      SELECT DISTINCT p.id, p.name, c.name AS customer_name, p.color, p.status,
             CAST(1 AS BIT) AS is_team_member
      FROM Projects p
      LEFT JOIN Customers c ON c.id = p.customer_id
      WHERE p.id IN (
        SELECT project_id FROM ProjectTeamMembers WHERE user_id = @uid
        UNION
        SELECT DISTINCT project_id FROM ResourceAllocations WHERE user_id = @uid AND project_id IS NOT NULL
      )
      ORDER BY p.name
    `);
  return res.recordset;
}
```

- [ ] **Step 3: Commit**

```bash
git add features/resource-planner/lib/projects-source.ts features/resource-planner/lib/stubs/projects-stub.ts
git commit -m "feat(resource-planner): add projects-source dispatch (stub + DB)"
```

---

### Task 4: Tile registry entry

**Files:**
- Modify: existing tile registry (find via grep first, expected `shared/lib/tiles.ts` or similar)

- [ ] **Step 1: Find the tile registry**

Run: `grep -rE "tile_key.*=.*['\"](workspace|knowledge|devops)" shared/ app/ --include="*.ts" --include="*.tsx" -l | head -5`

Expected: locate the file that lists tile metadata.

- [ ] **Step 2: Add `resource-planner` entry**

Add entry with: `key: 'resource-planner'`, label `'Resource Planner'`, icon (Lucide `Calendar`), route `/resource-planner`, default role `manager`.

- [ ] **Step 3: Commit**

```bash
git commit -m "feat(resource-planner): register resource-planner tile"
```

---

## Milestone 2 — Resource Planner Core Library

### Task 5: Allocation repository (DB access layer)

**Files:**
- Create: `features/resource-planner/lib/allocations-repo.ts`

- [ ] **Step 1: Write repo functions**

```ts
import { getSqlClient } from '@/shared/lib/db/sql-client';
import type { ResourceAllocation, OverbookingEntry } from '../types';

export interface ListFilter {
  from: string;
  to: string;
  user_ids?: number[];
  project_ids?: string[];
}

export async function listAllocations(filter: ListFilter): Promise<ResourceAllocation[]> {
  const pool = await getSqlClient();
  const req = pool.request().input('from', filter.from).input('to', filter.to);
  let where = 'week_start BETWEEN @from AND @to';
  if (filter.user_ids?.length) {
    const params = filter.user_ids.map((id, i) => { req.input(`u${i}`, id); return `@u${i}`; }).join(',');
    where += ` AND user_id IN (${params})`;
  }
  if (filter.project_ids?.length) {
    const params = filter.project_ids.map((id, i) => { req.input(`p${i}`, id); return `@p${i}`; }).join(',');
    where += ` AND project_id IN (${params})`;
  }
  const res = await req.query(`
    SELECT id, user_id, project_id, allocation_type, CONVERT(varchar(10), week_start, 120) AS week_start,
           days, assignment_group_id, note, created_by,
           CONVERT(varchar(33), created_at, 126) AS created_at,
           CONVERT(varchar(33), updated_at, 126) AS updated_at
    FROM ResourceAllocations
    WHERE ${where}
    ORDER BY user_id, week_start
  `);
  return res.recordset;
}

export async function computeOverbookings(from: string, to: string): Promise<OverbookingEntry[]> {
  const pool = await getSqlClient();
  const res = await pool.request()
    .input('from', from).input('to', to)
    .query(`
      SELECT user_id, CONVERT(varchar(10), week_start, 120) AS week_start, SUM(days) AS total_days
      FROM ResourceAllocations
      WHERE week_start BETWEEN @from AND @to
      GROUP BY user_id, week_start
      HAVING SUM(days) > 5.0
    `);
  return res.recordset.map(r => ({ user_id: r.user_id, week_start: r.week_start, total_days: Number(r.total_days) }));
}

export interface AssignmentCreate {
  user_id: number;
  project_id: string | null;
  allocation_type: string;
  weeks: string[]; // YYYY-MM-DD Monday
  days_per_week: number;
  note?: string;
  created_by: number;
}

export async function createAssignment(input: AssignmentCreate): Promise<{ group_id: string; allocation_ids: string[] }> {
  const pool = await getSqlClient();
  const tx = pool.transaction();
  await tx.begin();
  try {
    const groupRes = await tx.request().query(`SELECT LOWER(CONVERT(varchar(36), NEWID())) AS gid`);
    const groupId: string = groupRes.recordset[0].gid;
    const ids: string[] = [];
    for (const wk of input.weeks) {
      const r = await tx.request()
        .input('uid', input.user_id)
        .input('pid', input.project_id)
        .input('atype', input.allocation_type)
        .input('wk', wk)
        .input('days', input.days_per_week)
        .input('gid', groupId)
        .input('note', input.note ?? null)
        .input('cb', input.created_by)
        .query(`
          DECLARE @id UNIQUEIDENTIFIER = NEWID();
          INSERT INTO ResourceAllocations (id, user_id, project_id, allocation_type, week_start, days, assignment_group_id, note, created_by)
          VALUES (@id, @uid, @pid, @atype, @wk, @days, @gid, @note, @cb);
          SELECT CONVERT(varchar(36), @id) AS id;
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

export async function updateAllocation(id: string, patch: { days?: number; note?: string | null }): Promise<void> {
  const pool = await getSqlClient();
  const fields: string[] = [];
  const req = pool.request().input('id', id);
  if (patch.days !== undefined) { fields.push('days = @days'); req.input('days', patch.days); }
  if (patch.note !== undefined) { fields.push('note = @note'); req.input('note', patch.note); }
  if (!fields.length) return;
  fields.push('updated_at = GETUTCDATE()');
  await req.query(`UPDATE ResourceAllocations SET ${fields.join(', ')} WHERE id = @id`);
}

export async function deleteAllocation(id: string): Promise<void> {
  const pool = await getSqlClient();
  await pool.request().input('id', id).query(`DELETE FROM ResourceAllocations WHERE id = @id`);
}

export async function deleteAssignmentGroup(groupId: string): Promise<void> {
  const pool = await getSqlClient();
  await pool.request().input('gid', groupId).query(`DELETE FROM ResourceAllocations WHERE assignment_group_id = @gid`);
}

export async function getAllocation(id: string): Promise<ResourceAllocation | null> {
  const pool = await getSqlClient();
  const res = await pool.request().input('id', id).query(`
    SELECT id, user_id, project_id, allocation_type, CONVERT(varchar(10), week_start, 120) AS week_start,
           days, assignment_group_id, note, created_by,
           CONVERT(varchar(33), created_at, 126) AS created_at,
           CONVERT(varchar(33), updated_at, 126) AS updated_at
    FROM ResourceAllocations WHERE id = @id
  `);
  return res.recordset[0] ?? null;
}
```

- [ ] **Step 2: Commit**

```bash
git add features/resource-planner/lib/allocations-repo.ts
git commit -m "feat(resource-planner): add allocations repository"
```

---

### Task 6: Week helpers + RBAC helper

**Files:**
- Create: `features/resource-planner/lib/weeks.ts`
- Create: `features/resource-planner/lib/rbac.ts`

- [ ] **Step 1: Week helpers**

```ts
// features/resource-planner/lib/weeks.ts
export function toMondayIso(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay();
  const offset = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function weekRangeIso(fromMonday: string, toMonday: string): string[] {
  const out: string[] = [];
  const start = new Date(`${fromMonday}T00:00:00Z`);
  const end = new Date(`${toMonday}T00:00:00Z`);
  while (start <= end) {
    out.push(start.toISOString().slice(0, 10));
    start.setUTCDate(start.getUTCDate() + 7);
  }
  return out;
}

export function currentMondayIso(): string { return toMondayIso(new Date()); }

export function isoWeekOf(mondayIso: string): { year: number; week: number } {
  const d = new Date(`${mondayIso}T00:00:00Z`);
  const target = new Date(d);
  target.setUTCDate(d.getUTCDate() + 3); // Thursday of ISO week
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const diff = (target.getTime() - firstThursday.getTime()) / 86400000;
  return { year: target.getUTCFullYear(), week: 1 + Math.round(diff / 7) };
}
```

- [ ] **Step 2: RBAC helper**

```ts
// features/resource-planner/lib/rbac.ts
import { getPmProjectIds } from './projects-source';

export type GlobalRole = 'admin' | 'manager' | 'user';

export interface ActorContext {
  userId: number;
  role: GlobalRole;
  pmProjectIds: string[];
}

export async function loadActor(userId: number, role: GlobalRole): Promise<ActorContext> {
  const pmProjectIds = role === 'user' ? await getPmProjectIds(userId) : [];
  return { userId, role, pmProjectIds };
}

export function canPlanProject(actor: ActorContext, projectId: string | null, allocationType: string): boolean {
  if (actor.role === 'admin' || actor.role === 'manager') return true;
  if (allocationType !== 'project') return false; // user-level absence planning is self-service only (see canEditSelfAbsence)
  return !!projectId && actor.pmProjectIds.includes(projectId);
}

export function canPlanOtherUser(actor: ActorContext): boolean {
  return actor.role === 'admin' || actor.role === 'manager' || actor.pmProjectIds.length > 0;
}

export function canEditSelfAbsence(actor: ActorContext, allocationType: string, targetUserId: number): boolean {
  return targetUserId === actor.userId && allocationType !== 'project';
}

export function canEditPastWeek(actor: ActorContext, weekStart: string, currentMonday: string): boolean {
  if (weekStart >= currentMonday) return true;
  return actor.role === 'admin';
}
```

- [ ] **Step 3: Commit**

```bash
git add features/resource-planner/lib/weeks.ts features/resource-planner/lib/rbac.ts
git commit -m "feat(resource-planner): add week helpers + RBAC helpers"
```

---

## Milestone 3 — API Endpoints

### Task 7: GET /api/resource-planner/allocations

**Files:**
- Create: `app/api/resource-planner/allocations/route.ts`

- [ ] **Step 1: Implement GET**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { listAllocations, computeOverbookings } from '@/features/resource-planner/lib/allocations-repo';
import { loadActor } from '@/features/resource-planner/lib/rbac';

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = new URL(req.url);
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (!from || !to) return NextResponse.json({ error: 'from/to required' }, { status: 400 });
  const userIds = url.searchParams.get('user_ids')?.split(',').filter(Boolean).map(Number);
  const projectIds = url.searchParams.get('project_ids')?.split(',').filter(Boolean);

  const actor = await loadActor(me.id, me.role);
  let filter = { from, to, user_ids: userIds, project_ids: projectIds };
  if (actor.role === 'user' && actor.pmProjectIds.length === 0) {
    filter = { ...filter, user_ids: [me.id] };
  } else if (actor.role === 'user') {
    // PM: own projects + self
    filter = { ...filter, project_ids: projectIds ?? actor.pmProjectIds };
  }
  const allocations = await listAllocations(filter);
  const overbookings = await computeOverbookings(from, to);
  return NextResponse.json({ allocations, overbookings });
}
```

- [ ] **Step 2: Verify helper `getUserByEmail` exists or create**

Run: `grep -n "getUserByEmail" shared/lib/db/ -r`
If missing, create `shared/lib/db/users.ts` with `getUserByEmail(email): Promise<{ id: number; role: GlobalRole } | null>`.

- [ ] **Step 3: Browser-Verifikation**

Run dev server (`npm run dev`), login, then:
```bash
curl "http://localhost:3000/api/resource-planner/allocations?from=2026-04-20&to=2026-06-29" -H "Cookie: <session>"
```
Expected: `{ allocations: [], overbookings: [] }`

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(resource-planner): add GET /allocations endpoint"
```

---

### Task 8: GET /api/resource-planner/projects-picker

**Files:**
- Create: `app/api/resource-planner/projects-picker/route.ts`

- [ ] **Step 1: Implement GET**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { listPlannableProjects } from '@/features/resource-planner/lib/projects-source';

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const projects = await listPlannableProjects(me.id);
  return NextResponse.json({ projects });
}
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(resource-planner): add GET /projects-picker endpoint"
```

---

### Task 9: POST /api/resource-planner/assignments

**Files:**
- Create: `app/api/resource-planner/assignments/route.ts`

- [ ] **Step 1: Implement POST with validation + RBAC + Cut-off**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { loadActor, canPlanProject, canPlanOtherUser, canEditSelfAbsence, canEditPastWeek } from '@/features/resource-planner/lib/rbac';
import { createAssignment } from '@/features/resource-planner/lib/allocations-repo';
import { toMondayIso, weekRangeIso, currentMondayIso } from '@/features/resource-planner/lib/weeks';

const ALLOC_TYPES = ['project','vacation','sick','holiday','training','internal'] as const;

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'invalid json' }, { status: 400 });

  const { user_id, project_id, allocation_type, from_week, to_week, days_per_week, note } = body;
  if (typeof user_id !== 'number') return NextResponse.json({ error: 'user_id required' }, { status: 400 });
  if (!ALLOC_TYPES.includes(allocation_type)) return NextResponse.json({ error: 'invalid allocation_type' }, { status: 400 });
  if (typeof days_per_week !== 'number' || days_per_week < 0.5 || days_per_week > 5.0) return NextResponse.json({ error: 'days_per_week out of range' }, { status: 400 });
  if (days_per_week * 2 !== Math.floor(days_per_week * 2)) return NextResponse.json({ error: 'days_per_week must be 0.5 steps' }, { status: 400 });

  const fromMon = toMondayIso(new Date(from_week));
  const toMon = toMondayIso(new Date(to_week));
  if (fromMon > toMon) return NextResponse.json({ error: 'from_week > to_week' }, { status: 400 });

  if (allocation_type === 'project' && !project_id) return NextResponse.json({ error: 'project_id required' }, { status: 422 });
  if (allocation_type !== 'project' && project_id) return NextResponse.json({ error: 'project_id must be null' }, { status: 422 });

  const actor = await loadActor(me.id, me.role);

  if (user_id !== me.id && !canPlanOtherUser(actor)) {
    return NextResponse.json({ error: 'forbidden: cannot plan other users' }, { status: 403 });
  }
  if (allocation_type === 'project') {
    if (!canPlanProject(actor, project_id, allocation_type)) return NextResponse.json({ error: 'forbidden: not authorized for project' }, { status: 403 });
  } else if (user_id !== me.id) {
    if (actor.role === 'user') return NextResponse.json({ error: 'forbidden: only self-service absence' }, { status: 403 });
  } else if (!canEditSelfAbsence(actor, allocation_type, user_id)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const cm = currentMondayIso();
  if (!canEditPastWeek(actor, fromMon, cm)) return NextResponse.json({ error: 'cut-off: past weeks are read-only' }, { status: 409 });

  const weeks = weekRangeIso(fromMon, toMon);
  const result = await createAssignment({
    user_id, project_id: project_id ?? null, allocation_type,
    weeks, days_per_week, note, created_by: me.id,
  });
  return NextResponse.json({ assignment_group_id: result.group_id, allocation_ids: result.allocation_ids });
}
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(resource-planner): add POST /assignments endpoint"
```

---

### Task 10: PATCH+DELETE /api/resource-planner/allocations/:id

**Files:**
- Create: `app/api/resource-planner/allocations/[id]/route.ts`

- [ ] **Step 1: Implement**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { getAllocation, updateAllocation, deleteAllocation } from '@/features/resource-planner/lib/allocations-repo';
import { loadActor, canPlanProject, canPlanOtherUser, canEditSelfAbsence, canEditPastWeek } from '@/features/resource-planner/lib/rbac';
import { currentMondayIso } from '@/features/resource-planner/lib/weeks';

async function authorize(req: Request, id: string) {
  const session = await auth();
  if (!session?.user?.email) return { error: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) };
  const me = await getUserByEmail(session.user.email);
  if (!me) return { error: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) };
  const alloc = await getAllocation(id);
  if (!alloc) return { error: NextResponse.json({ error: 'not found' }, { status: 404 }) };
  const actor = await loadActor(me.id, me.role);
  const isProject = alloc.allocation_type === 'project';
  const authorizedForProject = isProject
    ? canPlanProject(actor, alloc.project_id, alloc.allocation_type)
    : (alloc.user_id === me.id || canPlanOtherUser(actor));
  if (!authorizedForProject) return { error: NextResponse.json({ error: 'forbidden' }, { status: 403 }) };
  if (!isProject && alloc.user_id !== me.id && actor.role === 'user') return { error: NextResponse.json({ error: 'forbidden' }, { status: 403 }) };
  if (!canEditPastWeek(actor, alloc.week_start, currentMondayIso())) return { error: NextResponse.json({ error: 'cut-off' }, { status: 409 }) };
  return { me, actor, alloc };
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const authz = await authorize(req, id);
  if ('error' in authz) return authz.error;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  const patch: { days?: number; note?: string | null } = {};
  if ('days' in body) {
    const d = body.days;
    if (typeof d !== 'number' || d < 0.5 || d > 5.0 || d * 2 !== Math.floor(d * 2)) {
      return NextResponse.json({ error: 'days invalid' }, { status: 400 });
    }
    patch.days = d;
  }
  if ('note' in body) patch.note = body.note ?? null;
  await updateAllocation(id, patch);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const authz = await authorize(req, id);
  if ('error' in authz) return authz.error;
  await deleteAllocation(id);
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(resource-planner): add PATCH+DELETE /allocations/[id]"
```

---

### Task 11: DELETE /api/resource-planner/assignments/[group_id]

**Files:**
- Create: `app/api/resource-planner/assignments/[group_id]/route.ts`

- [ ] **Step 1: Implement** — similar RBAC, read ANY row of the group to detect project_id, then delete by group_id.

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { getSqlClient } from '@/shared/lib/db/sql-client';
import { deleteAssignmentGroup } from '@/features/resource-planner/lib/allocations-repo';
import { loadActor, canPlanProject, canPlanOtherUser, canEditPastWeek } from '@/features/resource-planner/lib/rbac';
import { currentMondayIso } from '@/features/resource-planner/lib/weeks';

export async function DELETE(req: Request, ctx: { params: Promise<{ group_id: string }> }) {
  const { group_id } = await ctx.params;
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const pool = await getSqlClient();
  const res = await pool.request().input('gid', group_id).query(`
    SELECT TOP 1 user_id, project_id, allocation_type,
           (SELECT MIN(week_start) FROM ResourceAllocations WHERE assignment_group_id = @gid) AS first_week
    FROM ResourceAllocations WHERE assignment_group_id = @gid
  `);
  if (!res.recordset.length) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const { user_id, project_id, allocation_type, first_week } = res.recordset[0];
  const actor = await loadActor(me.id, me.role);
  const isProject = allocation_type === 'project';
  const allowed = isProject
    ? canPlanProject(actor, project_id, allocation_type)
    : (user_id === me.id || canPlanOtherUser(actor));
  if (!allowed) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const firstWeekStr = typeof first_week === 'string' ? first_week : new Date(first_week).toISOString().slice(0, 10);
  if (!canEditPastWeek(actor, firstWeekStr, currentMondayIso())) return NextResponse.json({ error: 'cut-off' }, { status: 409 });
  await deleteAssignmentGroup(group_id);
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(resource-planner): add DELETE /assignments/[group_id]"
```

---

### Task 12: POST /api/resource-planner/team-members + GET /api/resource-planner/milestones-upcoming

**Files:**
- Create: `app/api/resource-planner/team-members/route.ts`
- Create: `app/api/resource-planner/milestones-upcoming/route.ts`

- [ ] **Step 1: team-members POST**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { upsertTeamMember } from '@/features/resource-planner/lib/projects-source';
import { loadActor, canPlanProject } from '@/features/resource-planner/lib/rbac';

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body?.project_id || typeof body?.user_id !== 'number') return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const role = body.project_role || 'consultant';
  const actor = await loadActor(me.id, me.role);
  if (!canPlanProject(actor, body.project_id, 'project')) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  await upsertTeamMember(body.project_id, body.user_id, role);
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: milestones-upcoming GET**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { getUpcomingMilestones } from '@/features/resource-planner/lib/projects-source';

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = new URL(req.url);
  const targetUserId = Number(url.searchParams.get('user_id') || me.id);
  const days = Math.min(60, Math.max(1, Number(url.searchParams.get('days') || 14)));
  if (targetUserId !== me.id && me.role !== 'admin' && me.role !== 'manager') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const ms = await getUpcomingMilestones(targetUserId, days);
  return NextResponse.json({ milestones: ms });
}
```

- [ ] **Step 3: Commit**

```bash
git commit -m "feat(resource-planner): add team-members + milestones-upcoming endpoints"
```

---

## Milestone 4 — Workspace-side API endpoints

### Task 13: Workspace endpoints `my-week`, `my-utilization`, `my-projects-from-planner`, `time-tracking-suggestions`

**Files:**
- Create: `app/api/workspace/my-week/route.ts`
- Create: `app/api/workspace/my-utilization/route.ts`
- Create: `app/api/workspace/my-projects-from-planner/route.ts`
- Create: `app/api/workspace/time-tracking-suggestions/route.ts`

- [ ] **Step 1: my-week — own allocations + upcoming milestones**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { listAllocations } from '@/features/resource-planner/lib/allocations-repo';
import { getUpcomingMilestones } from '@/features/resource-planner/lib/projects-source';
import { toMondayIso, weekRangeIso, currentMondayIso } from '@/features/resource-planner/lib/weeks';

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = new URL(req.url);
  const weeks = Math.min(52, Math.max(1, Number(url.searchParams.get('weeks') || 4)));
  const from = url.searchParams.get('from') ? toMondayIso(new Date(url.searchParams.get('from')!)) : currentMondayIso();
  const range = weekRangeIso(from, new Date(new Date(from).getTime() + (weeks - 1) * 7 * 864e5).toISOString().slice(0, 10));
  const to = range[range.length - 1];
  const allocations = await listAllocations({ from, to, user_ids: [me.id] });
  const milestones = await getUpcomingMilestones(me.id, weeks * 7);
  return NextResponse.json({ from, to, allocations, milestones });
}
```

- [ ] **Step 2: my-utilization — aggregated 4-week summary**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { listAllocations } from '@/features/resource-planner/lib/allocations-repo';
import { currentMondayIso, weekRangeIso } from '@/features/resource-planner/lib/weeks';
import { listPlannableProjects } from '@/features/resource-planner/lib/projects-source';

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const from = currentMondayIso();
  const toDate = new Date(from); toDate.setUTCDate(toDate.getUTCDate() + 21);
  const to = toDate.toISOString().slice(0, 10);
  const weeks = weekRangeIso(from, to);
  const allocs = await listAllocations({ from, to, user_ids: [me.id] });
  const projects = await listPlannableProjects(me.id);
  const projectMap = new Map(projects.map(p => [p.id, p]));
  const perWeek = weeks.map(wk => {
    const rows = allocs.filter(a => a.week_start === wk);
    const total = rows.reduce((s, r) => s + Number(r.days), 0);
    const breakdown = rows.map(r => ({
      allocation_type: r.allocation_type,
      project_id: r.project_id,
      project_name: r.project_id ? (projectMap.get(r.project_id)?.name ?? 'Unbekannt') : null,
      color: r.project_id ? (projectMap.get(r.project_id)?.color ?? null) : null,
      days: Number(r.days),
    }));
    return { week_start: wk, total_days: total, breakdown };
  });
  return NextResponse.json({ from, to, weeks: perWeek });
}
```

- [ ] **Step 3: my-projects-from-planner**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { getProjectsForUser } from '@/features/resource-planner/lib/projects-source';

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const projects = await getProjectsForUser(me.id);
  return NextResponse.json({ projects });
}
```

- [ ] **Step 4: time-tracking-suggestions**

```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getUserByEmail } from '@/shared/lib/db/users';
import { listAllocations } from '@/features/resource-planner/lib/allocations-repo';
import { listPlannableProjects } from '@/features/resource-planner/lib/projects-source';
import { currentMondayIso } from '@/features/resource-planner/lib/weeks';

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const wk = currentMondayIso();
  const allocs = await listAllocations({ from: wk, to: wk, user_ids: [me.id] });
  const plannedIds = new Set(allocs.filter(a => a.project_id).map(a => a.project_id!));
  const projects = await listPlannableProjects(me.id);
  return NextResponse.json({ suggested: projects.filter(p => plannedIds.has(p.id)) });
}
```

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(workspace): add my-week, my-utilization, my-projects-from-planner, time-tracking-suggestions"
```

---

## Milestone 5 — Resource Planner UI

### Task 14: Page shell + Route + TileGuard

**Files:**
- Create: `app/[locale]/resource-planner/page.tsx`

- [ ] **Step 1: Page**

```tsx
"use client";
import { TileGuard } from '@/shared/components/tile-guard';
import { usePageTitle } from '@/shared/components/page-title';
import { ResourcePlannerShell } from '@/features/resource-planner/components/resource-planner-shell';

export default function ResourcePlannerPage() {
  usePageTitle("📅 Resource Planner");
  return (
    <TileGuard tileKey="resource-planner">
      <div className="h-[calc(100vh-3.5rem-2.5rem)] text-white flex flex-col">
        <ResourcePlannerShell />
      </div>
    </TileGuard>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(resource-planner): add page shell + route"
```

---

### Task 15: Shell component with state management

**Files:**
- Create: `features/resource-planner/components/resource-planner-shell.tsx`
- Create: `features/resource-planner/lib/use-planner-state.ts`

- [ ] **Step 1: useMemo/useReducer-based state hook**

```ts
// features/resource-planner/lib/use-planner-state.ts
import { useCallback, useEffect, useState } from 'react';
import type { ResourceAllocation, OverbookingEntry, ProjectPickerEntry } from '../types';
import { toMondayIso, weekRangeIso } from './weeks';

export type Zoom = 4 | 12;

export interface PlannerState {
  zoom: Zoom;
  anchorMonday: string;
  allocations: ResourceAllocation[];
  overbookings: OverbookingEntry[];
  projects: ProjectPickerEntry[];
  users: { id: number; display_name: string; email: string }[];
  loading: boolean;
  error: string | null;
}

export function usePlannerState() {
  const [zoom, setZoom] = useState<Zoom>(12);
  const [anchorMonday, setAnchor] = useState(() => toMondayIso(new Date()));
  const [allocations, setAllocations] = useState<ResourceAllocation[]>([]);
  const [overbookings, setOverbookings] = useState<OverbookingEntry[]>([]);
  const [projects, setProjects] = useState<ProjectPickerEntry[]>([]);
  const [users, setUsers] = useState<{ id: number; display_name: string; email: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const weeks = weekRangeIso(
    anchorMonday,
    new Date(new Date(anchorMonday).getTime() + (zoom - 1) * 7 * 864e5).toISOString().slice(0, 10),
  );
  const from = weeks[0];
  const to = weeks[weeks.length - 1];

  const reload = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [allocsRes, projRes, usersRes] = await Promise.all([
        fetch(`/api/resource-planner/allocations?from=${from}&to=${to}`),
        fetch('/api/resource-planner/projects-picker'),
        fetch('/api/workspace/users-list'),
      ]);
      if (!allocsRes.ok) throw new Error('Failed to load allocations');
      const { allocations, overbookings } = await allocsRes.json();
      const { projects } = await projRes.json();
      const usersList = usersRes.ok ? (await usersRes.json()).users ?? [] : [];
      setAllocations(allocations);
      setOverbookings(overbookings);
      setProjects(projects);
      setUsers(usersList);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => { void reload(); }, [reload]);

  return {
    state: { zoom, anchorMonday, allocations, overbookings, projects, users, loading, error, weeks, from, to } as const,
    setZoom, setAnchor, reload,
  };
}
```

- [ ] **Step 2: Shell component**

```tsx
"use client";
import { usePlannerState } from '../lib/use-planner-state';
import { PlannerHeader } from './planner-header';
import { GanttGrid } from './gantt-grid';

export function ResourcePlannerShell() {
  const { state, setZoom, setAnchor, reload } = usePlannerState();
  return (
    <>
      <PlannerHeader zoom={state.zoom} setZoom={setZoom} anchor={state.anchorMonday} setAnchor={setAnchor} overbookings={state.overbookings} onRefresh={reload} />
      <div className="flex-1 overflow-auto p-6">
        <GanttGrid state={state} onMutate={reload} />
      </div>
    </>
  );
}
```

- [ ] **Step 3: Create shared users-list endpoint**

Create `app/api/workspace/users-list/route.ts`:
```ts
import { auth } from '@/auth';
import { NextResponse } from 'next/server';
import { getSqlClient } from '@/shared/lib/db/sql-client';

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const pool = await getSqlClient();
  const res = await pool.request().query(`SELECT id, email, display_name FROM WorkspaceUsers WHERE is_active = 1 ORDER BY display_name`);
  return NextResponse.json({ users: res.recordset });
}
```

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(resource-planner): add shell component + state hook"
```

---

### Task 16: Header component

**Files:**
- Create: `features/resource-planner/components/planner-header.tsx`

- [ ] **Step 1: Implement header**

```tsx
"use client";
import { ChevronLeft, ChevronRight, RefreshCw, AlertTriangle, Plus, Calendar } from 'lucide-react';
import { useState } from 'react';
import { AssignmentDialog } from './assignment-dialog';
import { toMondayIso } from '../lib/weeks';
import type { OverbookingEntry, Zoom } from '../lib/use-planner-state';

export function PlannerHeader(props: {
  zoom: Zoom; setZoom: (z: Zoom) => void;
  anchor: string; setAnchor: (iso: string) => void;
  overbookings: OverbookingEntry[];
  onRefresh: () => void;
}) {
  const [dlgOpen, setDlgOpen] = useState(false);
  const shift = (weeks: number) => {
    const d = new Date(props.anchor); d.setUTCDate(d.getUTCDate() + weeks * 7);
    props.setAnchor(toMondayIso(d));
  };
  return (
    <>
      <div className="flex items-center gap-3 border-b border-white/5 px-6 py-3">
        <div className="flex rounded-lg overflow-hidden border border-white/10">
          <button className={`px-3 py-1.5 text-xs ${props.zoom === 4 ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:bg-white/5'}`} onClick={() => props.setZoom(4)}>4W</button>
          <button className={`px-3 py-1.5 text-xs ${props.zoom === 12 ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:bg-white/5'}`} onClick={() => props.setZoom(12)}>12W</button>
        </div>
        <div className="flex items-center gap-1">
          <button className="p-1.5 rounded hover:bg-white/5" onClick={() => shift(-props.zoom)}><ChevronLeft className="h-4 w-4" /></button>
          <button className="text-xs text-slate-400 hover:text-white px-2" onClick={() => props.setAnchor(toMondayIso(new Date()))}>Heute</button>
          <button className="p-1.5 rounded hover:bg-white/5" onClick={() => shift(props.zoom)}><ChevronRight className="h-4 w-4" /></button>
        </div>
        <div className="text-xs text-slate-500 flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />ab {props.anchor}</div>
        <div className="flex-1" />
        {props.overbookings.length > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/10 border border-red-500/30 rounded-lg text-red-300 text-xs">
            <AlertTriangle className="h-3.5 w-3.5" /> {props.overbookings.length} Überbuchung{props.overbookings.length > 1 ? 'en' : ''}
          </div>
        )}
        <button onClick={props.onRefresh} className="p-1.5 rounded hover:bg-white/5" title="Neu laden"><RefreshCw className="h-3.5 w-3.5 text-slate-400" /></button>
        <button onClick={() => setDlgOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-bold">
          <Plus className="h-3.5 w-3.5" /> Neue Zuweisung
        </button>
      </div>
      {dlgOpen && <AssignmentDialog onClose={() => setDlgOpen(false)} onSaved={props.onRefresh} />}
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(resource-planner): add header component"
```

---

### Task 17: GanttGrid + WeekCell + ProjectColor util

**Files:**
- Create: `features/resource-planner/components/gantt-grid.tsx`
- Create: `features/resource-planner/components/week-cell.tsx`
- Create: `features/resource-planner/lib/colors.ts`

- [ ] **Step 1: colors.ts**

```ts
export function hashColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) { h = ((h << 5) - h + name.charCodeAt(i)) | 0; }
  const hue = Math.abs(h) % 360;
  return `hsl(${hue}, 65%, 55%)`;
}

export const ABSENCE_COLORS: Record<string, string> = {
  vacation: '#f59e0b',
  sick: '#ef4444',
  holiday: '#64748b',
  training: '#06b6d4',
  internal: '#a855f7',
};
```

- [ ] **Step 2: week-cell.tsx**

```tsx
"use client";
import type { ResourceAllocation, ProjectPickerEntry } from '../types';
import { ABSENCE_COLORS, hashColor } from '../lib/colors';

export function WeekCell(props: {
  allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  overbooked: boolean;
  onClick: () => void;
}) {
  const total = props.allocations.reduce((s, a) => s + Number(a.days), 0);
  return (
    <button onClick={props.onClick} className={`relative h-14 w-full px-1 py-1 flex flex-col gap-0.5 hover:bg-white/5 transition-colors ${props.overbooked ? 'ring-1 ring-red-500/50' : ''}`}>
      {props.allocations.map(a => {
        const project = a.project_id ? props.projects.get(a.project_id) : null;
        const color = a.allocation_type === 'project'
          ? (project?.color || hashColor(project?.name || a.project_id || ''))
          : ABSENCE_COLORS[a.allocation_type] || '#64748b';
        const label = a.allocation_type === 'project' ? (project?.name?.slice(0, 12) ?? '—') : a.allocation_type;
        const heightPct = (Number(a.days) / 5) * 100;
        return (
          <div key={a.id} className="flex items-center gap-1 text-[9px] font-medium rounded-sm px-1"
               style={{ background: color + '33', color, height: `${Math.max(heightPct / 3, 14)}px`, lineHeight: '14px' }}>
            <span className="truncate">{label}</span>
            <span className="ml-auto tabular-nums">{Number(a.days)}d</span>
          </div>
        );
      })}
      {props.overbooked && <div className="absolute top-0.5 right-0.5 text-[8px] text-red-400">{total}d</div>}
    </button>
  );
}
```

- [ ] **Step 3: gantt-grid.tsx**

```tsx
"use client";
import { useMemo, useState } from 'react';
import type { PlannerState } from '../lib/use-planner-state';
import { WeekCell } from './week-cell';
import { AssignmentDialog } from './assignment-dialog';
import { AllocationDetailsPopover } from './allocation-details-popover';
import { isoWeekOf } from '../lib/weeks';

export function GanttGrid(props: { state: PlannerState; onMutate: () => void }) {
  const { allocations, overbookings, projects, users, weeks } = props.state;
  const [dlgUserId, setDlgUserId] = useState<number | null>(null);
  const [detailsFor, setDetailsFor] = useState<{ userId: number; week: string } | null>(null);

  const projectMap = useMemo(() => new Map(projects.map(p => [p.id, p])), [projects]);
  const overbookedSet = useMemo(() => new Set(overbookings.map(o => `${o.user_id}|${o.week_start}`)), [overbookings]);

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
    const withAlloc = new Set(allocations.map(a => a.user_id));
    return users.filter(u => withAlloc.has(u.id) || users.length <= 25);
  }, [allocations, users]);

  if (props.state.loading && !allocations.length) return <div className="text-slate-500 text-sm">Lade…</div>;

  return (
    <>
      <div className="premium-glass rounded-xl overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-950/60">
              <th className="sticky left-0 bg-slate-950/90 px-4 py-2 text-left font-bold text-slate-400 w-56 border-b border-white/5">Mitarbeiter</th>
              {weeks.map(w => {
                const iw = isoWeekOf(w);
                return <th key={w} className="px-2 py-2 text-center font-bold text-slate-500 border-b border-white/5 min-w-[96px]">KW {iw.week}<div className="text-[9px] text-slate-600 font-normal">{w.slice(5)}</div></th>;
              })}
            </tr>
          </thead>
          <tbody>
            {relevantUsers.map(u => (
              <tr key={u.id} className="border-b border-white/5">
                <td className="sticky left-0 bg-slate-900/90 px-4 py-1 font-medium text-white whitespace-nowrap">
                  <button onClick={() => setDlgUserId(u.id)} className="hover:text-amber-300 text-left w-full">👤 {u.display_name || u.email}</button>
                </td>
                {weeks.map(w => {
                  const key = `${u.id}|${w}`;
                  const allocs = userAllocMap.get(key) || [];
                  return (
                    <td key={w} className="border-l border-white/5 align-top">
                      <WeekCell
                        allocations={allocs}
                        projects={projectMap}
                        overbooked={overbookedSet.has(key)}
                        onClick={() => allocs.length ? setDetailsFor({ userId: u.id, week: w }) : setDlgUserId(u.id)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dlgUserId !== null && <AssignmentDialog initialUserId={dlgUserId} onClose={() => setDlgUserId(null)} onSaved={() => { setDlgUserId(null); props.onMutate(); }} />}
      {detailsFor && <AllocationDetailsPopover userId={detailsFor.userId} week={detailsFor.week} allocations={userAllocMap.get(`${detailsFor.userId}|${detailsFor.week}`) || []} projects={projectMap} onClose={() => setDetailsFor(null)} onMutate={() => { setDetailsFor(null); props.onMutate(); }} />}
    </>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(resource-planner): add GanttGrid + WeekCell"
```

---

### Task 18: AssignmentDialog + AllocationDetailsPopover

**Files:**
- Create: `features/resource-planner/components/assignment-dialog.tsx`
- Create: `features/resource-planner/components/allocation-details-popover.tsx`

- [ ] **Step 1: assignment-dialog.tsx**

```tsx
"use client";
import { useEffect, useMemo, useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import type { AllocationType, ProjectPickerEntry } from '../types';
import { toMondayIso } from '../lib/weeks';

const ABSENCE_TYPES: { value: AllocationType; label: string }[] = [
  { value: 'vacation', label: '🌴 Urlaub' },
  { value: 'sick', label: '🤒 Krank' },
  { value: 'holiday', label: '📅 Feiertag' },
  { value: 'training', label: '🎓 Training' },
  { value: 'internal', label: '🏢 Intern' },
];

export function AssignmentDialog(props: {
  initialUserId?: number;
  forceSelfAbsence?: { selfUserId: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [users, setUsers] = useState<{ id: number; display_name: string }[]>([]);
  const [projects, setProjects] = useState<ProjectPickerEntry[]>([]);
  const [mode, setMode] = useState<'project' | 'absence'>(props.forceSelfAbsence ? 'absence' : 'project');
  const [userId, setUserId] = useState<number | null>(props.forceSelfAbsence?.selfUserId ?? props.initialUserId ?? null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [absenceType, setAbsenceType] = useState<AllocationType>('vacation');
  const [fromWeek, setFromWeek] = useState(toMondayIso(new Date()));
  const [toWeek, setToWeek] = useState(toMondayIso(new Date()));
  const [days, setDays] = useState(3);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!props.forceSelfAbsence) {
      fetch('/api/workspace/users-list').then(r => r.ok ? r.json() : { users: [] }).then(d => setUsers(d.users || []));
    }
    fetch('/api/resource-planner/projects-picker').then(r => r.ok ? r.json() : { projects: [] }).then(d => setProjects(d.projects || []));
  }, [props.forceSelfAbsence]);

  const selectedProject = useMemo(() => projects.find(p => p.id === projectId), [projects, projectId]);
  const notTeamMember = mode === 'project' && selectedProject && !selectedProject.is_team_member;

  const save = async (alsoAddAsTeamMember = false) => {
    if (!userId) return setError('Mitarbeiter wählen');
    if (mode === 'project' && !projectId) return setError('Projekt wählen');
    if (fromWeek > toWeek) return setError('Von-Woche muss vor Bis-Woche liegen');
    setSaving(true); setError(null);
    try {
      if (alsoAddAsTeamMember && projectId && userId) {
        await fetch('/api/resource-planner/team-members', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project_id: projectId, user_id: userId, project_role: 'consultant' }),
        });
      }
      const res = await fetch('/api/resource-planner/assignments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          project_id: mode === 'project' ? projectId : null,
          allocation_type: mode === 'project' ? 'project' : absenceType,
          from_week: fromWeek,
          to_week: toWeek,
          days_per_week: days,
          note: note || undefined,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error || 'Speichern fehlgeschlagen');
      props.onSaved();
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={props.onClose}>
      <div className="bg-[#1a1d21] border border-white/10 rounded-xl p-6 w-full max-w-lg space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-white">{props.forceSelfAbsence ? 'Abwesenheit eintragen' : 'Neue Zuweisung'}</h2>
          <button onClick={props.onClose} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        {!props.forceSelfAbsence && (
          <>
            <div className="flex gap-2">
              <button onClick={() => setMode('project')} className={`flex-1 px-3 py-2 text-xs rounded ${mode === 'project' ? 'bg-amber-500 text-black font-bold' : 'bg-white/5 text-slate-300'}`}>Projekt</button>
              <button onClick={() => setMode('absence')} className={`flex-1 px-3 py-2 text-xs rounded ${mode === 'absence' ? 'bg-amber-500 text-black font-bold' : 'bg-white/5 text-slate-300'}`}>Abwesenheit</button>
            </div>
            <label className="block text-xs text-slate-400">Mitarbeiter
              <select value={userId ?? ''} onChange={e => setUserId(Number(e.target.value) || null)} className="w-full mt-1 bg-slate-900 border border-white/10 rounded px-2 py-1.5 text-white">
                <option value="">—</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.display_name}</option>)}
              </select>
            </label>
          </>
        )}
        {mode === 'project' ? (
          <>
            <label className="block text-xs text-slate-400">Projekt
              <select value={projectId ?? ''} onChange={e => setProjectId(e.target.value || null)} className="w-full mt-1 bg-slate-900 border border-white/10 rounded px-2 py-1.5 text-white">
                <option value="">—</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}{p.customer_name ? ` — ${p.customer_name}` : ''}</option>)}
              </select>
            </label>
            {notTeamMember && (
              <div className="flex items-start gap-2 px-3 py-2 bg-amber-500/10 border border-amber-500/30 rounded text-amber-300 text-xs">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="flex-1">
                  {users.find(u => u.id === userId)?.display_name || 'User'} ist kein Team-Mitglied dieses Projekts.
                  <button onClick={() => save(true)} disabled={saving} className="underline ml-1">Als Team-Member hinzufügen &amp; speichern</button>
                </div>
              </div>
            )}
          </>
        ) : (
          <label className="block text-xs text-slate-400">Typ
            <select value={absenceType} onChange={e => setAbsenceType(e.target.value as AllocationType)} className="w-full mt-1 bg-slate-900 border border-white/10 rounded px-2 py-1.5 text-white">
              {ABSENCE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-slate-400">Von (Montag)
            <input type="date" value={fromWeek} onChange={e => setFromWeek(toMondayIso(new Date(e.target.value)))} className="w-full mt-1 bg-slate-900 border border-white/10 rounded px-2 py-1.5 text-white" />
          </label>
          <label className="block text-xs text-slate-400">Bis (Montag)
            <input type="date" value={toWeek} onChange={e => setToWeek(toMondayIso(new Date(e.target.value)))} className="w-full mt-1 bg-slate-900 border border-white/10 rounded px-2 py-1.5 text-white" />
          </label>
        </div>
        <label className="block text-xs text-slate-400">Tage pro Woche
          <input type="number" min={0.5} max={5} step={0.5} value={days} onChange={e => setDays(Number(e.target.value))} className="w-full mt-1 bg-slate-900 border border-white/10 rounded px-2 py-1.5 text-white" />
        </label>
        <label className="block text-xs text-slate-400">Notiz (optional)
          <input type="text" value={note} onChange={e => setNote(e.target.value)} className="w-full mt-1 bg-slate-900 border border-white/10 rounded px-2 py-1.5 text-white" />
        </label>
        {error && <div className="text-xs text-red-400">{error}</div>}
        <div className="flex justify-end gap-2">
          <button onClick={props.onClose} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Abbrechen</button>
          <button onClick={() => save(false)} disabled={saving} className="px-4 py-1.5 text-xs bg-amber-500 hover:bg-amber-400 text-black rounded font-bold disabled:opacity-50">
            {saving ? 'Speichere…' : 'Speichern'}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: allocation-details-popover.tsx**

```tsx
"use client";
import { X, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ResourceAllocation, ProjectPickerEntry } from '../types';

export function AllocationDetailsPopover(props: {
  userId: number; week: string; allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  onClose: () => void;
  onMutate: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const updateDays = async (id: string, days: number) => {
    setBusy(true);
    await fetch(`/api/resource-planner/allocations/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days }) });
    setBusy(false); props.onMutate();
  };
  const remove = async (id: string) => {
    setBusy(true);
    await fetch(`/api/resource-planner/allocations/${id}`, { method: 'DELETE' });
    setBusy(false); props.onMutate();
  };
  const removeGroup = async (gid: string) => {
    setBusy(true);
    await fetch(`/api/resource-planner/assignments/${gid}`, { method: 'DELETE' });
    setBusy(false); props.onMutate();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={props.onClose}>
      <div className="bg-[#1a1d21] border border-white/10 rounded-xl p-5 w-full max-w-md space-y-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-white text-sm">Allokationen — KW {props.week}</h2>
          <button onClick={props.onClose} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-2">
          {props.allocations.map(a => {
            const project = a.project_id ? props.projects.get(a.project_id) : null;
            return (
              <div key={a.id} className="flex items-center gap-2 p-2 bg-slate-900/50 border border-white/5 rounded">
                <div className="flex-1 text-xs text-white">
                  {a.allocation_type === 'project' ? (project?.name || '—') : a.allocation_type}
                  {a.note && <div className="text-[10px] text-slate-500">{a.note}</div>}
                </div>
                <input type="number" min={0.5} max={5} step={0.5} defaultValue={Number(a.days)} onBlur={e => updateDays(a.id, Number(e.target.value))}
                       className="w-16 bg-slate-950 border border-white/10 rounded px-1 py-0.5 text-white text-xs" disabled={busy} />
                <span className="text-[10px] text-slate-500">d</span>
                <button onClick={() => remove(a.id)} disabled={busy} className="text-slate-500 hover:text-red-400" title="Diese Woche löschen"><Trash2 className="h-3.5 w-3.5" /></button>
                {a.assignment_group_id && (
                  <button onClick={() => removeGroup(a.assignment_group_id!)} disabled={busy} className="text-[10px] text-slate-500 hover:text-red-400 underline">Gruppe</button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git commit -m "feat(resource-planner): add AssignmentDialog + AllocationDetailsPopover"
```

---

### Task 19: Dev-server smoke test (Resource Planner)

- [ ] **Step 1: Start dev server**

```bash
SKIP_AUTH=true RESOURCE_PLANNER_USE_STUB=1 npm run dev
```

- [ ] **Step 2: Visit `http://localhost:3000/de/resource-planner` in browser**

Expected:
- TopBar with title "📅 Resource Planner"
- Header with 4W/12W toggle, navigation, "Neue Zuweisung" button
- Empty Gantt grid with weeks as columns

- [ ] **Step 3: Test assignment flow**
  - Click "Neue Zuweisung"
  - Choose user, project, set from=Monday this week, to=Monday in 3 weeks, days=3
  - Save → Gantt should show 4 cells with bars.
  - Click cell → details popover → change days to 2 → reload, should show 2.
  - Delete group → all bars gone.

- [ ] **Step 4: Test absence flow**
  - New assignment, mode "Abwesenheit", vacation, 1 week, 5 days → Gantt shows amber bar.

- [ ] **Step 5: If bugs, fix inline before proceeding. Commit when green.**

```bash
git commit -am "fix(resource-planner): address smoke-test findings" # if any
```

---

## Milestone 6 — Workspace Integrations

### Task 20: MyWeekPanel (Workspace Tab)

**Files:**
- Create: `features/workspace/components/my-week-panel.tsx`
- Modify: `app/[locale]/workspace/page.tsx`

- [ ] **Step 1: MyWeekPanel**

```tsx
"use client";
import { useEffect, useState } from 'react';
import { Calendar, Plus, Trash2 } from 'lucide-react';
import type { ResourceAllocation, ProjectMilestone, ProjectPickerEntry } from '@/features/resource-planner/types';
import { AssignmentDialog } from '@/features/resource-planner/components/assignment-dialog';
import { ABSENCE_COLORS, hashColor } from '@/features/resource-planner/lib/colors';
import { isoWeekOf } from '@/features/resource-planner/lib/weeks';

export function MyWeekPanel() {
  const [weeks, setWeeks] = useState<4 | 12>(4);
  const [data, setData] = useState<{ allocations: ResourceAllocation[]; milestones: ProjectMilestone[]; from: string; to: string } | null>(null);
  const [projects, setProjects] = useState<ProjectPickerEntry[]>([]);
  const [selfId, setSelfId] = useState<number | null>(null);
  const [dlg, setDlg] = useState(false);

  const reload = async () => {
    const res = await fetch(`/api/workspace/my-week?weeks=${weeks}`);
    if (res.ok) setData(await res.json());
    fetch('/api/resource-planner/projects-picker').then(r => r.json()).then(d => setProjects(d.projects || []));
    fetch('/api/workspace/users-list').then(r => r.json()).then(d => {
      const me = (d.users || []).find((u: { email: string }) => u.email);
      // Fallback: get session-bound user via allocation, else leave null
    });
  };

  useEffect(() => { void reload(); }, [weeks]);

  useEffect(() => {
    if (data?.allocations.length) setSelfId(data.allocations[0].user_id);
  }, [data]);

  if (!data) return <div className="text-slate-500 text-sm">Lade…</div>;

  const projectMap = new Map(projects.map(p => [p.id, p]));
  const weekList: string[] = [];
  const start = new Date(data.from);
  for (let i = 0; i < weeks; i++) {
    weekList.push(start.toISOString().slice(0, 10));
    start.setUTCDate(start.getUTCDate() + 7);
  }

  const del = async (id: string) => {
    await fetch(`/api/resource-planner/allocations/${id}`, { method: 'DELETE' });
    reload();
  };

  return (
    <div className="space-y-5 animate-fade-in-up">
      <div className="flex items-center gap-3">
        <div className="flex rounded-lg overflow-hidden border border-white/10">
          <button onClick={() => setWeeks(4)} className={`px-3 py-1.5 text-xs ${weeks === 4 ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400'}`}>4W</button>
          <button onClick={() => setWeeks(12)} className={`px-3 py-1.5 text-xs ${weeks === 12 ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400'}`}>12W</button>
        </div>
        <div className="flex-1" />
        <button onClick={() => setDlg(true)} disabled={!selfId} className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black rounded text-xs font-bold disabled:opacity-50">
          <Plus className="h-3.5 w-3.5" /> Abwesenheit eintragen
        </button>
      </div>
      <div className="grid grid-cols-[1fr_280px] gap-4">
        <div className="premium-glass rounded-xl overflow-hidden">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
            {weekList.map(w => {
              const iw = isoWeekOf(w);
              const rows = data.allocations.filter(a => a.week_start === w);
              return (
                <div key={w} className="border-l border-white/5 p-2 min-h-[140px]">
                  <div className="text-[10px] text-slate-500 font-bold mb-2">KW {iw.week}</div>
                  <div className="space-y-1">
                    {rows.map(a => {
                      const project = a.project_id ? projectMap.get(a.project_id) : null;
                      const color = a.allocation_type === 'project'
                        ? (project?.color || hashColor(project?.name || a.project_id || ''))
                        : (ABSENCE_COLORS[a.allocation_type] || '#64748b');
                      return (
                        <div key={a.id} className="flex items-center gap-1 rounded px-2 py-1 text-[10px]" style={{ background: color + '22', color }}>
                          <span className="truncate flex-1">{a.allocation_type === 'project' ? (project?.name || '—') : a.allocation_type}</span>
                          <span className="tabular-nums">{Number(a.days)}d</span>
                          {a.allocation_type !== 'project' && (
                            <button onClick={() => del(a.id)} title="Löschen" className="text-slate-500 hover:text-red-400"><Trash2 className="h-3 w-3" /></button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="premium-glass rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-300 mb-3 flex items-center gap-1.5"><Calendar className="h-3 w-3" /> Anstehende Milestones</h3>
          {data.milestones.length === 0 && <div className="text-[11px] text-slate-500">Keine Milestones</div>}
          <ul className="space-y-2">
            {data.milestones.slice(0, 5).map(m => (
              <li key={m.id} className="text-[11px] text-slate-300">
                <div className="text-white">{m.name}</div>
                <div className="text-slate-500">{m.project_name} · {m.due_date}</div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {dlg && selfId && <AssignmentDialog forceSelfAbsence={{ selfUserId: selfId }} onClose={() => setDlg(false)} onSaved={() => { setDlg(false); reload(); }} />}
    </div>
  );
}
```

- [ ] **Step 2: Add tab to workspace/page.tsx**

Add `"my-week"` to `TAB_IDS` with icon `"📅"` and key `"myWeek"`. Add `{activeTab === 'my-week' && <MyWeekPanel />}` rendering.

- [ ] **Step 3: Add translations keys `Workspace.tabs.myWeek` to de.json + en.json**

Add: `myWeek: "Meine Woche"` (de) and `myWeek: "My Week"` (en).

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(workspace): add MyWeekPanel tab"
```

---

### Task 21: Dashboard widget "Meine Auslastung"

**Files:**
- Modify: `features/workspace/components/dashboard-panel.tsx`

- [ ] **Step 1: Fetch utilization data + render widget at top**

Add inside component:
```tsx
const [util, setUtil] = useState<{ weeks: { week_start: string; total_days: number; breakdown: { project_name: string | null; color: string | null; days: number; allocation_type: string }[] }[] } | null>(null);
useEffect(() => { fetch('/api/workspace/my-utilization').then(r => r.ok ? r.json() : null).then(setUtil); }, []);
```

Render above the KPI grid:
```tsx
{util && util.weeks.length > 0 && (
  <div className="premium-glass rounded-xl p-4">
    <h3 className="text-xs font-bold text-slate-300 mb-3">📅 Meine Auslastung — nächste 4 Wochen</h3>
    <div className="grid grid-cols-4 gap-3">
      {util.weeks.map(w => {
        const total = Number(w.total_days);
        const overbooked = total > 5;
        return (
          <div key={w.week_start} className={`bg-slate-900/60 border ${overbooked ? 'border-red-500/40' : 'border-white/5'} rounded-lg p-3`}>
            <div className="flex items-baseline justify-between mb-2">
              <span className="text-[10px] text-slate-500">ab {w.week_start.slice(5)}</span>
              <span className={`text-xs font-bold tabular-nums ${overbooked ? 'text-red-400' : 'text-white'}`}>{total.toFixed(1)}d</span>
            </div>
            <div className="flex h-2 bg-slate-800 rounded-full overflow-hidden">
              {w.breakdown.map((b, i) => (
                <div key={i} title={`${b.project_name || b.allocation_type}: ${b.days}d`} style={{ width: `${(b.days / 5) * 100}%`, background: b.color || '#64748b' }} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  </div>
)}
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(workspace): add my-utilization widget to dashboard"
```

---

### Task 22: Projects panel — Projektplaner-Sektion

**Files:**
- Modify: `features/workspace/components/projects-panel.tsx`

- [ ] **Step 1: Fetch + render second section**

Add near existing legacy project list:
```tsx
const [plannerProjects, setPlannerProjects] = useState<{ id: string; name: string; customer_name: string | null; color: string | null }[]>([]);
useEffect(() => { fetch('/api/workspace/my-projects-from-planner').then(r => r.ok ? r.json() : { projects: [] }).then(d => setPlannerProjects(d.projects || [])); }, []);
```

Render:
```tsx
{plannerProjects.length > 0 && (
  <div className="premium-glass rounded-xl p-4 mt-6">
    <h2 className="text-xs font-bold text-slate-300 mb-3">📅 Meine Projekte aus Projektplaner</h2>
    <ul className="space-y-1">
      {plannerProjects.map(p => (
        <li key={p.id} className="flex items-center gap-2 px-3 py-2 bg-slate-900/40 border border-white/5 rounded">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || '#64748b' }} />
          <span className="text-xs text-white">{p.name}</span>
          {p.customer_name && <span className="text-[10px] text-slate-500">— {p.customer_name}</span>}
        </li>
      ))}
    </ul>
    {/* TODO: migrate Legacy INT-id Workspace projects onto UNIQUEIDENTIFIER Projects schema — separate package */}
  </div>
)}
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(workspace): add Projektplaner-projects section"
```

---

### Task 23: Time-Tracking-Panel — Suggestions

**Files:**
- Modify: `features/workspace/components/time-tracking-panel.tsx`

- [ ] **Step 1: Load suggestions + annotate project dropdown**

Add to component:
```tsx
const [suggested, setSuggested] = useState<{ id: string; name: string }[]>([]);
useEffect(() => { fetch('/api/workspace/time-tracking-suggestions').then(r => r.ok ? r.json() : { suggested: [] }).then(d => setSuggested(d.suggested || [])); }, []);
```

In project dropdown rendering, prepend a `<optgroup label="Diese Woche geplant">` with `suggested` items if any.
Show an inline hint below the select when the selected project is NOT in `suggested`:
`<div className="text-[10px] text-amber-400">Nicht in deiner Wochen-Planung — trotzdem buchen ist ok.</div>`

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(workspace): add planned-project suggestions to time tracking"
```

---

### Task 24: Todos-Panel — Milestones-Sektion

**Files:**
- Modify: `features/workspace/components/todos-panel.tsx`

- [ ] **Step 1: Fetch + render milestone reminders**

Add:
```tsx
const [milestones, setMilestones] = useState<{ id: string; name: string; project_name: string; due_date: string }[]>([]);
useEffect(() => { fetch('/api/resource-planner/milestones-upcoming?days=14').then(r => r.ok ? r.json() : { milestones: [] }).then(d => setMilestones(d.milestones || [])); }, []);
```

Render above todo list when `milestones.length > 0`:
```tsx
<div className="premium-glass rounded-xl p-4 border-l-4 border-cyan-500/50">
  <h3 className="text-xs font-bold text-cyan-300 mb-3">🎯 Anstehende Milestones (nächste 14 Tage)</h3>
  <ul className="space-y-1.5">
    {milestones.map(m => (
      <li key={m.id} className="flex items-center gap-2 text-xs text-slate-300">
        <span className="tabular-nums text-slate-500">{m.due_date}</span>
        <span className="text-white">{m.name}</span>
        <span className="text-slate-500">— {m.project_name}</span>
      </li>
    ))}
  </ul>
</div>
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(workspace): add milestone reminders to todos panel"
```

---

## Milestone 7 — Test + Ship

### Task 25: End-to-end smoke test

- [ ] **Step 1: Verify build**

```bash
npm run build
```

Expected: builds without errors. Fix any type errors before proceeding.

- [ ] **Step 2: Dev-server full walkthrough (with Stub)**

Run `SKIP_AUTH=true RESOURCE_PLANNER_USE_STUB=1 npm run dev` and walk through:
- Landing page: resource-planner tile visible.
- Gantt: open, create assignment over 3 weeks 2 days/week Stub-Projekt, see bars.
- Overbook: add second 4-day assignment in same week → red ring + header badge.
- Workspace → Meine Woche tab: own row visible, self-absence works.
- Workspace → Dashboard: utilization widget shows 4 bars.
- Workspace → Projekte: "Meine Projekte aus Projektplaner" section visible.

- [ ] **Step 3: Check all lint warnings**

```bash
npm run lint
```

Fix obvious issues (unused imports, etc.).

- [ ] **Step 4: Commit any fixes**

---

### Task 26: Migration + Deploy

- [ ] **Step 1: Push branch**

```bash
git push -u origin feature/resource-planner
```

- [ ] **Step 2: Open PR**

```bash
gh pr create --title "feat(resource-planner): new Manager tile + Workspace integrations (MVP)" --body "..."
```

Include: Summary of what was built, list of migration steps, screenshot if possible, manual test checklist status.

- [ ] **Step 3: Merge to main** (`gh pr merge --squash`)

- [ ] **Step 4: Run Migration 025 on Prod via /api/migrate**

Reference memory: `reference_migrate_endpoint.md` — execute migration via App-Service endpoint.

- [ ] **Step 5: Trigger prod deploy**

```bash
gh workflow run deploy.yml -f environment=production
```

- [ ] **Step 6: Post-deploy smoke test on Prod URL**

Visit `https://rsm-nxs-prd-8r2.azurewebsites.net/de/resource-planner`, verify tile appears for admin/manager, Gantt loads empty.
