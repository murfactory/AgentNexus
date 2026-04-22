# Feedback Auto-Fix Runner — M1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** M1 liefert den produktiven Feedback-Worker (systemd-Service auf der bestehenden Azure VM `dev-board-worker`) end-to-end: pullt GHE-Issues mit Label `user-feedback` aus `RSM-Digital-Solutions/RSM-Solution-Nexus`, führt Claude Code CLI vollautonom aus, committet / pusht / mergt / deployt oder eskaliert an den Admin — inklusive Event-Ingest-API + DB-Schema, damit M2 (Admin-Dashboard) nur noch UI drauf bauen muss.

**Architecture:** Neuer `scripts/feedback-worker/`-systemd-Service neben dem bestehenden `dev-board-worker` auf derselben Azure-VM. Worker pollt GHE-Issues seriell (60 s Intervall), nutzt Claude Code CLI (`--permission-mode bypassPermissions`) mit strukturiertem DECISION/PLAN-Output-Parsing für autonome Self-Assessment, und emittiert strukturierte Events an eine neue Next.js-API (`/api/feedback-worker/*`), die sie in zwei neue DB-Tabellen (`FeedbackWorkerJobs`, `FeedbackWorkerEvents`) persistiert. Kill-Switch via Env-Flag, Circuit-Breaker nach 3× Fail, Self-Loop-Guard vor jedem Claim.

**Tech Stack:** Node.js 20 ESM (Worker, `.mjs`), Next.js 15 App Router (API + DB Client), TypeScript (App-Seite), Azure SQL via `mssql`, Octokit REST über GHE-Base-URL, `gh` CLI im systemd-User-Context, Claude Code CLI (`@anthropic-ai/claude-code`), systemd, journald.

**Spec:** [docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md](../specs/2026-04-22-feedback-auto-fix-runner-design.md)

**Verification:** Keine Unit-Test-Suite (Projekt-Konvention). Pro Task: `node --check <file.mjs>` für Syntax-Validierung der Worker-Dateien, `npx tsc --noEmit` für App-Seite, JSON-Parse-Check für DB-Migration-Schema (manuell durchgelesen + Syntax-Check). Finales Smoke-Test auf der Prod-VM in Task 10.

---

## Task 0: Branch & Worktree Setup

**Files:** keine — Git-State

Memory-Regel: Jede Claude-Session im eigenen Worktree. Main-Repo hat zwei untracked Dateien aus Brainstorming + Planning (spec + plan), die in den Worktree mitwandern.

- [ ] **Step 1: Status prüfen**

```bash
cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App"
git status
git branch --show-current
git fetch origin
```

Expected: `main`, zwei untracked Dateien unter `docs/superpowers/{specs,plans}/`.

- [ ] **Step 2: Worktree anlegen**

```bash
git worktree add ../Nexus-App-feedback-worker -b feature/feedback-worker-m1 origin/main
```

Expected: `Preparing worktree (new branch 'feature/feedback-worker-m1')`.

- [ ] **Step 3: In den Worktree wechseln + node_modules kopieren**

```bash
cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App-feedback-worker"
git branch --show-current
cp -r "../Nexus-App/node_modules" . 2>/dev/null || echo "no cached node_modules - install manually if TS checks fail"
```

Expected: Branch `feature/feedback-worker-m1`, `node_modules/` vorhanden.

- [ ] **Step 4: Spec + Plan aus Hauptrepo in den Worktree übernehmen und committen**

```bash
mkdir -p docs/superpowers/specs docs/superpowers/plans
cp "../Nexus-App/docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md" docs/superpowers/specs/
cp "../Nexus-App/docs/superpowers/plans/2026-04-22-feedback-auto-fix-runner-m1.md" docs/superpowers/plans/
git add docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md docs/superpowers/plans/2026-04-22-feedback-auto-fix-runner-m1.md
git commit -m "docs(feedback-worker): Phase 2 spec + M1 implementation plan"
```

Expected: Ein Commit, zwei neue Doku-Dateien.

- [ ] **Step 5: Originale aus Hauptrepo entfernen (waren dort temporär)**

```bash
rm "../Nexus-App/docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md"
rm "../Nexus-App/docs/superpowers/plans/2026-04-22-feedback-auto-fix-runner-m1.md"
```

Expected: keine Ausgabe.

---

## Task 1: Shared Types + DB Migration

**Files:**
- Create: `features/feedback-worker/lib/types.ts`
- Create: `shared/lib/db/migrations/025_feedback_worker.sql`

- [ ] **Step 1: Types anlegen**

```ts
// features/feedback-worker/lib/types.ts
export type FeedbackJobStatus = "running" | "done" | "escalated" | "failed";
export type FeedbackDecision = "proceed" | "escalate";
export type FeedbackWorkerStatus = "idle" | "running" | "paused";

export type FeedbackEventType =
  | "job-claimed"
  | "analysis-started"
  | "decision"
  | "claude-output"
  | "commit"
  | "pushed"
  | "pr-created"
  | "ci-passed"
  | "merged"
  | "deploy-triggered"
  | "done"
  | "failed"
  | "escalated"
  | "worker-paused";

export interface FeedbackWorkerJob {
  id: string;
  issueNumber: number;
  issueTitle: string;
  issueUrl: string | null;
  workerId: string;
  status: FeedbackJobStatus;
  decision: FeedbackDecision | null;
  startedAt: string;
  finishedAt: string | null;
  prUrl: string | null;
  mergeCommit: string | null;
  deployRunUrl: string | null;
  error: string | null;
}

export interface FeedbackWorkerEvent {
  id: number;
  jobId: string;
  eventType: FeedbackEventType;
  message: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface FeedbackWorkerInfo {
  workerId: string;
  hostname: string | null;
  lastHeartbeat: string;
  status: FeedbackWorkerStatus;
  registeredAt: string;
  metadata: Record<string, unknown> | null;
  online: boolean;
}

export interface WorkerEventIngestRequest {
  workerId: string;
  issueNumber: number;
  issueTitle: string;
  issueUrl?: string;
  event: FeedbackEventType;
  message?: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

export interface HeartbeatRequest {
  workerId: string;
  hostname: string;
  status: FeedbackWorkerStatus;
  metadata?: Record<string, unknown>;
}
```

- [ ] **Step 2: Migration anlegen**

```sql
-- =============================================
-- 025: Feedback Auto-Fix Worker — Jobs + Events + Workers
-- Phase 2 der Feedback-Widget-Kette (Spec: docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md)
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('FeedbackWorkers') AND type = 'U')
BEGIN
    CREATE TABLE FeedbackWorkers (
        worker_id NVARCHAR(100) NOT NULL PRIMARY KEY,
        hostname NVARCHAR(255),
        last_heartbeat DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        status NVARCHAR(20) NOT NULL DEFAULT 'idle',
        registered_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        metadata NVARCHAR(MAX)
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('FeedbackWorkerJobs') AND type = 'U')
BEGIN
    CREATE TABLE FeedbackWorkerJobs (
        id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        issue_number INT NOT NULL,
        issue_title NVARCHAR(500) NOT NULL,
        issue_url NVARCHAR(500),
        worker_id NVARCHAR(100) NOT NULL,
        status NVARCHAR(20) NOT NULL DEFAULT 'running',
        decision NVARCHAR(20),
        started_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        finished_at DATETIME2,
        pr_url NVARCHAR(500),
        merge_commit NVARCHAR(100),
        deploy_run_url NVARCHAR(500),
        error NVARCHAR(MAX)
    );
    CREATE INDEX ix_fb_jobs_issue ON FeedbackWorkerJobs(issue_number);
    CREATE INDEX ix_fb_jobs_started ON FeedbackWorkerJobs(started_at DESC);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('FeedbackWorkerEvents') AND type = 'U')
BEGIN
    CREATE TABLE FeedbackWorkerEvents (
        id BIGINT IDENTITY PRIMARY KEY,
        job_id UNIQUEIDENTIFIER NOT NULL,
        event_type NVARCHAR(50) NOT NULL,
        message NVARCHAR(MAX),
        payload NVARCHAR(MAX),
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT fk_fb_events_job FOREIGN KEY (job_id) REFERENCES FeedbackWorkerJobs(id)
    );
    CREATE INDEX ix_fb_events_job ON FeedbackWorkerEvents(job_id, created_at);
END
GO
```

- [ ] **Step 3: TypeScript-Build prüfen**

```bash
export PATH="/c/Program Files/nodejs:$PATH" && npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 4: Commit**

```bash
git add features/feedback-worker/lib/types.ts shared/lib/db/migrations/025_feedback_worker.sql
git commit -m "feat(feedback-worker): shared types + DB migration 025"
```

---

## Task 2: DB Client

**Files:**
- Create: `features/feedback-worker/lib/db-client.ts`

- [ ] **Step 1: DB-Client anlegen**

```ts
// features/feedback-worker/lib/db-client.ts
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type {
  FeedbackJobStatus,
  FeedbackWorkerEvent,
  FeedbackWorkerInfo,
  FeedbackWorkerJob,
  FeedbackWorkerStatus,
  HeartbeatRequest,
  WorkerEventIngestRequest,
} from "./types";

function parseJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function mapJob(row: Record<string, unknown>): FeedbackWorkerJob {
  return {
    id: String(row.id),
    issueNumber: Number(row.issue_number),
    issueTitle: String(row.issue_title ?? ""),
    issueUrl: (row.issue_url as string | null) ?? null,
    workerId: String(row.worker_id),
    status: (row.status as FeedbackJobStatus) ?? "running",
    decision: (row.decision as FeedbackWorkerJob["decision"]) ?? null,
    startedAt: new Date(row.started_at as string | Date).toISOString(),
    finishedAt: row.finished_at ? new Date(row.finished_at as string | Date).toISOString() : null,
    prUrl: (row.pr_url as string | null) ?? null,
    mergeCommit: (row.merge_commit as string | null) ?? null,
    deployRunUrl: (row.deploy_run_url as string | null) ?? null,
    error: (row.error as string | null) ?? null,
  };
}

function mapEvent(row: Record<string, unknown>): FeedbackWorkerEvent {
  return {
    id: Number(row.id),
    jobId: String(row.job_id),
    eventType: row.event_type as FeedbackWorkerEvent["eventType"],
    message: (row.message as string | null) ?? null,
    payload: parseJson<Record<string, unknown>>(row.payload as string | null),
    createdAt: new Date(row.created_at as string | Date).toISOString(),
  };
}

