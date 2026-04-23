import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProjectMilestone, MilestoneType } from "../../types";

function toIsoDate(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function mapRow(r: Record<string, unknown>): ProjectMilestone {
  return {
    id: Number(r.id),
    project_id: String(r.project_id),
    name: String(r.name),
    due_date: toIsoDate(r.due_date),
    type: r.type as MilestoneType,
    note: (r.note as string | null) ?? null,
  };
}

const SELECT = `SELECT id, project_id, name, due_date, type, note FROM ProjectMilestones`;

export async function listMilestones(projectId: string): Promise<ProjectMilestone[]> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .query(`${SELECT} WHERE project_id = @pid ORDER BY due_date`);
  return res.recordset.map(mapRow);
}

export async function getMilestone(id: number): Promise<ProjectMilestone | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("id", sql.Int, id)
    .query(`${SELECT} WHERE id = @id`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

export interface CreateMilestoneInput {
  name: string;
  due_date: string;
  type: MilestoneType;
  note?: string | null;
}

export async function createMilestone(
  projectId: string,
  d: CreateMilestoneInput,
): Promise<ProjectMilestone> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("name", sql.NVarChar, d.name)
    .input("dd", sql.Date, d.due_date)
    .input("tp", sql.NVarChar, d.type)
    .input("note", sql.NVarChar, d.note ?? null)
    .query(`INSERT INTO ProjectMilestones (project_id, name, due_date, type, note)
            OUTPUT INSERTED.id
            VALUES (@pid, @name, @dd, @tp, @note)`);
  const created = await getMilestone(Number(res.recordset[0].id));
  if (!created) throw new Error("Failed to load created milestone");
  return created;
}

export interface UpdateMilestonePatch {
  name?: string;
  due_date?: string;
  type?: MilestoneType;
  note?: string | null;
}

export async function updateMilestone(
  id: number,
  patch: UpdateMilestonePatch,
): Promise<ProjectMilestone | null> {
  const pool = await getPool();
  const fields: string[] = [];
  const req = pool.request().input("id", sql.Int, id);
  if ("name" in patch) {
    req.input("name", sql.NVarChar, patch.name ?? null);
    fields.push("name = @name");
  }
  if ("due_date" in patch) {
    req.input("due_date", sql.Date, patch.due_date ?? null);
    fields.push("due_date = @due_date");
  }
  if ("type" in patch) {
    req.input("type", sql.NVarChar, patch.type ?? null);
    fields.push("type = @type");
  }
  if ("note" in patch) {
    req.input("note", sql.NVarChar, patch.note ?? null);
    fields.push("note = @note");
  }
  if (!fields.length) return getMilestone(id);
  await req.query(`UPDATE ProjectMilestones SET ${fields.join(", ")} WHERE id = @id`);
  return getMilestone(id);
}

export async function deleteMilestone(id: number): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.Int, id)
    .query(`DELETE FROM ProjectMilestones WHERE id = @id`);
}
