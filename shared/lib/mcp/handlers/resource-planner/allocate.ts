// shared/lib/mcp/handlers/resource-planner/allocate.ts
//
// Handler for resource_planner_allocate.
//
// DB schema (verified via migrations 027, 031, 032):
//   ResourceAllocations: id UNIQUEIDENTIFIER (DEFAULT NEWID()), user_id INT FK → WorkspaceUsers(id),
//                        project_id UNIQUEIDENTIFIER NULL, allocation_type NVARCHAR(32) DEFAULT 'project',
//                        week_start DATE (Monday), hours DECIMAL(5,2),
//                        workday_start TINYINT (1=Mo..5=Fr), workday_end TINYINT,
//                        assignment_group_id UNIQUEIDENTIFIER NULL, note NVARCHAR(500) NULL,
//                        created_by INT, created_at DATETIME2, updated_at DATETIME2
//   WorkspaceUsers: id INT, email NVARCHAR(255)
//   Projects: id UNIQUEIDENTIFIER, status ('planned'|'active'|...)
//
// NOTE: Plan schema used customerSlug+customer_id but actual table links to Projects.
//       Tool schema uses projectId (UUID) instead. allocation_type defaults to 'project'
//       when projectId is provided, 'internal' when omitted.
//
// Constraints:
//   CK_Alloc_Hours    : hours >= 0.25 AND hours <= 60.0
//   CK_Alloc_HoursQtr : hours * 4 = FLOOR(hours * 4)  (quarter-hour raster)
//   CK_Alloc_Monday   : week_start must be a Monday
//   CK_Alloc_ProjectId: project='project' ↔ project_id IS NOT NULL
//
// Cross-user (userEmail ≠ caller): requires admin.
// No RLS on ResourceAllocations → bare getPool().

import sql from "mssql";
import { z } from "zod";
import { getPool } from "@/shared/lib/db/sql-client";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireAdmin } from "@/shared/lib/mcp/scope/require-admin";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const ISOWeek = z.string().regex(/^\d{4}-W\d{2}$/, "ISO week format YYYY-Www");

const InputSchema = z.object({
  week: ISOWeek,
  /** UUID of the Project to allocate to. Required for allocation_type='project'.
   *  Omit (or pass null) for absence types (vacation, sick, holiday, training, internal). */
  projectId: z.string().uuid().optional(),
  /** allocation_type: defaults to 'project' when projectId is given, 'internal' otherwise. */
  allocationType: z
    .enum(["project", "vacation", "sick", "holiday", "training", "internal"])
    .optional(),
  hours: z.number().positive().max(60),
  note: z.string().max(500).optional(),
  userEmail: z.string().email().optional(),
}).strict();

/**
 * Convert "YYYY-Www" to the Monday YYYY-MM-DD.
 */
function isoWeekToMonday(isoWeek: string): string {
  const [yearStr, wStr] = isoWeek.split("-W");
  const year = parseInt(yearStr, 10);
  const week = parseInt(wStr, 10);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay();
  const offsetToMonday = jan4Dow === 0 ? -6 : 1 - jan4Dow;
  const w1Monday = new Date(jan4.getTime() + offsetToMonday * 86_400_000);
  const targetMonday = new Date(w1Monday.getTime() + (week - 1) * 7 * 86_400_000);
  return targetMonday.toISOString().slice(0, 10);
}

export async function allocate(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const targetEmail = input.userEmail ?? ctx.userEmail;

  if (targetEmail !== ctx.userEmail) {
    requireAdmin(ctx);
  }

  // Determine allocation_type and validate project_id consistency
  const allocationType = input.allocationType ?? (input.projectId ? "project" : "internal");
  if (allocationType === "project" && !input.projectId) {
    throw new McpError(
      "validation_failed",
      "projectId is required when allocationType is 'project'.",
    );
  }
  if (allocationType !== "project" && input.projectId) {
    throw new McpError(
      "validation_failed",
      "projectId must be omitted for non-project allocation types.",
    );
  }

  // Validate quarter-hour raster (DB constraint CK_Alloc_HoursQtr)
  if (Math.round(input.hours * 4) !== input.hours * 4) {
    throw new McpError(
      "validation_failed",
      "hours must be in 0.25 increments (quarter-hour raster).",
    );
  }

  const pool = await getPool();

  // Resolve target user → INT id (created_by + user_id)
  const targetUser =
    targetEmail === ctx.userEmail
      ? { id: ctx.userId }
      : await getUserByEmail(targetEmail);

  if (!targetUser) {
    throw new McpError("not_found", `User '${targetEmail}' not found in workspace.`);
  }

  // Validate project exists and is plannable (when project allocation)
  if (input.projectId) {
    const projCheck = await pool
      .request()
      .input("pid", sql.UniqueIdentifier, input.projectId)
      .query<{ status: string }>(
        `SELECT TOP 1 status FROM Projects WHERE id = @pid`,
      );
    if (!projCheck.recordset[0]) {
      throw new McpError("not_found", `Project '${input.projectId}' not found.`);
    }
    const { status } = projCheck.recordset[0];
    if (!["planned", "active"].includes(status)) {
      throw new McpError(
        "validation_failed",
        `Project is not plannable (status = '${status}'). Only 'planned' and 'active' projects accept allocations.`,
      );
    }
  }

  const weekStart = isoWeekToMonday(input.week);

  // Insert via OUTPUT INSERTED.id so we get the server-generated UUID
  const result = await pool
    .request()
    .input("userId", sql.Int, targetUser.id)
    .input("projectId", sql.UniqueIdentifier, input.projectId ?? null)
    .input("allocationType", sql.NVarChar, allocationType)
    .input("weekStart", sql.Date, weekStart)
    .input("hours", sql.Decimal(5, 2), input.hours)
    .input("note", sql.NVarChar, input.note ?? null)
    .input("createdBy", sql.Int, ctx.userId)
    .query<{ id: string }>(`
      DECLARE @id UNIQUEIDENTIFIER = NEWID();
      INSERT INTO ResourceAllocations
        (id, user_id, project_id, allocation_type, week_start, hours, note, created_by)
      VALUES
        (@id, @userId, @projectId, @allocationType, @weekStart, @hours, @note, @createdBy);
      SELECT LOWER(CONVERT(varchar(36), @id)) AS id;
    `);

  return {
    id: result.recordset[0].id,
    userEmail: targetEmail,
    week: input.week,
    weekStart,
    projectId: input.projectId ?? null,
    allocationType,
    hours: input.hours,
    status: "created",
  };
}