function mapWorker(row: Record<string, unknown>, onlineThresholdMs: number): FeedbackWorkerInfo {
  const hb = new Date(row.last_heartbeat as string | Date);
  return {
    workerId: String(row.worker_id),
    hostname: (row.hostname as string | null) ?? null,
    lastHeartbeat: hb.toISOString(),
    status: (row.status as FeedbackWorkerStatus) ?? "idle",
    registeredAt: new Date(row.registered_at as string | Date).toISOString(),
    metadata: parseJson<Record<string, unknown>>(row.metadata as string | null),
    online: Date.now() - hb.getTime() < onlineThresholdMs,
  };
}

export async function upsertWorker(req: HeartbeatRequest): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("workerId", sql.NVarChar, req.workerId)
    .input("hostname", sql.NVarChar, req.hostname)
    .input("status", sql.NVarChar, req.status)
    .input("metadata", sql.NVarChar, req.metadata ? JSON.stringify(req.metadata) : null)
    .query(`
      MERGE FeedbackWorkers AS t
      USING (SELECT @workerId AS wid) AS s ON t.worker_id = s.wid
      WHEN MATCHED THEN
        UPDATE SET last_heartbeat = GETUTCDATE(), hostname = @hostname, status = @status, metadata = @metadata
      WHEN NOT MATCHED THEN
        INSERT (worker_id, hostname, status, metadata) VALUES (@workerId, @hostname, @status, @metadata);
    `);
}

export async function listWorkers(onlineThresholdMs = 2 * 60 * 1000): Promise<FeedbackWorkerInfo[]> {
  const pool = await getPool();
  const res = await pool.request().query(`
    SELECT worker_id, hostname, last_heartbeat, status, registered_at, metadata
    FROM FeedbackWorkers ORDER BY last_heartbeat DESC
  `);
  return res.recordset.map((r) => mapWorker(r as Record<string, unknown>, onlineThresholdMs));
}

/**
 * Event-Ingest: Upsert-Pattern. "job-claimed" öffnet einen neuen Job (SELECT or INSERT),
 * alle anderen Events aktualisieren die neueste offene Job-Row der Issue + schreiben
 * in FeedbackWorkerEvents.
 *
 * Terminale Events (done|failed|escalated) schließen den Job (status + finished_at).
 */
export async function ingestEvent(req: WorkerEventIngestRequest): Promise<string> {
  const pool = await getPool();
  const request = pool.request();

  // Find or create job
  let jobId: string;

  if (req.event === "job-claimed") {
    // new job row
    const ins = await request
      .input("issueNumber", sql.Int, req.issueNumber)
      .input("issueTitle", sql.NVarChar, req.issueTitle.slice(0, 500))
      .input("issueUrl", sql.NVarChar, req.issueUrl ?? null)
      .input("workerId", sql.NVarChar, req.workerId)
      .query(`
        INSERT INTO FeedbackWorkerJobs (issue_number, issue_title, issue_url, worker_id, status)
        OUTPUT INSERTED.id
        VALUES (@issueNumber, @issueTitle, @issueUrl, @workerId, 'running');
      `);
    jobId = ins.recordset[0].id;
  } else {
    // find most recent open job for this issue+worker
    const sel = await request
      .input("issueNumber", sql.Int, req.issueNumber)
      .input("workerId", sql.NVarChar, req.workerId)
      .query(`
        SELECT TOP 1 id FROM FeedbackWorkerJobs
        WHERE issue_number = @issueNumber AND worker_id = @workerId
        ORDER BY started_at DESC;
      `);
    if (!sel.recordset[0]) {
      // Fallback: auto-create a job row if an event arrives out-of-order before job-claimed
      const ins2 = await pool.request()
        .input("issueNumber", sql.Int, req.issueNumber)
        .input("issueTitle", sql.NVarChar, req.issueTitle.slice(0, 500))
        .input("issueUrl", sql.NVarChar, req.issueUrl ?? null)
        .input("workerId", sql.NVarChar, req.workerId)
        .query(`
          INSERT INTO FeedbackWorkerJobs (issue_number, issue_title, issue_url, worker_id, status)
          OUTPUT INSERTED.id
          VALUES (@issueNumber, @issueTitle, @issueUrl, @workerId, 'running');
        `);
      jobId = ins2.recordset[0].id;
    } else {
      jobId = sel.recordset[0].id;
    }
  }

  // Persist event row
  await pool
    .request()
    .input("jobId", sql.UniqueIdentifier, jobId)
    .input("eventType", sql.NVarChar, req.event)
    .input("message", sql.NVarChar, req.message ?? null)
    .input("payload", sql.NVarChar, req.payload ? JSON.stringify(req.payload) : null)
    .query(`
      INSERT INTO FeedbackWorkerEvents (job_id, event_type, message, payload)
      VALUES (@jobId, @eventType, @message, @payload);
    `);

  // Update job state for specific events
  const updates: string[] = [];
  const updReq = pool.request().input("jobId", sql.UniqueIdentifier, jobId);

  if (req.event === "decision" && req.payload && typeof req.payload.decision === "string") {
    updates.push("decision = @decision");
    updReq.input("decision", sql.NVarChar, req.payload.decision);
  }
  if (req.event === "pr-created" && req.payload && typeof req.payload.prUrl === "string") {
    updates.push("pr_url = @prUrl");
    updReq.input("prUrl", sql.NVarChar, req.payload.prUrl);
  }
  if (req.event === "merged" && req.payload && typeof req.payload.mergeCommit === "string") {
    updates.push("merge_commit = @mergeCommit");
    updReq.input("mergeCommit", sql.NVarChar, req.payload.mergeCommit);
  }
  if (req.event === "deploy-triggered" && req.payload && typeof req.payload.runUrl === "string") {
    updates.push("deploy_run_url = @deployRunUrl");
    updReq.input("deployRunUrl", sql.NVarChar, req.payload.runUrl);
  }
  if (req.event === "done") {
    updates.push("status = 'done'", "finished_at = GETUTCDATE()");
  }
  if (req.event === "escalated") {
    updates.push("status = 'escalated'", "finished_at = GETUTCDATE()");
  }
  if (req.event === "failed") {
    updates.push("status = 'failed'", "finished_at = GETUTCDATE()");
    if (req.message) {
      updates.push("error = @errMsg");
      updReq.input("errMsg", sql.NVarChar, req.message);
    }
  }

  if (updates.length > 0) {
    await updReq.query(`UPDATE FeedbackWorkerJobs SET ${updates.join(", ")} WHERE id = @jobId;`);
  }

  return jobId;
}

export async function listJobs(opts: { limit?: number; status?: FeedbackJobStatus; from?: string } = {}): Promise<FeedbackWorkerJob[]> {
  const pool = await getPool();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const request = pool.request();
  const where: string[] = [];
  if (opts.status) {
    where.push("status = @status");
    request.input("status", sql.NVarChar, opts.status);
  }
  if (opts.from) {
    where.push("started_at >= @from");
    request.input("from", sql.DateTime2, new Date(opts.from));
  }
  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const res = await request.query(`
    SELECT TOP (${limit}) id, issue_number, issue_title, issue_url, worker_id, status, decision,
           started_at, finished_at, pr_url, merge_commit, deploy_run_url, error
    FROM FeedbackWorkerJobs
    ${whereClause}
    ORDER BY started_at DESC;
  `);
  return res.recordset.map((r) => mapJob(r as Record<string, unknown>));
}

export async function getJob(jobId: string): Promise<FeedbackWorkerJob | null> {
  const pool = await getPool();
  const res = await pool.request()
    .input("id", sql.UniqueIdentifier, jobId)
    .query(`
      SELECT id, issue_number, issue_title, issue_url, worker_id, status, decision,
             started_at, finished_at, pr_url, merge_commit, deploy_run_url, error
      FROM FeedbackWorkerJobs WHERE id = @id;
    `);
  const row = res.recordset[0];
  return row ? mapJob(row as Record<string, unknown>) : null;
}

