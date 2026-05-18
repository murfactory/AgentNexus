// shared/lib/mcp/handlers/resource-planner/get-week.ts
//
// Handler for resource_planner_get_week.
//
// DB schema (verified via migrations 027, 031, 032):
//   ResourceAllocations: id UNIQUEIDENTIFIER, user_id INT FK → WorkspaceUsers(id),
//                        project_id UNIQUEIDENTIFIER NULL, allocation_type NVARCHAR(32),
//                        week_start DATE (Monday), hours DECIMAL(5,2),
//                        workday_start TINYINT, workday_end TINYINT
//   WorkspaceUsers: id INT, email NVARCHAR(255)
//   Projects: id UNIQUEIDENTIFIER, name NVARCHAR(200)
//   Customers: id UNIQUEIDENTIFIER, slug NVARCHAR(64), name NVARCHAR(200)
//
// ISO week "YYYY-Www" → Monday date conversion: Jan 4 of the year is always W1.
// RLS: no policy on ResourceAllocations → bare getPool().
// Cross-user: requires admin.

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
  userEmail: z.string().email().optional(),
}).strict();

/**
 * Convert an ISO week string (e.g. "2026-W20") to the Monday date string (YYYY-MM-DD).
 * Algorithm: Jan 4 of the year is always in W1. Find the nearest Monday,
 * then offset by (weekNumber - 1) * 7 days.
 */
function isoWeekToMonday(isoWeek: string): string {
  const [yearStr, wStr] = isoWeek.split("-W");
  const year = parseInt(yearStr, 10);
  const week = parseInt(wStr, 10);

  // Jan 4 is always in W1; find its ISO week Monday
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offsetToMonday = jan4Dow === 0 ? -6 : 1 - jan4Dow;
  const w1Monday = new Date(jan4.getTime() + offsetToMonday * 86_400_000);

  // Offset to the desired week
  const targetMonday = new Date(w1Monday.getTime() + (week - 1) * 7 * 86_400_000);
  return targetMonday.toISOString().slice(0, 10);
}

interface AllocationRow {
  id: string;
  project_id: string | null;
  allocation_type: string;
  hours: number;
  workday_start: number;
  workday_end: number;
  project_name: string | null;
  customer_slug: string | null;
  customer_name: string | null;
  note: string | null;
}

export async function getWeek(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const targetEmail = input.userEmail ?? ctx.userEmail;

  if (targetEmail !== ctx.userEmail) {
    requireAdmin(ctx);
  }

  // Resolve target user
  const targetUser =
    targetEmail === ctx.userEmail
      ? { id: ctx.userId }
      : await getUserByEmail(targetEmail);

  if (!targetUser) {
    throw new McpError("not_found", `User '${targetEmail}' not found in workspace.`);
  }

  const weekStart = isoWeekToMonday(input.week);

  const pool = await getPool();
  const result = await pool
    .request()
    .input("userId", sql.Int, targetUser.id)
    .input("weekStart", sql.Date, weekStart)
    .query<AllocationRow>(`
      SELECT
        ra.id,
        ra.project_id,
        ra.allocation_type,
        ra.hours,
        ra.workday_start,
        ra.workday_end,
        ra.note,
        p.name  AS project_name,
        c.slug  AS customer_slug,
        c.name  AS customer_name
      FROM ResourceAllocations ra
      LEFT JOIN Projects  p ON p.id = ra.project_id
      LEFT JOIN Customers c ON c.id = p.customer_id
      WHERE ra.user_id   = @userId
        AND ra.week_start = @weekStart
      ORDER BY ra.allocation_type, p.name
    `);

  const allocations = result.recordset.map((r) => ({
    id: String(r.id),
    projectId: r.project_id ? String(r.project_id) : null,
    projectName: r.project_name ?? null,
    customerSlug: r.customer_slug ?? null,
    customerName: r.customer_name ?? null,
    allocationType: r.allocation_type,
    hours: Number(r.hours),
    workdayStart: Number(r.workday_start),
    workdayEnd: Number(r.workday_end),
    note: r.note ?? null,
  }));

  const totalHours = allocations.reduce((sum, a) => sum + a.hours, 0);

  return {
    userEmail: targetEmail,
    week: input.week,
    weekStart,
    allocations,
    totalHours: Math.round(totalHours * 100) / 100,
  };
}
