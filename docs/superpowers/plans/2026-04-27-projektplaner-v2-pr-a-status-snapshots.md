# Projektplaner V2 — PR A: Status-Snapshots + Historie + Blob-Storage

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jeder Save im Status-Tab legt einen unveränderlichen Snapshot (DB) und ein gerendertes PPT (Azure Blob) an, plus eine Historien-Sektion im Status-Tab und einen Vollständige-Historie-PDF-Export.

**Architecture:** Append-only `ProjectStatusSnapshots`-Tabelle parallel zur bestehenden `ProjectWeeklyStatus`-Tabelle. Die existierende PUT-Route schreibt beides in einer DB-Transaktion und triggert anschließend (off-Request-Promise, da Azure App Service dauerhaft läuft) das PPT-Render + Blob-Upload mit Status-Tracking auf der Snapshot-Row.

**Tech Stack:** Next.js 15 App Router, TypeScript, Azure SQL via `mssql`, Azure Blob Storage via `@azure/storage-blob` + Managed Identity, Puppeteer 24 (already installed) für HTML→PDF, easy-template-x für PPT (already wired).

**Spec:** [docs/superpowers/specs/2026-04-27-projektplaner-v2-status-snapshots-and-devops-design.md](../specs/2026-04-27-projektplaner-v2-status-snapshots-and-devops-design.md)

---

## File Structure

**Created:**
- `shared/lib/db/migrations/030_status_snapshots.sql` — table DDL
- `shared/lib/services/blob-storage.ts` — Managed-Identity Blob client (singleton, generic upload/download/delete)
- `features/projektplaner/lib/db/snapshots-repo.ts` — `insertSnapshot`, `listSnapshots`, `getSnapshot`, `updateBlobStatus` (NO update/delete of snapshot data)
- `features/projektplaner/lib/render-ppt-job.ts` — `renderAndStorePpt(snapshotId)` shared between initial save and retry
- `features/projektplaner/lib/render-history-pdf.ts` — Puppeteer HTML→PDF
- `app/api/projektplaner/projekte/[id]/snapshots/route.ts` — GET list
- `app/api/projektplaner/projekte/[id]/snapshots/[snapshotId]/route.ts` — GET detail (incl. SAS URL)
- `app/api/projektplaner/projekte/[id]/snapshots/[snapshotId]/render-ppt/route.ts` — POST retry
- `app/api/projektplaner/projekte/[id]/snapshots/export-history/route.ts` — POST PDF export
- `features/projektplaner/components/status-history-grid.tsx` — mini-table UI
- `features/projektplaner/components/status-snapshot-drawer.tsx` — drilldown drawer
- `docs/projektplaner-blob-setup.md` — manual Azure setup guide

**Modified:**
- `features/projektplaner/types/index.ts` — add `ProjectStatusSnapshot` interface
- `features/projektplaner/lib/db/weekly-status-repo.ts` — `upsertStatus()` now also inserts a snapshot in same transaction; returns `{ status, snapshotId }`
- `app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/route.ts` — PUT triggers `renderAndStorePpt(snapshotId)` after the response is sent
- `features/projektplaner/components/status-tab.tsx` — embed history-grid + drawer; tweak save to refresh history
- `package.json` — add `@azure/storage-blob`

---

## Task 1: Worktree + Spec Commit

**Files:**
- Worktree to be created next to the main checkout

- [ ] **Step 1: Invoke worktree skill**

Use `superpowers:using-git-worktrees` to create the worktree from `origin/main` with branch `feature/projektplaner-status-snapshots`. Target path follows existing convention (sibling dir): `../Nexus-App-projektplaner-v2`.

If the skill suggests `.worktrees/projektplaner-v2` instead, accept that — it's the project user-instruction.

- [ ] **Step 2: Move spec + plan into the new worktree's working tree**

The spec file at `docs/superpowers/specs/2026-04-27-projektplaner-v2-status-snapshots-and-devops-design.md` and this plan file `docs/superpowers/plans/2026-04-27-projektplaner-v2-pr-a-status-snapshots.md` are currently in the main checkout (`fix/projektplaner-drag-perf` branch). Copy both into the worktree (they are not yet on `main`/`origin/main`):

```bash
cp "../RSM-Solution Nexus/Nexus-App/docs/superpowers/specs/2026-04-27-projektplaner-v2-status-snapshots-and-devops-design.md" docs/superpowers/specs/
cp "../RSM-Solution Nexus/Nexus-App/docs/superpowers/plans/2026-04-27-projektplaner-v2-pr-a-status-snapshots.md" docs/superpowers/plans/
cp "../RSM-Solution Nexus/Nexus-App/docs/superpowers/plans/2026-04-27-projektplaner-v2-pr-b-devops-decisions-risks.md" docs/superpowers/plans/
```

(Adapt paths to whatever the worktree sits at.)

- [ ] **Step 3: Verify**

```bash
git status
```

Expected: 3 new untracked files in `docs/superpowers/`.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-04-27-projektplaner-v2-status-snapshots-and-devops-design.md docs/superpowers/plans/2026-04-27-projektplaner-v2-pr-a-status-snapshots.md docs/superpowers/plans/2026-04-27-projektplaner-v2-pr-b-devops-decisions-risks.md
git commit -m "docs(projektplaner): spec + implementation plans for V2 (snapshots + devops)"
```

---

## Task 2: Migration 030 — `ProjectStatusSnapshots` table

**Files:**
- Create: `shared/lib/db/migrations/030_status_snapshots.sql`

- [ ] **Step 1: Write the migration**

```sql
-- 030_status_snapshots.sql
-- Append-only audit log of status reports. Each Speichern-Klick im Status-Tab
-- erzeugt eine Zeile. Edit/Delete sind weder im Repo noch in der API erlaubt
-- (Beweisdokument für Kunden-Diskussionen).

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ProjectStatusSnapshots')
BEGIN
  CREATE TABLE ProjectStatusSnapshots (
    id              BIGINT IDENTITY(1,1) PRIMARY KEY,
    project_id      UNIQUEIDENTIFIER NOT NULL,
    report_date     DATE NOT NULL,

    overall_status   NVARCHAR(10) NOT NULL,
    overall_note     NVARCHAR(MAX) NULL,
    schedule_status  NVARCHAR(10) NOT NULL,
    schedule_note    NVARCHAR(MAX) NULL,
    budget_status    NVARCHAR(10) NOT NULL,
    budget_note      NVARCHAR(MAX) NULL,
    scope_status     NVARCHAR(10) NOT NULL,
    scope_note       NVARCHAR(MAX) NULL,
    resources_status NVARCHAR(10) NOT NULL,
    resources_note   NVARCHAR(MAX) NULL,

    completed_bullets NVARCHAR(MAX) NULL,
    upcoming_bullets  NVARCHAR(MAX) NULL,

    created_by INT NOT NULL,
    created_at DATETIME2 NOT NULL CONSTRAINT DF_PSS_created_at DEFAULT GETUTCDATE(),

    ppt_blob_status  NVARCHAR(20) NOT NULL CONSTRAINT DF_PSS_blob_status DEFAULT 'pending',
    ppt_blob_path    NVARCHAR(500) NULL,
    ppt_render_error NVARCHAR(MAX) NULL,

    CONSTRAINT FK_PSS_Project FOREIGN KEY (project_id) REFERENCES Projects(id),
    CONSTRAINT FK_PSS_User    FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id)
  );

  CREATE INDEX IX_PSS_project_date ON ProjectStatusSnapshots(project_id, report_date DESC, created_at DESC);
  CREATE INDEX IX_PSS_blob_pending ON ProjectStatusSnapshots(ppt_blob_status) WHERE ppt_blob_status <> 'stored';
END
```

- [ ] **Step 2: Verify SQL is valid**

Open the file in your editor; check for syntax (semicolons, no missing commas).

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/migrations/030_status_snapshots.sql
git commit -m "feat(projektplaner): migration 030 — ProjectStatusSnapshots append-only audit table"
```