export async function listEventsForJob(jobId: string, opts: { sinceId?: number } = {}): Promise<FeedbackWorkerEvent[]> {
  const pool = await getPool();
  const request = pool.request().input("jobId", sql.UniqueIdentifier, jobId);
  const where = ["job_id = @jobId"];
  if (opts.sinceId !== undefined) {
    where.push("id > @sinceId");
    request.input("sinceId", sql.BigInt, opts.sinceId);
  }
  const res = await request.query(`
    SELECT id, job_id, event_type, message, payload, created_at
    FROM FeedbackWorkerEvents WHERE ${where.join(" AND ")} ORDER BY id ASC;
  `);
  return res.recordset.map((r) => mapEvent(r as Record<string, unknown>));
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
export PATH="/c/Program Files/nodejs:$PATH" && npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/feedback-worker/lib/db-client.ts
git commit -m "feat(feedback-worker): DB client for jobs/events/workers"
```

---

## Task 3: Worker-facing API Routes (Events + Heartbeat)

**Files:**
- Create: `app/api/feedback-worker/events/route.ts`
- Create: `app/api/feedback-worker/heartbeat/route.ts`
- Create: `shared/lib/feedback-worker-auth.ts`

- [ ] **Step 1: Shared Auth-Helper anlegen**

```ts
// shared/lib/feedback-worker-auth.ts
import { NextRequest } from "next/server";

/**
 * Bearer-Auth für Worker-facing Endpoints. Secret wird auf der App Service Env-Var
 * FEEDBACK_WORKER_API_KEY gesetzt und auf der VM im /etc/feedback-worker.env gespiegelt.
 */
export function isAuthorizedWorker(req: NextRequest): boolean {
  const expected = process.env.FEEDBACK_WORKER_API_KEY;
  if (!expected) return false;
  const header = req.headers.get("authorization") || "";
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  return m[1] === expected;
}
```

- [ ] **Step 2: Events-Route anlegen**

```ts
// app/api/feedback-worker/events/route.ts
import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedWorker } from "@/shared/lib/feedback-worker-auth";
import { ingestEvent } from "@/features/feedback-worker/lib/db-client";
import type { WorkerEventIngestRequest } from "@/features/feedback-worker/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: WorkerEventIngestRequest;
  try {
    body = (await req.json()) as WorkerEventIngestRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.workerId || !body.issueNumber || !body.issueTitle || !body.event || !body.timestamp) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  try {
    const jobId = await ingestEvent(body);
    return NextResponse.json({ ok: true, jobId });
  } catch (err: unknown) {
    console.error("[feedback-worker/events] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
```

- [ ] **Step 3: Heartbeat-Route anlegen**

```ts
// app/api/feedback-worker/heartbeat/route.ts
import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedWorker } from "@/shared/lib/feedback-worker-auth";
import { upsertWorker } from "@/features/feedback-worker/lib/db-client";
import type { HeartbeatRequest } from "@/features/feedback-worker/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: HeartbeatRequest;
  try {
    body = (await req.json()) as HeartbeatRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.workerId || !body.hostname || !body.status) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  try {
    await upsertWorker(body);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("[feedback-worker/heartbeat] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
```

- [ ] **Step 4: TypeScript-Build prüfen**

```bash
export PATH="/c/Program Files/nodejs:$PATH" && npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 5: Commit**

```bash
git add shared/lib/feedback-worker-auth.ts app/api/feedback-worker/events/route.ts app/api/feedback-worker/heartbeat/route.ts
git commit -m "feat(feedback-worker): events + heartbeat ingest endpoints"
```

---

## Task 4: Admin-facing Read Endpoints (ready for M2)

**Files:**
- Create: `app/api/feedback-worker/jobs/route.ts`
- Create: `app/api/feedback-worker/jobs/[id]/events/route.ts`
- Create: `app/api/feedback-worker/workers/route.ts`

- [ ] **Step 1: Jobs-Liste**

```ts
// app/api/feedback-worker/jobs/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { listJobs } from "@/features/feedback-worker/lib/db-client";
import type { FeedbackJobStatus } from "@/features/feedback-worker/lib/types";

export const runtime = "nodejs";

const ALLOWED_STATUS: FeedbackJobStatus[] = ["running", "done", "escalated", "failed"];

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const url = new URL(req.url);
  const limitRaw = url.searchParams.get("limit");
  const statusRaw = url.searchParams.get("status");
  const from = url.searchParams.get("from") ?? undefined;

  const limit = limitRaw ? Math.min(Math.max(parseInt(limitRaw, 10) || 50, 1), 200) : 50;
  const status = statusRaw && ALLOWED_STATUS.includes(statusRaw as FeedbackJobStatus)
    ? (statusRaw as FeedbackJobStatus)
    : undefined;

  try {
    const jobs = await listJobs({ limit, status, from });
    return NextResponse.json({ jobs });
  } catch (err) {
    console.error("[feedback-worker/jobs] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
```

- [ ] **Step 2: Events-per-Job**

```ts
// app/api/feedback-worker/jobs/[id]/events/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getJob, listEventsForJob } from "@/features/feedback-worker/lib/db-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid job id" }, { status: 400 });
  }
  const url = new URL(req.url);
  const sinceIdRaw = url.searchParams.get("sinceId");
  const sinceId = sinceIdRaw ? parseInt(sinceIdRaw, 10) : undefined;

  try {
    const job = await getJob(id);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    const events = await listEventsForJob(id, { sinceId: Number.isFinite(sinceId) ? sinceId : undefined });
    return NextResponse.json({ job, events });
  } catch (err) {
    console.error("[feedback-worker/jobs/:id/events] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
```

- [ ] **Step 3: Workers-Liste**

```ts
// app/api/feedback-worker/workers/route.ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { listWorkers } from "@/features/feedback-worker/lib/db-client";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const workers = await listWorkers();
    return NextResponse.json({ workers });
  } catch (err) {
    console.error("[feedback-worker/workers] failed:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
```

- [ ] **Step 4: TypeScript-Build prüfen**

```bash
export PATH="/c/Program Files/nodejs:$PATH" && npx tsc --noEmit
```

Expected: kein Fehler. Wenn `session.user.role` nicht typisiert ist: bestehendes Muster aus anderen Admin-Routes übernehmen, notfalls `(session.user as { role?: string }).role !== "admin"`.

- [ ] **Step 5: Commit**

```bash
git add app/api/feedback-worker/jobs/route.ts "app/api/feedback-worker/jobs/[id]/events/route.ts" app/api/feedback-worker/workers/route.ts
git commit -m "feat(feedback-worker): admin read endpoints (jobs, events, workers)"
```

---

## Task 5: Worker-Lib — slugify + event-emitter

**Files:**
- Create: `scripts/feedback-worker/lib/slugify.mjs`
- Create: `scripts/feedback-worker/lib/event-emitter.mjs`

- [ ] **Step 1: Slugify**

```js
// scripts/feedback-worker/lib/slugify.mjs
const UMLAUT_MAP = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss', 'Ä': 'Ae', 'Ö': 'Oe', 'Ü': 'Ue' };

export function slugify(text, maxLen = 40) {
  return String(text || '')
    .toLowerCase()
    .replace(/[äöüßÄÖÜ]/g, (c) => UMLAUT_MAP[c] || c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, maxLen);
}

export function branchName(issueNumber, title) {
  const slug = slugify(title, 40);
  return `auto-fix/issue-${issueNumber}${slug ? `-${slug}` : ''}`;
}

export function formatCommitTitle(type, title, issueNumber) {
  const prefix = type === 'feature' ? 'feat(auto-feedback)' : 'fix(auto-feedback)';
  const maxTitle = 100;
  const clean = String(title || '').replace(/\s+/g, ' ').trim().substring(0, maxTitle);
  return `${prefix}: ${clean} (#${issueNumber})`;
}

export function formatPrTitle(title, issueNumber) {
  const maxTitle = 90;
  const clean = String(title || '').replace(/\s+/g, ' ').trim().substring(0, maxTitle);
  return `🤖 auto-fix #${issueNumber}: ${clean}`;
}
```

- [ ] **Step 2: Event-Emitter**

```js
// scripts/feedback-worker/lib/event-emitter.mjs
/**
 * Buffered event emitter with retry. Events land via POST /api/feedback-worker/events
 * at the Nexus App (URL from FEEDBACK_WORKER_API_URL). On transient failure events
 * are retained in an in-process queue and retried on the next emit(). On shutdown
 * pending events are lost — acceptable for M1 (state-labels on the GHE issue are
 * the canonical source of truth, the events are observability glue).
 */

const queue = [];
let flushing = false;

export function createEmitter({ apiUrl, apiKey, workerId, fetchImpl = fetch }) {
  const base = apiUrl.replace(/\/$/, '');

  async function post(payload) {
    const res = await fetchImpl(`${base}/api/feedback-worker/events`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`events POST ${res.status}: ${text.substring(0, 200)}`);
    }
  }

  async function flush() {
    if (flushing) return;
    flushing = true;
    try {
      while (queue.length > 0) {
        const next = queue[0];
        try {
          await post(next);
          queue.shift();
        } catch (err) {
          console.warn(`[emitter] flush failed, will retry: ${err.message}`);
          break;
        }
      }
    } finally {
      flushing = false;
    }
  }

  return {
    emit(event, issue, message, payload) {
      queue.push({
        workerId,
        issueNumber: issue.number,
        issueTitle: issue.title,
        issueUrl: issue.html_url ?? null,
        event,
        message: message ?? null,
        payload: payload ?? null,
        timestamp: new Date().toISOString(),
      });
      flush().catch(() => {});
    },
    async flushNow() {
      await flush();
    },
  };
}

export function createHeartbeat({ apiUrl, apiKey, workerId, hostname, fetchImpl = fetch }) {
  const base = apiUrl.replace(/\/$/, '');
  return async function heartbeat(status, metadata) {
    try {
      const res = await fetchImpl(`${base}/api/feedback-worker/heartbeat`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ workerId, hostname, status, metadata: metadata ?? null }),
      });
      if (!res.ok) {
        console.warn(`[heartbeat] ${res.status} ${res.statusText}`);
      }
    } catch (err) {
      console.warn(`[heartbeat] failed: ${err.message}`);
    }
  };
}
```

- [ ] **Step 3: Syntax-Check**

```bash
node --check scripts/feedback-worker/lib/slugify.mjs
node --check scripts/feedback-worker/lib/event-emitter.mjs
```

Expected: keine Ausgabe (exit 0).

- [ ] **Step 4: Commit**

```bash
git add scripts/feedback-worker/lib/slugify.mjs scripts/feedback-worker/lib/event-emitter.mjs
git commit -m "feat(feedback-worker): slugify + event emitter"
```

---

## Task 6: Worker-Lib — git-ops + github-issues

**Files:**
- Create: `scripts/feedback-worker/lib/git-ops.mjs`
- Create: `scripts/feedback-worker/lib/github-issues.mjs`

- [ ] **Step 1: Git-Ops (shell wrappers)**

```js
// scripts/feedback-worker/lib/git-ops.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Runs `git <args...>` via execFile (argv semantics, no shell parsing).
 * Safe for arbitrary user-supplied values (commit messages, titles, etc.).
 */
async function git(args, repoPath, { timeout = 60_000, env } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd: repoPath,
      timeout,
      env: env ?? { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      maxBuffer: 10 * 1024 * 1024,
    });
    return { stdout: stdout.trim(), stderr: stderr?.trim() || '' };
  } catch (err) {
    const msg = err.stderr?.trim() || err.message;
    throw new Error(`git ${args.join(' ')} failed: ${msg}`);
  }
}

export async function gitStatusPorcelain(repoPath) {
  const { stdout } = await git(['status', '--porcelain'], repoPath);
  return stdout;
}

export async function resetHard(repoPath) {
  await git(['reset', '--hard', 'HEAD'], repoPath);
  await git(['clean', '-fd'], repoPath);
}

export async function fetchOrigin(repoPath) {
  await git(['fetch', 'origin'], repoPath);
}

export async function checkoutMainFresh(repoPath, baseBranch = 'main') {
  await git(['checkout', baseBranch], repoPath);
  await git(['reset', '--hard', `origin/${baseBranch}`], repoPath);
}

