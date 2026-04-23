# Projektplaner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** New `projektplaner` tile for ERP project leaders with 5-phase weekly timeline, multi-project overview, weekly status capture, and PPTX export — shares the `Projects` table with the already-live Resource Planner.

**Architecture:** Migration 028 creates shared `Projects` + six PM-specific tables. Feature code under `features/projektplaner/` (components, lib/db/, lib/export/, types). API routes under `app/api/projektplaner/`. Shared cross-feature reads in `shared/lib/planner/`. PPT export via `docxtemplater-pptx-module` + SVG-to-PNG timeline render (sharp already in repo).

**Tech Stack:** Next.js 15 App Router, TypeScript strict, Tailwind v4, mssql (Azure SQL), NextAuth v5, docxtemplater (+ pptx-module), pizzip, @svgdotjs/svg.js, sharp.

**Spec:** [docs/superpowers/specs/2026-04-23-projektplaner-design.md](../specs/2026-04-23-projektplaner-design.md)

**Verification pattern:** Repo has no unit-test suite (per CLAUDE.md). Each task verifies via TypeScript compile (`npx tsc --noEmit -p tsconfig.migrate.json` or `npm run build`) + manual curl/browser-smoke where applicable. Commit after every task.

---

## Task 1: Migration 028 — Schema + Tile Seed

**Files:**
- Create: `shared/lib/db/migrations/028_projektplaner.sql`

- [ ] **Step 1: Create migration file**

Create `shared/lib/db/migrations/028_projektplaner.sql`:

```sql
-- Migration 028: Projektplaner
-- Creates shared Projects table + six PM-specific satellite tables.
-- Seeds WorkspaceTilePermissions for tile_key = 'projektplaner'.
-- Back-fills FK_Alloc_Project on ResourceAllocations once Projects exists.

SET DATEFIRST 1;
GO

-- Projects (shared with Resource Planner)
IF OBJECT_ID('dbo.Projects', 'U') IS NULL
BEGIN
    CREATE TABLE Projects (
        id                      UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        name                    NVARCHAR(200) NOT NULL,
        customer_id             UNIQUEIDENTIFIER NULL,
        status                  NVARCHAR(32) NOT NULL DEFAULT 'active',
        manager_id              INT NULL,
        start_date              DATE NULL,
        end_date                DATE NULL,
        color                   NVARCHAR(20) NULL,
        devops_project_name     NVARCHAR(200) NULL,
        devops_area_path        NVARCHAR(400) NULL,
        budget_amount           DECIMAL(18,2) NULL,
        budget_hours            INT NULL,
        phase_template_version  NVARCHAR(20) NOT NULL DEFAULT 'erp-v1',
        created_at              DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at              DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT CK_Projects_Status CHECK (status IN ('planned','active','paused','done','archived'))
    );
    IF OBJECT_ID('dbo.Customers', 'U') IS NOT NULL
        ALTER TABLE Projects ADD CONSTRAINT FK_Projects_Customer
            FOREIGN KEY (customer_id) REFERENCES Customers(id);
    ALTER TABLE Projects ADD CONSTRAINT FK_Projects_Manager
        FOREIGN KEY (manager_id) REFERENCES WorkspaceUsers(id);
    PRINT 'Created Projects';
END
ELSE PRINT 'Projects already exists — skipped';
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Projects_Status')
    CREATE INDEX IX_Projects_Status ON Projects(status);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Projects_Manager')
    CREATE INDEX IX_Projects_Manager ON Projects(manager_id);
GO

-- ProjectTeamMembers
IF OBJECT_ID('dbo.ProjectTeamMembers', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectTeamMembers (
        id            INT IDENTITY PRIMARY KEY,
        project_id    UNIQUEIDENTIFIER NOT NULL,
        user_id       INT NOT NULL,
        project_role  NVARCHAR(32) NOT NULL,
        added_at      DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_PTM UNIQUE (project_id, user_id),
        CONSTRAINT FK_PTM_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT FK_PTM_User    FOREIGN KEY (user_id)    REFERENCES WorkspaceUsers(id) ON DELETE CASCADE,
        CONSTRAINT CK_PTM_Role CHECK (project_role IN ('pm','po','consultant','dev','tester'))
    );
    PRINT 'Created ProjectTeamMembers';
END
GO

-- ProjectPhases
IF OBJECT_ID('dbo.ProjectPhases', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectPhases (
        id            INT IDENTITY PRIMARY KEY,
        project_id    UNIQUEIDENTIFIER NOT NULL,
        phase_key     NVARCHAR(32) NOT NULL,
        start_week    DATE NOT NULL,
        end_week      DATE NOT NULL,
        CONSTRAINT UQ_PP UNIQUE (project_id, phase_key),
        CONSTRAINT FK_PP_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT CK_PP_Phase CHECK (phase_key IN ('mobilization','design','implementation','deployment','go-live')),
        CONSTRAINT CK_PP_Range CHECK (end_week >= start_week),
        CONSTRAINT CK_PP_Monday_Start CHECK (DATEDIFF(day, '2000-01-03', start_week) % 7 = 0),
        CONSTRAINT CK_PP_Monday_End   CHECK (DATEDIFF(day, '2000-01-03', end_week)   % 7 = 0)
    );
    PRINT 'Created ProjectPhases';
END
GO

-- ProjectMilestones
IF OBJECT_ID('dbo.ProjectMilestones', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectMilestones (
        id            INT IDENTITY PRIMARY KEY,
        project_id    UNIQUEIDENTIFIER NOT NULL,
        name          NVARCHAR(200) NOT NULL,
        due_date      DATE NOT NULL,
        type          NVARCHAR(32) NOT NULL DEFAULT 'custom',
        note          NVARCHAR(500) NULL,
        CONSTRAINT FK_PM_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT CK_PM_Type CHECK (type IN ('code-freeze','mock-go-live','go-live','workshop','cutover','custom'))
    );
    CREATE INDEX IX_ProjectMilestones_Due ON ProjectMilestones(due_date);
    PRINT 'Created ProjectMilestones';
END
GO

-- ProjectWeeklyStatus
IF OBJECT_ID('dbo.ProjectWeeklyStatus', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectWeeklyStatus (
        id                INT IDENTITY PRIMARY KEY,
        project_id        UNIQUEIDENTIFIER NOT NULL,
        report_date       DATE NOT NULL,
        overall_status    NVARCHAR(16) NOT NULL,
        overall_note      NVARCHAR(MAX) NULL,
        schedule_status   NVARCHAR(16) NOT NULL,
        schedule_note     NVARCHAR(MAX) NULL,
        budget_status     NVARCHAR(16) NOT NULL,
        budget_note       NVARCHAR(MAX) NULL,
        scope_status      NVARCHAR(16) NOT NULL,
        scope_note        NVARCHAR(MAX) NULL,
        resources_status  NVARCHAR(16) NOT NULL,
        resources_note    NVARCHAR(MAX) NULL,
        completed_bullets NVARCHAR(MAX) NULL,
        upcoming_bullets  NVARCHAR(MAX) NULL,
        created_by        INT NOT NULL,
        created_at        DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at        DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_PWS UNIQUE (project_id, report_date),
        CONSTRAINT FK_PWS_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT FK_PWS_Creator FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_PWS_Status_Overall   CHECK (overall_status   IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Status_Schedule  CHECK (schedule_status  IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Status_Budget    CHECK (budget_status    IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Status_Scope     CHECK (scope_status     IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Status_Resources CHECK (resources_status IN ('green','yellow','red')),
        CONSTRAINT CK_PWS_Monday CHECK (DATEDIFF(day, '2000-01-03', report_date) % 7 = 0)
    );
    PRINT 'Created ProjectWeeklyStatus';
END
GO

-- ProjectDecisions
IF OBJECT_ID('dbo.ProjectDecisions', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectDecisions (
        id               INT IDENTITY PRIMARY KEY,
        project_id       UNIQUEIDENTIFIER NOT NULL,
        decision_text    NVARCHAR(500) NOT NULL,
        details          NVARCHAR(MAX) NULL,
        assignee_user_id INT NULL,
        due_date         DATE NULL,
        ado_id           INT NULL,
        status           NVARCHAR(16) NOT NULL DEFAULT 'open',
        closed_at        DATETIME2 NULL,
        created_by       INT NOT NULL,
        created_at       DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_PD_Project  FOREIGN KEY (project_id)       REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT FK_PD_Assignee FOREIGN KEY (assignee_user_id) REFERENCES WorkspaceUsers(id),
        CONSTRAINT FK_PD_Creator  FOREIGN KEY (created_by)       REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_PD_Status CHECK (status IN ('open','closed'))
    );
    PRINT 'Created ProjectDecisions';
END
GO

-- ProjectRisks
IF OBJECT_ID('dbo.ProjectRisks', 'U') IS NULL
BEGIN
    CREATE TABLE ProjectRisks (
        id               INT IDENTITY PRIMARY KEY,
        project_id       UNIQUEIDENTIFIER NOT NULL,
        risk_text        NVARCHAR(500) NOT NULL,
        details          NVARCHAR(MAX) NULL,
        impact           NVARCHAR(16) NOT NULL DEFAULT 'medium',
        mitigation       NVARCHAR(MAX) NULL,
        assignee_user_id INT NULL,
        ado_id           INT NULL,
        status           NVARCHAR(16) NOT NULL DEFAULT 'open',
        created_by       INT NOT NULL,
        created_at       DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_PR_Project  FOREIGN KEY (project_id)       REFERENCES Projects(id) ON DELETE CASCADE,
        CONSTRAINT FK_PR_Assignee FOREIGN KEY (assignee_user_id) REFERENCES WorkspaceUsers(id),
        CONSTRAINT FK_PR_Creator  FOREIGN KEY (created_by)       REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_PR_Impact CHECK (impact IN ('low','medium','high')),
        CONSTRAINT CK_PR_Status CHECK (status IN ('open','mitigated','closed'))
    );
    PRINT 'Created ProjectRisks';
END
GO

-- Back-fill FK on ResourceAllocations (Migration 027 left conditional)
IF OBJECT_ID('dbo.ResourceAllocations', 'U') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Alloc_Project')
BEGIN
    ALTER TABLE ResourceAllocations
        ADD CONSTRAINT FK_Alloc_Project FOREIGN KEY (project_id) REFERENCES Projects(id) ON DELETE CASCADE;
    PRINT 'Added FK_Alloc_Project';
END
GO

-- Tile seed
MERGE WorkspaceTilePermissions AS t
USING (
    SELECT u.id AS user_id,
           CASE WHEN u.role IN ('admin','manager') THEN 1 ELSE 0 END AS enabled
    FROM WorkspaceUsers u
) AS s
ON (t.user_id = s.user_id AND t.tile_key = 'projektplaner')
WHEN NOT MATCHED THEN
    INSERT (user_id, tile_key, is_enabled, is_visible)
    VALUES (s.user_id, 'projektplaner', s.enabled, s.enabled);
GO

PRINT 'Migration 028 complete.';
```

