import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { Project, ProjectStatus } from "../../types";

function toIsoDate(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function mapRow(r: Record<string, unknown>): Project {
  return {
    id: String(r.id),
    name: String(r.name),
    customer_id: r.customer_id ? String(r.customer_id) : null,
    customer_name: (r.customer_name as string | null) ?? null,
    status: r.status as ProjectStatus,
    manager_id: r.manager_id != null ? Number(r.manager_id) : null,
    manager_name: (r.manager_name as string | null) ?? null,
    start_date: toIsoDate(r.start_date),
    end_date: toIsoDate(r.end_date),
    color: (r.color as string | null) ?? null,
    devops_project_name: (r.devops_project_name as string | null) ?? null,
    devops_area_path: (r.devops_area_path as string | null) ?? null,
    budget_amount: r.budget_amount != null ? Number(r.budget_amount) : null,
    budget_hours: r.budget_hours != null ? Number(r.budget_hours) : null,
    phase_template_version: String(r.phase_template_version ?? "erp-v1"),
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  };
}

const SELECT = `SELECT p.id, p.name, p.customer_id, p.status, p.manager_id, p.start_date, p.end_date,
                       p.color, p.devops_project_name, p.devops_area_path, p.budget_amount, p.budget_hours,
                       p.phase_template_version, p.created_at, p.updated_at,
                       c.name AS customer_name, u.display_name AS manager_name
                FROM Projects p
                LEFT JOIN Customers c ON c.id = p.customer_id
                LEFT JOIN WorkspaceUsers u ON u.id = p.manager_id`;

export interface ListProjectsFilter {
  statuses?: ProjectStatus[];
  customer_id?: string | null;
  manager_id?: number | null;
  q?: string;
}

export async function listProjects(f: ListProjectsFilter = {}): Promise<Project[]> {
  const pool = await getPool();
  const req = pool.request();
  const cl: string[] = [];
  if (f.statuses?.length) {
    const p = f.statuses
      .map((s, i) => {
        req.input(`s${i}`, sql.NVarChar, s);
        return `@s${i}`;
      })
      .join(",");
    cl.push(`p.status IN (${p})`);
  }
  if (f.customer_id) {
    req.input("cid", sql.UniqueIdentifier, f.customer_id);
    cl.push("p.customer_id = @cid");
  }
  if (f.manager_id) {
    req.input("mid", sql.Int, f.manager_id);
    cl.push("p.manager_id = @mid");
  }
  if (f.q) {
    req.input("q", sql.NVarChar, `%${f.q}%`);
    cl.push("(p.name LIKE @q OR c.name LIKE @q)");
  }
  const res = await req.query(
    `${SELECT} ${cl.length ? `WHERE ${cl.join(" AND ")}` : ""} ORDER BY p.name`,
  );
  return res.recordset.map(mapRow);
}

export async function getProject(id: string): Promise<Project | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`${SELECT} WHERE p.id = @id`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

export interface CreateProjectInput {
  name: string;
  customer_id?: string | null;
  manager_id?: number | null;
  status?: ProjectStatus;
  start_date?: string | null;
  end_date?: string | null;
  color?: string | null;
  devops_project_name?: string | null;
  devops_area_path?: string | null;
  budget_amount?: number | null;
  budget_hours?: number | null;
}

export async function createProject(d: CreateProjectInput): Promise<Project> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("name", sql.NVarChar, d.name)
    .input("cid", sql.UniqueIdentifier, d.customer_id ?? null)
    .input("mid", sql.Int, d.manager_id ?? null)
    .input("st", sql.NVarChar, d.status ?? "planned")
    .input("sd", sql.Date, d.start_date ?? null)
    .input("ed", sql.Date, d.end_date ?? null)
    .input("col", sql.NVarChar, d.color ?? null)
    .input("dpn", sql.NVarChar, d.devops_project_name ?? null)
    .input("dap", sql.NVarChar, d.devops_area_path ?? null)
    .input("ba", sql.Decimal(18, 2), d.budget_amount ?? null)
    .input("bh", sql.Int, d.budget_hours ?? null)
    .query(`INSERT INTO Projects (name, customer_id, manager_id, status, start_date, end_date, color,
              devops_project_name, devops_area_path, budget_amount, budget_hours)
            OUTPUT INSERTED.id
            VALUES (@name, @cid, @mid, @st, @sd, @ed, @col, @dpn, @dap, @ba, @bh)`);
  const created = await getProject(String(res.recordset[0].id));
  if (!created) throw new Error("Failed to load created project");
  return created;
}

export interface UpdateProjectPatch {
  name?: string;
  customer_id?: string | null;
  manager_id?: number | null;
  status?: ProjectStatus;
  start_date?: string | null;
  end_date?: string | null;
  color?: string | null;
  devops_project_name?: string | null;
  devops_area_path?: string | null;
  budget_amount?: number | null;
  budget_hours?: number | null;
}

export async function updateProject(id: string, patch: UpdateProjectPatch): Promise<Project | null> {
  const pool = await getPool();
  const fields: string[] = [];
  const req = pool.request().input("id", sql.UniqueIdentifier, id);
  if ("name" in patch) {
    req.input("name", sql.NVarChar, patch.name ?? null);
    fields.push("name = @name");
  }
  if ("customer_id" in patch) {
    req.input("customer_id", sql.UniqueIdentifier, patch.customer_id ?? null);
    fields.push("customer_id = @customer_id");
  }
  if ("manager_id" in patch) {
    req.input("manager_id", sql.Int, patch.manager_id ?? null);
    fields.push("manager_id = @manager_id");
  }
  if ("status" in patch) {
    req.input("status", sql.NVarChar, patch.status ?? null);
    fields.push("status = @status");
  }
  if ("start_date" in patch) {
    req.input("start_date", sql.Date, patch.start_date ?? null);
    fields.push("start_date = @start_date");
  }
  if ("end_date" in patch) {
    req.input("end_date", sql.Date, patch.end_date ?? null);
    fields.push("end_date = @end_date");
  }
  if ("color" in patch) {
    req.input("color", sql.NVarChar, patch.color ?? null);
    fields.push("color = @color");
  }
  if ("devops_project_name" in patch) {
    req.input("devops_project_name", sql.NVarChar, patch.devops_project_name ?? null);
    fields.push("devops_project_name = @devops_project_name");
  }
  if ("devops_area_path" in patch) {
    req.input("devops_area_path", sql.NVarChar, patch.devops_area_path ?? null);
    fields.push("devops_area_path = @devops_area_path");
  }
  if ("budget_amount" in patch) {
    req.input("budget_amount", sql.Decimal(18, 2), patch.budget_amount ?? null);
    fields.push("budget_amount = @budget_amount");
  }
  if ("budget_hours" in patch) {
    req.input("budget_hours", sql.Int, patch.budget_hours ?? null);
    fields.push("budget_hours = @budget_hours");
  }
  if (!fields.length) return getProject(id);
  await req.query(
    `UPDATE Projects SET ${fields.join(", ")}, updated_at = GETUTCDATE() WHERE id = @id`,
  );
  return getProject(id);
}

export async function deleteProject(id: string): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`DELETE FROM Projects WHERE id = @id`);
}
