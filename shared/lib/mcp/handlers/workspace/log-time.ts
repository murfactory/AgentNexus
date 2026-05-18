// shared/lib/mcp/handlers/workspace/log-time.ts
//
// Handler for the workspace_log_time MCP tool.
//
// DB schema (verified):
//   WorkspaceWorkPackages: id INT, project_id UNIQUEIDENTIFIER
//   ProjectTeamMembers:    project_id UNIQUEIDENTIFIER, user_id INT
//   WorkspaceUsers:        id INT, email NVARCHAR(255)
//   WorkspaceTimeEntries:  id INT, user_id NVARCHAR(255), work_package_id INT,
//     start_time DATETIME2, end_time DATETIME2 NULL, duration_minutes INT NULL,
//     description NVARCHAR(1000)
//
// Team-membership guard:
//   1. Resolve work_package → project_id (UUID)
//   2. Check ProjectTeamMembers for (project_id, user via WorkspaceUsers.email)
//   3. If not a member → McpError("resource_not_owned", ...)
//
// TimeEntries is RLS-gated — wraps INSERT in withRlsContext so the
// BLOCK PREDICATE (SESSION_CONTEXT('user_email') = user_id) allows the write.
//
// Input:
//   workPackageId:   INT (not UUID — WorkspaceWorkPackages.id is INT)
//   description:     string
//   durationMinutes: positive integer ≤ 1440
//   date?:           ISO datetime string (defaults to now)

import sql from "mssql";
import { z } from "zod";
import { getPool, withRlsContext } from "@/shared/lib/db/sql-client";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  workPackageId: z.coerce.number().int().positive(),
  description: z.string().min(1).max(1000),
  durationMinutes: z.number().int().positive().max(24 * 60),
  date: z.string().datetime().optional(),
});

type Input = z.infer<typeof InputSchema>;

interface WorkPackageRow {
  project_id: string;
}

interface TeamMemberRow {
  user_id: number;
}

interface InsertedRow {
  id: number;
}

export async function logTime(rawInput: unknown, ctx: McpContext) {
  const input: Input = InputSchema.parse(rawInput);

  // --- 1. Resolve work-package → project_id (no RLS on WorkspaceWorkPackages) ---
  const pool = await getPool();

  const wpResult = await pool
    .request()
    .input("wp_id", sql.Int, input.workPackageId)
    .query<WorkPackageRow>(`
      SELECT project_id
      FROM dbo.WorkspaceWorkPackages
      WHERE id = @wp_id
    `);

  if (wpResult.recordset.length === 0) {
    throw new McpError(
      "not_found",
      `Work package ${input.workPackageId} not found.`
    );
  }

  const projectId = wpResult.recordset[0].project_id;

  // --- 2. Team-membership guard ---
  // ProjectTeamMembers.user_id is an INT FK → WorkspaceUsers.id
  // WorkspaceUsers.email holds the email string we have in ctx.userEmail
  const memberResult = await pool
    .request()
    .input("project_id", sql.UniqueIdentifier, projectId)
    .input("user_email", sql.NVarChar, ctx.userEmail)
    .query<TeamMemberRow>(`
      SELECT ptm.user_id
      FROM dbo.ProjectTeamMembers ptm
      JOIN dbo.WorkspaceUsers wu ON wu.id = ptm.user_id
      WHERE ptm.project_id = @project_id
        AND wu.email       = @user_email
    `);

  if (memberResult.recordset.length === 0) {
    throw new McpError(
      "resource_not_owned",
      "You are not on this project's team."
    );
  }

  // --- 3. Insert time entry under RLS context ---
  const entryDate = input.date ? new Date(input.date) : new Date();
  const endTime = new Date(entryDate.getTime() + input.durationMinutes * 60_000);

  return withRlsContext(ctx.userEmail, async (req) => {
    const insertResult = await req()
      .input("user_id", sql.NVarChar, ctx.userEmail)
      .input("work_package_id", sql.Int, input.workPackageId)
      .input("description", sql.NVarChar, input.description)
      .input("start_time", sql.DateTime2, entryDate)
      .input("end_time", sql.DateTime2, endTime)
      .input("duration_minutes", sql.Int, input.durationMinutes)
      .query<InsertedRow>(`
        INSERT INTO dbo.WorkspaceTimeEntries
          (user_id, work_package_id, description, start_time, end_time, duration_minutes)
        OUTPUT INSERTED.id
        VALUES (@user_id, @work_package_id, @description, @start_time, @end_time, @duration_minutes)
      `);

    const id = insertResult.recordset[0].id;
    return { id, status: "created" };
  });
}