export async function createBranchFromMain(repoPath, branch, baseBranch = 'main') {
  await git(['branch', '-D', branch], repoPath).catch(() => {});
  await git(['checkout', '-b', branch, `origin/${baseBranch}`], repoPath);
}

export async function configureIdentity(repoPath, name, email) {
  await git(['config', 'user.name', name], repoPath);
  await git(['config', 'user.email', email], repoPath);
}

export async function commitAll(repoPath, message) {
  await git(['add', '-A'], repoPath);
  await git(['commit', '-m', message], repoPath);
  const { stdout } = await git(['rev-parse', 'HEAD'], repoPath);
  return stdout;
}

export async function headSha(repoPath) {
  const { stdout } = await git(['rev-parse', 'HEAD'], repoPath);
  return stdout;
}

export async function filesChangedSince(repoPath, sinceSha) {
  const { stdout } = await git(['diff', '--name-only', `${sinceSha}..HEAD`], repoPath);
  return stdout ? stdout.split('\n').filter(Boolean) : [];
}

export async function diffStatSummary(repoPath, baseRef = 'origin/main') {
  const { stdout } = await git(['diff', '--shortstat', `${baseRef}..HEAD`], repoPath);
  return stdout;
}

export async function pushBranch(repoPath, branch, ghToken) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  if (ghToken) env.GH_TOKEN = ghToken;
  await git(['push', '-u', 'origin', branch], repoPath, { env });
}
```

- [ ] **Step 2: GitHub-Issues wrapper (uses gh CLI for portability)**

```js
// scripts/feedback-worker/lib/github-issues.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, unlink, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);

function ghEnv(token) {
  const env = { ...process.env };
  if (token) env.GH_TOKEN = token;
  return env;
}

/**
 * Runs `gh <args...>` with argv semantics (no shell) so bodies with backticks,
 * quotes, newlines etc. don't break command parsing.
 */
async function gh(args, { token, cwd, timeout = 60000 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('gh', args, {
      env: ghEnv(token),
      cwd,
      timeout,
      maxBuffer: 10 * 1024 * 1024,
    });
    return { stdout: stdout.trim(), stderr: stderr?.trim() || '' };
  } catch (err) {
    const msg = err.stderr?.trim() || err.message;
    throw new Error(`gh ${args.join(' ')}: ${msg}`);
  }
}

async function withBodyFile(body, fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'fb-gh-body-'));
  const file = path.join(dir, 'body.md');
  await writeFile(file, body, 'utf-8');
  try {
    return await fn(file);
  } finally {
    await unlink(file).catch(() => {});
  }
}

/**
 * Returns issues with label user-feedback, minus those with any terminal/running label.
 * Includes open issues only. Grace-Period of 30s (skip issues created <30s ago) to avoid
 * label-race where Phase-1 widget is still applying its labels.
 */
export async function listEligibleIssues({ repo, token }) {
  const { stdout } = await gh(
    ['issue', 'list', '--repo', repo, '--state', 'open', '--label', 'user-feedback', '--json', 'number,title,body,labels,url,createdAt', '--limit', '100'],
    { token }
  );
  const items = JSON.parse(stdout || '[]');
  const now = Date.now();
  const blocking = new Set(['auto-fix-running', 'auto-fix-done', 'auto-fix-failed']);

  return items.filter((i) => {
    const labels = new Set((i.labels || []).map((l) => l.name));
    if ([...labels].some((l) => blocking.has(l))) return false;
    if (labels.has('needs-human') && !labels.has('approved-by-admin')) return false;
    const created = Date.parse(i.createdAt);
    if (!Number.isFinite(created) || now - created < 30_000) return false;
    return true;
  }).map((i) => ({
    number: i.number,
    title: i.title,
    body: i.body || '',
    html_url: i.url,
    labels: (i.labels || []).map((l) => l.name),
  }));
}

export async function addLabels(repo, number, labels, token) {
  await gh(['issue', 'edit', String(number), '--repo', repo, '--add-label', labels.join(',')], { token });
}

export async function removeLabels(repo, number, labels, token) {
  await gh(['issue', 'edit', String(number), '--repo', repo, '--remove-label', labels.join(',')], { token });
}

export async function commentOnIssue(repo, number, body, token) {
  return withBodyFile(body, (file) =>
    gh(['issue', 'comment', String(number), '--repo', repo, '--body-file', file], { token })
  );
}

export async function createPullRequest({ repo, branch, title, body, labels, token, cwd }) {
  return withBodyFile(body, async (file) => {
    const args = ['pr', 'create', '--repo', repo, '--base', 'main', '--head', branch,
      '--title', title, '--body-file', file];
    if (labels.length) {
      args.push('--label', labels.join(','));
    }
    const { stdout } = await gh(args, { token, cwd, timeout: 120_000 });
    const match = stdout.match(/https?:\/\/[^\s]+\/pull\/\d+/);
    return match ? match[0] : stdout;
  });
}

