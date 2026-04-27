import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProjectTeamMember, ProjectRole } from "../../types";

function mapRow(r: Record<string, unknown>): ProjectTeamMember {
  return {
    id: Number(r.id),
    project_id: String(r.project_id),
    user_id: Number(r.user_id),
    user_email: String(r.user_email ?? ""),
    user_display_name: String(r.user_display_name ?? ""),
    project_role: r.project_role as ProjectRole,
    added_at:
      r.added_at instanceof Date ? r.added_at.toISOString() : String(r.added_at),
  };
}

export async function listTeamMembers(projectId: string): Promise<ProjectTeamMember[]> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .query(`SELECT tm.id, tm.project_id, tm.user_id,
                   u.email AS user_email, u.display_name AS user_display_name,
                   tm.project_role, tm.added_at
            FROM ProjectTeamMembers tm
            JOIN WorkspaceUsers u ON u.id = tm.user_id
            WHERE tm.project_id = @pid
            ORDER BY u.display_name`);
  return res.recordset.map(mapRow);
}

export async function addTeamMember(
  projectId: string,
  userId: number,
  role: ProjectRole = "consultant",
): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("uid", sql.Int, userId)
    .input("role", sql.NVarChar, role)
    .query(`IF NOT EXISTS (SELECT 1 FROM ProjectTeamMembers WHERE project_id = @pid AND user_id = @uid)
            INSERT INTO ProjectTeamMembers (project_id, user_id, project_role)
            VALUES (@pid, @uid, @role)`);
}

export async function updateTeamMemberRole(
  projectId: string,
  userId: number,
  role: ProjectRole,
): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("uid", sql.Int, userId)
    .input("role", sql.NVarChar, role)
    .query(`UPDATE ProjectTeamMembers SET project_role = @role
            WHERE project_id = @pid AND user_id = @uid`);
}

export async function removeTeamMember(projectId: string, userId: number): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("uid", sql.Int, userId)
    .query(`DELETE FROM ProjectTeamMembers WHERE project_id = @pid AND user_id = @uid`);
}

export async function isProjectManager(projectId: string, userId: number): Promise<boolean> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("uid", sql.Int, userId)
    .query(`SELECT 1 AS h FROM ProjectTeamMembers
            WHERE project_id = @pid AND user_id = @uid AND project_role = 'pm'
            UNION ALL
            SELECT 1 FROM Projects WHERE id = @pid AND manager_id = @uid`);
  return res.recordset.length > 0;
}

export async function isProjectTeamMember(projectId: string, userId: number): Promise<boolean> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("uid", sql.Int, userId)
    .query(`SELECT 1 FROM ProjectTeamMembers
            WHERE project_id = @pid AND user_id = @uid`);
  return res.recordset.length > 0;
}
