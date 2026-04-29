import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";

export interface ProjectBudgetUsage {
  /** Total billable + non-billable hours logged on the project. */
  hoursUsed: number;
  /** EUR cost = SUM(hours × team-member.hourly_rate). Members without rate
   *  contribute 0 EUR (their hours still count toward `hoursUsed`). */
  eurUsed: number;
}

/**
 * Aggregate WorkspaceTimeEntries against a Projektplaner project.
 *
 * Time entries can attach to a project via either `feature_id`
 * (`WorkspaceFeatures.project_id`) or directly via `work_package_id`
 * (`WorkspaceWorkPackages.project_id`). Both paths point at the same
 * UUID `Projects.id` after migration 029. We OR them so the query catches
 * entries booked on either kind of artefact.
 *
 * Returns zeros if no entries match. Never throws — the PPT export must
 * not fail on a budget-aggregation hiccup.
 */
export async function getProjectBudgetUsage(
  projectId: string,
): Promise<ProjectBudgetUsage> {
  try {
    const pool = await getPool();
    const res = await pool
      .request()
      .input("pid", sql.UniqueIdentifier, projectId)
      .query(`
        SELECT
          COALESCE(SUM(CAST(te.duration_minutes AS DECIMAL(18,4)) / 60.0), 0) AS hours_used,
          COALESCE(SUM(CAST(te.duration_minutes AS DECIMAL(18,4)) / 60.0 * COALESCE(tm.hourly_rate, 0)), 0) AS eur_used
        FROM WorkspaceTimeEntries te
        LEFT JOIN WorkspaceFeatures f ON te.feature_id = f.id
        LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
        LEFT JOIN WorkspaceTeamMembers tm ON tm.user_email = te.user_id
        WHERE te.duration_minutes IS NOT NULL
          AND (f.project_id = @pid OR wp.project_id = @pid)
      `);
    const row = (res.recordset[0] as Record<string, unknown> | undefined) ?? {};
    return {
      hoursUsed: Number(row.hours_used) || 0,
      eurUsed: Number(row.eur_used) || 0,
    };
  } catch (err) {
    console.warn("[budget] getProjectBudgetUsage failed:", err);
    return { hoursUsed: 0, eurUsed: 0 };
  }
}