- [ ] **Step 2: Commit migration**

```bash
git add shared/lib/db/migrations/028_projektplaner.sql
git commit -m "feat(projektplaner): migration 028 — Projects + 6 PM satellite tables + tile seed"
```

Migration is applied later via `/api/migrate` on staging/prod (user-memory `reference_migrate_endpoint`). No local DB setup needed here — the TypeScript code below tolerates table absence via the same pattern Resource Planner uses.

---

## Task 2: Tile Registry + Route-to-Tile Mapping

**Files:**
- Modify: `shared/lib/tiles/tile-registry.ts`
- Modify: `shared/lib/auth/tile-access.ts`

- [ ] **Step 1: Add tile entry**

Edit `shared/lib/tiles/tile-registry.ts`, add before the closing `] as const;`:

```ts
    { key: "projektplaner", label: "Projektplaner", description: "ERP-Projektplan mit 5 Phasen, Status-Erfassung und PPT-Weekly-Report" },
```

- [ ] **Step 2: Add route-to-tile mapping**

In `shared/lib/auth/tile-access.ts`, add to `ROUTE_TILE_MAP`:

```ts
    "/api/projektplaner": "projektplaner",
```

- [ ] **Step 3: Type-check + commit**

```bash
npx tsc --noEmit --project tsconfig.json 2>&1 | head -20
git add shared/lib/tiles/tile-registry.ts shared/lib/auth/tile-access.ts
git commit -m "feat(projektplaner): register tile + api route guard mapping"
```

---

## Task 3: TypeScript Types

**Files:**
- Create: `features/projektplaner/types/index.ts`

- [ ] **Step 1: Write types**

```ts
export type ProjectStatus = "planned" | "active" | "paused" | "done" | "archived";
export type PhaseKey = "mobilization" | "design" | "implementation" | "deployment" | "go-live";
export type MilestoneType = "code-freeze" | "mock-go-live" | "go-live" | "workshop" | "cutover" | "custom";
export type ProjectRole = "pm" | "po" | "consultant" | "dev" | "tester";
export type TrafficLight = "green" | "yellow" | "red";
export type DecisionStatus = "open" | "closed";
export type RiskImpact = "low" | "medium" | "high";
export type RiskStatus = "open" | "mitigated" | "closed";

export const PHASE_KEYS: PhaseKey[] = ["mobilization", "design", "implementation", "deployment", "go-live"];
export const MILESTONE_TYPES: MilestoneType[] = ["code-freeze", "mock-go-live", "go-live", "workshop", "cutover", "custom"];
export const PROJECT_ROLES: ProjectRole[] = ["pm", "po", "consultant", "dev", "tester"];

export const PHASE_LABELS: Record<PhaseKey, string> = {
  "mobilization": "Mobilization",
  "design": "Design",
  "implementation": "Implementation",
  "deployment": "Deployment",
  "go-live": "Go-Live",
};

export const PHASE_COLORS: Record<PhaseKey, string> = {
  "mobilization":   "#3B82F6",
  "design":         "#8B5CF6",
  "implementation": "#10B981",
  "deployment":     "#F59E0B",
  "go-live":        "#EF4444",
};

export interface Project {
  id: string;
  name: string;
  customer_id: string | null;
  customer_name: string | null;
  status: ProjectStatus;
  manager_id: number | null;
  manager_name: string | null;
  start_date: string | null;
  end_date: string | null;
  color: string | null;
  devops_project_name: string | null;
  devops_area_path: string | null;
  budget_amount: number | null;
  budget_hours: number | null;
  phase_template_version: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectPhase { id: number; project_id: string; phase_key: PhaseKey; start_week: string; end_week: string; }
export interface ProjectMilestone { id: number; project_id: string; name: string; due_date: string; type: MilestoneType; note: string | null; }
export interface ProjectTeamMember { id: number; project_id: string; user_id: number; user_email: string; user_display_name: string; project_role: ProjectRole; added_at: string; }

export interface ProjectWeeklyStatus {
  id: number;
  project_id: string;
  report_date: string;
  overall_status: TrafficLight; overall_note: string | null;
  schedule_status: TrafficLight; schedule_note: string | null;
  budget_status: TrafficLight; budget_note: string | null;
  scope_status: TrafficLight; scope_note: string | null;
  resources_status: TrafficLight; resources_note: string | null;
  completed_bullets: string[];
  upcoming_bullets: string[];
  created_by: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectDecision {
  id: number; project_id: string; decision_text: string; details: string | null;
  assignee_user_id: number | null; assignee_name: string | null;
  due_date: string | null; ado_id: number | null; status: DecisionStatus;
  closed_at: string | null; created_by: number; created_at: string;
}

export interface ProjectRisk {
  id: number; project_id: string; risk_text: string; details: string | null;
  impact: RiskImpact; mitigation: string | null;
  assignee_user_id: number | null; assignee_name: string | null;
  ado_id: number | null; status: RiskStatus; created_by: number; created_at: string;
}

export interface ResourceAvailabilityEntry {
  user_id: number;
  user_display_name: string;
  week_start: string;
  days_allocated: number;
  has_absence: boolean;
  other_projects: string[];
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektplaner/types/index.ts
git commit -m "feat(projektplaner): domain types"
```

---

## Task 4: Week Helpers

**Files:** Create `features/projektplaner/lib/weeks.ts`

- [ ] **Step 1: Implement**

```ts
/** All date strings are YYYY-MM-DD, all weeks are the Monday of that KW. */
export function mondayOf(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  const dow = d.getUTCDay(); // 0=Sun .. 6=Sat
  const diff = (dow === 0 ? -6 : 1 - dow);
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}
export function currentMonday(): string {
  return mondayOf(new Date().toISOString().slice(0, 10));
}
export function addWeeks(monday: string, n: number): string {
  const d = new Date(monday + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n * 7);
  return d.toISOString().slice(0, 10);
}
export function weekDiff(from: string, to: string): number {
  const a = new Date(from + "T00:00:00Z").getTime();
  const b = new Date(to + "T00:00:00Z").getTime();
  return Math.round((b - a) / (7 * 24 * 3600 * 1000));
}
/** ISO week number (1..53). */
export function isoWeek(monday: string): number {
  const d = new Date(monday + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 3); // Thursday of that week (ISO)
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - jan1.getTime()) / 86400000) + 1) / 7);
}
export function weeksBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const n = weekDiff(from, to);
  for (let i = 0; i <= n; i++) out.push(addWeeks(from, i));
  return out;
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektplaner/lib/weeks.ts
git commit -m "feat(projektplaner): week-arithmetic helpers"
```

---

## Task 5: DB Repo — Projects (CRUD)

**Files:** Create `features/projektplaner/lib/db/projects-repo.ts`

- [ ] **Step 1: Full repo with list/get/create/update/delete**

Mirror the pattern of `features/resource-planner/lib/allocations-repo.ts:1-60` (mapRow + SELECT constants + parameterized queries). Implement:

```ts
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { Project, ProjectStatus } from "../../types";

function toIsoDate(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}
function mapRow(r: Record<string, unknown>): Project {
  return {
    id: String(r.id), name: String(r.name),
    customer_id: r.customer_id ? String(r.customer_id) : null,
    customer_name: (r.customer_name as string | null) ?? null,
    status: r.status as ProjectStatus,
    manager_id: r.manager_id ? Number(r.manager_id) : null,
    manager_name: (r.manager_name as string | null) ?? null,
    start_date: toIsoDate(r.start_date), end_date: toIsoDate(r.end_date),
    color: (r.color as string | null) ?? null,
    devops_project_name: (r.devops_project_name as string | null) ?? null,
    devops_area_path: (r.devops_area_path as string | null) ?? null,
    budget_amount: r.budget_amount != null ? Number(r.budget_amount) : null,
    budget_hours: r.budget_hours != null ? Number(r.budget_hours) : null,
    phase_template_version: String(r.phase_template_version ?? "erp-v1"),
    created_at: String(r.created_at), updated_at: String(r.updated_at),
  };
}
const SELECT = `SELECT p.*, c.name AS customer_name, u.display_name AS manager_name
                FROM Projects p
                LEFT JOIN Customers c ON c.id = p.customer_id
                LEFT JOIN WorkspaceUsers u ON u.id = p.manager_id`;

export async function listProjects(f: { statuses?: ProjectStatus[]; customer_id?: string | null; manager_id?: number | null; q?: string; }): Promise<Project[]> {
  const pool = await getPool();
  const req = pool.request();
  const cl: string[] = [];
  if (f.statuses?.length) {
    const p = f.statuses.map((s, i) => { req.input(`s${i}`, sql.NVarChar, s); return `@s${i}`; }).join(",");
    cl.push(`p.status IN (${p})`);
  }
  if (f.customer_id) { req.input("cid", sql.UniqueIdentifier, f.customer_id); cl.push("p.customer_id = @cid"); }
  if (f.manager_id)  { req.input("mid", sql.Int, f.manager_id); cl.push("p.manager_id = @mid"); }
  if (f.q)           { req.input("q", sql.NVarChar, `%${f.q}%`); cl.push("(p.name LIKE @q OR c.name LIKE @q)"); }
  const res = await req.query(`${SELECT} ${cl.length ? `WHERE ${cl.join(" AND ")}` : ""} ORDER BY p.name`);
  return res.recordset.map(mapRow);
}
export async function getProject(id: string): Promise<Project | null> {
  const pool = await getPool();
  const res = await pool.request().input("id", sql.UniqueIdentifier, id).query(`${SELECT} WHERE p.id = @id`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}
export async function createProject(d: { name: string; customer_id?: string | null; manager_id?: number | null;
  status?: ProjectStatus; start_date?: string | null; end_date?: string | null; color?: string | null;
  devops_project_name?: string | null; devops_area_path?: string | null;
  budget_amount?: number | null; budget_hours?: number | null; }): Promise<Project> {
  const pool = await getPool();
  const res = await pool.request()
    .input("name", sql.NVarChar, d.name)
    .input("cid", sql.UniqueIdentifier, d.customer_id ?? null)
    .input("mid", sql.Int, d.manager_id ?? null)
    .input("st", sql.NVarChar, d.status ?? "planned")
    .input("sd", sql.Date, d.start_date ?? null).input("ed", sql.Date, d.end_date ?? null)
    .input("col", sql.NVarChar, d.color ?? null)
    .input("dpn", sql.NVarChar, d.devops_project_name ?? null)
    .input("dap", sql.NVarChar, d.devops_area_path ?? null)
    .input("ba", sql.Decimal(18, 2), d.budget_amount ?? null)
    .input("bh", sql.Int, d.budget_hours ?? null)
    .query(`INSERT INTO Projects (name, customer_id, manager_id, status, start_date, end_date, color,
              devops_project_name, devops_area_path, budget_amount, budget_hours)
            OUTPUT INSERTED.id
            VALUES (@name, @cid, @mid, @st, @sd, @ed, @col, @dpn, @dap, @ba, @bh)`);
  return (await getProject(String(res.recordset[0].id)))!;
}
export async function updateProject(id: string, patch: Record<string, unknown>): Promise<Project | null> {
  const pool = await getPool();
  const fields: string[] = [];
  const req = pool.request().input("id", sql.UniqueIdentifier, id);
  const types: Record<string, sql.ISqlType> = {
    name: sql.NVarChar(200), customer_id: sql.UniqueIdentifier, manager_id: sql.Int,
    status: sql.NVarChar(32), start_date: sql.Date, end_date: sql.Date, color: sql.NVarChar(20),
    devops_project_name: sql.NVarChar(200), devops_area_path: sql.NVarChar(400),
    budget_amount: sql.Decimal(18, 2), budget_hours: sql.Int,
  };
  for (const [k, t] of Object.entries(types)) {
    if (k in patch) { req.input(k, t, patch[k] ?? null); fields.push(`${k} = @${k}`); }
  }
  if (!fields.length) return getProject(id);
  await req.query(`UPDATE Projects SET ${fields.join(", ")}, updated_at = GETUTCDATE() WHERE id = @id`);
  return getProject(id);
}
export async function deleteProject(id: string): Promise<void> {
  const pool = await getPool();
  await pool.request().input("id", sql.UniqueIdentifier, id).query(`DELETE FROM Projects WHERE id = @id`);
}
```

- [ ] **Step 2: Type-check + commit**

```bash
npx tsc --noEmit 2>&1 | head -10
git add features/projektplaner/lib/db/projects-repo.ts
git commit -m "feat(projektplaner): projects repo"
```

---

## Task 6: DB Repos — Phases, Milestones, Team

**Files:**
- Create: `features/projektplaner/lib/db/phases-repo.ts`
- Create: `features/projektplaner/lib/db/milestones-repo.ts`
- Create: `features/projektplaner/lib/db/team-repo.ts`

- [ ] **Step 1: `phases-repo.ts` — replace-all upsert pattern**

```ts
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProjectPhase, PhaseKey } from "../../types";

function mapRow(r: Record<string, unknown>): ProjectPhase {
  const iso = (v: unknown) => v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
  return { id: Number(r.id), project_id: String(r.project_id),
    phase_key: r.phase_key as PhaseKey, start_week: iso(r.start_week), end_week: iso(r.end_week) };
}
export async function listPhases(projectId: string): Promise<ProjectPhase[]> {
  const pool = await getPool();
  const res = await pool.request().input("pid", sql.UniqueIdentifier, projectId)
    .query(`SELECT * FROM ProjectPhases WHERE project_id = @pid ORDER BY start_week`);
  return res.recordset.map(mapRow);
}
export async function replacePhases(projectId: string, phases: { phase_key: PhaseKey; start_week: string; end_week: string }[]): Promise<void> {
  const pool = await getPool();
  const tx = pool.transaction();
  await tx.begin();
  try {
    const del = tx.request().input("pid", sql.UniqueIdentifier, projectId);
    if (phases.length) {
      const params = phases.map((p, i) => { del.input(`k${i}`, sql.NVarChar, p.phase_key); return `@k${i}`; }).join(",");
      await del.query(`DELETE FROM ProjectPhases WHERE project_id = @pid AND phase_key NOT IN (${params})`);
    } else {
      await del.query(`DELETE FROM ProjectPhases WHERE project_id = @pid`);
    }
    for (const p of phases) {
      await tx.request()
        .input("pid", sql.UniqueIdentifier, projectId).input("k", sql.NVarChar, p.phase_key)
        .input("sw", sql.Date, p.start_week).input("ew", sql.Date, p.end_week)
        .query(`MERGE ProjectPhases t USING (SELECT @pid pid, @k k) s
                ON t.project_id=s.pid AND t.phase_key=s.k
                WHEN MATCHED THEN UPDATE SET start_week=@sw, end_week=@ew
                WHEN NOT MATCHED THEN INSERT (project_id, phase_key, start_week, end_week) VALUES (@pid, @k, @sw, @ew);`);
    }
    await tx.commit();
  } catch (e) { await tx.rollback(); throw e; }
}
```

- [ ] **Step 2: `milestones-repo.ts` — standard CRUD**

Follow Projects-repo pattern. Functions: `listMilestones(projectId)`, `createMilestone(projectId, {name,due_date,type,note?})`, `updateMilestone(id, patch)`, `deleteMilestone(id)`. Table: `ProjectMilestones`. Columns mapped to `ProjectMilestone` type.

- [ ] **Step 3: `team-repo.ts` — team membership + role**

Functions: `listTeamMembers(projectId)` (JOIN WorkspaceUsers for email+display_name), `addTeamMember(projectId, userId, role='consultant')` (IF NOT EXISTS insert), `updateTeamMemberRole(projectId, userId, role)`, `removeTeamMember(projectId, userId)`, `isProjectManager(projectId, userId)` returns true if user is `Projects.manager_id` OR `ProjectTeamMembers.project_role='pm'`.

- [ ] **Step 4: Type-check + commit**

```bash
npx tsc --noEmit 2>&1 | head -10
git add features/projektplaner/lib/db/
git commit -m "feat(projektplaner): phases/milestones/team repos"
```

---

## Task 7: DB Repos — Weekly Status, Decisions, Risks

**Files:**
- Create: `features/projektplaner/lib/db/weekly-status-repo.ts`
- Create: `features/projektplaner/lib/db/decisions-repo.ts`
- Create: `features/projektplaner/lib/db/risks-repo.ts`

- [ ] **Step 1: `weekly-status-repo.ts`**

Functions: `getStatus(projectId, reportDate)`, `listStatusHistory(projectId, limit=10)`, `upsertStatus(projectId, reportDate, createdBy, data)`. Use MERGE on UQ (project_id, report_date). `completed_bullets`/`upcoming_bullets` stored as JSON strings; parse via `JSON.parse`, serialize via `JSON.stringify`. Mirror Projects-repo mapRow pattern.

Example MERGE body:

```sql
MERGE ProjectWeeklyStatus t USING (SELECT @pid pid, @rd rd) s
ON t.project_id = s.pid AND t.report_date = s.rd
WHEN MATCHED THEN UPDATE SET
  overall_status=@os, overall_note=@on, schedule_status=@ss, schedule_note=@sn,
  budget_status=@bs, budget_note=@bn, scope_status=@scs, scope_note=@scn,
  resources_status=@rs, resources_note=@rn,
  completed_bullets=@cb, upcoming_bullets=@ub, updated_at=GETUTCDATE()
WHEN NOT MATCHED THEN INSERT (project_id, report_date, overall_status, overall_note, schedule_status, schedule_note,
  budget_status, budget_note, scope_status, scope_note, resources_status, resources_note,
  completed_bullets, upcoming_bullets, created_by)
  VALUES (@pid, @rd, @os, @on, @ss, @sn, @bs, @bn, @scs, @scn, @rs, @rn, @cb, @ub, @creator);
```

- [ ] **Step 2: `decisions-repo.ts`**

Functions: `listDecisions(projectId, status='all'|'open'|'closed')`, `createDecision(projectId, createdBy, data)`, `updateDecision(id, patch)`, `deleteDecision(id)`. On `status='closed'` set `closed_at = GETUTCDATE()`; on `status='open'` reset to NULL. JOIN WorkspaceUsers for `assignee_name`.

- [ ] **Step 3: `risks-repo.ts`**

Functions: `listRisks(projectId, status?)`, `createRisk`, `updateRisk`, `deleteRisk`. Same JOIN pattern for `assignee_name`. No closed_at — `status ∈ {open, mitigated, closed}`.

- [ ] **Step 4: Type-check + commit**

```bash
npx tsc --noEmit 2>&1 | head -10
git add features/projektplaner/lib/db/
git commit -m "feat(projektplaner): status/decisions/risks repos"
```

---

## Task 8: RBAC Helper

**Files:** Create `features/projektplaner/lib/rbac.ts`

- [ ] **Step 1: Implement**

```ts
import type { Project } from "../types";
import { isProjectManager } from "./db/team-repo";
import type { WorkspaceUser } from "@/shared/lib/db/workspace-client";

export function isGlobalAdminOrManager(u: { role?: string | null }): boolean {
  return u.role === "admin" || u.role === "manager";
}

export async function canEditProject(project: Project, me: WorkspaceUser): Promise<boolean> {
  if (me.role === "admin") return true;
  if (project.manager_id === me.id) return true;
  return false;
}

export async function canEditStatus(project: Project, me: WorkspaceUser): Promise<boolean> {
  if (await canEditProject(project, me)) return true;
  return isProjectManager(project.id, me.id);
}

export async function canReadProject(project: Project, me: WorkspaceUser): Promise<boolean> {
  // Tile access already checked upstream. All tile-authorized users can read every project.
  return !!project && !!me;
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektplaner/lib/rbac.ts
git commit -m "feat(projektplaner): rbac helpers"
```

