import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProjectRisk, RiskImpact, RiskStatus } from "../../types";

function toIsoDateTime(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function mapRow(r: Record<string, unknown>): ProjectRisk {
  return {
    id: Number(r.id),
    project_id: String(r.project_id),
    risk_text: String(r.risk_text),
    details: (r.details as string | null) ?? null,
    impact: r.impact as RiskImpact,
    mitigation: (r.mitigation as string | null) ?? null,
    assignee_user_id: r.assignee_user_id != null ? Number(r.assignee_user_id) : null,
    assignee_name: (r.assignee_name as string | null) ?? null,
    ado_id: r.ado_id != null ? Number(r.ado_id) : null,
    status: r.status as RiskStatus,
    created_by: Number(r.created_by),
    created_at: toIsoDateTime(r.created_at) ?? "",
  };
}

const SELECT = `SELECT rk.id, rk.project_id, rk.risk_text, rk.details, rk.impact, rk.mitigation,
                       rk.assignee_user_id, u.display_name AS assignee_name,
                       rk.ado_id, rk.status, rk.created_by, rk.created_at
                FROM ProjectRisks rk
                LEFT JOIN WorkspaceUsers u ON u.id = rk.assignee_user_id`;

export type RiskListFilter = RiskStatus | "all";

export async function listRisks(
  projectId: string,
  status: RiskListFilter = "all",
): Promise<ProjectRisk[]> {
  const pool = await getPool();
  const req = pool.request().input("pid", sql.UniqueIdentifier, projectId);
  let where = "rk.project_id = @pid";
  if (status !== "all") {
    req.input("st", sql.NVarChar, status);
    where += " AND rk.status = @st";
  }
  const res = await req.query(`${SELECT} WHERE ${where} ORDER BY rk.created_at DESC`);
  return res.recordset.map(mapRow);
}

export async function getRisk(id: number): Promise<ProjectRisk | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("id", sql.Int, id)
    .query(`${SELECT} WHERE rk.id = @id`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

export interface CreateRiskInput {
  risk_text: string;
  details?: string | null;
  impact?: RiskImpact;
  mitigation?: string | null;
  assignee_user_id?: number | null;
  ado_id?: number | null;
  status?: RiskStatus;
}

export async function createRisk(
  projectId: string,
  createdBy: number,
  d: CreateRiskInput,
): Promise<ProjectRisk> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("txt", sql.NVarChar, d.risk_text)
    .input("det", sql.NVarChar, d.details ?? null)
    .input("imp", sql.NVarChar, d.impact ?? "medium")
    .input("mit", sql.NVarChar, d.mitigation ?? null)
    .input("aid", sql.Int, d.assignee_user_id ?? null)
    .input("ado", sql.Int, d.ado_id ?? null)
    .input("st", sql.NVarChar, d.status ?? "open")
    .input("cb", sql.Int, createdBy)
    .query(`INSERT INTO ProjectRisks
              (project_id, risk_text, details, impact, mitigation, assignee_user_id, ado_id, status, created_by)
            OUTPUT INSERTED.id
            VALUES (@pid, @txt, @det, @imp, @mit, @aid, @ado, @st, @cb)`);
  const created = await getRisk(Number(res.recordset[0].id));
  if (!created) throw new Error("Failed to load created risk");
  return created;
}

export interface UpdateRiskPatch {
  risk_text?: string;
  details?: string | null;
  impact?: RiskImpact;
  mitigation?: string | null;
  assignee_user_id?: number | null;
  ado_id?: number | null;
  status?: RiskStatus;
}

export async function updateRisk(
  id: number,
  patch: UpdateRiskPatch,
): Promise<ProjectRisk | null> {
  const pool = await getPool();
  const fields: string[] = [];
  const req = pool.request().input("id", sql.Int, id);
  if ("risk_text" in patch) {
    req.input("risk_text", sql.NVarChar, patch.risk_text ?? null);
    fields.push("risk_text = @risk_text");
  }
  if ("details" in patch) {
    req.input("details", sql.NVarChar, patch.details ?? null);
    fields.push("details = @details");
  }
  if ("impact" in patch) {
    req.input("impact", sql.NVarChar, patch.impact ?? null);
    fields.push("impact = @impact");
  }
  if ("mitigation" in patch) {
    req.input("mitigation", sql.NVarChar, patch.mitigation ?? null);
    fields.push("mitigation = @mitigation");
  }
  if ("assignee_user_id" in patch) {
    req.input("assignee_user_id", sql.Int, patch.assignee_user_id ?? null);
    fields.push("assignee_user_id = @assignee_user_id");
  }
  if ("ado_id" in patch) {
    req.input("ado_id", sql.Int, patch.ado_id ?? null);
    fields.push("ado_id = @ado_id");
  }
  if ("status" in patch) {
    req.input("status", sql.NVarChar, patch.status ?? null);
    fields.push("status = @status");
  }
  if (!fields.length) return getRisk(id);
  await req.query(`UPDATE ProjectRisks SET ${fields.join(", ")} WHERE id = @id`);
  return getRisk(id);
}

export async function deleteRisk(id: number): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.Int, id)
    .query(`DELETE FROM ProjectRisks WHERE id = @id`);
}
