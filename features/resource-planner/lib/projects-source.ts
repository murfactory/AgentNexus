import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type {
  ProjectPickerEntry,
  ProjectMilestone,
} from "../types";
import {
  STUB_PROJECTS,
  STUB_TEAM_MEMBERS,
  STUB_MILESTONES,
} from "./stubs/projects-stub";

const USE_STUB = process.env.RESOURCE_PLANNER_USE_STUB === "1";

async function projectsTableExists(): Promise<boolean> {
  try {
    const pool = await getPool();
    const res = await pool
      .request()
      .query(`SELECT OBJECT_ID('dbo.Projects', 'U') AS oid`);
    return !!res.recordset[0]?.oid;
  } catch {
    return false;
  }
}

export async function listPlannableProjects(userId: number): Promise<ProjectPickerEntry[]> {
  if (USE_STUB || !(await projectsTableExists())) {
    return STUB_PROJECTS.map((p) => ({
      ...p,
      is_team_member:
        p.is_team_member ||
        STUB_TEAM_MEMBERS.some((m) => m.project_id === p.id && m.user_id === userId),
    }));
  }
  const pool = await getPool();
  const res = await pool
    .request()
    .input("user_id", sql.Int, userId)
    .query(`
      SELECT p.id, p.name, c.name AS customer_name, p.color, p.status,
             CAST(CASE WHEN ptm.user_id IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS is_team_member
      FROM Projects p
      LEFT JOIN Customers c ON c.id = p.customer_id
      LEFT JOIN ProjectTeamMembers ptm ON ptm.project_id = p.id AND ptm.user_id = @user_id
      WHERE p.status IN ('planned','active')
      ORDER BY p.name
    `);
  return res.recordset.map((r) => ({
    id: r.id,
    name: r.name,
    customer_name: r.customer_name ?? null,
    color: r.color ?? null,
    status: r.status,
    is_team_member: !!r.is_team_member,
  }));
}

export async function isTeamMember(projectId: string, userId: number): Promise<boolean> {
  if (USE_STUB || !(await projectsTableExists())) {
    const stubHit = STUB_PROJECTS.find((p) => p.id === projectId)?.is_team_member ?? false;
    return (
      stubHit ||
      STUB_TEAM_MEMBERS.some((m) => m.project_id === projectId && m.user_id === userId)
    );
  }
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("uid", sql.Int, userId)
    .query(`SELECT 1 AS hit FROM ProjectTeamMembers WHERE project_id = @pid AND user_id = @uid`);
  return res.recordset.length > 0;
}

export async function upsertTeamMember(
  projectId: string,
  userId: number,
  role: string = "consultant",
): Promise<void> {
  if (USE_STUB || !(await projectsTableExists())) {
    if (!STUB_TEAM_MEMBERS.some((m) => m.project_id === projectId && m.user_id === userId)) {
      STUB_TEAM_MEMBERS.push({
        project_id: projectId,
        user_id: userId,
        project_role: role as "pm" | "po" | "consultant" | "dev" | "tester",
      });
    }
    return;
  }
  const pool = await getPool();
  await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("uid", sql.Int, userId)
    .input("role", sql.NVarChar, role)
    .query(`
      IF NOT EXISTS (SELECT 1 FROM ProjectTeamMembers WHERE project_id = @pid AND user_id = @uid)
        INSERT INTO ProjectTeamMembers (project_id, user_id, project_role) VALUES (@pid, @uid, @role);
    `);
}

export async function getPmProjectIds(userId: number): Promise<string[]> {
  if (USE_STUB || !(await projectsTableExists())) {
    return STUB_TEAM_MEMBERS.filter(
      (m) => m.user_id === userId && m.project_role === "pm",
    ).map((m) => m.project_id);
  }
  const pool = await getPool();
  const res = await pool
    .request()
    .input("uid", sql.Int, userId)
    .query(
      `SELECT project_id FROM ProjectTeamMembers WHERE user_id = @uid AND project_role = 'pm'`,
    );
  return res.recordset.map((r) => r.project_id);
}

export async function getUpcomingMilestones(
  userId: number,
  days: number,
): Promise<ProjectMilestone[]> {
  if (USE_STUB || !(await projectsTableExists())) return STUB_MILESTONES;
  const pool = await getPool();
  // ProjectMilestones is a Projektplaner-session-owned table. If it's missing,
  // return [] so the consumer endpoints don't crash before Migration 024 provides it.
  const check = await pool
    .request()
    .query(`SELECT OBJECT_ID('dbo.ProjectMilestones', 'U') AS oid`);
  if (!check.recordset[0]?.oid) return [];
  const res = await pool
    .request()
    .input("uid", sql.Int, userId)
    .input("days", sql.Int, days)
    .query(`
      SELECT m.id, m.project_id, p.name AS project_name, m.name, m.due_date, m.type
      FROM ProjectMilestones m
      JOIN Projects p ON p.id = m.project_id
      WHERE m.due_date BETWEEN CAST(GETUTCDATE() AS DATE) AND DATEADD(day, @days, CAST(GETUTCDATE() AS DATE))
        AND (
          EXISTS (SELECT 1 FROM ProjectTeamMembers ptm WHERE ptm.project_id = m.project_id AND ptm.user_id = @uid)
          OR EXISTS (SELECT 1 FROM ResourceAllocations ra WHERE ra.project_id = m.project_id AND ra.user_id = @uid)
        )
      ORDER BY m.due_date ASC
    `);
  return res.recordset.map((r) => ({
    id: String(r.id),
    project_id: r.project_id,
    project_name: r.project_name,
    name: r.name,
    due_date: typeof r.due_date === "string" ? r.due_date : new Date(r.due_date).toISOString().slice(0, 10),
    type: r.type,
  }));
}

export async function getProjectsForUser(userId: number): Promise<ProjectPickerEntry[]> {
  if (USE_STUB || !(await projectsTableExists())) {
    return STUB_PROJECTS.filter(
      (p) =>
        p.is_team_member ||
        STUB_TEAM_MEMBERS.some((m) => m.project_id === p.id && m.user_id === userId),
    );
  }
  const pool = await getPool();
  const res = await pool
    .request()
    .input("uid", sql.Int, userId)
    .query(`
      SELECT DISTINCT p.id, p.name, c.name AS customer_name, p.color, p.status,
             CAST(1 AS BIT) AS is_team_member
      FROM Projects p
      LEFT JOIN Customers c ON c.id = p.customer_id
      WHERE p.id IN (
        SELECT project_id FROM ProjectTeamMembers WHERE user_id = @uid
        UNION
        SELECT DISTINCT project_id FROM ResourceAllocations WHERE user_id = @uid AND project_id IS NOT NULL
      )
      ORDER BY p.name
    `);
  return res.recordset.map((r) => ({
    id: r.id,
    name: r.name,
    customer_name: r.customer_name ?? null,
    color: r.color ?? null,
    status: r.status,
    is_team_member: !!r.is_team_member,
  }));
}