---

## Task 9: API Routes — Projects CRUD

**Files:**
- Create: `app/api/projektplaner/projekte/route.ts`
- Create: `app/api/projektplaner/projekte/[id]/route.ts`

- [ ] **Step 1: `projekte/route.ts` — GET (list), POST (create)**

Pattern: `auth()` → `getUserByEmail` → `requireTileAccess("projektplaner")` → operation. Match Resource Planner's `app/api/resource-planner/assignments/route.ts` style exactly.

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listProjects, createProject } from "@/features/projektplaner/lib/db/projects-repo";
import { isGlobalAdminOrManager } from "@/features/projektplaner/lib/rbac";
import type { ProjectStatus } from "@/features/projektplaner/types";

const ALL_STATUSES: ProjectStatus[] = ["planned", "active", "paused", "done", "archived"];

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const url = new URL(req.url);
  const statusesParam = url.searchParams.get("statuses");
  const statuses = statusesParam
    ? statusesParam.split(",").filter((s): s is ProjectStatus => ALL_STATUSES.includes(s as ProjectStatus))
    : (["planned", "active"] as ProjectStatus[]);
  const customer_id = url.searchParams.get("customer_id");
  const manager_id = url.searchParams.get("manager_id");
  const q = url.searchParams.get("q") ?? undefined;

  const projects = await listProjects({
    statuses,
    customer_id: customer_id || undefined,
    manager_id: manager_id ? Number(manager_id) : undefined,
    q,
  });
  return NextResponse.json({ projects });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;
  if (!isGlobalAdminOrManager(me)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body?.name) return NextResponse.json({ error: "name required" }, { status: 400 });
  const project = await createProject({
    name: String(body.name),
    customer_id: body.customer_id ?? null,
    manager_id: body.manager_id ? Number(body.manager_id) : (me.id ?? null),
    status: body.status ?? "planned",
    start_date: body.start_date ?? null,
    end_date: body.end_date ?? null,
    color: body.color ?? null,
  });
  return NextResponse.json({ project }, { status: 201 });
}
```

- [ ] **Step 2: `projekte/[id]/route.ts` — GET (detail), PATCH, DELETE**

Detail should return project + phases + milestones + team + latest status in one payload.

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject, updateProject, deleteProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listPhases } from "@/features/projektplaner/lib/db/phases-repo";
import { listMilestones } from "@/features/projektplaner/lib/db/milestones-repo";
import { listTeamMembers } from "@/features/projektplaner/lib/db/team-repo";
import { listStatusHistory } from "@/features/projektplaner/lib/db/weekly-status-repo";
import { canEditProject } from "@/features/projektplaner/lib/rbac";

async function guard() {
  const session = await auth();
  if (!session?.user?.email) return { err: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const me = await getUserByEmail(session.user.email);
  if (!me) return { err: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const denied = await requireTileAccess("projektplaner");
  if (denied) return { err: denied };
  return { me };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { me, err } = await guard(); if (err) return err;
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  const [phases, milestones, team, history] = await Promise.all([
    listPhases(id), listMilestones(id), listTeamMembers(id), listStatusHistory(id, 1),
  ]);
  return NextResponse.json({ project, phases, milestones, team, latestStatus: history[0] ?? null });
}
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { me, err } = await guard(); if (err) return err;
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditProject(project, me!))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const patch = await req.json().catch(() => null);
  if (!patch || typeof patch !== "object") return NextResponse.json({ error: "bad json" }, { status: 400 });
  const updated = await updateProject(id, patch);
  return NextResponse.json({ project: updated });
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { me, err } = await guard(); if (err) return err;
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditProject(project, me!))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  await deleteProject(id);
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 3: Type-check + commit**

```bash
npx tsc --noEmit 2>&1 | head -10
git add app/api/projektplaner/
git commit -m "feat(projektplaner): projects CRUD routes"
```

---

## Task 10: API Routes — Phases, Milestones

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/phases/route.ts`
- Create: `app/api/projektplaner/projekte/[id]/milestones/route.ts`
- Create: `app/api/projektplaner/projekte/[id]/milestones/[mid]/route.ts`

- [ ] **Step 1: Phases PUT**

`PUT /api/projektplaner/projekte/[id]/phases` — body: `{ phases: [{phase_key, start_week, end_week}, ...] }`. Authorization: `canEditProject`. Validate each `phase_key` in `PHASE_KEYS`, both dates are YYYY-MM-DD and Mondays (`mondayOf(d) === d`). Call `replacePhases`. Return updated list.

- [ ] **Step 2: Milestones**

`POST /…/milestones` (create), `PATCH /…/milestones/[mid]` (update), `DELETE /…/milestones/[mid]`. Authorization: `canEditProject`. Validate `type ∈ MILESTONE_TYPES`, `due_date` valid date.

- [ ] **Step 3: Type-check + commit**

```bash
npx tsc --noEmit 2>&1 | head -10
git add app/api/projektplaner/projekte/
git commit -m "feat(projektplaner): phases + milestones routes"
```

---

## Task 11: API Routes — Team Members (incl. Resource-Planner-Consumable)

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/team-members/route.ts`
- Create: `app/api/projektplaner/projekte/[id]/team-members/[uid]/route.ts`

- [ ] **Step 1: POST + GET**

`GET` returns team list. `POST` body: `{ user_id, project_role?='consultant' }`. Authorization rule: `canEditProject` OR caller is global `admin`/`manager` (allows Resource Planner convenience flow per spec §7.3). Validates `project_role ∈ PROJECT_ROLES`.

- [ ] **Step 2: PATCH + DELETE**

`PATCH /…/team-members/[uid]` body `{ project_role }` → `updateTeamMemberRole`. `DELETE /…/team-members/[uid]` → `removeTeamMember`. Both gated by `canEditProject`.

- [ ] **Step 3: Commit**

```bash
git add app/api/projektplaner/projekte/
git commit -m "feat(projektplaner): team-members routes (RP-consumable POST)"
```

---

## Task 12: API Routes — Weekly Status (incl. PPT Export Stub)

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/weekly-status/route.ts`
- Create: `app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/route.ts`
- Create: `app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/export/route.ts`

- [ ] **Step 1: List + single**

`GET /weekly-status?limit=10` → history. `GET /weekly-status/[reportDate]` → single row. `PUT /weekly-status/[reportDate]` body: full ProjectWeeklyStatus data → `upsertStatus`. Validate `reportDate` is Monday via `mondayOf(d) === d`. Authorization: `canEditStatus`.

- [ ] **Step 2: Export endpoint stub**

For now, create the route file with a `TODO: implement in Task 22` stub that returns 501:

```ts
export async function POST() {
  return new Response("export not yet implemented", { status: 501 });
}
```

- [ ] **Step 3: Commit**

```bash
git add app/api/projektplaner/projekte/
git commit -m "feat(projektplaner): weekly-status routes + export stub"
```

---

## Task 13: API Routes — Decisions + Risks

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/decisions/route.ts` (GET list, POST create)
- Create: `app/api/projektplaner/projekte/[id]/decisions/[did]/route.ts` (PATCH, DELETE)
- Create: `app/api/projektplaner/projekte/[id]/risks/route.ts` + `[rid]/route.ts`

- [ ] **Step 1: Decisions + Risks routes**

Mirror Task 10-11 structure. Authorization: any tile-authorized user on the project team can edit (`canEditStatus` OR listTeamMembers contains `me.id`). Admins always. Validate enums.

- [ ] **Step 2: Commit**

```bash
git add app/api/projektplaner/projekte/
git commit -m "feat(projektplaner): decisions + risks routes"
```

---

## Task 14: Shared Cross-Feature Lib (`shared/lib/planner/`)

**Files:**
- Create: `shared/lib/planner/resource-availability.ts`
- Create: `shared/lib/planner/project-context.ts`
- Create: `shared/lib/planner/index.ts` (re-exports)

- [ ] **Step 1: `resource-availability.ts`**

```ts
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ResourceAvailabilityEntry } from "@/features/projektplaner/types";

/** Per-user-per-week allocation summary, with absence detection and a list of other projects the user is on. */
export async function getResourceAvailability(
  userIds: number[],
  weekFrom: string,  // YYYY-MM-DD Monday
  weekTo: string,    // YYYY-MM-DD Monday
): Promise<ResourceAvailabilityEntry[]> {
  if (!userIds.length) return [];
  const pool = await getPool();
  const req = pool.request().input("from", sql.Date, weekFrom).input("to", sql.Date, weekTo);
  const uids = userIds.map((u, i) => { req.input(`u${i}`, sql.Int, u); return `@u${i}`; }).join(",");
  const res = await req.query(`
    SELECT ra.user_id, u.display_name, ra.week_start,
           SUM(ra.days) AS days_allocated,
           MAX(CASE WHEN ra.allocation_type <> 'project' THEN 1 ELSE 0 END) AS has_absence,
           STRING_AGG(DISTINCT CONVERT(NVARCHAR(100), p.name), '|') AS other_projects
    FROM ResourceAllocations ra
    JOIN WorkspaceUsers u ON u.id = ra.user_id
    LEFT JOIN Projects p ON p.id = ra.project_id
    WHERE ra.user_id IN (${uids})
      AND ra.week_start BETWEEN @from AND @to
    GROUP BY ra.user_id, u.display_name, ra.week_start
  `);
  return res.recordset.map((r: Record<string, unknown>) => ({
    user_id: Number(r.user_id),
    user_display_name: String(r.display_name),
    week_start: r.week_start instanceof Date ? r.week_start.toISOString().slice(0, 10) : String(r.week_start).slice(0, 10),
    days_allocated: Number(r.days_allocated ?? 0),
    has_absence: !!r.has_absence,
    other_projects: r.other_projects ? String(r.other_projects).split("|").filter(Boolean) : [],
  }));
}
```

- [ ] **Step 2: `project-context.ts`**

```ts
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";

export interface ProjectContextEntry {
  project_id: string;
  project_name: string;
  current_phase_key: string | null;
  next_milestone_name: string | null;
  next_milestone_date: string | null;
  latest_overall_status: "green" | "yellow" | "red" | null;
  latest_report_date: string | null;
}

