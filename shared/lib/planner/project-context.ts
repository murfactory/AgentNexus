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