export async function waitForPrChecks({ repo, prUrl, token, timeoutMs = 15 * 60 * 1000, pollMs = 20_000 }) {
  const started = Date.now();
  const prNum = (prUrl.match(/\/pull\/(\d+)/) || [])[1];
  if (!prNum) throw new Error(`cannot extract PR number from ${prUrl}`);

  while (Date.now() - started < timeoutMs) {
    const { stdout } = await gh(
      ['pr', 'view', prNum, '--repo', repo, '--json', 'statusCheckRollup,mergeStateStatus,state'],
      { token }
    );
    const info = JSON.parse(stdout || '{}');
    const rollup = info.statusCheckRollup || [];
    const hasFail = rollup.some((c) => (c.conclusion && ['failure', 'timed_out', 'cancelled', 'action_required'].includes(c.conclusion)));
    const allDone = rollup.length > 0 && rollup.every((c) => !!c.conclusion);
    if (hasFail) return { ok: false, reason: 'CI check failed' };
    if (allDone && info.mergeStateStatus && info.mergeStateStatus !== 'BLOCKED') return { ok: true };
    if (rollup.length === 0 && info.mergeStateStatus === 'CLEAN') return { ok: true };
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return { ok: false, reason: 'CI timed out' };
}

export async function mergePr({ repo, prUrl, token }) {
  const prNum = (prUrl.match(/\/pull\/(\d+)/) || [])[1];
  if (!prNum) throw new Error(`cannot extract PR number from ${prUrl}`);
  await gh(['pr', 'merge', prNum, '--repo', repo, '--squash', '--delete-branch', '--admin'], { token, timeout: 120_000 }).catch(() => {});
  const { stdout } = await gh(['pr', 'view', prNum, '--repo', repo, '--json', 'mergeCommit,state'], { token });
  const info = JSON.parse(stdout || '{}');
  return info.mergeCommit?.oid || null;
}

export async function triggerProdDeploy({ repo, token }) {
  const { stdout } = await gh(
    ['workflow', 'run', 'deploy.yml', '--repo', repo, '-f', 'environment=production'],
    { token, timeout: 60_000 }
  );
  const match = stdout.match(/https?:\/\/[^\s]+\/runs\/\d+/);
  return match ? match[0] : null;
}

export async function getRecentMergedAutoFixes({ repo, token, hoursBack = 24 }) {
  const since = new Date(Date.now() - hoursBack * 3_600_000).toISOString().slice(0, 10);
  const { stdout } = await gh(
    ['pr', 'list', '--repo', repo, '--state', 'merged', '--label', 'auto-fix', '--search', `merged:>=${since}`, '--json', 'number,mergeCommit,files', '--limit', '50'],
    { token }
  );
  return JSON.parse(stdout || '[]');
}
```

- [ ] **Step 3: Syntax-Check**

```bash
node --check scripts/feedback-worker/lib/git-ops.mjs
node --check scripts/feedback-worker/lib/github-issues.mjs
```

Expected: keine Ausgabe (exit 0).

- [ ] **Step 4: Commit**

```bash
git add scripts/feedback-worker/lib/git-ops.mjs scripts/feedback-worker/lib/github-issues.mjs
git commit -m "feat(feedback-worker): git + gh-CLI operation wrappers"
```

---

## Task 7: Worker-Lib — claude-runner

**Files:**
- Create: `scripts/feedback-worker/lib/claude-runner.mjs`

- [ ] **Step 1: Claude-Runner anlegen**

Die Funktion ruft `claude -p --permission-mode bypassPermissions --max-turns N <prompt>` und parst das DECISION-JSON (erster Block) + optionales PLAN-JSON (letzter Block). Sie erzwingt einen Soft-Timeout (Kill wenn kein Output in X ms) und einen Hard-Timeout (absolute Obergrenze).

```js
// scripts/feedback-worker/lib/claude-runner.mjs
import { spawn } from 'node:child_process';
import { writeFile, unlink, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const DECISION_RE = /<<<DECISION>>>\s*([\s\S]*?)\s*<<<END>>>/;
const PLAN_RE = /<<<PLAN>>>\s*([\s\S]*?)\s*<<<END>>>/;

function safeJsonParse(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

export function extractDecision(output) {
  const m = output.match(DECISION_RE);
  if (!m) return null;
  return safeJsonParse(m[1]);
}

export function extractPlan(output) {
  const all = [...output.matchAll(new RegExp(PLAN_RE, 'g'))];
  if (all.length === 0) return null;
  return safeJsonParse(all[all.length - 1][1]);
}

/**
 * Runs the Claude Code CLI in non-interactive mode with bypassed permissions.
 * Emits 'claude-output' events every time a new chunk of stdout arrives (buffered
 * to full lines). Returns { code, stdout, stderr, killedReason }.
 *
 * killedReason is 'stall' | 'hard' | null.
 */
export async function runClaude({
  promptText,
  cwd,
  anthropicAuthToken,
  maxTurns = 50,
  softTimeoutMs = 30 * 60_000,
  hardTimeoutMs = 60 * 60_000,
  stallTimeoutMs = 5 * 60_000,
  onChunk,
}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'feedback-prompt-'));
  const promptFile = path.join(dir, 'prompt.md');
  await writeFile(promptFile, promptText, 'utf-8');

  return new Promise((resolve) => {
    const child = spawn('claude', [
      '-p',
      promptFile,
      '--output-format', 'text',
      '--permission-mode', 'bypassPermissions',
      '--max-turns', String(maxTurns),
    ], {
      cwd,
      env: { ...process.env, ANTHROPIC_AUTH_TOKEN: anthropicAuthToken ?? process.env.ANTHROPIC_AUTH_TOKEN },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let killedReason = null;
    let lastOutputAt = Date.now();
    const start = Date.now();
    let lineBuf = '';

    const stall = setInterval(() => {
      const elapsedTotal = Date.now() - start;
      const elapsedStall = Date.now() - lastOutputAt;
      if (elapsedTotal > hardTimeoutMs) {
        killedReason = 'hard';
        try { child.kill('SIGKILL'); } catch {}
      } else if (elapsedTotal > softTimeoutMs && elapsedStall > stallTimeoutMs) {
        killedReason = 'stall';
        try { child.kill('SIGTERM'); } catch {}
      }
    }, 5000);

    child.stdout.on('data', (buf) => {
      const chunk = buf.toString('utf-8');
      stdout += chunk;
      lastOutputAt = Date.now();
      lineBuf += chunk;
      const nl = lineBuf.lastIndexOf('\n');
      if (nl >= 0) {
        const lines = lineBuf.slice(0, nl).split('\n');
        lineBuf = lineBuf.slice(nl + 1);
        for (const line of lines) {
          if (line.trim() && onChunk) onChunk(line);
        }
      }
    });
    child.stderr.on('data', (buf) => {
      stderr += buf.toString('utf-8');
      lastOutputAt = Date.now();
    });
    child.on('error', (err) => {
      clearInterval(stall);
      resolve({ code: -1, stdout, stderr: stderr + `\n[spawn error] ${err.message}`, killedReason });
    });
    child.on('close', (code) => {
      clearInterval(stall);
      if (lineBuf.trim() && onChunk) onChunk(lineBuf.trim());
      unlink(promptFile).catch(() => {});
      resolve({ code, stdout, stderr, killedReason });
    });
  });
}
```

- [ ] **Step 2: Syntax-Check**

```bash
node --check scripts/feedback-worker/lib/claude-runner.mjs
```

Expected: keine Ausgabe.

- [ ] **Step 3: Commit**

```bash
git add scripts/feedback-worker/lib/claude-runner.mjs
git commit -m "feat(feedback-worker): claude CLI runner with soft/hard timeouts + DECISION/PLAN parsing"
```

---

## Task 8: Worker-Lib — self-loop-guard + prompt-builder

**Files:**
- Create: `scripts/feedback-worker/lib/self-loop-guard.mjs`
- Create: `scripts/feedback-worker/lib/prompt-builder.mjs`

- [ ] **Step 1: Self-Loop-Guard**

```js
// scripts/feedback-worker/lib/self-loop-guard.mjs
import { getRecentMergedAutoFixes } from './github-issues.mjs';

/**
 * Prüft, ob ein Issue-Body auf eine Datei zielt, die ein vorheriger auto-fix der
 * letzten 24 h angefasst hat. Grobe Heuristik: gh liefert uns nur die geänderten
 * Files der letzten auto-fix PRs — wir matchen per Substring oder path-Segment
 * gegen den Issue-Body (URL, Pfade, Feature-Namen).
 *
 * Rückgabe: { isLoop: boolean, matchedFiles: string[], reason: string }
 */
export async function checkSelfLoop({ issue, repo, token }) {
  const prs = await getRecentMergedAutoFixes({ repo, token, hoursBack: 24 }).catch(() => []);
  if (prs.length === 0) return { isLoop: false, matchedFiles: [], reason: '' };

  const body = String(issue.body || '').toLowerCase();
  const matched = [];

  for (const pr of prs) {
    const files = (pr.files || []).map((f) => f.path || f.filename || '').filter(Boolean);
    for (const f of files) {
      const pathLower = f.toLowerCase();
      if (!pathLower) continue;
      const segments = pathLower.split('/').filter((s) => s.length > 3);
      for (const seg of segments) {
        if (body.includes(seg)) {
          matched.push(f);
          break;
        }
      }
    }
  }

  if (matched.length === 0) return { isLoop: false, matchedFiles: [], reason: '' };
  const unique = [...new Set(matched)].slice(0, 5);
  return {
    isLoop: true,
    matchedFiles: unique,
    reason: `Issue erwähnt Dateien, die in den letzten 24h durch einen auto-fix verändert wurden: ${unique.join(', ')}`,
  };
}
```

- [ ] **Step 2: Prompt-Builder**

```js
// scripts/feedback-worker/lib/prompt-builder.mjs
/**
 * Baut den Claude-Prompt zusammen. Schema siehe Spec §Claude-Prompt-Template.
 */
export function buildPrompt({ issue, repoPath, featureType }) {
  const labelString = (issue.labels || []).join(', ');
  return `Du bist der Feedback-Auto-Fix-Runner für das interne RSM-Tool "Solution Nexus".

## Issue
- Nummer: #${issue.number}
- Titel: ${issue.title}
- Labels: ${labelString}
- Typ: ${featureType}

## Issue-Body
${issue.body || '(leer)'}

## Repo-Kontext
Du arbeitest im aktuellen Verzeichnis ${repoPath}. Lies \`CLAUDE.md\` im Repo-Root — dort stehen verbindliche Projekt-Konventionen (Page-Layout-Contract, i18n-Regeln, Git-Workflow, Konventionen für Features/Shared/API). Falls zu dem betroffenen Feature eine Doku unter \`docs/features/<name>.md\` existiert, lies sie vor dem Fix.

## Ablauf

### Schritt 1 — ANALYSE (PFLICHT, erster Output)

Gib als ALLERERSTES einen einzeiligen JSON-Block zwischen diesen Markern aus:
<<<DECISION>>>
{"decision":"proceed"|"escalate","reason":"<max 200 chars>","plan":"<max 500 chars>"}
<<<END>>>

Eskaliere ("escalate"), wenn irgendeines zutrifft:
- Neue npm-Dependency mit relevantem Lizenz- oder Kosten-Impact
- Neue Azure-Ressource nötig (Container App, DB-Tabelle, Blob, Function, AI Foundry Modell, Search-Index ...)
- Neues Top-Level-Feature (neue Route unter \`app/[locale]/<neu>/\`, neue Kachel in \`tile-registry.ts\`)
- Grundlegende Architektur-Änderung (Breaking API, Auth-Modell-Change, DB-Schema-Refactor)
- Neue DB-Migration mit Datenmodell-Änderung (reine Index/Kommentar-Migration ist OK zum proceed)
- Du bist dir unsicher über Korrektheit oder Scope

### Schritt 2 — wenn "proceed"

Implementiere den Fix minimal und scope-treu:
- Nur Code ändern, der zum Issue gehört
- Keine ungefragten Refactorings
- Keine neuen Tests (Projekt hat keine Test-Suite)
- Falls \`docs/features/<feature>.md\` existiert und betroffen: im gleichen Schritt aktualisieren
- Am Ende GENAU EINEN \`git commit\` machen mit Message: \`fix(auto-feedback): <kurztitel> (#${issue.number})\` oder \`feat(auto-feedback): ...\` bei Feature-Wunsch
- Pushe den Branch NICHT — das erledigt der Worker danach

### Schritt 3 — wenn "escalate"

Verändere KEINEN Code. Schreibe stattdessen als LETZTEN Output einen zweiten JSON-Block:
<<<PLAN>>>
{"plan":"<detaillierter Plan>","risk":"<worauf Admin achten sollte>","estimated_scope":"S|M|L","requires":["list","of","new","things"]}
<<<END>>>

## Harte Regeln
- Niemals \`CLAUDE.md\`, \`package.json\`-Dependencies, \`shared/lib/db/migrations/*\` oder \`.github/workflows/*\` ohne Eskalation ändern.
- Niemals \`console.log\` im Prod-Code hinterlassen.
- i18n: User-facing Strings müssen DE + EN in \`messages/{de,en}.json\` haben.
`;
}

export function buildPrBody({ issueNumber, plan, changedFiles, diffStat, commitSha, adminUrl }) {
  const filesBlock = changedFiles.length
    ? changedFiles.slice(0, 30).map((f) => `- \`${f}\``).join('\n')
    : '_(keine Dateiliste verfügbar)_';
  return `Closes #${issueNumber}

## Plan
${plan || '_(kein Plan vom Analyse-Schritt übermittelt)_'}

## Änderungen
${diffStat || '_(kein Diff-Stat)_'}

${filesBlock}

## Commit
${commitSha}

---
🤖 Auto-merged by [feedback-worker](${adminUrl}). Deploy: Staging automatisch, Prod manuell getriggert.`;
}

export function buildEscalationComment({ plan, issueNumber }) {
  const p = plan || {};
  const parts = [
    `🤖 **Feedback-Worker Eskalation für #${issueNumber}**`,
    ``,
    `Dieses Issue wurde als \`needs-human\` klassifiziert. Grund und Plan:`,
    ``,
    `**Vorgeschlagener Plan**`,
    `${p.plan || '_(kein Plan)_'}`,
    ``,
    `**Risiko / Aufmerksamkeit**`,
    `${p.risk || '_(kein Risiko-Hinweis)_'}`,
    ``,
  ];
  if (p.estimated_scope) parts.push(`**Geschätzter Scope:** ${p.estimated_scope}`, ``);
  if (Array.isArray(p.requires) && p.requires.length) {
    parts.push(`**Erforderlich für Umsetzung:**`);
    for (const r of p.requires) parts.push(`- ${r}`);
    parts.push(``);
  }
  parts.push(`Wenn ok → Label \`approved-by-admin\` setzen, Worker nimmt das Issue dann einmalig wieder auf.`);
  return parts.join('\n');
}
```

- [ ] **Step 3: Syntax-Check**

```bash
node --check scripts/feedback-worker/lib/self-loop-guard.mjs
node --check scripts/feedback-worker/lib/prompt-builder.mjs
```

Expected: keine Ausgabe.

- [ ] **Step 4: Commit**

```bash
git add scripts/feedback-worker/lib/self-loop-guard.mjs scripts/feedback-worker/lib/prompt-builder.mjs
git commit -m "feat(feedback-worker): self-loop guard + prompt builder"
```

---

## Task 9: Worker — worker.mjs (main loop + orchestration)

**Files:**
- Create: `scripts/feedback-worker/worker.mjs`

- [ ] **Step 1: Haupt-Entry anlegen**

```js
// scripts/feedback-worker/worker.mjs
#!/usr/bin/env node
/**
 * Feedback Auto-Fix Runner — Phase 2 M1.
 *
 * Pollt GHE-Issues in RSM-Digital-Solutions/RSM-Solution-Nexus mit Label
 * user-feedback (ohne auto-fix-* / needs-human Labels), ruft Claude Code CLI
 * autonom auf, committet / pusht / mergt / deployt oder eskaliert via Kommentar.
 *
 * Required env:
 *   FEEDBACK_WORKER_API_URL       e.g. https://rsm-nxs-prd-8r2.azurewebsites.net
 *   FEEDBACK_WORKER_API_KEY       shared secret
 *   FEEDBACK_GITHUB_REPO          owner/repo (default RSM-Digital-Solutions/RSM-Solution-Nexus)
 *   GH_TOKEN                      PAT with repo scope
 *   ANTHROPIC_AUTH_TOKEN          Claude Code auth
 *   LOCAL_REPO_PATH               path to local clone that the worker operates on
 *
 * Optional:
 *   FEEDBACK_WORKER_ENABLED       default true (false = kill-switch, keeps polling)
 *   FEEDBACK_WORKER_POLL_INTERVAL_MS  default 60000
 *   FEEDBACK_WORKER_CLAUDE_SOFT_TIMEOUT_MS  default 1800000
 *   FEEDBACK_WORKER_CLAUDE_HARD_TIMEOUT_MS  default 3600000
 *   FEEDBACK_WORKER_CLAUDE_STALL_MS         default 300000
 *   FEEDBACK_WORKER_MAX_TURNS               default 50
 *   WORKER_ID                               default hostname-feedback
 */

import { hostname } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { createEmitter, createHeartbeat } from './lib/event-emitter.mjs';
import {
  listEligibleIssues,
  addLabels,
  removeLabels,
  commentOnIssue,
  createPullRequest,
  waitForPrChecks,
  mergePr,
  triggerProdDeploy,
} from './lib/github-issues.mjs';
import {
  fetchOrigin,
  checkoutMainFresh,
  createBranchFromMain,
  configureIdentity,
  gitStatusPorcelain,
  headSha,
  filesChangedSince,
  diffStatSummary,
  pushBranch,
  resetHard,
} from './lib/git-ops.mjs';
import { runClaude, extractDecision, extractPlan } from './lib/claude-runner.mjs';
import { checkSelfLoop } from './lib/self-loop-guard.mjs';
import { buildPrompt, buildPrBody, buildEscalationComment } from './lib/prompt-builder.mjs';
import { branchName, formatPrTitle } from './lib/slugify.mjs';

const REPO = process.env.FEEDBACK_GITHUB_REPO || 'RSM-Digital-Solutions/RSM-Solution-Nexus';
const API_URL = process.env.FEEDBACK_WORKER_API_URL;
const API_KEY = process.env.FEEDBACK_WORKER_API_KEY;
const GH_TOKEN = process.env.GH_TOKEN;
const ANTHROPIC_AUTH_TOKEN = process.env.ANTHROPIC_AUTH_TOKEN;
const LOCAL_REPO_PATH = process.env.LOCAL_REPO_PATH;
const POLL_MS = Number(process.env.FEEDBACK_WORKER_POLL_INTERVAL_MS) || 60_000;
const SOFT_TIMEOUT = Number(process.env.FEEDBACK_WORKER_CLAUDE_SOFT_TIMEOUT_MS) || 30 * 60_000;
const HARD_TIMEOUT = Number(process.env.FEEDBACK_WORKER_CLAUDE_HARD_TIMEOUT_MS) || 60 * 60_000;
const STALL_MS = Number(process.env.FEEDBACK_WORKER_CLAUDE_STALL_MS) || 5 * 60_000;
const MAX_TURNS = Number(process.env.FEEDBACK_WORKER_MAX_TURNS) || 50;
const WORKER_ID = process.env.WORKER_ID || `${hostname()}-feedback`;

function isEnabled() {
  return (process.env.FEEDBACK_WORKER_ENABLED ?? 'true').toLowerCase() !== 'false';
}

if (!API_URL || !API_KEY || !GH_TOKEN || !ANTHROPIC_AUTH_TOKEN || !LOCAL_REPO_PATH) {
  console.error('ERROR: FEEDBACK_WORKER_API_URL, FEEDBACK_WORKER_API_KEY, GH_TOKEN, ANTHROPIC_AUTH_TOKEN, LOCAL_REPO_PATH must be set.');
  process.exit(1);
}

const emitter = createEmitter({ apiUrl: API_URL, apiKey: API_KEY, workerId: WORKER_ID });
const heartbeat = createHeartbeat({ apiUrl: API_URL, apiKey: API_KEY, workerId: WORKER_ID, hostname: hostname() });

// Circuit breaker state
const failureWindow = [];
let pausedUntil = 0;
function recordOutcome(ok) {
  failureWindow.push({ ts: Date.now(), ok });
  while (failureWindow.length > 3) failureWindow.shift();
  const last3 = failureWindow.slice(-3);
  if (last3.length === 3 && last3.every((e) => !e.ok)) {
    pausedUntil = Date.now() + 60 * 60_000; // pause 1h
    console.warn(`[worker] Circuit breaker open until ${new Date(pausedUntil).toISOString()}`);
  }
}

function getFeatureType(issue) {
  const labels = new Set(issue.labels || []);
  if (labels.has('feature-request')) return 'feature';
  return 'bug';
}

async function processIssue(issue) {
  const log = (level, msg) => console.log(`[${new Date().toISOString()}] [#${issue.number}] ${level}: ${msg}`);

  emitter.emit('job-claimed', issue, `Worker ${WORKER_ID} claimed #${issue.number}`);

  // Self-loop guard (also applies when approved-by-admin is set — defensive)
  const loopCheck = await checkSelfLoop({ issue, repo: REPO, token: GH_TOKEN }).catch(() => ({ isLoop: false }));
  if (loopCheck.isLoop) {
    await commentOnIssue(REPO, issue.number, `🤖 **Möglicher Self-Loop.**\n\n${loopCheck.reason}\n\nBitte manuell prüfen — Worker überspringt.`, GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['needs-human'], GH_TOKEN).catch(() => {});
    emitter.emit('escalated', issue, 'Self-loop guard', { reason: loopCheck.reason, matchedFiles: loopCheck.matchedFiles });
    recordOutcome(true); // loop-escalation isn't a failure
    return;
  }

  // Claim: add auto-fix-running label; remove needs-human if approved-by-admin was set
  await addLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN);
  await removeLabels(REPO, issue.number, ['approved-by-admin', 'needs-human'], GH_TOKEN).catch(() => {});

  // Git-Reset: fresh main checkout, fetch, branch
  await resetHard(LOCAL_REPO_PATH).catch(() => {});
  await fetchOrigin(LOCAL_REPO_PATH);
  await checkoutMainFresh(LOCAL_REPO_PATH, 'main');
  const branch = branchName(issue.number, issue.title);
  await createBranchFromMain(LOCAL_REPO_PATH, branch, 'main');
  await configureIdentity(LOCAL_REPO_PATH, 'Feedback Worker', 'feedback-worker@rsm');

  const featureType = getFeatureType(issue);
  const prompt = buildPrompt({ issue, repoPath: LOCAL_REPO_PATH, featureType });

  emitter.emit('analysis-started', issue, 'Running claude CLI');

  // Buffered last-20-lines of claude output for event visibility
  const recentLines = [];
  function flushRecent(force = false) {
    if (!recentLines.length) return;
    if (!force && recentLines.length < 10) return;
    const chunk = recentLines.splice(0, recentLines.length).join('\n');
    emitter.emit('claude-output', issue, null, { lines: chunk.split('\n').slice(-20) });
  }

  let chunkFlushTimer = setInterval(() => flushRecent(true), 20_000);

  const result = await runClaude({
    promptText: prompt,
    cwd: LOCAL_REPO_PATH,
    anthropicAuthToken: ANTHROPIC_AUTH_TOKEN,
    maxTurns: MAX_TURNS,
    softTimeoutMs: SOFT_TIMEOUT,
    hardTimeoutMs: HARD_TIMEOUT,
    stallTimeoutMs: STALL_MS,
    onChunk: (line) => { recentLines.push(line); if (recentLines.length > 40) recentLines.splice(0, recentLines.length - 40); },
  });
  clearInterval(chunkFlushTimer);
  flushRecent(true);

  if (result.killedReason) {
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['needs-human'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **Timeout** (${result.killedReason}) — Claude wurde abgebrochen. Bitte Scope prüfen oder manuell fixen.`, GH_TOKEN).catch(() => {});
    emitter.emit('escalated', issue, `Timeout: ${result.killedReason}`, { stderr: result.stderr.slice(-1000) });
    recordOutcome(false);
    return;
  }

  const decision = extractDecision(result.stdout);
  if (!decision || !decision.decision) {
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **Parsing-Fehler**: Claude hat keinen DECISION-Block geliefert. Bitte manuell prüfen.`, GH_TOKEN).catch(() => {});
    emitter.emit('failed', issue, 'No DECISION block', { stdoutTail: result.stdout.slice(-1000) });
    recordOutcome(false);
    return;
  }

  emitter.emit('decision', issue, `decision=${decision.decision}`, { decision: decision.decision, reason: decision.reason, plan: decision.plan });

  if (decision.decision === 'escalate') {
    const plan = extractPlan(result.stdout) || { plan: decision.plan, risk: decision.reason };
    await resetHard(LOCAL_REPO_PATH).catch(() => {});
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['needs-human'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, buildEscalationComment({ plan, issueNumber: issue.number }), GH_TOKEN);
    emitter.emit('escalated', issue, decision.reason, { decision, plan });
    recordOutcome(true);
    return;
  }

  // proceed path: verify commit exists on branch
  const dirty = await gitStatusPorcelain(LOCAL_REPO_PATH);
  if (dirty) {
    // Claude left uncommitted changes — treat as failed
    await resetHard(LOCAL_REPO_PATH).catch(() => {});
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **Kein Commit erstellt** — Claude ließ uncommittete Änderungen zurück. Bitte manuell prüfen.`, GH_TOKEN).catch(() => {});
    emitter.emit('failed', issue, 'Claude produced no commit (dirty tree)', {});
    recordOutcome(false);
    return;
  }

  const changedFiles = await filesChangedSince(LOCAL_REPO_PATH, `origin/main`).catch(() => []);
  if (changedFiles.length === 0) {
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **Kein Diff** — Claude hat nichts geändert. Bitte manuell prüfen.`, GH_TOKEN).catch(() => {});
    emitter.emit('failed', issue, 'No changes on branch', {});
    recordOutcome(false);
    return;
  }

  const commitSha = await headSha(LOCAL_REPO_PATH).catch(() => null);
  const diffStat = await diffStatSummary(LOCAL_REPO_PATH, 'origin/main').catch(() => '');
  emitter.emit('commit', issue, `commit ${commitSha}`, { commit: commitSha, files: changedFiles.slice(0, 30), diffStat });

  await pushBranch(LOCAL_REPO_PATH, branch, GH_TOKEN);
  emitter.emit('pushed', issue, `pushed ${branch}`);

  const prTitle = formatPrTitle(issue.title, issue.number);
  const prBody = buildPrBody({
    issueNumber: issue.number,
    plan: decision.plan,
    changedFiles,
    diffStat,
    commitSha: commitSha || '(unknown)',
    adminUrl: `${API_URL}/de/admin/feedback-worker`,
  });
  const prLabels = ['auto-fix', 'user-feedback', featureType === 'feature' ? 'feature-request' : 'bug'];
  const prUrl = await createPullRequest({
    repo: REPO,
    branch,
    title: prTitle,
    body: prBody,
    labels: prLabels,
    token: GH_TOKEN,
    cwd: LOCAL_REPO_PATH,
  });
  emitter.emit('pr-created', issue, prUrl, { prUrl });

  const checks = await waitForPrChecks({ repo: REPO, prUrl, token: GH_TOKEN, timeoutMs: 15 * 60_000 });
  if (!checks.ok) {
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **CI-Fehler**: ${checks.reason}. PR: ${prUrl}. Bitte manuell prüfen.`, GH_TOKEN).catch(() => {});
    emitter.emit('failed', issue, `CI failed: ${checks.reason}`, { prUrl });
    recordOutcome(false);
    return;
  }
  emitter.emit('ci-passed', issue, 'CI green');

  const mergeCommit = await mergePr({ repo: REPO, prUrl, token: GH_TOKEN });
  emitter.emit('merged', issue, `merged ${mergeCommit}`, { prUrl, mergeCommit });

  const deployUrl = await triggerProdDeploy({ repo: REPO, token: GH_TOKEN }).catch(() => null);
  emitter.emit('deploy-triggered', issue, deployUrl || 'run url unknown', { runUrl: deployUrl });

  await commentOnIssue(
    REPO,
    issue.number,
    `🤖 **Auto-Fix done** — gemergt in ${mergeCommit || prUrl}. Deploy: ${deployUrl || '(triggered)'}`,
    GH_TOKEN
  ).catch(() => {});
  await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
  await addLabels(REPO, issue.number, ['auto-fix-done'], GH_TOKEN).catch(() => {});

  emitter.emit('done', issue, 'complete');
  recordOutcome(true);
}

async function mainLoop() {
  console.log(`[worker] Feedback auto-fix runner ${WORKER_ID} starting — repo ${REPO}`);
  while (true) {
    try {
      await heartbeat(isEnabled() ? 'idle' : 'paused');

      if (!isEnabled()) {
        await sleep(POLL_MS);
        continue;
      }

      if (Date.now() < pausedUntil) {
        await heartbeat('paused', { reason: 'circuit-breaker', until: new Date(pausedUntil).toISOString() });
        await sleep(POLL_MS);
        continue;
      }

      const issues = await listEligibleIssues({ repo: REPO, token: GH_TOKEN }).catch((err) => {
        console.warn(`[worker] listEligibleIssues failed: ${err.message}`);
        return [];
      });

      if (issues.length === 0) {
        await sleep(POLL_MS);
        continue;
      }

      const issue = issues[0];
      await heartbeat('running', { issueNumber: issue.number });

      try {
        await processIssue(issue);
      } catch (err) {
        console.error(`[worker] processIssue ${issue.number} threw:`, err);
        await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
        await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
        await commentOnIssue(REPO, issue.number, `🤖 **Worker-Fehler**: ${err.message.slice(0, 500)}`, GH_TOKEN).catch(() => {});
        emitter.emit('failed', issue, `Worker exception: ${err.message.slice(0, 300)}`);
        recordOutcome(false);
      }
      await emitter.flushNow().catch(() => {});
    } catch (outer) {
      console.error(`[worker] loop error:`, outer);
    }
    await sleep(POLL_MS);
  }
}

mainLoop().catch((err) => {
  console.error('fatal:', err);
  process.exit(1);
});
```

- [ ] **Step 2: Syntax-Check**

```bash
node --check scripts/feedback-worker/worker.mjs
```

Expected: keine Ausgabe.

- [ ] **Step 3: Commit**

```bash
git add scripts/feedback-worker/worker.mjs
git commit -m "feat(feedback-worker): main poll loop + orchestration"
```

---

## Task 10: Deploy Artifacts (systemd + env + README)

**Files:**
- Create: `scripts/feedback-worker/feedback-worker.service.template`
- Create: `scripts/feedback-worker/.env.example`
- Create: `scripts/feedback-worker/README.md`

- [ ] **Step 1: systemd-Unit-Template**

```ini
# scripts/feedback-worker/feedback-worker.service.template
# Copy to /etc/systemd/system/feedback-worker.service, then:
#   sudo systemctl daemon-reload
#   sudo systemctl enable feedback-worker
#   sudo systemctl start feedback-worker
[Unit]
Description=Feedback Auto-Fix Worker (Phase 2)
After=network.target

[Service]
Type=simple
User=azureuser
WorkingDirectory=/opt/feedback-worker
EnvironmentFile=/etc/feedback-worker.env
ExecStart=/usr/bin/node /opt/feedback-worker/worker.mjs
Restart=always
RestartSec=30
StandardOutput=append:/var/log/feedback-worker.log
StandardError=append:/var/log/feedback-worker.log

[Install]
WantedBy=multi-user.target
```

- [ ] **Step 2: .env.example**

```bash
# scripts/feedback-worker/.env.example
# Copy to /etc/feedback-worker.env on the VM, chmod 600.

# Nexus-App API (Prod)
FEEDBACK_WORKER_API_URL=https://rsm-nxs-prd-8r2.azurewebsites.net
FEEDBACK_WORKER_API_KEY=<generate-random-string-min-32-chars>

# GHE target
FEEDBACK_GITHUB_REPO=RSM-Digital-Solutions/RSM-Solution-Nexus

# Local clone that the worker operates on (keep clean, worker does hard reset)
LOCAL_REPO_PATH=/home/azureuser/repos/RSM-Solution-Nexus

# Worker identity
WORKER_ID=feedback-vm-01

# Runtime tuning (defaults shown)
FEEDBACK_WORKER_ENABLED=true
FEEDBACK_WORKER_POLL_INTERVAL_MS=60000
FEEDBACK_WORKER_CLAUDE_SOFT_TIMEOUT_MS=1800000
FEEDBACK_WORKER_CLAUDE_HARD_TIMEOUT_MS=3600000
FEEDBACK_WORKER_CLAUDE_STALL_MS=300000
FEEDBACK_WORKER_MAX_TURNS=50

# Secrets (reuse from dev-board-worker installation if possible)
GH_TOKEN=<existing-GitHub-PAT-with-repo-scope>
ANTHROPIC_AUTH_TOKEN=<existing-claude-code-auth>
```

- [ ] **Step 3: README**

```markdown
# Feedback Auto-Fix Worker

Runs alongside `dev-board-worker.service` on the same Azure VM. Polls GHE issues
in `RSM-Digital-Solutions/RSM-Solution-Nexus` with label `user-feedback` and
auto-fixes them via Claude Code CLI — or escalates to admin.

Spec: [docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md](../../docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md)

## Setup on the VM (one-time, alongside existing dev-board-worker)

Assumes the VM already has Node 20, `gh` CLI and `@anthropic-ai/claude-code`
installed from the dev-board-worker setup.

### 1. Clone the target repo (or reuse existing clone path)

```bash
sudo mkdir -p /home/azureuser/repos
cd /home/azureuser/repos
# if not already cloned:
git clone https://rsm-es-microsoft.ghe.com/RSM-Digital-Solutions/RSM-Solution-Nexus.git
cd RSM-Solution-Nexus
gh auth setup-git
```

The worker will run `git reset --hard` + `git clean -fd` + `git checkout main` at
the start of every run. Do **not** use this clone for manual work.

### 2. Install worker code

```bash
sudo mkdir -p /opt/feedback-worker
sudo chown azureuser:azureuser /opt/feedback-worker
git clone https://rsm-es-microsoft.ghe.com/RSM-Digital-Solutions/RSM-Solution-Nexus.git /tmp/nexus-update
cp -r /tmp/nexus-update/Nexus-App/scripts/feedback-worker/* /opt/feedback-worker/
```

### 3. Env-File

```bash
sudo cp /opt/feedback-worker/.env.example /etc/feedback-worker.env
sudo chmod 600 /etc/feedback-worker.env
sudo nano /etc/feedback-worker.env
# Fill in FEEDBACK_WORKER_API_KEY (generate random), reuse GH_TOKEN + ANTHROPIC_AUTH_TOKEN from dev-board-worker
```

Set the same `FEEDBACK_WORKER_API_KEY` as a Web-App-Setting on both Staging and
Prod App Services:

```bash
az webapp config appsettings set -n rsm-nxs-prd-8r2 -g rsm-solution-nexus \
  --settings FEEDBACK_WORKER_API_KEY=<same-random-string>
az webapp config appsettings set -n rsm-nxs-stg-4q7 -g rsm-solution-nexus \
  --settings FEEDBACK_WORKER_API_KEY=<same-random-string>
```

### 4. systemd

```bash
sudo cp /opt/feedback-worker/feedback-worker.service.template /etc/systemd/system/feedback-worker.service
sudo systemctl daemon-reload
sudo systemctl enable feedback-worker
sudo systemctl start feedback-worker
sudo systemctl status feedback-worker
```

### 5. Logs

```bash
sudo journalctl -u feedback-worker -f
tail -f /var/log/feedback-worker.log
```

## Kill Switch

Set `FEEDBACK_WORKER_ENABLED=false` in `/etc/feedback-worker.env` and restart
the service. The worker will keep polling (heartbeats + "paused" status) but
never claim an issue.

```bash
sudo sed -i 's/^FEEDBACK_WORKER_ENABLED=.*/FEEDBACK_WORKER_ENABLED=false/' /etc/feedback-worker.env
sudo systemctl restart feedback-worker
```

## Updates

```bash
cd /tmp/nexus-update && git pull
sudo cp /tmp/nexus-update/Nexus-App/scripts/feedback-worker/worker.mjs /opt/feedback-worker/
sudo cp -r /tmp/nexus-update/Nexus-App/scripts/feedback-worker/lib /opt/feedback-worker/
sudo systemctl restart feedback-worker
```

## Smoke-Test

1. Feedback-Widget auf Prod öffnen, simplen Bug melden (e.g. "Typo in german dashboard subtitle — should read 'Kundenservice' instead of 'Kundenservise'").
2. Within ~2 min the issue should show label `auto-fix-running`.
3. Within ~10 min the issue should have label `auto-fix-done` with a comment linking the PR and deploy run.
4. If escalated: label `needs-human` plus a comment with the plan.
```

- [ ] **Step 4: Lint Markdown + shell syntax (best-effort)**

```bash
# No linter required; spot-check that files exist and are non-empty
ls -la scripts/feedback-worker/feedback-worker.service.template scripts/feedback-worker/.env.example scripts/feedback-worker/README.md
wc -l scripts/feedback-worker/*.template scripts/feedback-worker/.env.example scripts/feedback-worker/README.md
```

Expected: alle drei Dateien vorhanden, nicht leer.

- [ ] **Step 5: Commit**

```bash
git add scripts/feedback-worker/feedback-worker.service.template scripts/feedback-worker/.env.example scripts/feedback-worker/README.md
git commit -m "feat(feedback-worker): systemd unit + env example + README"
```

---

## Task 11: Push, PR, Merge, Migration, Prod Deploy, VM Rollout

**Files:** keine — Deployment

- [ ] **Step 1: TypeScript + syntax final check**

```bash
export PATH="/c/Program Files/nodejs:$PATH"
npx tsc --noEmit
for f in scripts/feedback-worker/worker.mjs scripts/feedback-worker/lib/*.mjs; do
  node --check "$f" || { echo "syntax failed: $f"; exit 1; }
done
echo "all checks passed"
```

Expected: `all checks passed`, kein TS-Fehler.

- [ ] **Step 2: Push + PR**

```bash
git push -u origin feature/feedback-worker-m1
gh pr create --title "feat(feedback-worker): Phase 2 M1 — autonomous auto-fix runner" --body "$(cat <<'EOF'
## Summary
- Neuer systemd-Service \`feedback-worker\` auf bestehender Azure VM (neben \`dev-board-worker\`)
- Pollt GHE-Issues in \`RSM-Digital-Solutions/RSM-Solution-Nexus\` mit Label \`user-feedback\`, ausschließend \`auto-fix-running|auto-fix-done|auto-fix-failed|needs-human\` (außer \`approved-by-admin\` überschreibt \`needs-human\`)
- Claude Code CLI mit \`--permission-mode bypassPermissions\`, strukturiertem DECISION/PLAN-Output-Parsing
- proceed: Fix → Branch \`auto-fix/issue-<n>-<slug>\` → Commit → Push → PR \`🤖 auto-fix #<n>: ...\` → Auto-Merge (Squash) nach CI-Grün → Prod-Deploy-Trigger
- escalate: Kommentar mit Plan + \`needs-human\`-Label
- Safety: Kill-Switch \`FEEDBACK_WORKER_ENABLED\`, Circuit-Breaker 3× Fail → 1 h Pause, Soft/Hard-Timeouts (30 min / 60 min + 5 min Stall-Kill), Self-Loop-Guard
- Neue DB-Migration 025, API-Endpoints \`/api/feedback-worker/{events,heartbeat,jobs,workers}\` (Worker-Key / Admin-Session), Types + DB-Client unter \`features/feedback-worker/lib/\`
- Kein UI (folgt in M2)

## Test plan
- [ ] Migration 025 auf \`nexus-prod\` durchgeführt (via \`/api/migrate\`)
- [ ] \`FEEDBACK_WORKER_API_KEY\` auf Staging + Prod App Service gesetzt
- [ ] Worker auf VM installiert und gestartet (\`systemctl status feedback-worker\` → active)
- [ ] Test-Issue über Feedback-Widget auf Prod → erhält Label \`auto-fix-running\` innerhalb 2 min
- [ ] Bei simplem Fix: Label \`auto-fix-done\` + PR-Kommentar + Deploy-Link
- [ ] Bei Infra-Anforderung: Label \`needs-human\` + Plan-Kommentar
- [ ] Kill-Switch funktioniert: \`FEEDBACK_WORKER_ENABLED=false\` → keine neuen Claims

Spec: \`docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md\`
Plan: \`docs/superpowers/plans/2026-04-22-feedback-auto-fix-runner-m1.md\`

M2 (Admin-Dashboard) folgt als eigener PR.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

Expected: PR-URL zurückgegeben.

- [ ] **Step 3: Merge**

```bash
PR_NUM=$(gh pr list --head feature/feedback-worker-m1 --json number --jq '.[0].number')
gh pr merge "$PR_NUM" --squash --delete-branch --admin
gh pr view "$PR_NUM" --json state,mergedAt,mergeCommit
```

Expected: `state: MERGED`, mergeCommit-SHA zurückgegeben.

- [ ] **Step 4: Migration 025 auf Prod-DB ausführen (manuell)**

Via Nexus-App Migrate-Endpoint (umgeht Azure-SQL-Firewall-Trouble):

```bash
AUTH_SECRET=$(az webapp config appsettings list -n rsm-nxs-prd-8r2 -g rsm-solution-nexus --query "[?name=='MIGRATE_API_KEY'].value" -o tsv)
curl -X POST "https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate" \
  -H "Authorization: Bearer $AUTH_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"file":"025_feedback_worker.sql"}'
```

Expected: `{"success": true, ...}`.

- [ ] **Step 5: FEEDBACK_WORKER_API_KEY auf beiden App Services setzen (shared secret)**

```bash
KEY=$(openssl rand -hex 32)
az webapp config appsettings set -n rsm-nxs-prd-8r2 -g rsm-solution-nexus --settings FEEDBACK_WORKER_API_KEY="$KEY"
az webapp config appsettings set -n rsm-nxs-stg-4q7 -g rsm-solution-nexus --settings FEEDBACK_WORKER_API_KEY="$KEY"
echo "KEY=$KEY  # copy to /etc/feedback-worker.env on the VM"
```

- [ ] **Step 6: Prod-Deploy triggern (falls nicht bereits auto-triggered)**

```bash
gh workflow run deploy.yml -f environment=production
```

- [ ] **Step 7: VM-Rollout (manuell per SSH)**

SSH auf die Dev-Board-Worker-VM und die Schritte aus [scripts/feedback-worker/README.md](../../scripts/feedback-worker/README.md) ausführen:
1. Worker-Code nach `/opt/feedback-worker/` kopieren
2. `/etc/feedback-worker.env` mit echten Secrets befüllen (`FEEDBACK_WORKER_API_KEY` = `$KEY` von oben, `GH_TOKEN` + `ANTHROPIC_AUTH_TOKEN` von bestehendem dev-board-worker kopieren)
3. systemd-Service aktivieren und starten
4. `sudo journalctl -u feedback-worker -f` zur Live-Beobachtung

- [ ] **Step 8: Smoke-Test**

1. Feedback-Widget auf `https://rsm-nxs-prd-8r2.azurewebsites.net/de` öffnen.
2. Test-Bug melden mit klar kleinem Scope: Titel "Typo im Dashboard-Subtitle", Beschreibung: "Im Dashboard-Subtitle steht 'Betriebssystem für Digital Solutions'. Bitte in 'Betriebssystem für Digital Solutions' ändern." (absichtlich trivial — Claude sollte proceed wählen und den String in `messages/de.json` anpassen).
3. Innerhalb 2 min: GHE-Issue zeigt Label `auto-fix-running`.
4. Innerhalb 10 min: Entweder Label `auto-fix-done` + PR-Link + Deploy-Link, oder Label `needs-human` mit Plan-Kommentar.
5. Zweiter Test mit Eskalations-Trigger: Titel "Bitte eine neue Azure-Datenbank hinzufügen" → sollte `needs-human` erhalten.
6. Kill-Switch: `FEEDBACK_WORKER_ENABLED=false` → neues Issue bleibt unberührt.

---

## Spec-Coverage-Check (Self-Review)

| Spec-Abschnitt | Task |
|---|---|
| VM-Worker neben dev-board-worker | Task 9, 10 |
| State-Labels (auto-fix-running / done / failed / needs-human / approved-by-admin) | Task 6 (github-issues), Task 9 (orchestration) |
| Claude-Entscheidungsmatrix / Eskalations-Kriterien | Task 8 (prompt-builder), Task 9 (runtime enforcement via Claude) |
| PR-Konvention (Branch, Title, Body, Labels, Author) | Task 5 (slugify), Task 6 (createPR), Task 8 (buildPrBody), Task 9 (identity config) |
| Safety-Nets (Kill-Switch, Timeouts, Circuit-Breaker, Self-Loop) | Task 7, 8, 9 |
| Event-Ingest (events, heartbeat) | Task 3 |
| Admin-Read-Endpoints (jobs, events, workers) | Task 4 |
| DB-Schema 025 | Task 1 |
| DB-Client | Task 2 |
| Env-Config | Task 9 (worker reads), Task 10 (.env.example dokumentiert) |
| systemd-Unit | Task 10 |
| Install-Docs | Task 10 (README) |
| Smoke-Test-Ablauf | Task 11 |
| M2 (Admin-Dashboard) | **ausgelagert** — separater Plan nach M1 |

Kein Gap identifiziert.
