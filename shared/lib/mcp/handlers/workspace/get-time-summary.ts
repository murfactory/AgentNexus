// shared/lib/mcp/handlers/workspace/get-time-summary.ts
//
// Handler for the workspace_get_time_summary MCP tool.
//
// DB schema (verified):
//   WorkspaceTimeEntries: id INT, user_id NVARCHAR(255), work_package_id INT,
//     start_time DATETIME2, duration_minutes INT NULL (NULL = still running)
//   WorkspaceWorkPackages: id INT, project_id UNIQUEIDENTIFIER
//   Projects:  id UNIQUEIDENTIFIER, customer_id UNIQUEIDENTIFIER
//   Customers: id UNIQUEIDENTIFIER, slug NVARCHAR(64)
//
// TimeEntries is RLS-gated (fn_user_data_access on user_id) — use withRlsContext.
// The summary query only counts entries where duration_minutes IS NOT NULL
// (completed entries). Running entries (end_time IS NULL) are skipped.
//
// Input (union):
//   { customerSlug: string, range: { from: ISO, to: ISO } }
//   { projectId: UUID,      range: { from: ISO, to: ISO } }

import sql from "mssql";
import { z } from "zod";
import { withRlsContext } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.union([
  z.object({
    customerSlug: z.string(),
    range: z.object({
      from: z.string().datetime(),
      to: z.string().datetime(),
    }),
  }),
  z.object({
    projectId: z.string().uuid(),
    range: z.object({
      from: z.string().datetime(),
      to: z.string().datetime(),
    }),
  }),
]);

type Input = z.infer<typeof InputSchema>;

interface SummaryRow {
  total_minutes: number;
  entry_count: number;
}

export async function getTimeSummary(rawInput: unknown, ctx: McpContext) {
  const input: Input = InputSchema.parse(rawInput);

  const from = new Date(input.range.from);
  const to = new Date(input.range.to);

  return withRlsContext(ctx.userEmail, async (req) => {
    let result: sql.IResult<SummaryRow>;

    if ("customerSlug" in input) {
      // Join through: TimeEntries → WorkPackages → Projects → Customers
      result = await req()
        .input("user_email", sql.NVarChar, ctx.userEmail)
        .input("customer_slug", sql.NVarChar, input.customerSlug)
        .input("from_dt", sql.DateTime2, from)
        .input("to_dt", sql.DateTime2, to)
        .query<SummaryRow>(`
          SELECT
            COALESCE(SUM(te.duration_minutes), 0) AS total_minutes,
            COUNT(*)                               AS entry_count
          FROM dbo.WorkspaceTimeEntries te
          JOIN dbo.WorkspaceWorkPackages wp ON wp.id = te.work_package_id
          JOIN dbo.Projects              p  ON p.id  = wp.project_id
          JOIN dbo.Customers             c  ON c.id  = p.customer_id
          WHERE te.user_id          = @user_email
            AND c.slug              = @customer_slug
            AND te.start_time      >= @from_dt
            AND te.start_time      <= @to_dt
            AND te.duration_minutes IS NOT NULL
        `);
    } else {
      // Filter directly by project_id on WorkPackages
      result = await req()
        .input("user_email", sql.NVarChar, ctx.userEmail)
        .input("project_id", sql.UniqueIdentifier, input.projectId)
        .input("from_dt", sql.DateTime2, from)
        .input("to_dt", sql.DateTime2, to)
        .query<SummaryRow>(`
          SELECT
            COALESCE(SUM(te.duration_minutes), 0) AS total_minutes,
            COUNT(*)                               AS entry_count
          FROM dbo.WorkspaceTimeEntries te
          JOIN dbo.WorkspaceWorkPackages wp ON wp.id = te.work_package_id
          WHERE te.user_id          = @user_email
            AND wp.project_id       = @project_id
            AND te.start_time      >= @from_dt
            AND te.start_time      <= @to_dt
            AND te.duration_minutes IS NOT NULL
        `);
    }

    const row = result.recordset[0];
    const totalMinutes = Number(row.total_minutes ?? 0);
    const entryCount = Number(row.entry_count ?? 0);

    const scope =
      "customerSlug" in input
        ? { customerSlug: input.customerSlug }
        : { projectId: input.projectId };

    return {
      totalHours: Math.round((totalMinutes / 60) * 100) / 100,
      entryCount,
      range: {
        from: input.range.from,
        to: input.range.to,
      },
      scope,
    };
  });
}
