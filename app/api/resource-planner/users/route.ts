import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";

/**
 * GET /api/resource-planner/users
 *
 * Active WorkspaceUsers + their capacity / role from WorkspaceTeamMembers.
 * Capacity falls back to 40h and role to "consultant" when the user has no
 * WorkspaceTeamMembers row yet (no auto-upsert on read; first PATCH creates one).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const pool = await getPool();
  const res = await pool.request().query(`
    SELECT
      u.id,
      u.email,
      u.display_name,
      COALESCE(tm.weekly_capacity_hours, 40) AS weekly_capacity_hours,
      COALESCE(tm.team_role, 'consultant')   AS team_role
    FROM WorkspaceUsers u
    LEFT JOIN WorkspaceTeamMembers tm ON tm.user_email = u.email
    WHERE u.is_active = 1
    ORDER BY u.display_name
  `);
  const users = res.recordset.map((r: Record<string, unknown>) => ({
    id: Number(r.id),
    email: String(r.email),
    display_name: String(r.display_name ?? ""),
    weekly_capacity_hours: Number(r.weekly_capacity_hours),
    team_role: String(r.team_role) as "pm" | "po" | "consultant" | "dev" | "tester",
  }));
  return NextResponse.json({ users });
}