Note: the migration is *applied* on Prod via `/api/migrate` after PR A is merged + deployed (see Task 19). For local dev, apply it manually against the DB referenced in `.env.local` using Azure Data Studio or `sqlcmd`. Lokal nicht zwingend, da der Dev-Server gegen `nexus-prod` läuft (siehe CLAUDE.md "Lokal" → DB nexus-prod).

---

## Task 3: Add `@azure/storage-blob` dependency

**Files:**
- Modify: `package.json`, `package-lock.json`

- [ ] **Step 1: Install**

```bash
npm install @azure/storage-blob
```

(latest stable should be 12.x, e.g. `^12.27.0`).

- [ ] **Step 2: Verify**

```bash
grep "@azure/storage-blob" package.json
```

Expected: a line like `"@azure/storage-blob": "^12.x.y"` in `dependencies`.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore(deps): add @azure/storage-blob for Status-Snapshot blob persistence"
```

---

## Task 4: `shared/lib/services/blob-storage.ts` — Managed Identity Blob client

**Files:**
- Create: `shared/lib/services/blob-storage.ts`

- [ ] **Step 1: Write the lib**

```ts
import {
  BlobServiceClient,
  BlobSASPermissions,
  generateBlobSASQueryParameters,
} from "@azure/storage-blob";
import { DefaultAzureCredential } from "@azure/identity";

let serviceClient: BlobServiceClient | null = null;

function client(): BlobServiceClient {
  if (serviceClient) return serviceClient;
  const account = process.env.AZURE_STORAGE_ACCOUNT_NAME;
  if (!account) {
    throw new Error("AZURE_STORAGE_ACCOUNT_NAME not set");
  }
  serviceClient = new BlobServiceClient(
    `https://${account}.blob.core.windows.net`,
    new DefaultAzureCredential(),
  );
  return serviceClient;
}

export async function uploadBuffer(
  container: string,
  path: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  const c = client().getContainerClient(container);
  await c.createIfNotExists();
  const blob = c.getBlockBlobClient(path);
  await blob.uploadData(buffer, {
    blobHTTPHeaders: { blobContentType: contentType },
  });
}

export async function getDownloadUrl(
  container: string,
  path: string,
  ttlMinutes = 5,
): Promise<string> {
  const svc = client();
  const c = svc.getContainerClient(container);
  const blob = c.getBlockBlobClient(path);

  const startsOn = new Date(Date.now() - 60 * 1000); // 1 min skew
  const expiresOn = new Date(Date.now() + ttlMinutes * 60 * 1000);

  const userDelegationKey = await svc.getUserDelegationKey(startsOn, expiresOn);

  const sas = generateBlobSASQueryParameters(
    {
      containerName: container,
      blobName: path,
      permissions: BlobSASPermissions.parse("r"),
      startsOn,
      expiresOn,
    },
    userDelegationKey,
    svc.accountName,
  );

  return `${blob.url}?${sas.toString()}`;
}

