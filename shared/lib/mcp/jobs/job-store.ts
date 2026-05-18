// shared/lib/mcp/jobs/job-store.ts
//
// Thin data-access layer for the McpJobs table (migration 050).
// Used exclusively by async MCP tools that fire-and-forget background work
// and return a jobId for the caller to poll via mcp_get_job.
//
// McpJobs has NO RLS policy (no user_id FK, not a multi-tenant row-level
// filtered table) — bare getPool() is correct here.

import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import { v4 as uuidv4 } from "uuid";

export interface JobRow {
  id: string;
  user_email: string;
  tool: string;
  status: "pending" | "done" | "failed";
  input_json: string;
  result_json: string | null;
  error_text: string | null;
  created_at: Date;
  completed_at: Date | null;
}

function mapRow(r: Record<string, unknown>): JobRow {
  return {
    id: String(r.id),
    user_email: String(r.user_email),
    tool: String(r.tool),
    status: r.status as JobRow["status"],
    input_json: String(r.input_json),
    result_json: (r.result_json as string | null) ?? null,
    error_text: (r.error_text as string | null) ?? null,
    created_at: r.created_at instanceof Date ? r.created_at : new Date(String(r.created_at)),
    completed_at:
      r.completed_at != null
        ? r.completed_at instanceof Date
          ? r.completed_at
          : new Date(String(r.completed_at))
        : null,
  };
}

/**
 * Create a new McpJob row in 'pending' state.
 * @returns jobId (UUID string)
 */
export async function createJob(
  userEmail: string,
  tool: string,
  input: unknown,
): Promise<string> {
  const id = uuidv4();
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .input("email", sql.NVarChar, userEmail)
    .input("tool", sql.NVarChar, tool)
    .input("input", sql.NVarChar, JSON.stringify(input))
    .query(`INSERT INTO dbo.McpJobs (id, user_email, tool, status, input_json)
            VALUES (@id, @email, @tool, 'pending', @input)`);
  return id;
}

/**
 * Retrieve a single job by ID. Returns null if not found.
 */
export async function getJob(jobId: string): Promise<JobRow | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("id", sql.UniqueIdentifier, jobId)
    .query(`SELECT id, user_email, tool, status, input_json, result_json,
                   error_text, created_at, completed_at
            FROM dbo.McpJobs
            WHERE id = @id`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

/**
 * Mark a job as 'done' and store the serialised result.
 */
export async function completeJob(jobId: string, result: unknown): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, jobId)
    .input("result", sql.NVarChar, JSON.stringify(result))
    .query(`UPDATE dbo.McpJobs
            SET status = 'done',
                result_json = @result,
                completed_at = SYSUTCDATETIME()
            WHERE id = @id`);
}

/**
 * Mark a job as 'failed' and store the error message.
 */
export async function failJob(jobId: string, errorMessage: string): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, jobId)
    .input("err", sql.NVarChar, errorMessage)
    .query(`UPDATE dbo.McpJobs
            SET status = 'failed',
                error_text = @err,
                completed_at = SYSUTCDATETIME()
            WHERE id = @id`);
}
