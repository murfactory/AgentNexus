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