export async function getProjectContext(projectIds: string[]): Promise<ProjectContextEntry[]> {
  if (!projectIds.length) return [];
  const pool = await getPool();
  const req = pool.request();
  const pids = projectIds.map((id, i) => { req.input(`p${i}`, sql.UniqueIdentifier, id); return `@p${i}`; }).join(",");
  const res = await req.query(`
    SELECT p.id AS project_id, p.name AS project_name,
      (SELECT TOP 1 phase_key FROM ProjectPhases WHERE project_id = p.id
          AND start_week <= CAST(GETUTCDATE() AS DATE) AND end_week >= CAST(GETUTCDATE() AS DATE)) AS current_phase_key,
      (SELECT TOP 1 name FROM ProjectMilestones WHERE project_id = p.id
          AND due_date >= CAST(GETUTCDATE() AS DATE) ORDER BY due_date ASC) AS next_milestone_name,
      (SELECT TOP 1 due_date FROM ProjectMilestones WHERE project_id = p.id
          AND due_date >= CAST(GETUTCDATE() AS DATE) ORDER BY due_date ASC) AS next_milestone_date,
      (SELECT TOP 1 overall_status FROM ProjectWeeklyStatus WHERE project_id = p.id
          ORDER BY report_date DESC) AS latest_overall_status,
      (SELECT TOP 1 report_date FROM ProjectWeeklyStatus WHERE project_id = p.id
          ORDER BY report_date DESC) AS latest_report_date
    FROM Projects p WHERE p.id IN (${pids})
  `);
  return res.recordset.map((r: Record<string, unknown>) => ({
    project_id: String(r.project_id),
    project_name: String(r.project_name),
    current_phase_key: (r.current_phase_key as string | null) ?? null,
    next_milestone_name: (r.next_milestone_name as string | null) ?? null,
    next_milestone_date: r.next_milestone_date
      ? (r.next_milestone_date instanceof Date ? r.next_milestone_date.toISOString().slice(0, 10) : String(r.next_milestone_date).slice(0, 10))
      : null,
    latest_overall_status: (r.latest_overall_status as "green" | "yellow" | "red" | null) ?? null,
    latest_report_date: r.latest_report_date
      ? (r.latest_report_date instanceof Date ? r.latest_report_date.toISOString().slice(0, 10) : String(r.latest_report_date).slice(0, 10))
      : null,
  }));
}
```

- [ ] **Step 3: `index.ts` barrel**

```ts
export * from "./resource-availability";
export * from "./project-context";
```

- [ ] **Step 4: Commit**

```bash
git add shared/lib/planner/
git commit -m "feat(planner): shared cross-feature reads — availability + project-context"
```

---

## Task 15: API Route — Cross-Feature Availability Endpoint

**Files:** Create `app/api/projektplaner/resource-availability/route.ts`

- [ ] **Step 1: GET route**

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getResourceAvailability } from "@/shared/lib/planner";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const url = new URL(req.url);
  const ids = (url.searchParams.get("user_ids") ?? "").split(",").map(s => Number(s)).filter(Number.isFinite);
  const from = url.searchParams.get("week_from") ?? "";
  const to = url.searchParams.get("week_to") ?? "";
  if (!ids.length || !from || !to) return NextResponse.json({ error: "user_ids, week_from, week_to required" }, { status: 400 });
  const entries = await getResourceAvailability(ids, from, to);
  return NextResponse.json({ entries });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/projektplaner/resource-availability/
git commit -m "feat(projektplaner): cross-feature availability endpoint"
```

---

## Task 16: API Route — DevOps Activity Proxy

**Files:** Create `app/api/projektplaner/projekte/[id]/devops-activity/route.ts`

- [ ] **Step 1: Investigate existing devops client**

Read `features/devops/` to find the work-item fetch function. Pattern likely: `getWorkItemsByAreaPath(projectName, areaPath)`.

```bash
grep -rn "getWorkItems\|listWorkItems\|fetchWorkItems" features/devops/ | head -10
```

- [ ] **Step 2: Route**

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
// import { listWorkItemsByArea } from "@/features/devops/lib/..."; // adjust to actual path

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!project.devops_project_name) return NextResponse.json({ items: [], warning: "no devops link" });

  // TODO: adjust to real devops client signature after inspection
  // const items = await listWorkItemsByArea(project.devops_project_name, project.devops_area_path ?? undefined);
  const items: unknown[] = []; // placeholder — Task 21 PPT exporter uses this same helper
  return NextResponse.json({ items });
}
```

- [ ] **Step 3: Commit**

```bash
git add app/api/projektplaner/projekte/
git commit -m "feat(projektplaner): devops-activity proxy (stub)"
```

---

## Task 17: UI — Projektplaner List Page Shell

**Files:**
- Create: `app/[locale]/projektplaner/page.tsx`
- Create: `app/[locale]/projektplaner/layout.tsx` (if needed for tile-guard)
- Create: `features/projektplaner/components/projekt-list-shell.tsx`

- [ ] **Step 1: Route**

```tsx
// app/[locale]/projektplaner/page.tsx
import { ProjektListShell } from "@/features/projektplaner/components/projekt-list-shell";
import { PageTitle } from "@/shared/components/page-title";

export default function ProjektplanerPage() {
  return (
    <div className="h-[calc(100vh-3.5rem-2.5rem)] flex flex-col bg-[#0B1120] text-white">
      <PageTitle title="Projektplaner" />
      <ProjektListShell />
    </div>
  );
}
```

- [ ] **Step 2: `projekt-list-shell.tsx` — client component with state + fetch**

```tsx
"use client";
import { useEffect, useState } from "react";
import type { Project, ProjectStatus } from "../types";
import { MultiProjektGantt } from "./multi-projekt-gantt";
import { ProjektListFilters } from "./projekt-list-filters";
import { NewProjektModal } from "./new-projekt-modal";

export function ProjektListShell() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [statuses, setStatuses] = useState<ProjectStatus[]>(["planned", "active"]);
  const [q, setQ] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [managerId, setManagerId] = useState<number | null>(null);
  const [zoomWeeks, setZoomWeeks] = useState(13);
  const [showNew, setShowNew] = useState(false);

  async function load() {
    setLoading(true);
    const url = new URL("/api/projektplaner/projekte", window.location.origin);
    url.searchParams.set("statuses", statuses.join(","));
    if (q) url.searchParams.set("q", q);
    if (customerId) url.searchParams.set("customer_id", customerId);
    if (managerId) url.searchParams.set("manager_id", String(managerId));
    const res = await fetch(url.toString());
    const json = await res.json();
    setProjects(json.projects ?? []);
    setLoading(false);
  }
  useEffect(() => { load(); }, [statuses.join(","), q, customerId, managerId]);

  return (
    <>
      <ProjektListFilters
        statuses={statuses} onStatuses={setStatuses}
        q={q} onQ={setQ}
        customerId={customerId} onCustomer={setCustomerId}
        managerId={managerId} onManager={setManagerId}
        zoomWeeks={zoomWeeks} onZoom={setZoomWeeks}
        onNew={() => setShowNew(true)}
      />
      <div className="flex-1 overflow-auto">
        <MultiProjektGantt projects={projects} zoomWeeks={zoomWeeks} loading={loading} />
      </div>
      {showNew && <NewProjektModal onClose={() => setShowNew(false)} onCreated={() => { setShowNew(false); load(); }} />}
    </>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add app/\[locale\]/projektplaner/ features/projektplaner/components/projekt-list-shell.tsx
git commit -m "feat(projektplaner): list page shell"
```

---

## Task 18: UI — Multi-Project Gantt + Filter Bar + New Project Modal

**Files:**
- Create: `features/projektplaner/components/multi-projekt-gantt.tsx`
- Create: `features/projektplaner/components/projekt-list-filters.tsx`
- Create: `features/projektplaner/components/new-projekt-modal.tsx`
- Create: `features/projektplaner/components/phase-bar.tsx` (shared across list+detail)

- [ ] **Step 1: `phase-bar.tsx` — reusable bar renderer**

```tsx
import type { ProjectPhase } from "../types";
import { PHASE_COLORS, PHASE_LABELS } from "../types";

export function PhaseBar({ phase, leftPct, widthPct, compact = false }: {
  phase: ProjectPhase; leftPct: number; widthPct: number; compact?: boolean;
}) {
  return (
    <div
      className={`absolute rounded ${compact ? "h-5 text-[10px]" : "h-7 text-xs"} flex items-center px-2 text-white font-medium overflow-hidden`}
      style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: PHASE_COLORS[phase.phase_key] }}
      title={`${PHASE_LABELS[phase.phase_key]} (${phase.start_week} – ${phase.end_week})`}
    >
      {PHASE_LABELS[phase.phase_key]}
    </div>
  );
}
```

- [ ] **Step 2: `multi-projekt-gantt.tsx`**

Build grid: left sticky column (project name + customer + manager + latest-status dot) + right scroll area with week headers + per-project single lane with all 5 phase-bars stacked on same lane. Current KW as red vertical line. Milestone rauten above each lane. Per project fetch phases+milestones in parallel after list loads.

```tsx
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Project, ProjectPhase, ProjectMilestone } from "../types";
import { currentMonday, addWeeks, weekDiff, isoWeek } from "../lib/weeks";
import { PhaseBar } from "./phase-bar";

interface Extra { phases: ProjectPhase[]; milestones: ProjectMilestone[]; overall: string | null; }