export async function deleteBlob(container: string, path: string): Promise<void> {
  const c = client().getContainerClient(container);
  await c.deleteBlob(path, { deleteSnapshots: "include" });
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors. (If this is slow on large repos, narrow with `npx tsc --noEmit -p tsconfig.json` and look only for errors mentioning `blob-storage.ts`.)

- [ ] **Step 3: Commit**

```bash
git add shared/lib/services/blob-storage.ts
git commit -m "feat(infra): blob-storage lib with Managed Identity + SAS download URLs"
```

---

## Task 5: Add `ProjectStatusSnapshot` type

**Files:**
- Modify: `features/projektplaner/types/index.ts`

- [ ] **Step 1: Read current types file**

Open `features/projektplaner/types/index.ts`. Look for the existing `ProjectWeeklyStatus` interface near the bottom.

- [ ] **Step 2: Add new interface right after `ProjectWeeklyStatus`**

```ts
export type PptBlobStatus = "pending" | "stored" | "failed";

export interface ProjectStatusSnapshot {
  id: number;
  project_id: string;
  report_date: string; // ISO date YYYY-MM-DD

  overall_status: TrafficLight;
  overall_note: string | null;
  schedule_status: TrafficLight;
  schedule_note: string | null;
  budget_status: TrafficLight;
  budget_note: string | null;
  scope_status: TrafficLight;
  scope_note: string | null;
  resources_status: TrafficLight;
  resources_note: string | null;

  completed_bullets: string[];
  upcoming_bullets: string[];

  created_by: number;
  created_at: string; // ISO datetime

  ppt_blob_status: PptBlobStatus;
  ppt_blob_path: string | null;
  ppt_render_error: string | null;

  // populated only on detail endpoints when ppt_blob_status === "stored"
  ppt_download_url?: string;

  // populated when joined with WorkspaceUsers (Display-Name for UI)
  created_by_display_name?: string | null;
}
```

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add features/projektplaner/types/index.ts
git commit -m "feat(projektplaner): ProjectStatusSnapshot type"
```

---

## Task 6: `snapshots-repo.ts` — append-only repo

**Files:**
- Create: `features/projektplaner/lib/db/snapshots-repo.ts`

- [ ] **Step 1: Write the repo**

```ts
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type {
  ProjectStatusSnapshot,
  PptBlobStatus,
} from "../../types";
import type { TrafficLight } from "../../types";

function toIsoDate(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function toIsoDateTime(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function parseBullets(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x));
  if (typeof v === "string" && v.length > 0) {
    try {
      const j = JSON.parse(v);
      return Array.isArray(j) ? j.map((x) => String(x)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapRow(r: Record<string, unknown>): ProjectStatusSnapshot {
  return {
    id: Number(r.id),
    project_id: String(r.project_id),
    report_date: toIsoDate(r.report_date),
    overall_status: r.overall_status as TrafficLight,
    overall_note: (r.overall_note as string | null) ?? null,
    schedule_status: r.schedule_status as TrafficLight,
    schedule_note: (r.schedule_note as string | null) ?? null,
    budget_status: r.budget_status as TrafficLight,
    budget_note: (r.budget_note as string | null) ?? null,
    scope_status: r.scope_status as TrafficLight,
    scope_note: (r.scope_note as string | null) ?? null,
    resources_status: r.resources_status as TrafficLight,
    resources_note: (r.resources_note as string | null) ?? null,
    completed_bullets: parseBullets(r.completed_bullets),
    upcoming_bullets: parseBullets(r.upcoming_bullets),
    created_by: Number(r.created_by),
    created_at: toIsoDateTime(r.created_at),
    ppt_blob_status: (r.ppt_blob_status as PptBlobStatus) ?? "pending",
    ppt_blob_path: (r.ppt_blob_path as string | null) ?? null,
    ppt_render_error: (r.ppt_render_error as string | null) ?? null,
    created_by_display_name: (r.display_name as string | null) ?? null,
  };
}

const SELECT_WITH_USER = `
  SELECT s.id, s.project_id, s.report_date,
         s.overall_status, s.overall_note,
         s.schedule_status, s.schedule_note,
         s.budget_status, s.budget_note,
         s.scope_status, s.scope_note,
         s.resources_status, s.resources_note,
         s.completed_bullets, s.upcoming_bullets,
         s.created_by, s.created_at,
         s.ppt_blob_status, s.ppt_blob_path, s.ppt_render_error,
         u.display_name
  FROM ProjectStatusSnapshots s
  LEFT JOIN WorkspaceUsers u ON u.id = s.created_by
`;

export interface SnapshotInsertData {
  overall_status: TrafficLight;
  overall_note: string | null;
  schedule_status: TrafficLight;
  schedule_note: string | null;
  budget_status: TrafficLight;
  budget_note: string | null;
  scope_status: TrafficLight;
  scope_note: string | null;
  resources_status: TrafficLight;
  resources_note: string | null;
  completed_bullets: string[];
  upcoming_bullets: string[];
}

/**
 * Insert a new immutable snapshot. Returns the new id.
 *
 * IMPORTANT: meant to be called inside an existing transaction (passed-in
 * `request` from `pool.transaction()`). For a stand-alone insert, callers can
 * create their own transaction.
 */
export async function insertSnapshot(
  request: sql.Request,
  projectId: string,
  reportDate: string,
  createdBy: number,
  data: SnapshotInsertData,
): Promise<number> {
  const res = await request
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("rd", sql.Date, reportDate)
    .input("os", sql.NVarChar, data.overall_status)
    .input("on", sql.NVarChar, data.overall_note)
    .input("ss", sql.NVarChar, data.schedule_status)
    .input("sn", sql.NVarChar, data.schedule_note)
    .input("bs", sql.NVarChar, data.budget_status)
    .input("bn", sql.NVarChar, data.budget_note)
    .input("scs", sql.NVarChar, data.scope_status)
    .input("scn", sql.NVarChar, data.scope_note)
    .input("rs", sql.NVarChar, data.resources_status)
    .input("rn", sql.NVarChar, data.resources_note)
    .input("cb", sql.NVarChar, JSON.stringify(data.completed_bullets ?? []))
    .input("ub", sql.NVarChar, JSON.stringify(data.upcoming_bullets ?? []))
    .input("creator", sql.Int, createdBy)
    .query(`INSERT INTO ProjectStatusSnapshots (
              project_id, report_date,
              overall_status, overall_note, schedule_status, schedule_note,
              budget_status, budget_note, scope_status, scope_note,
              resources_status, resources_note,
              completed_bullets, upcoming_bullets, created_by
            ) OUTPUT inserted.id
            VALUES (@pid, @rd, @os, @on, @ss, @sn, @bs, @bn, @scs, @scn, @rs, @rn, @cb, @ub, @creator)`);
  return Number(res.recordset[0].id);
}

export async function listSnapshots(
  projectId: string,
  opts: { limit?: number } = {},
): Promise<ProjectStatusSnapshot[]> {
  const pool = await getPool();
  const r = pool.request().input("pid", sql.UniqueIdentifier, projectId);
  const limit = opts.limit ? `TOP (${Number(opts.limit)})` : "";
  const res = await r.query(`SELECT ${limit} *
                             FROM (${SELECT_WITH_USER}) sub
                             WHERE project_id = @pid
                             ORDER BY report_date DESC, created_at DESC`);
  return res.recordset.map(mapRow);
}

export async function getSnapshot(
  snapshotId: number,
): Promise<ProjectStatusSnapshot | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("sid", sql.BigInt, snapshotId)
    .query(`${SELECT_WITH_USER} WHERE s.id = @sid`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

/**
 * UPDATE limited to the blob-lifecycle columns. NOT a snapshot edit.
 */
export async function updateBlobStatus(
  snapshotId: number,
  status: PptBlobStatus,
  blobPath: string | null,
  errorMessage: string | null,
): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("sid", sql.BigInt, snapshotId)
    .input("st", sql.NVarChar, status)
    .input("bp", sql.NVarChar, blobPath)
    .input("err", sql.NVarChar, errorMessage)
    .query(`UPDATE ProjectStatusSnapshots
            SET ppt_blob_status=@st, ppt_blob_path=@bp, ppt_render_error=@err
            WHERE id=@sid`);
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/lib/db/snapshots-repo.ts
git commit -m "feat(projektplaner): snapshots-repo (append-only insert + read + blob-status update)"
```

---

## Task 7: Extend `weekly-status-repo.upsertStatus()` to write a snapshot

**Files:**
- Modify: `features/projektplaner/lib/db/weekly-status-repo.ts`

- [ ] **Step 1: Replace `upsertStatus` body with transactional version**

The current `upsertStatus` ends with `await pool.request()...query(MERGE...)`. Refactor to use `sql.Transaction`:

```ts
// at top, add import:
import { insertSnapshot, type SnapshotInsertData } from "./snapshots-repo";

// new return type:
export interface UpsertResult {
  status: ProjectWeeklyStatus;
  snapshotId: number;
}

// replace upsertStatus implementation:
export async function upsertStatus(
  projectId: string,
  reportDate: string,
  createdBy: number,
  data: WeeklyStatusData,
): Promise<UpsertResult> {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  let snapshotId: number;
  try {
    const mergeReq = new sql.Request(tx);
    await mergeReq
      .input("pid", sql.UniqueIdentifier, projectId)
      .input("rd", sql.Date, reportDate)
      .input("os", sql.NVarChar, data.overall_status)
      .input("on", sql.NVarChar, data.overall_note ?? null)
      .input("ss", sql.NVarChar, data.schedule_status)
      .input("sn", sql.NVarChar, data.schedule_note ?? null)
      .input("bs", sql.NVarChar, data.budget_status)
      .input("bn", sql.NVarChar, data.budget_note ?? null)
      .input("scs", sql.NVarChar, data.scope_status)
      .input("scn", sql.NVarChar, data.scope_note ?? null)
      .input("rs", sql.NVarChar, data.resources_status)
      .input("rn", sql.NVarChar, data.resources_note ?? null)
      .input("cb", sql.NVarChar, JSON.stringify(data.completed_bullets ?? []))
      .input("ub", sql.NVarChar, JSON.stringify(data.upcoming_bullets ?? []))
      .input("creator", sql.Int, createdBy)
      .query(`MERGE ProjectWeeklyStatus t USING (SELECT @pid pid, @rd rd) s
              ON t.project_id = s.pid AND t.report_date = s.rd
              WHEN MATCHED THEN UPDATE SET
                overall_status=@os, overall_note=@on, schedule_status=@ss, schedule_note=@sn,
                budget_status=@bs, budget_note=@bn, scope_status=@scs, scope_note=@scn,
                resources_status=@rs, resources_note=@rn,
                completed_bullets=@cb, upcoming_bullets=@ub, updated_at=GETUTCDATE()
              WHEN NOT MATCHED THEN INSERT (project_id, report_date, overall_status, overall_note, schedule_status, schedule_note,
                budget_status, budget_note, scope_status, scope_note, resources_status, resources_note,
                completed_bullets, upcoming_bullets, created_by)
                VALUES (@pid, @rd, @os, @on, @ss, @sn, @bs, @bn, @scs, @scn, @rs, @rn, @cb, @ub, @creator);`);

    const snapData: SnapshotInsertData = {
      overall_status: data.overall_status,
      overall_note: data.overall_note ?? null,
      schedule_status: data.schedule_status,
      schedule_note: data.schedule_note ?? null,
      budget_status: data.budget_status,
      budget_note: data.budget_note ?? null,
      scope_status: data.scope_status,
      scope_note: data.scope_note ?? null,
      resources_status: data.resources_status,
      resources_note: data.resources_note ?? null,
      completed_bullets: data.completed_bullets ?? [],
      upcoming_bullets: data.upcoming_bullets ?? [],
    };
    const snapReq = new sql.Request(tx);
    snapshotId = await insertSnapshot(snapReq, projectId, reportDate, createdBy, snapData);

    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }

  const saved = await getStatus(projectId, reportDate);
  if (!saved) throw new Error("Failed to load saved weekly status");
  return { status: saved, snapshotId };
}
```

- [ ] **Step 2: Update PUT-route caller signature**

Edit `app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/route.ts` line ~117:

```ts
// before:
//   const result = await upsertStatus(id, reportDate, me.id, data);
//   return NextResponse.json({ status: result });
// after:
const { status, snapshotId } = await upsertStatus(id, reportDate, me.id, data);
return NextResponse.json({ status, snapshotId });
```

(Wir setzen den Async-Render im nächsten Task drauf.)

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 4: Manual smoke test**

Start dev server, log in, open `/de/projektplaner/projekte/[any-existing-projekt]`, go to Status-Tab, click "Speichern". In DB:

```sql
SELECT TOP 1 * FROM ProjectStatusSnapshots ORDER BY id DESC;
```

Expected: a new row exists with `ppt_blob_status='pending'` (Blob-Render kommt im nächsten Task; row sollte trotzdem da sein).

- [ ] **Step 5: Commit**

```bash
git add features/projektplaner/lib/db/weekly-status-repo.ts app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/route.ts
git commit -m "feat(projektplaner): weekly-status save inserts immutable snapshot in same tx"
```

---

## Task 8: PPT render-and-store job

**Files:**
- Create: `features/projektplaner/lib/render-ppt-job.ts`

- [ ] **Step 1: Write the job**

```ts
import { generatePptx } from "./export/pptx-generator";
import { getProject } from "./db/projects-repo";
import { listPhases } from "./db/phases-repo";
import { listMilestones } from "./db/milestones-repo";
import { listDecisions } from "./db/decisions-repo";
import { listRisks } from "./db/risks-repo";
import { getSnapshot, updateBlobStatus } from "./db/snapshots-repo";
import { getStatus } from "./db/weekly-status-repo";
import { uploadBuffer } from "@/shared/lib/services/blob-storage";

export const PPT_BLOB_CONTAINER = "weekly-status-reports";
const PPT_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

function blobPathFor(projectId: string, snapshotId: number): string {
  return `weekly-status/${projectId}/${snapshotId}.pptx`;
}

/**
 * Render a PPT for the given snapshot and upload it to Blob.
 *
 * Limitation (M1): the generator pulls *current* phases/milestones/decisions/
 * risks data — for the initial render right after save this is identical to
 * the moment of save. For a *retry* days later, the snapshot's ampeln/bullets
 * remain frozen (read from snapshot data) but surrounding lists may have
 * drifted. This is acknowledged and documented in the spec.
 */
export async function renderAndStorePpt(snapshotId: number): Promise<void> {
  const snap = await getSnapshot(snapshotId);
  if (!snap) {
    throw new Error(`Snapshot ${snapshotId} not found`);
  }

  try {
    const project = await getProject(snap.project_id);
    if (!project) throw new Error(`Project ${snap.project_id} not found`);

    // The PPT generator wants a ProjectWeeklyStatus, not a Snapshot. They
    // share all status fields — adapt without losing snapshot identity:
    const statusForRender = await getStatus(snap.project_id, snap.report_date);
    if (!statusForRender) {
      // Should never happen — upsertStatus + insertSnapshot are atomic.
      throw new Error("Weekly status row missing for snapshot");
    }
    // Override fields with the snapshot's frozen values (safer than relying
    // on the live ProjectWeeklyStatus row, which could be re-overwritten by
    // a later save):
    const status = {
      ...statusForRender,
      overall_status: snap.overall_status,
      overall_note: snap.overall_note,
      schedule_status: snap.schedule_status,
      schedule_note: snap.schedule_note,
      budget_status: snap.budget_status,
      budget_note: snap.budget_note,
      scope_status: snap.scope_status,
      scope_note: snap.scope_note,
      resources_status: snap.resources_status,
      resources_note: snap.resources_note,
      completed_bullets: snap.completed_bullets,
      upcoming_bullets: snap.upcoming_bullets,
    };

    const [phases, milestones, decisionsOpen, decisionsClosed, risksOpen] =
      await Promise.all([
        listPhases(snap.project_id),
        listMilestones(snap.project_id),
        listDecisions(snap.project_id, "open"),
        listDecisions(snap.project_id, "closed"),
        listRisks(snap.project_id, "open"),
      ]);

    const buf = await generatePptx({
      project,
      customer_name: project.customer_name,
      phases,
      milestones,
      status,
      decisionsOpen,
      decisionsClosed,
      risksOpen,
      activities: [],
    });

    const blobPath = blobPathFor(snap.project_id, snap.id);
    await uploadBuffer(PPT_BLOB_CONTAINER, blobPath, buf, PPT_CONTENT_TYPE);

    await updateBlobStatus(snap.id, "stored", blobPath, null);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`renderAndStorePpt(${snapshotId}) failed:`, msg);
    await updateBlobStatus(snap.id, "failed", null, msg);
    throw err;
  }
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/lib/render-ppt-job.ts
git commit -m "feat(projektplaner): renderAndStorePpt job (snapshot → blob, idempotent)"
```

---

## Task 9: Wire async render after PUT response

**Files:**
- Modify: `app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/route.ts`

- [ ] **Step 1: Fire-and-forget after the response**

Replace the PUT handler's bottom (the lines added in Task 7 step 2):

```ts
// new import at top:
import { renderAndStorePpt } from "@/features/projektplaner/lib/render-ppt-job";

// at the end of PUT, replace the existing return:
const { status, snapshotId } = await upsertStatus(id, reportDate, me.id, data);

// Fire-and-forget on Azure App Service: the Node process keeps running and
// the promise gets to complete after the response is flushed.
renderAndStorePpt(snapshotId).catch((err) => {
  console.error(`background PPT render failed for snapshot ${snapshotId}:`, err);
});

return NextResponse.json({ status, snapshotId });
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Manual smoke (only after Storage Account is provisioned — see Task 18)**

If the storage account is not yet provisioned:
- The save will succeed (DB transaction is decoupled).
- The fire-and-forget `renderAndStorePpt` will fail with `AZURE_STORAGE_ACCOUNT_NAME not set` (or auth error against a non-existent account).
- DB-Snapshot row will end up with `ppt_blob_status='failed'`, `ppt_render_error` populated. That's fine for now.

After provisioning + env-var set: save → DB has snapshot with `ppt_blob_status='stored'` and `ppt_blob_path='weekly-status/<id>/<snap-id>.pptx'`.

- [ ] **Step 4: Commit**

```bash
git add app/api/projektplaner/projekte/[id]/weekly-status/[reportDate]/route.ts
git commit -m "feat(projektplaner): trigger async PPT render after weekly-status save"
```

---

## Task 10: GET `/snapshots` — list endpoint

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/snapshots/route.ts`

- [ ] **Step 1: Write the route**

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listSnapshots } from "@/features/projektplaner/lib/db/snapshots-repo";
import { canReadProject } from "@/features/projektplaner/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canReadProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const snapshots = await listSnapshots(id);
  return NextResponse.json({ snapshots });
}
```

- [ ] **Step 2: Manual smoke**

`curl -b "<session-cookie>" http://localhost:3000/api/projektplaner/projekte/<id>/snapshots`

Expected: `{ "snapshots": [ ... ] }` (after at least one save). Each row has fields incl. `created_by_display_name`.

- [ ] **Step 3: Commit**

```bash
git add app/api/projektplaner/projekte/[id]/snapshots/route.ts
git commit -m "feat(projektplaner): GET /snapshots — list status-history snapshots"
```

---

## Task 11: GET `/snapshots/[snapshotId]` — detail with SAS URL

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/snapshots/[snapshotId]/route.ts`

- [ ] **Step 1: Write the route**

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { getSnapshot } from "@/features/projektplaner/lib/db/snapshots-repo";
import { canReadProject } from "@/features/projektplaner/lib/rbac";
import { getDownloadUrl } from "@/shared/lib/services/blob-storage";
import { PPT_BLOB_CONTAINER } from "@/features/projektplaner/lib/render-ppt-job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; snapshotId: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, snapshotId } = await params;
  const sid = Number(snapshotId);
  if (!Number.isFinite(sid)) {
    return NextResponse.json({ error: "bad snapshotId" }, { status: 400 });
  }

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canReadProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const snap = await getSnapshot(sid);
  if (!snap || snap.project_id !== id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  if (snap.ppt_blob_status === "stored" && snap.ppt_blob_path) {
    try {
      snap.ppt_download_url = await getDownloadUrl(
        PPT_BLOB_CONTAINER,
        snap.ppt_blob_path,
        5,
      );
    } catch (err) {
      console.error("SAS URL generation failed:", err);
      // do not fail the whole request — UI shows snapshot data without download
    }
  }

  return NextResponse.json({ snapshot: snap });
}
```

- [ ] **Step 2: Manual smoke**

`curl -b "<session>" http://localhost:3000/api/projektplaner/projekte/<id>/snapshots/<snap-id>`

Expected: `{ "snapshot": { ..., "ppt_download_url": "https://..." } }` if blob is stored, else without `ppt_download_url`.

- [ ] **Step 3: Commit**

```bash
git add app/api/projektplaner/projekte/[id]/snapshots/[snapshotId]/route.ts
git commit -m "feat(projektplaner): GET /snapshots/[id] — single snapshot + SAS download"
```

---

## Task 12: POST `/snapshots/[snapshotId]/render-ppt` — retry endpoint

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/snapshots/[snapshotId]/render-ppt/route.ts`

- [ ] **Step 1: Write the route**

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { getSnapshot } from "@/features/projektplaner/lib/db/snapshots-repo";
import { canEditStatus } from "@/features/projektplaner/lib/rbac";
import { renderAndStorePpt } from "@/features/projektplaner/lib/render-ppt-job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string; snapshotId: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, snapshotId } = await params;
  const sid = Number(snapshotId);
  if (!Number.isFinite(sid)) return NextResponse.json({ error: "bad snapshotId" }, { status: 400 });

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditStatus(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const snap = await getSnapshot(sid);
  if (!snap || snap.project_id !== id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  try {
    await renderAndStorePpt(sid);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: "render failed", detail: msg }, { status: 500 });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add "app/api/projektplaner/projekte/[id]/snapshots/[snapshotId]/render-ppt/route.ts"
git commit -m "feat(projektplaner): POST retry render-ppt for failed/pending snapshots"
```

---

## Task 13: PDF history exporter

**Files:**
- Create: `features/projektplaner/lib/render-history-pdf.ts`
- Create: `app/api/projektplaner/projekte/[id]/snapshots/export-history/route.ts`

- [ ] **Step 1: Write the renderer**

```ts
// features/projektplaner/lib/render-history-pdf.ts
import puppeteer from "puppeteer";
import type { Project, ProjectStatusSnapshot } from "../types";
import { isoWeek } from "./weeks";

const TEMPLATE_VERSION = "v1.0";

function escapeHtml(s: string | null | undefined): string {
  if (!s) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function dot(status: string): string {
  const color = status === "green" ? "#22c55e" : status === "yellow" ? "#eab308" : status === "red" ? "#ef4444" : "#9ca3af";
  return `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${color};vertical-align:middle"></span>`;
}

function bullets(arr: string[]): string {
  if (!arr || arr.length === 0) return `<div style="color:#888;font-style:italic">Keine Einträge</div>`;
  return `<ul>${arr.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`;
}

function snapshotPage(s: ProjectStatusSnapshot): string {
  const kw = `KW ${String(isoWeek(s.report_date)).padStart(2, "0")} (${s.report_date.slice(0, 4)})`;
  const created = new Date(s.created_at).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  return `
    <section class="snapshot-page">
      <header class="snap-header">
        <h2>${kw} · ${s.report_date}</h2>
        <div class="snap-meta">
          Erfasst: ${created} · durch ${escapeHtml(s.created_by_display_name ?? "user " + s.created_by)} · Snapshot #${s.id}
        </div>
      </header>
      <table class="ampeln">
        <tr><td>${dot(s.overall_status)} <strong>Overall</strong></td><td>${escapeHtml(s.overall_note)}</td></tr>
        <tr><td>${dot(s.schedule_status)} <strong>Schedule</strong></td><td>${escapeHtml(s.schedule_note)}</td></tr>
        <tr><td>${dot(s.budget_status)} <strong>Budget</strong></td><td>${escapeHtml(s.budget_note)}</td></tr>
        <tr><td>${dot(s.scope_status)} <strong>Scope</strong></td><td>${escapeHtml(s.scope_note)}</td></tr>
        <tr><td>${dot(s.resources_status)} <strong>Resources</strong></td><td>${escapeHtml(s.resources_note)}</td></tr>
      </table>
      <div class="bullets-grid">
        <div><h3>Completed this week</h3>${bullets(s.completed_bullets)}</div>
        <div><h3>Upcoming next week</h3>${bullets(s.upcoming_bullets)}</div>
      </div>
    </section>
  `;
}

export async function renderHistoryPdf(
  project: Project,
  customerName: string | null,
  snapshots: ProjectStatusSnapshot[],
  generatedBy: string,
): Promise<Buffer> {
  const generatedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
  const totalSnaps = snapshots.length;
  const dateRange = totalSnaps === 0
    ? "—"
    : `${snapshots[snapshots.length - 1].report_date} bis ${snapshots[0].report_date}`;

  const cover = `
    <section class="cover">
      <h1>${escapeHtml(project.name)}</h1>
      <h2>Status-Historie · vollständig</h2>
      <table class="cover-meta">
        <tr><td>Kunde</td><td>${escapeHtml(customerName ?? "Internal")}</td></tr>
        <tr><td>Anzahl Snapshots</td><td>${totalSnaps}</td></tr>
        <tr><td>KW-Range</td><td>${dateRange}</td></tr>
        <tr><td>Erzeugt am</td><td>${generatedAt} UTC durch ${escapeHtml(generatedBy)}</td></tr>
        <tr><td>Template</td><td>${TEMPLATE_VERSION}</td></tr>
      </table>
      <p class="audit-note">Dieses Dokument wurde unverändert aus den unveränderlichen Status-Snapshots erzeugt.
      Jeder Snapshot ist mit Autor und Zeitstempel signiert. Edits an Snapshots sind im System nicht möglich.</p>
    </section>
  `;

  const pages = snapshots.map(snapshotPage).join("\n");

  const html = `
    <!doctype html>
    <html lang="de">
      <head>
        <meta charset="utf-8" />
        <title>Status-Historie ${escapeHtml(project.name)}</title>
        <style>
          @page { size: A4; margin: 18mm; }
          body { font-family: -apple-system, system-ui, "Segoe UI", Helvetica, Arial, sans-serif; color: #111; font-size: 11pt; line-height: 1.4; }
          h1 { font-size: 22pt; margin-bottom: 4pt; }
          h2 { font-size: 14pt; margin-top: 0; color: #444; }
          h3 { font-size: 11pt; margin: 8pt 0 4pt; }
          .cover { page-break-after: always; }
          .cover-meta td { padding: 3pt 8pt 3pt 0; vertical-align: top; }
          .cover-meta tr td:first-child { color: #666; width: 35mm; }
          .audit-note { margin-top: 12pt; font-style: italic; color: #555; }
          .snapshot-page { page-break-after: always; }
          .snap-header h2 { font-size: 16pt; margin-bottom: 2pt; }
          .snap-meta { color: #666; font-size: 9pt; margin-bottom: 8pt; }
          .ampeln { width: 100%; border-collapse: collapse; margin: 8pt 0; }
          .ampeln td { padding: 4pt 8pt; border-bottom: 1px solid #eee; vertical-align: top; }
          .ampeln td:first-child { width: 35mm; }
          .bullets-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; margin-top: 8pt; }
          ul { margin: 4pt 0 4pt 16pt; padding: 0; }
          li { margin-bottom: 2pt; }
          footer.page-footer { position: fixed; bottom: 6mm; left: 0; right: 0; font-size: 8pt; color: #888; text-align: center; }
        </style>
      </head>
      <body>
        ${cover}
        ${pages}
      </body>
    </html>
  `;

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: `<div></div>`,
      footerTemplate: `<div style="font-size:7pt;color:#888;width:100%;text-align:center;margin:0 18mm">
        Status-Historie · ${escapeHtml(project.name)} · Template ${TEMPLATE_VERSION} · Seite <span class="pageNumber"></span>/<span class="totalPages"></span>
      </div>`,
      margin: { top: "20mm", bottom: "18mm", left: "18mm", right: "18mm" },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
```

- [ ] **Step 2: Write the route**

```ts
// app/api/projektplaner/projekte/[id]/snapshots/export-history/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listSnapshots } from "@/features/projektplaner/lib/db/snapshots-repo";
import { canReadProject } from "@/features/projektplaner/lib/rbac";
import { renderHistoryPdf } from "@/features/projektplaner/lib/render-history-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canReadProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const snapshots = await listSnapshots(id);
  const buf = await renderHistoryPdf(
    project,
    project.customer_name,
    snapshots,
    me.display_name ?? me.email ?? "user",
  );

  const slug = project.name.replace(/[^a-zA-Z0-9]/g, "_");
  const today = new Date().toISOString().slice(0, 10);
  const body = new Uint8Array(buf);
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="status-history-${slug}-${today}.pdf"`,
    },
  });
}
```

- [ ] **Step 3: Manual smoke**

```bash
curl -b "<session>" -X POST http://localhost:3000/api/projektplaner/projekte/<id>/snapshots/export-history -o /tmp/history.pdf
```

Expected: a valid PDF file, opens with cover page and one page per snapshot.

- [ ] **Step 4: Commit**

```bash
git add features/projektplaner/lib/render-history-pdf.ts "app/api/projektplaner/projekte/[id]/snapshots/export-history/route.ts"
git commit -m "feat(projektplaner): POST /snapshots/export-history — full PDF audit log"
```

---

## Task 14: `status-history-grid.tsx` mini-table component

**Files:**
- Create: `features/projektplaner/components/status-history-grid.tsx`

- [ ] **Step 1: Write the component**

```tsx
"use client";

import { useState, useMemo } from "react";
import type { ProjectStatusSnapshot, TrafficLight } from "../types";
import { isoWeek } from "../lib/weeks";

interface KwGroup {
  reportDate: string;
  kwLabel: string;
  latest: ProjectStatusSnapshot;
  count: number;
}

function groupByKw(snapshots: ProjectStatusSnapshot[]): KwGroup[] {
  const map = new Map<string, ProjectStatusSnapshot[]>();
  for (const s of snapshots) {
    const arr = map.get(s.report_date) ?? [];
    arr.push(s);
    map.set(s.report_date, arr);
  }
  const groups: KwGroup[] = [];
  for (const [reportDate, arr] of map) {
    arr.sort((a, b) => b.created_at.localeCompare(a.created_at));
    groups.push({
      reportDate,
      kwLabel: `KW ${String(isoWeek(reportDate)).padStart(2, "0")}`,
      latest: arr[0],
      count: arr.length,
    });
  }
  groups.sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  return groups;
}

const DOT: Record<TrafficLight, string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-400",
  red: "bg-red-500",
};

export function StatusHistoryGrid({
  snapshots,
  projectId,
  onCellClick,
  onExportPdf,
  exporting,
}: {
  snapshots: ProjectStatusSnapshot[];
  projectId: string;
  onCellClick: (reportDate: string) => void;
  onExportPdf: () => void;
  exporting: boolean;
}) {
  const [showAll, setShowAll] = useState(false);

  const allGroups = useMemo(() => groupByKw(snapshots), [snapshots]);
  const groups = showAll ? allGroups : allGroups.slice(0, 12);

  if (allGroups.length === 0) {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] p-4 text-base text-white/60">
        Noch keine Snapshots — der erste Save dieser Woche legt einen an.
      </div>
    );
  }

  const rows: { key: keyof Pick<ProjectStatusSnapshot, "overall_status" | "schedule_status" | "budget_status" | "scope_status" | "resources_status">; label: string }[] = [
    { key: "overall_status", label: "Overall" },
    { key: "schedule_status", label: "Schedule" },
    { key: "budget_status", label: "Budget" },
    { key: "scope_status", label: "Scope" },
    { key: "resources_status", label: "Resources" },
  ];

  return (
    <div className="rounded border border-[#2d3136] bg-[#1a1d21] p-4 space-y-3">
      <div className="flex items-center gap-3 flex-wrap">
        <h3 className="text-base font-semibold text-white">Status-Verlauf</h3>
        <span className="text-sm text-white/50">{allGroups.length} KW · {snapshots.length} Snapshots</span>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="px-3 py-1 text-sm border border-[#2d3136] text-white/80 hover:bg-white/5 rounded"
        >
          {showAll ? "Letzte 12 KW" : "Vollständige Historie"}
        </button>
        <button
          type="button"
          onClick={onExportPdf}
          disabled={exporting}
          className="px-3 py-1 text-sm bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900 disabled:text-white/50 text-white rounded"
        >
          {exporting ? "Erzeuge PDF…" : "Historie als PDF"}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="border-collapse">
          <thead>
            <tr>
              <th className="text-left text-xs font-medium text-white/60 px-2 py-1 sticky left-0 bg-[#1a1d21] z-10 min-w-[100px]">Ampel</th>
              {groups.map((g) => (
                <th
                  key={g.reportDate}
                  className="text-xs font-medium text-white/60 px-2 py-1 whitespace-nowrap"
                  title={g.reportDate}
                >
                  {g.kwLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="text-sm text-white/80 px-2 py-1 sticky left-0 bg-[#1a1d21] z-10">{r.label}</td>
                {groups.map((g) => {
                  const status = g.latest[r.key];
                  return (
                    <td key={g.reportDate} className="px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => onCellClick(g.reportDate)}
                        className="relative inline-flex items-center justify-center w-6 h-6 hover:ring-2 hover:ring-white/30 rounded-full"
                        title={`${r.label} ${status} · KW ${g.kwLabel} · ${g.count} Snapshot(s)`}
                      >
                        <span className={`block w-3.5 h-3.5 rounded-full ${DOT[status]}`} />
                        {g.count > 1 && (
                          <span className="absolute -top-1 -right-1 text-[9px] font-bold text-white/80 bg-[#0B1120] rounded-full px-1 leading-tight">
                            ↻{g.count}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/components/status-history-grid.tsx
git commit -m "feat(projektplaner): status-history-grid — KW × Ampel mini-table"
```

---

## Task 15: `status-snapshot-drawer.tsx` drilldown drawer

**Files:**
- Create: `features/projektplaner/components/status-snapshot-drawer.tsx`

- [ ] **Step 1: Write the component**

```tsx
"use client";

import { useEffect, useState, useCallback } from "react";
import type { ProjectStatusSnapshot, TrafficLight } from "../types";
import { isoWeek } from "../lib/weeks";

const DOT_BG: Record<TrafficLight, string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-400",
  red: "bg-red-500",
};

function formatDate(iso: string): string {
  return new Date(iso).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function AmpelRow({ label, status, note }: { label: string; status: TrafficLight; note: string | null }) {
  return (
    <div className="flex items-start gap-3 py-1.5 border-b border-[#2d3136] last:border-0">
      <span className={`mt-1.5 w-3 h-3 rounded-full ${DOT_BG[status]} shrink-0`} />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-white/90">{label}</div>
        {note && <div className="text-sm text-white/60 mt-0.5 break-words">{note}</div>}
      </div>
    </div>
  );
}

function PptStatus({
  snap,
  canRetry,
  onRetry,
  retrying,
}: {
  snap: ProjectStatusSnapshot;
  canRetry: boolean;
  onRetry: () => void;
  retrying: boolean;
}) {
  if (snap.ppt_blob_status === "stored" && snap.ppt_download_url) {
    return (
      <a
        href={snap.ppt_download_url}
        target="_blank"
        rel="noreferrer"
        className="inline-block text-sm text-blue-400 hover:text-blue-300 underline"
      >
        📄 PPT herunterladen
      </a>
    );
  }
  if (snap.ppt_blob_status === "pending") {
    return <span className="text-sm text-white/60 italic">PPT wird erstellt…</span>;
  }
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-red-400">PPT-Erstellung fehlgeschlagen</span>
      {canRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="px-2 py-0.5 text-xs border border-[#2d3136] text-white/80 hover:bg-white/5 rounded disabled:opacity-50"
        >
          {retrying ? "Retry…" : "Retry"}
        </button>
      )}
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  projectId: string;
  reportDate: string | null;
  canEdit: boolean;
}

export function StatusSnapshotDrawer({ open, onClose, projectId, reportDate, canEdit }: Props) {
  const [snapshots, setSnapshots] = useState<ProjectStatusSnapshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!reportDate) return;
    setError(null);
    setSnapshots(null);
    try {
      const res = await fetch(`/api/projektplaner/projekte/${projectId}/snapshots`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      const all = (j.snapshots ?? []) as ProjectStatusSnapshot[];
      const forKw = all.filter((s) => s.report_date === reportDate);
      // for each one, fetch detail to get SAS url
      const detailed = await Promise.all(
        forKw.map(async (s) => {
          const r = await fetch(`/api/projektplaner/projekte/${projectId}/snapshots/${s.id}`);
          if (!r.ok) return s;
          const dj = await r.json();
          return (dj.snapshot ?? s) as ProjectStatusSnapshot;
        }),
      );
      setSnapshots(detailed);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Laden fehlgeschlagen");
    }
  }, [projectId, reportDate]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function retry(snapshotId: number) {
    setRetryingId(snapshotId);
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/snapshots/${snapshotId}/render-ppt`,
        { method: "POST" },
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error ?? `Retry fehlgeschlagen (HTTP ${res.status})`);
      } else {
        await load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry fehlgeschlagen");
    } finally {
      setRetryingId(null);
    }
  }

  if (!open || !reportDate) return null;

  const kwLabel = `KW ${String(isoWeek(reportDate)).padStart(2, "0")} (${reportDate.slice(0, 4)})`;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="w-full max-w-xl bg-[#0B1120] border-l border-[#2d3136] shadow-2xl flex flex-col">
        <header className="flex items-center justify-between px-5 py-3 border-b border-[#2d3136]">
          <div>
            <div className="text-base font-semibold text-white">{kwLabel} · {reportDate}</div>
            {snapshots && (
              <div className="text-xs text-white/50">{snapshots.length} Snapshot(s)</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/60 hover:text-white text-xl leading-none px-2"
            aria-label="Schließen"
          >
            ×
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {error}
            </div>
          )}
          {!snapshots && !error && <div className="text-white/50 text-sm">Lädt…</div>}
          {snapshots?.map((s) => (
            <div key={s.id} className="rounded border border-[#2d3136] bg-[#1a1d21] p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-white">
                    {formatDate(s.created_at)}
                  </div>
                  <div className="text-xs text-white/60">
                    durch {s.created_by_display_name ?? `user ${s.created_by}`} · Snapshot #{s.id}
                  </div>
                </div>
                <PptStatus snap={s} canRetry={canEdit} onRetry={() => retry(s.id)} retrying={retryingId === s.id} />
              </div>

              <div className="border-t border-[#2d3136] pt-2">
                <AmpelRow label="Overall" status={s.overall_status} note={s.overall_note} />
                <AmpelRow label="Schedule" status={s.schedule_status} note={s.schedule_note} />
                <AmpelRow label="Budget" status={s.budget_status} note={s.budget_note} />
                <AmpelRow label="Scope" status={s.scope_status} note={s.scope_note} />
                <AmpelRow label="Resources" status={s.resources_status} note={s.resources_note} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#2d3136]">
                <div>
                  <div className="text-xs font-semibold text-white/70 mb-1">Completed this week</div>
                  {s.completed_bullets.length === 0
                    ? <div className="text-xs text-white/40">Keine Einträge</div>
                    : <ul className="text-sm text-white/80 list-disc pl-5 space-y-0.5">
                        {s.completed_bullets.map((b, i) => <li key={i}>{b}</li>)}
                      </ul>}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white/70 mb-1">Upcoming next week</div>
                  {s.upcoming_bullets.length === 0
                    ? <div className="text-xs text-white/40">Keine Einträge</div>
                    : <ul className="text-sm text-white/80 list-disc pl-5 space-y-0.5">
                        {s.upcoming_bullets.map((b, i) => <li key={i}>{b}</li>)}
                      </ul>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/components/status-snapshot-drawer.tsx
git commit -m "feat(projektplaner): status-snapshot-drawer — read-only drilldown per KW"
```

---

## Task 16: Wire history grid + drawer into `status-tab.tsx`

**Files:**
- Modify: `features/projektplaner/components/status-tab.tsx`

- [ ] **Step 1: Add imports + state at the top of `StatusTab`**

```tsx
// new imports near the top:
import { StatusHistoryGrid } from "./status-history-grid";
import { StatusSnapshotDrawer } from "./status-snapshot-drawer";
import type { ProjectStatusSnapshot } from "../types";

// inside StatusTab(), after existing useState declarations:
const [snapshots, setSnapshots] = useState<ProjectStatusSnapshot[]>([]);
const [drawerKw, setDrawerKw] = useState<string | null>(null);
const [exportingPdf, setExportingPdf] = useState(false);
const canEditCurrent = true; // (deferred — see note below)
```

> Note: `canEditStatus` is server-side. The PUT route enforces it. For the UI we optimistically pass `true` to enable Retry. If a non-edit user tries the retry POST, the server returns 403 and the drawer surfaces the error. (Project page already filters who reaches Status-Tab via `canReadProject`; allowing the Retry button to be visible is acceptable. If we need real client-side gating, a follow-up PR can add `canEditStatus` to the GET project endpoint payload.)

- [ ] **Step 2: Add `loadSnapshots` callback alongside `loadStatus`**

```tsx
const loadSnapshots = useCallback(async () => {
  try {
    const res = await fetch(`/api/projektplaner/projekte/${project.id}/snapshots`);
    if (!res.ok) return;
    const j = await res.json();
    setSnapshots((j.snapshots ?? []) as ProjectStatusSnapshot[]);
  } catch {
    /* silently ignore — grid shows empty state if list never loads */
  }
}, [project.id]);

useEffect(() => {
  loadSnapshots();
}, [loadSnapshots]);
```

- [ ] **Step 3: After `await loadStatus()` inside `save()`, refresh snapshots**

In the existing `save()` function, after the line `await loadStatus();`, add:

```tsx
await loadSnapshots();
```

- [ ] **Step 4: Add PDF-export handler**

```tsx
async function exportHistoryPdf() {
  setExportingPdf(true);
  setError(null);
  setInfo(null);
  try {
    const res = await fetch(
      `/api/projektplaner/projekte/${project.id}/snapshots/export-history`,
      { method: "POST" },
    );
    if (!res.ok) {
      setError(`Historie-Export fehlgeschlagen (HTTP ${res.status})`);
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `status-history-${project.name || "projekt"}-${new Date().toISOString().slice(0, 10)}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e) {
    setError(e instanceof Error ? e.message : "Historie-Export fehlgeschlagen");
  } finally {
    setExportingPdf(false);
  }
}
```

- [ ] **Step 5: Render history grid + drawer below the existing Actions block**

Inside the JSX returned by `StatusTab`, after the closing `</div>` of the Actions row, before the outer `</div>`:

```tsx
<StatusHistoryGrid
  snapshots={snapshots}
  projectId={project.id}
  onCellClick={(rd) => setDrawerKw(rd)}
  onExportPdf={exportHistoryPdf}
  exporting={exportingPdf}
/>
<StatusSnapshotDrawer
  open={drawerKw !== null}
  onClose={() => setDrawerKw(null)}
  projectId={project.id}
  reportDate={drawerKw}
  canEdit={canEditCurrent}
/>
```

- [ ] **Step 6: Type-check + visual smoke**

```bash
npx tsc --noEmit
npm run dev
```

In browser: open Status-Tab on an existing Projekt. Save once → mini-table appears with one column. Save with different ampel-state → second snapshot for the same KW visible in mini-table (`↻2` badge if same week).

- [ ] **Step 7: Commit**

```bash
git add features/projektplaner/components/status-tab.tsx
git commit -m "feat(projektplaner): integrate status-history-grid + drawer into status-tab"
```

---

## Task 17: Setup-Doku for Blob Storage

**Files:**
- Create: `docs/projektplaner-blob-setup.md`

- [ ] **Step 1: Write the doc**

```markdown
# Projektplaner — Azure Blob Storage Setup

Diese Anleitung wird einmalig pro Umgebung (Staging + Prod) ausgeführt.
Vorbedingung: Migration `030_status_snapshots.sql` ist auf der Ziel-DB
gelaufen. Ohne Storage Account funktioniert Save weiterhin (Snapshot landet
in der DB), aber das PPT bleibt mit `ppt_blob_status='failed'` und der
Retry-Button bleibt rot.

## 1. Storage Account anlegen

Empfohlene Namen (analog zu App-Service `rsm-nxs-{env}-…`):

| Umgebung | Storage Account Name (empfohlen) | Resource Group |
|----------|----------------------------------|---------------|
| Staging  | `rsmnxsstgstg`                   | rg-rsm-nexus  |
| Prod     | `rsmnxsstgprd`                   | rg-rsm-nexus  |

Storage Account muss in **derselben Region** wie der App Service sitzen.

Per Azure-Portal → "Storage Account" → "Create":
- Performance: Standard
- Redundancy: LRS (für Prod ZRS oder GRS optional)
- Access tier: Hot
- Network: Public access OK (Zugriff geht ausschließlich per Managed Identity + RBAC, kein anonymer Lesezugriff)
- Containers: keine vorab anlegen — die App legt `weekly-status-reports` automatisch beim ersten Upload an

## 2. Managed Identity zuweisen

Auf dem App Service `rsm-nxs-{env}-…`:
- Settings → Identity → System assigned → Status: **On** (sollte bereits aktiv sein, da SQL-Auth darauf basiert)
- Object ID notieren

Auf dem Storage Account:
- Access Control (IAM) → Add role assignment
- Role: **Storage Blob Data Contributor**
- Assign access to: Managed Identity → System-assigned → App Service `rsm-nxs-{env}-…`
- Save

## 3. App Service Konfiguration

Settings → Environment Variables → Application settings:

```
AZURE_STORAGE_ACCOUNT_NAME = rsmnxsstgprd
```

(Wert anpassen je nach Umgebung.) Save → App Service restartet automatisch.

## 4. Verifikation

1. Im Projektplaner einen Test-Save durchführen
2. In der DB:

   ```sql
   SELECT TOP 5 id, project_id, ppt_blob_status, ppt_blob_path, ppt_render_error
   FROM ProjectStatusSnapshots
   ORDER BY id DESC;
   ```

3. Erwartet: aktuelle Zeile hat `ppt_blob_status='stored'` und `ppt_blob_path='weekly-status/<id>/<snap-id>.pptx'`
4. In der UI: Status-Tab → Mini-Tabelle → Zelle anklicken → Drawer öffnet → "📄 PPT herunterladen" funktioniert (5-Min SAS-URL)

## 5. Troubleshooting

| Symptom | Ursache | Fix |
|---------|---------|-----|
| `ppt_blob_status='failed'`, Error: `AZURE_STORAGE_ACCOUNT_NAME not set` | App-Setting fehlt oder App nicht restartet | Setting + Restart prüfen |
| Error: `AuthorizationPermissionMismatch` | RBAC-Rolle nicht zugewiesen | Schritt 2 wiederholen, ggf. 5 Min warten |
| Error: Container nicht erstellbar | Public network access blockiert | Storage Account → Networking → "Allow access from all networks" temporär aktivieren |
```

- [ ] **Step 2: Commit**

```bash
git add docs/projektplaner-blob-setup.md
git commit -m "docs(projektplaner): blob-storage setup guide for ops"
```

---

## Task 18: Build sanity + lint

**Files:** none

- [ ] **Step 1: Type-check the whole repo**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 2: Production build**

```bash
npm run build
```

Expected: build succeeds. If a route fails to bundle (e.g. Puppeteer trying to bundle Chromium into the edge runtime), confirm the offending route has `export const runtime = "nodejs"`.

- [ ] **Step 3: If anything fails, fix it (no commit yet — fix-and-amend)**

If `npx tsc --noEmit` finds drift, fix the offending file. Commit the fix with `git commit -m "fix(projektplaner): type/build fix from sanity check"`.

---

## Task 19: Push + PR + Merge + Provision + Migrate + Deploy

**Files:** none

- [ ] **Step 1: Push branch**

```bash
git push -u origin feature/projektplaner-status-snapshots
```

- [ ] **Step 2: Open PR**

```bash
gh pr create --title "feat(projektplaner): status snapshots + blob persistence + history PDF" --body "$(cat <<'EOF'
## Summary
- Append-only ProjectStatusSnapshots — jeder Save erzeugt unveränderlichen Eintrag (Beweisdokument für Kunden-Diskussionen)
- PPT-Render bei jedem Save → Azure Blob Storage (Managed Identity + SAS download URLs)
- Status-Tab: Mini-Tabelle (KW × Ampel) + Click-to-Expand Drilldown-Drawer
- "Vollständige Historie als PDF"-Export via Puppeteer
- Migration 030 + neue blob-storage.ts Lib + 4 neue API-Routes

Closes #148.

## Test plan
- [ ] Migration 030 läuft auf Staging-DB (oder Prod, da Staging-Free-Tier erschöpft)
- [ ] Storage Account angelegt + Managed Identity Permissions gesetzt + AZURE_STORAGE_ACCOUNT_NAME in App Service Config (siehe docs/projektplaner-blob-setup.md)
- [ ] Save einer KW → DB hat Snapshot mit ppt_blob_status='stored'
- [ ] Drawer zeigt Snapshot read-only mit funktionierendem PPT-Download
- [ ] Mehrfacher Save derselben KW → Mini-Tabelle zeigt ↻N-Badge + Drawer alle Versionen chronologisch
- [ ] "Historie als PDF"-Button erzeugt valides PDF mit Cover + Snapshot-Pages
- [ ] Retry-Button bei (manuell provoziertem) failed-Snapshot lädt PPT erneut
EOF
)"
```

- [ ] **Step 3: Wait for review + Squash-Merge**

Per User-Konvention: nach Merge sofort Prod-Deploy + Migration ausführen.

- [ ] **Step 4: Provision Storage Account (Staging UND Prod)**

Schritt-für-Schritt nach `docs/projektplaner-blob-setup.md`. Idealerweise Prod und Staging direkt hintereinander, gleiche RBAC-Rollen.

- [ ] **Step 5: Run Migration 030 against Prod via /api/migrate**

```bash
curl -X POST https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate \
  -H "Authorization: Bearer $AUTH_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"file": "030_status_snapshots.sql"}'
```

(`AUTH_SECRET` aus Nexus-App `/.env.local`, siehe Memory "Migrationen eigenständig gegen Prod fahren".)

Erwartet: HTTP 200 + Bestätigung. Verifizieren:

```sql
SELECT COUNT(*) FROM sys.tables WHERE name = 'ProjectStatusSnapshots';
```

→ 1.

- [ ] **Step 6: Trigger Prod-Deploy**

```bash
gh workflow run deploy.yml -f environment=production
```

Warten bis `gh run list --workflow=deploy.yml -L 1` als `success` zurückkommt.

- [ ] **Step 7: Manuelle E2E auf Prod**

- Auf https://rsm-nxs-prd-8r2.azurewebsites.net einloggen
- Projektplaner → ein Projekt → Status-Tab → Save
- DB-Check: `SELECT TOP 1 ppt_blob_status, ppt_blob_path FROM ProjectStatusSnapshots ORDER BY id DESC` → erwartet `stored` + Pfad
- Drilldown öffnen → PPT-Download funktioniert
- "Historie als PDF" → PDF erscheint
- Save zweite Variante derselben KW → ↻2-Badge

- [ ] **Step 8: Update Memory + Obsidian**

Beide:
- `MEMORY.md` (auto-memory): neuer Eintrag "Projektplaner Status-Snapshots live auf Prod"
- Obsidian `02 Projekte/.../Solution Nexus/Projektplaner.md` (oder neue Feature-Datei): Beschreibung + Migration-Datum

---

## Self-Review (durchgeführt nach Plan-Erstellung)

- **Spec coverage**: Alle Punkte der Spec abgedeckt (Migration 030, Blob, Snapshots-Repo, Async-Render, 4 neue API-Routes, History-Grid, Drawer, History-PDF, Setup-Doku, RBAC, PR-Workflow). ✓
- **Placeholder scan**: keine TBDs / TODOs / "implement later" im Plan.
- **Type consistency**: `ProjectStatusSnapshot`, `PptBlobStatus`, `SnapshotInsertData`, `PPT_BLOB_CONTAINER`, `renderAndStorePpt`, `renderHistoryPdf` durchgehend konsistent.
- **Acknowledged limitation** (Retry data-drift): dokumentiert in `render-ppt-job.ts` Kommentar.
- **canEditStatus client-side**: dokumentiert als bewusste Vereinfachung mit Server-Side-Enforcement; saubere Verbesserung in Folge-PR.
