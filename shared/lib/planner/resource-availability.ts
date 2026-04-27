import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ResourceAvailabilityEntry } from "@/features/projektplaner/types";

/** Per-user-per-week allocation summary, with absence detection and a list of other projects the user is on. */
export async function getResourceAvailability(
  userIds: number[],
  weekFrom: string,  // YYYY-MM-DD Monday
  weekTo: string,    // YYYY-MM-DD Monday
): Promise<ResourceAvailabilityEntry[]> {
  if (!userIds.length) return [];
  const pool = await getPool();
  const req = pool.request().input("from", sql.Date, weekFrom).input("to", sql.Date, weekTo);
  const uids = userIds.map((u, i) => { req.input(`u${i}`, sql.Int, u); return `@u${i}`; }).join(",");
  const res = await req.query(`
    SELECT ra.user_id, u.display_name, ra.week_start,
           SUM(ra.hours) AS hours_allocated,
           MAX(CASE WHEN ra.allocation_type <> 'project' THEN 1 ELSE 0 END) AS has_absence,
           STRING_AGG(DISTINCT CONVERT(NVARCHAR(100), p.name), '|') AS other_projects
    FROM ResourceAllocations ra
    JOIN WorkspaceUsers u ON u.id = ra.user_id
    LEFT JOIN Projects p ON p.id = ra.project_id
    WHERE ra.user_id IN (${uids})
      AND ra.week_start BETWEEN @from AND @to
    GROUP BY ra.user_id, u.display_name, ra.week_start
  `);
  return res.recordset.map((r: Record<string, unknown>) => ({
    user_id: Number(r.user_id),
    user_display_name: String(r.display_name),
    week_start: r.week_start instanceof Date ? r.week_start.toISOString().slice(0, 10) : String(r.week_start).slice(0, 10),
    hours_allocated: Number(r.hours_allocated ?? 0),
    has_absence: !!r.has_absence,
    other_projects: r.other_projects ? String(r.other_projects).split("|").filter(Boolean) : [],
  }));
}