export function MultiProjektGantt({ projects, zoomWeeks, loading }: { projects: Project[]; zoomWeeks: number; loading: boolean }) {
  const [extras, setExtras] = useState<Record<string, Extra>>({});
  useEffect(() => {
    projects.forEach(async (p) => {
      const res = await fetch(`/api/projektplaner/projekte/${p.id}`);
      const j = await res.json();
      setExtras(prev => ({ ...prev, [p.id]: { phases: j.phases ?? [], milestones: j.milestones ?? [], overall: j.latestStatus?.overall_status ?? null } }));
    });
  }, [projects.map(p => p.id).join(",")]);

  const rangeStart = addWeeks(currentMonday(), -Math.floor(zoomWeeks / 2));
  const rangeEnd = addWeeks(rangeStart, zoomWeeks - 1);
  const weekStarts: string[] = [];
  for (let i = 0; i < zoomWeeks; i++) weekStarts.push(addWeeks(rangeStart, i));
  const currentIdx = weekDiff(rangeStart, currentMonday());

  if (loading) return <div className="p-6 text-white/60">Lade Projekte…</div>;
  if (!projects.length) return <div className="p-6 text-white/60">Keine Projekte</div>;

  return (
    <div className="relative">
      <div className="flex">
        <div className="w-80 shrink-0 sticky left-0 bg-[#0B1120] border-r border-[#2d3136]">
          <div className="h-10 border-b border-[#2d3136] flex items-center px-3 text-xs uppercase tracking-wide text-white/50">Projekt</div>
          {projects.map(p => (
            <Link key={p.id} href={`/projektplaner/projekte/${p.id}`} className="h-14 flex items-center px-3 border-b border-[#2d3136] hover:bg-[#1a1d21]">
              <div className="flex-1">
                <div className="font-medium text-sm">{p.name}</div>
                <div className="text-xs text-white/50">{p.customer_name ?? "—"}{p.manager_name ? ` · ${p.manager_name}` : ""}</div>
              </div>
              {extras[p.id]?.overall && <StatusDot status={extras[p.id]!.overall!} />}
            </Link>
          ))}
        </div>
        <div className="flex-1 relative min-w-0">
          {/* Week header */}
          <div className="h-10 border-b border-[#2d3136] flex">
            {weekStarts.map(w => <div key={w} className="flex-1 text-center text-xs text-white/50 border-r border-[#2d3136] flex items-center justify-center">KW {isoWeek(w)}</div>)}
          </div>
          {/* Rows */}
          {projects.map(p => (
            <div key={p.id} className="h-14 relative border-b border-[#2d3136]">
              {extras[p.id]?.phases.map(ph => {
                const s = weekDiff(rangeStart, ph.start_week);
                const e = weekDiff(rangeStart, ph.end_week);
                if (e < 0 || s >= zoomWeeks) return null;
                const clipS = Math.max(0, s);
                const clipE = Math.min(zoomWeeks - 1, e);
                const leftPct = (clipS / zoomWeeks) * 100;
                const widthPct = ((clipE - clipS + 1) / zoomWeeks) * 100;
                return <div key={ph.id} className="top-[18px]"><PhaseBar phase={ph} leftPct={leftPct} widthPct={widthPct} compact /></div>;
              })}
              {extras[p.id]?.milestones.map(m => {
                const s = weekDiff(rangeStart, m.due_date);
                if (s < 0 || s >= zoomWeeks) return null;
                const leftPct = ((s + 0.5) / zoomWeeks) * 100;
                return <div key={m.id} className="absolute top-1 -translate-x-1/2" style={{ left: `${leftPct}%` }} title={`${m.name} (${m.due_date})`}>
                  <div className="w-2 h-2 rotate-45 bg-yellow-400" />
                </div>;
              })}
            </div>
          ))}
          {/* Current-week indicator */}
          {currentIdx >= 0 && currentIdx < zoomWeeks && (
            <div className="absolute top-0 bottom-0 w-px bg-red-500/70 pointer-events-none" style={{ left: `${((currentIdx + 0.5) / zoomWeeks) * 100}%` }} />
          )}
        </div>
      </div>
    </div>
  );
}
function StatusDot({ status }: { status: string }) {
  const c = status === "green" ? "bg-emerald-500" : status === "yellow" ? "bg-yellow-500" : "bg-red-500";
  return <span className={`w-2.5 h-2.5 rounded-full ${c}`} />;
}
```

- [ ] **Step 3: `projekt-list-filters.tsx`**

Status multi-select chips, customer dropdown (fetched via `/api/workspace/customers` or existing endpoint — reuse), manager dropdown, search input, zoom buttons (4/13/26/52), "+ Neues Projekt" button on the right.

- [ ] **Step 4: `new-projekt-modal.tsx`**

Form: name (required), customer dropdown, manager dropdown (default = me), status (default `planned`), start_date, end_date, color (simple hex chooser with 8 presets). Submit → POST `/api/projektplaner/projekte` → `onCreated`.

- [ ] **Step 5: Commit**

```bash
git add features/projektplaner/components/
git commit -m "feat(projektplaner): multi-project gantt + filters + new modal"
```

---

## Task 19: UI — Projekt-Detail Page Shell + Tab Router

**Files:**
- Create: `app/[locale]/projektplaner/projekte/[id]/page.tsx`
- Create: `features/projektplaner/components/projekt-detail-shell.tsx`

- [ ] **Step 1: Page route**

```tsx
// app/[locale]/projektplaner/projekte/[id]/page.tsx
import { ProjektDetailShell } from "@/features/projektplaner/components/projekt-detail-shell";
export default async function ProjektDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="h-[calc(100vh-3.5rem-2.5rem)] flex flex-col bg-[#0B1120] text-white">
      <ProjektDetailShell projectId={id} />
    </div>
  );
}
```

- [ ] **Step 2: Detail shell with tab state from URL**

```tsx
"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { usePageTitle } from "@/shared/components/page-title";
import type { Project, ProjectPhase, ProjectMilestone, ProjectTeamMember, ProjectWeeklyStatus } from "../types";
import { TimelineTab } from "./timeline-tab";
import { StatusTab } from "./status-tab";
import { LogsTab } from "./logs-tab";
import { ProjektSettingsDrawer } from "./projekt-settings-drawer";
import { Settings } from "lucide-react";

