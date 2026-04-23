import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProjectDecision, DecisionStatus } from "../../types";

function toIsoDate(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function toIsoDateTime(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function mapRow(r: Record<string, unknown>): ProjectDecision {
  return {
    id: Number(r.id),
    project_id: String(r.project_id),
    decision_text: String(r.decision_text),
    details: (r.details as string | null) ?? null,
    assignee_user_id: r.assignee_user_id != null ? Number(r.assignee_user_id) : null,
    assignee_name: (r.assignee_name as string | null) ?? null,
    due_date: toIsoDate(r.due_date),
    ado_id: r.ado_id != null ? Number(r.ado_id) : null,
    status: r.status as DecisionStatus,
    closed_at: toIsoDateTime(r.closed_at),
    created_by: Number(r.created_by),
    created_at: toIsoDateTime(r.created_at) ?? "",
  };
}

const SELECT = `SELECT d.id, d.project_id, d.decision_text, d.details, d.assignee_user_id,
                       u.display_name AS assignee_name,
                       d.due_date, d.ado_id, d.status, d.closed_at, d.created_by, d.created_at
                FROM ProjectDecisions d
                LEFT JOIN WorkspaceUsers u ON u.id = d.assignee_user_id`;

export type DecisionListFilter = "open" | "closed" | "all";

export async function listDecisions(
  projectId: string,
  status: DecisionListFilter = "all",
): Promise<ProjectDecision[]> {
  const pool = await getPool();
  const req = pool.request().input("pid", sql.UniqueIdentifier, projectId);
  let where = "d.project_id = @pid";
  if (status !== "all") {
    req.input("st", sql.NVarChar, status);
    where += " AND d.status = @st";
  }
  const res = await req.query(`${SELECT} WHERE ${where} ORDER BY d.created_at DESC`);
  return res.recordset.map(mapRow);
}

export async function getDecision(id: number): Promise<ProjectDecision | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("id", sql.Int, id)
    .query(`${SELECT} WHERE d.id = @id`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

export interface CreateDecisionInput {
  decision_text: string;
  details?: string | null;
  assignee_user_id?: number | null;
  due_date?: string | null;
  ado_id?: number | null;
  status?: DecisionStatus;
}

export async function createDecision(
  projectId: string,
  createdBy: number,
  d: CreateDecisionInput,
): Promise<ProjectDecision> {
  const pool = await getPool();
  const status = d.status ?? "open";
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("txt", sql.NVarChar, d.decision_text)
    .input("det", sql.NVarChar, d.details ?? null)
    .input("aid", sql.Int, d.assignee_user_id ?? null)
    .input("dd", sql.Date, d.due_date ?? null)
    .input("ado", sql.Int, d.ado_id ?? null)
    .input("st", sql.NVarChar, status)
    .input("cb", sql.Int, createdBy)
    .query(`INSERT INTO ProjectDecisions
              (project_id, decision_text, details, assignee_user_id, due_date, ado_id, status, closed_at, created_by)
            OUTPUT INSERTED.id
            VALUES (@pid, @txt, @det, @aid, @dd, @ado,
                    @st,
                    CASE WHEN @st = 'closed' THEN GETUTCDATE() ELSE NULL END,
                    @cb)`);
  const created = await getDecision(Number(res.recordset[0].id));
  if (!created) throw new Error("Failed to load created decision");
  return created;
}

export interface UpdateDecisionPatch {
  decision_text?: string;
  details?: string | null;
  assignee_user_id?: number | null;
  due_date?: string | null;
  ado_id?: number | null;
  status?: DecisionStatus;
}

export async function updateDecision(
  id: number,
  patch: UpdateDecisionPatch,
): Promise<ProjectDecision | null> {
  const pool = await getPool();
  const fields: string[] = [];
  const req = pool.request().input("id", sql.Int, id);
  if ("decision_text" in patch) {
    req.input("decision_text", sql.NVarChar, patch.decision_text ?? null);
    fields.push("decision_text = @decision_text");
  }
  if ("details" in patch) {
    req.input("details", sql.NVarChar, patch.details ?? null);
    fields.push("details = @details");
  }
  if ("assignee_user_id" in patch) {
    req.input("assignee_user_id", sql.Int, patch.assignee_user_id ?? null);
    fields.push("assignee_user_id = @assignee_user_id");
  }
  if ("due_date" in patch) {
    req.input("due_date", sql.Date, patch.due_date ?? null);
    fields.push("due_date = @due_date");
  }
  if ("ado_id" in patch) {
    req.input("ado_id", sql.Int, patch.ado_id ?? null);
    fields.push("ado_id = @ado_id");
  }
  if ("status" in patch) {
    req.input("status", sql.NVarChar, patch.status ?? null);
    fields.push("status = @status");
    if (patch.status === "closed") {
      fields.push("closed_at = GETUTCDATE()");
    } else if (patch.status === "open") {
      fields.push("closed_at = NULL");
    }
  }
  if (!fields.length) return getDecision(id);
  await req.query(`UPDATE ProjectDecisions SET ${fields.join(", ")} WHERE id = @id`);
  return getDecision(id);
}

export async function deleteDecision(id: number): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.Int, id)
    .query(`DELETE FROM ProjectDecisions WHERE id = @id`);
}