type TabKey = "timeline" | "status" | "logs";
export function ProjektDetailShell({ projectId }: { projectId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const tab = ((search.get("tab") ?? "timeline") as TabKey);
  const setTab = (t: TabKey) => router.replace(`/projektplaner/projekte/${projectId}?tab=${t}`);
  const [project, setProject] = useState<Project | null>(null);
  const [phases, setPhases] = useState<ProjectPhase[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [team, setTeam] = useState<ProjectTeamMember[]>([]);
  const [latestStatus, setLatestStatus] = useState<ProjectWeeklyStatus | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  async function reload() {
    const res = await fetch(`/api/projektplaner/projekte/${projectId}`);
    const j = await res.json();
    setProject(j.project); setPhases(j.phases ?? []); setMilestones(j.milestones ?? []);
    setTeam(j.team ?? []); setLatestStatus(j.latestStatus ?? null);
  }
  useEffect(() => { reload(); }, [projectId]);
  usePageTitle(project?.name ?? "Projekt");

  if (!project) return <div className="p-6 text-white/60">Lade…</div>;

  return (
    <>
      <div className="flex items-center border-b border-[#2d3136] px-4">
        {(["timeline", "status", "logs"] as TabKey[]).map(k => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-3 text-sm ${tab === k ? "border-b-2 border-blue-500 text-white" : "text-white/60 hover:text-white"}`}>
            {k === "timeline" ? "Timeline" : k === "status" ? "Status" : "Logs"}
          </button>
        ))}
        <div className="ml-auto">
          <button onClick={() => setShowSettings(true)} className="p-2 text-white/60 hover:text-white"><Settings size={18} /></button>
        </div>
      </div>
      <div className="flex-1 overflow-auto">
        {tab === "timeline" && <TimelineTab project={project} phases={phases} milestones={milestones} team={team} onChange={reload} />}
        {tab === "status" && <StatusTab project={project} onChange={reload} />}
        {tab === "logs" && <LogsTab project={project} />}
      </div>
      {showSettings && <ProjektSettingsDrawer project={project} onClose={() => setShowSettings(false)} onSaved={() => { setShowSettings(false); reload(); }} />}
    </>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add app/\[locale\]/projektplaner/projekte/ features/projektplaner/components/projekt-detail-shell.tsx
git commit -m "feat(projektplaner): detail page shell with tab router"
```

---

## Task 20: UI — Timeline Tab (5 Lanes, Drag-Handles, Popover, Milestones, Team)

**Files:**
- Create: `features/projektplaner/components/timeline-tab.tsx`
- Create: `features/projektplaner/components/phase-lane.tsx`
- Create: `features/projektplaner/components/phase-edit-popover.tsx`
- Create: `features/projektplaner/components/milestone-chips.tsx`
- Create: `features/projektplaner/components/milestone-popover.tsx`
- Create: `features/projektplaner/components/team-panel.tsx`

- [ ] **Step 1: `timeline-tab.tsx` — layout scaffold with 5 lanes, week grid, drop zones, team panel**

Layout: left milestone chip sidebar (60px), center 5-lane grid with week header on top, right team panel (320px). Lanes render `phase-lane.tsx` per `PHASE_KEYS`. Milestone rauten rendered absolutely above lanes. Team-panel calls `getResourceAvailability`.

State: which popover is open, which phase/milestone being edited, dragging state.

- [ ] **Step 2: `phase-lane.tsx` — one lane per phase_key**

Receives: `phase_key`, existing `ProjectPhase | null`, range (rangeStart, rangeEnd), onSave callback. If no phase → empty placeholder with "+" to open `phase-edit-popover`. If phase exists → render `PhaseBar` with drag-handles on left/right edges. Drag computes target week via `pointerMove → weekIndex → mondayOf`. On drag-end save via `replacePhases`.

```tsx
"use client";
import { useRef, useState } from "react";
import type { PhaseKey, ProjectPhase } from "../types";
import { PHASE_COLORS, PHASE_LABELS } from "../types";
import { addWeeks, weekDiff } from "../lib/weeks";

export function PhaseLane({ phaseKey, phase, rangeStart, zoomWeeks, editable, onEditRequest, onUpdate }: {
  phaseKey: PhaseKey; phase: ProjectPhase | null;
  rangeStart: string; zoomWeeks: number; editable: boolean;
  onEditRequest: () => void;
  onUpdate: (p: { phase_key: PhaseKey; start_week: string; end_week: string }) => void;
}) {
  const [dragSide, setDragSide] = useState<"left" | "right" | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  function weekFromClientX(clientX: number): string {
    const rect = ref.current!.getBoundingClientRect();
    const rel = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.round(rel * zoomWeeks);
    return addWeeks(rangeStart, idx);
  }

  function onMouseDown(side: "left" | "right") {
    if (!editable) return;
    setDragSide(side);
    function move(e: MouseEvent) {
      if (!phase) return;
      const w = weekFromClientX(e.clientX);
      if (side === "left") onUpdate({ phase_key: phaseKey, start_week: w, end_week: phase.end_week });
      else onUpdate({ phase_key: phaseKey, start_week: phase.start_week, end_week: w });
    }
    function up() { setDragSide(null); window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); }
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  }

  const start = phase ? weekDiff(rangeStart, phase.start_week) : 0;
  const end = phase ? weekDiff(rangeStart, phase.end_week) : 0;
  const leftPct = (Math.max(0, start) / zoomWeeks) * 100;
  const widthPct = phase ? ((Math.min(zoomWeeks - 1, end) - Math.max(0, start) + 1) / zoomWeeks) * 100 : 0;

  return (
    <div ref={ref} className="h-10 relative border-b border-[#2d3136] flex items-center">
      <span className="absolute left-2 text-xs text-white/40 pointer-events-none z-0">{PHASE_LABELS[phaseKey]}</span>
      {phase ? (
        <div className="absolute top-1 h-8 rounded flex items-center px-2 text-xs text-white cursor-pointer"
             style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: PHASE_COLORS[phaseKey] }}
             onClick={onEditRequest}>
          <span className="select-none">{PHASE_LABELS[phaseKey]}</span>
          {editable && (
            <>
              <div onMouseDown={() => onMouseDown("left")} className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/30" />
              <div onMouseDown={() => onMouseDown("right")} className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/30" />
            </>
          )}
        </div>
      ) : editable && (
        <button className="ml-auto mr-4 text-xs text-white/40 hover:text-white" onClick={onEditRequest}>+ Phase planen</button>
      )}
    </div>
  );
}
```

- [ ] **Step 3: `phase-edit-popover.tsx`**

Modal or popover: start_week dropdown (last 12 weeks + next 52 weeks, displayed as "KW NN (YYYY)"), end_week dropdown filtered to start_week+. Save button → `replacePhases` call with updated list. Delete button → submit list without this phase.

- [ ] **Step 4: `milestone-chips.tsx` (sidebar) + `milestone-popover.tsx` (form)**

Sidebar lists 6 `MILESTONE_TYPES` as draggable chips. Dragging to a week-x-position triggers `milestone-popover` with pre-filled type and due_date. Existing milestone rauten on timeline are clickable → open popover in edit mode.

- [ ] **Step 5: `team-panel.tsx`**

Right sidebar (~320px). Renders `team` list with role badge + "+" button (user-picker modal). Each member: calls `/api/projektplaner/resource-availability?user_ids=X&week_from=currentMonday&week_to=+4` on mount, shows "Xd/5d KW17" badge.

- [ ] **Step 6: Commit**

```bash
git add features/projektplaner/components/
git commit -m "feat(projektplaner): timeline tab — 5 lanes + drag + popovers + team panel"
```

---

## Task 21: UI — Status Tab + Logs Tab + Settings Drawer

**Files:**
- Create: `features/projektplaner/components/status-tab.tsx`
- Create: `features/projektplaner/components/traffic-light-row.tsx`
- Create: `features/projektplaner/components/logs-tab.tsx`
- Create: `features/projektplaner/components/decisions-table.tsx`
- Create: `features/projektplaner/components/risks-table.tsx`
- Create: `features/projektplaner/components/projekt-settings-drawer.tsx`

- [ ] **Step 1: `status-tab.tsx`**

Top: report-date picker (Monday-only, defaults to `currentMonday()`; changing it loads existing row via `GET /weekly-status/[date]` or blank). 5× `traffic-light-row` (Overall, Schedule, Budget, Scope, Resources). Two bullet editors (completed, upcoming). Save button → PUT. Export button → calls export endpoint, streams download.

- [ ] **Step 2: `traffic-light-row.tsx`**

Three toggle buttons (green/yellow/red) + textarea. Controlled via props (value, onChange).

- [ ] **Step 3: `logs-tab.tsx`**

Two sections — Decisions and Risks — each with `decisions-table.tsx` or `risks-table.tsx`. Each table has filter chips (open/closed/all), inline row-editor (click row → expanded form), "+ Neue…" button at bottom.

- [ ] **Step 4: `projekt-settings-drawer.tsx`**

Right-side sliding drawer. Form fields: name, customer_id (dropdown), manager_id, status, start_date, end_date, color, devops_project_name, devops_area_path, budget_amount, budget_hours. Save → PATCH. Delete (red) → DELETE with confirm.

- [ ] **Step 5: Commit**

```bash
git add features/projektplaner/components/
git commit -m "feat(projektplaner): status + logs tabs + settings drawer"
```

---

## Task 22: PPT Export — Template File + Library Install

**Files:**
- Create: `features/projektplaner/templates/weekly-status.pptx` (binary — manually prepared)
- Modify: `package.json` + `package-lock.json`

- [ ] **Step 1: Install libs**

```bash
npm install docxtemplater pptxgenjs pizzip @svgdotjs/svg.js
# docxtemplater-pptx-module candidate — evaluate at runtime:
# npm install docxtemplater-pptx-module || npm install easy-template-x
```

Decision: prefer **`easy-template-x`** (simpler PPTX placeholder API, maintained). Fall back to manual pizzip+XML string replacement if either lib fails.

```bash
npm install easy-template-x
```

- [ ] **Step 2: Copy master template**

Copy `C:\Users\37761\Downloads\ProjektPlan_Template\RSM_Microsoft_Weekly_StatusReport.pptx` to `features/projektplaner/templates/weekly-status.pptx`. Open in PowerPoint, replace:
- Slide 1 title: `{projectName}` / `{reportDate}`
- Slide 2: keep design, add large empty image placeholder named `timelineImage` (768×220 pixels target)
- Slide 3 table cells: `{overallNote}` etc. — color-coded cells stay static, note text swaps
- Slide 4: `{#completed}{.}{/completed}` / `{#upcoming}{.}{/upcoming}`
- Slide 5: table with loop `{#activities}{area}{title}{state}{assignee}{/activities}`
- Slide 6/7: `{#decisionsOpen}` / `{#decisionsClosed}` loops
- Slide 8: `{#risksOpen}` loop
- Slide 9: `{budgetAmount}` / `{budgetUsed}` / `{budgetRemaining}`

Save as `.pptx` (not legacy `.ppt`).

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/templates/weekly-status.pptx package.json package-lock.json
git commit -m "feat(projektplaner): install pptx libs + master template with placeholders"
```

---

## Task 23: PPT Export — Timeline SVG-to-PNG Renderer

**Files:** Create `features/projektplaner/lib/export/timeline-renderer.ts`

- [ ] **Step 1: Implement**

```ts
import sharp from "sharp";
import type { ProjectPhase, ProjectMilestone } from "../../types";
import { PHASE_COLORS, PHASE_LABELS, PHASE_KEYS } from "../../types";
import { addWeeks, weekDiff, isoWeek, currentMonday } from "../weeks";

export interface TimelineInput {
  phases: ProjectPhase[];
  milestones: ProjectMilestone[];
  rangeStart: string;       // earliest Monday to show
  rangeWeeks: number;       // how many weeks
}
export function computeRange(phases: ProjectPhase[], milestones: ProjectMilestone[]): { rangeStart: string; rangeWeeks: number } {
  const dates: string[] = [
    ...phases.flatMap(p => [p.start_week, p.end_week]),
    ...milestones.map(m => m.due_date),
    currentMonday(),
  ];
  if (!dates.length) return { rangeStart: currentMonday(), rangeWeeks: 12 };
  const min = dates.reduce((a, b) => (a < b ? a : b));
  const max = dates.reduce((a, b) => (a > b ? a : b));
  const rangeStart = addWeeks(min, -1);
  const rangeWeeks = Math.max(4, weekDiff(rangeStart, max) + 2);
  return { rangeStart, rangeWeeks };
}

export async function renderTimelinePng(input: TimelineInput): Promise<Buffer> {
  const W = 1536, H = 440; // 2x retina, resize to target later
  const MARGIN_L = 120, MARGIN_R = 20, MARGIN_T = 60, MARGIN_B = 20;
  const CHART_W = W - MARGIN_L - MARGIN_R;
  const LANE_H = (H - MARGIN_T - MARGIN_B) / 5;
  const cellW = CHART_W / input.rangeWeeks;

  const laneY = (i: number) => MARGIN_T + i * LANE_H;
  const xOfWeek = (mondayStr: string) => MARGIN_L + weekDiff(input.rangeStart, mondayStr) * cellW;

  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  parts.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);

  // Week header
  for (let i = 0; i < input.rangeWeeks; i++) {
    const x = MARGIN_L + i * cellW;
    parts.push(`<line x1="${x}" y1="${MARGIN_T - 24}" x2="${x}" y2="${H - MARGIN_B}" stroke="#e5e7eb" stroke-width="1"/>`);
    parts.push(`<text x="${x + cellW / 2}" y="${MARGIN_T - 8}" font-size="11" fill="#6b7280" text-anchor="middle">KW ${isoWeek(addWeeks(input.rangeStart, i))}</text>`);
  }

  // Lane labels
  PHASE_KEYS.forEach((k, i) => {
    parts.push(`<text x="${MARGIN_L - 10}" y="${laneY(i) + LANE_H / 2 + 4}" font-size="12" fill="#374151" text-anchor="end" font-weight="600">${PHASE_LABELS[k]}</text>`);
    parts.push(`<line x1="${MARGIN_L}" y1="${laneY(i + 1)}" x2="${W - MARGIN_R}" y2="${laneY(i + 1)}" stroke="#f3f4f6"/>`);
  });

  // Phase bars
  for (const ph of input.phases) {
    const lane = PHASE_KEYS.indexOf(ph.phase_key);
    if (lane < 0) continue;
    const x = xOfWeek(ph.start_week);
    const w = (weekDiff(ph.start_week, ph.end_week) + 1) * cellW;
    const y = laneY(lane) + 8;
    const h = LANE_H - 16;
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" ry="6" fill="${PHASE_COLORS[ph.phase_key]}"/>`);
  }

  // Milestones as diamonds on the timeline
  for (const m of input.milestones) {
    const x = xOfWeek(m.due_date) + cellW / 2;
    const y = MARGIN_T - 36;
    parts.push(`<path d="M ${x} ${y - 8} L ${x + 8} ${y} L ${x} ${y + 8} L ${x - 8} ${y} Z" fill="#f59e0b"/>`);
    parts.push(`<text x="${x}" y="${y + 22}" font-size="10" fill="#374151" text-anchor="middle">${escapeXml(m.name)}</text>`);
  }

  // Current KW line
  const cwX = xOfWeek(currentMonday()) + cellW / 2;
  if (cwX > MARGIN_L && cwX < W - MARGIN_R) {
    parts.push(`<line x1="${cwX}" y1="${MARGIN_T - 40}" x2="${cwX}" y2="${H - MARGIN_B}" stroke="#ef4444" stroke-width="2" stroke-dasharray="4,4"/>`);
  }

  parts.push(`</svg>`);
  const svg = parts.join("");
  // resize to final 768×220 (template placeholder dimensions)
  return sharp(Buffer.from(svg)).resize(768, 220).png().toBuffer();
}
function escapeXml(s: string): string { return s.replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]!)); }
```

- [ ] **Step 2: Commit**

```bash
git add features/projektplaner/lib/export/timeline-renderer.ts
git commit -m "feat(projektplaner): timeline SVG → PNG renderer"
```

---

## Task 24: PPT Export — Generator + Endpoint

**Files:**
- Create: `features/projektplaner/lib/export/pptx-generator.ts`
- Modify: `app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/export/route.ts` (replace 501 stub)

- [ ] **Step 1: `pptx-generator.ts`**

Read template file, build data object, inject timeline PNG, fill placeholders, return Buffer.

```ts
import { promises as fs } from "fs";
import path from "path";
import { TemplateHandler, MimeType } from "easy-template-x";
import type { Project, ProjectPhase, ProjectMilestone, ProjectWeeklyStatus, ProjectDecision, ProjectRisk } from "../../types";
import { renderTimelinePng, computeRange } from "./timeline-renderer";
import { isoWeek } from "../weeks";

export interface ExportInput {
  project: Project; customer_name: string | null;
  phases: ProjectPhase[]; milestones: ProjectMilestone[];
  status: ProjectWeeklyStatus;
  decisionsOpen: ProjectDecision[]; decisionsClosed: ProjectDecision[];
  risksOpen: ProjectRisk[];
  activities: { area: string; title: string; state: string; assignee: string; id: number }[];
}

export async function generatePptx(input: ExportInput): Promise<Buffer> {
  const tplPath = path.join(process.cwd(), "features/projektplaner/templates/weekly-status.pptx");
  const tpl = await fs.readFile(tplPath);

  const { rangeStart, rangeWeeks } = computeRange(input.phases, input.milestones);
  const timelinePng = await renderTimelinePng({ phases: input.phases, milestones: input.milestones, rangeStart, rangeWeeks });

  const data = {
    projectName: input.project.name,
    clientName: input.customer_name ?? "Internal",
    reportDate: input.status.report_date,
    reportWeek: `KW ${isoWeek(input.status.report_date)}`,
    overallStatus: input.status.overall_status, overallNote: input.status.overall_note ?? "",
    scheduleStatus: input.status.schedule_status, scheduleNote: input.status.schedule_note ?? "",
    budgetStatus: input.status.budget_status, budgetNote: input.status.budget_note ?? "",
    scopeStatus: input.status.scope_status, scopeNote: input.status.scope_note ?? "",
    resourcesStatus: input.status.resources_status, resourcesNote: input.status.resources_note ?? "",
    completed: input.status.completed_bullets.map(t => ({ ".": t })),
    upcoming: input.status.upcoming_bullets.map(t => ({ ".": t })),
    activities: input.activities,
    decisionsOpen: input.decisionsOpen,
    decisionsClosed: input.decisionsClosed,
    risksOpen: input.risksOpen,
    budgetAmount: input.project.budget_amount != null ? input.project.budget_amount.toFixed(2) + " EUR" : "n/a",
    budgetUsed: "n/a",
    budgetRemaining: "n/a",
    timelineImage: { _type: "image", source: timelinePng, format: MimeType.Png, width: 768, height: 220 },
  };

  const handler = new TemplateHandler();
  const out = await handler.process(tpl, data);
  return out;
}
```

- [ ] **Step 2: Export endpoint**

```ts
// app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/export/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listPhases } from "@/features/projektplaner/lib/db/phases-repo";
import { listMilestones } from "@/features/projektplaner/lib/db/milestones-repo";
import { getStatus } from "@/features/projektplaner/lib/db/weekly-status-repo";
import { listDecisions } from "@/features/projektplaner/lib/db/decisions-repo";
import { listRisks } from "@/features/projektplaner/lib/db/risks-repo";
import { generatePptx } from "@/features/projektplaner/lib/export/pptx-generator";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string; reportDate: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, reportDate } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  const status = await getStatus(id, reportDate);
  if (!status) return NextResponse.json({ error: "status not yet captured for this week" }, { status: 400 });

  const [phases, milestones, decisionsOpen, decisionsClosed, risksOpen] = await Promise.all([
    listPhases(id), listMilestones(id),
    listDecisions(id, "open"), listDecisions(id, "closed"), listRisks(id, "open"),
  ]);

  // Activities: optional devops pull (Task 16 helper)
  let activities: { area: string; title: string; state: string; assignee: string; id: number }[] = [];
  if (project.devops_project_name) {
    try {
      const r = await fetch(new URL(`/api/projektplaner/projekte/${id}/devops-activity`, process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000"), { headers: { cookie: "" } });
      if (r.ok) { const j = await r.json(); activities = j.items ?? []; }
    } catch { /* best effort */ }
  }

  const buf = await generatePptx({
    project, customer_name: project.customer_name,
    phases, milestones, status,
    decisionsOpen, decisionsClosed, risksOpen, activities,
  });
  return new Response(buf, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="WeeklyStatus_${project.name.replace(/[^a-zA-Z0-9]/g, "_")}_${reportDate}.pptx"`,
    },
  });
}
```

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/lib/export/ app/api/projektplaner/projekte/
git commit -m "feat(projektplaner): pptx export — generator + endpoint"
```

---

## Task 25: Tile Entry + Landing Page Link

**Files:**
- Modify: `features/landing/components/landing-page.tsx` (add Projektplaner tile)

- [ ] **Step 1: Inspect landing page structure**

```bash
cat features/landing/components/landing-page.tsx | head -60
```

Find tile-rendering pattern and add a Projektplaner entry with an appropriate Lucide icon (e.g., `CalendarRange` or `LayoutGrid`).

- [ ] **Step 2: Commit**

```bash
git add features/landing/components/landing-page.tsx
git commit -m "feat(projektplaner): add dashboard tile card"
```

---

## Task 26: Smoke Test Script

**Files:** Create `test-projektplaner.mjs` (root level, peer of `test-login.mjs`)

- [ ] **Step 1: Script**

Duplicate `test-login.mjs` pattern. Navigate to `/de/projektplaner`, screenshot; click into first project or create one via API; navigate to detail; screenshot each tab. Hit export endpoint and assert 200 + content-type.

- [ ] **Step 2: Run locally**

```bash
npm run dev &  # background
sleep 8
node test-projektplaner.mjs http://localhost:3000
```

Review screenshots in `screenshots/`. Fix any visual issues.

- [ ] **Step 3: Commit**

```bash
git add test-projektplaner.mjs screenshots/projektplaner-*.png
git commit -m "test(projektplaner): playwright smoke script"
```

---

## Task 27: CLAUDE.md Feature-Row Update

**Files:** Modify `CLAUDE.md` (root of Nexus-App)

- [ ] **Step 1: Add row to Features table**

```markdown
| Projektplaner | `features/projektplaner/` | `/projektplaner` | ERP-Projektplan mit 5 Phasen + PPT-Weekly-Status-Export |
```

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs(projektplaner): add to features table in CLAUDE.md"
```

---

## Task 28: Push + PR

- [ ] **Step 1: Push**

```bash
git push -u origin feature/projektplaner
```

- [ ] **Step 2: Open PR**

```bash
gh pr create --title "feat(projektplaner): ERP project planner tile + PPT weekly status export" --body "$(cat <<'EOF'
## Summary
- New `projektplaner` tile for ERP project leaders
- 5-phase weekly timeline (Mobilization/Design/Implementation/Deployment/Go-Live) with drag-resize + click-to-edit
- Multi-project overview with single-lane gantt per project
- Weekly status capture (5-row traffic light, weekly activities, persistent decision + risk logs)
- PPTX export via easy-template-x + SVG-to-PNG timeline render
- Shared `Projects` schema with already-live Resource Planner (migration 028 back-fills FK_Alloc_Project)

## Cross-Feature Integration
- Resource Planner reads `Projects`, `ProjectTeamMembers`, `ProjectMilestones` directly
- Projektplaner reads `ResourceAllocations` via new `shared/lib/planner/` helpers
- Resource Planner's "Als Team-Member hinzufügen"-Flow calls `POST /api/projektplaner/projekte/[id]/team-members`

## Test plan
- [ ] Migration 028 dry-run on nexus-staging (or prod if staging quota dry)
- [ ] Create project, add phases via drag + popover, add milestones
- [ ] Weekly status capture + PPT export — open file in PowerPoint, visual check
- [ ] Resource Planner shows real projects (not stubs) after migration
- [ ] `RESOURCE_PLANNER_USE_STUB` env removed from staging/prod

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

---

## Self-Review Checklist (run once after plan is complete)

- [ ] Every spec requirement from `2026-04-23-projektplaner-design.md` is covered by at least one task
- [ ] No placeholder "TODO" / "implement later" in any step code block
- [ ] Type names consistent across tasks (PhaseKey, ProjectStatus, TrafficLight)
- [ ] Every endpoint in Spec §5 has a corresponding task (§5.1 → T9, §5.2 → T10, §5.3 → T10, §5.4 → T11, §5.5 → T12/T24, §5.6 → T13, §5.7 → T15, §5.8 → T16)
- [ ] Every UI page in Spec §4 has a task (§4.1 → T17-18, §4.2 timeline → T20, §4.2 status → T21, §4.2 logs → T21, §4.3 drawer → T21)
- [ ] Cross-feature integration (§8) covered by T14 + T15
- [ ] PPT pipeline (§6) covered by T22-24

If a gap is found, add a task inline.
