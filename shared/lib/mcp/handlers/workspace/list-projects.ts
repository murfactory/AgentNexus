// shared/lib/mcp/handlers/workspace/list-projects.ts
//
// Handler for the workspace_list_projects MCP tool.
//
// DB schema:
//   Projects (UUID PK, shared table — NO RLS policy):
//     id UNIQUEIDENTIFIER, name NVARCHAR(200), description NVARCHAR(1000),
//     is_internal BIT, budget_hours INT, budget_amount DECIMAL(18,2),
//     status NVARCHAR(32), created_at DATETIME2
//
//   WorkspaceWorkPackages: id INT, project_id UNIQUEIDENTIFIER, name, ...
//   WorkspaceTimeEntries:  id INT, work_package_id INT, user_id NVARCHAR(255),
//                          duration_minutes INT (NULL = ongoing)
//
// Projects has no RLS filter — getPool() (bare pool) is intentional.
// The caller is still authenticated at the MCP layer; the query returns all
// non-archived projects visible to any workspace member, matching the existing
// GET /api/workspace/projects behaviour.

import sql from "mssql";
import { z } from "zod";
import { getPool } from "@/shared/lib/db/sql-client";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  filter: z.enum(["all", "over_budget", "internal", "external"]).default("all"),
});

interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  is_internal: boolean | number;
  budget_hours: number | null;
  budget_amount: number | null;
  status: string;
  actual_hours: number;
}

export async function listProjects(rawInput: unknown, _ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  const pool = await getPool();

  // Build optional WHERE for is_internal filter (applied in SQL for efficiency).
  // "over_budget" is computed post-fetch because it depends on the actual_hours
  // subquery value rather than a raw column.
  let internalClause = "";
  if (input.filter === "internal") {
    internalClause = "AND p.is_internal = 1";
  } else if (input.filter === "external") {
    internalClause = "AND p.is_internal = 0";
  }

  const result = await pool.request().query<ProjectRow>(`
    SELECT
      p.id,
      p.name,
      p.description,
      p.is_internal,
      p.budget_hours,
      p.budget_amount,
      p.status,
      COALESCE((
        SELECT SUM(te.duration_minutes)
        FROM dbo.WorkspaceWorkPackages wp
        JOIN dbo.WorkspaceTimeEntries te ON te.work_package_id = wp.id
        WHERE wp.project_id = p.id
          AND te.duration_minutes IS NOT NULL
      ), 0) / 60.0 AS actual_hours
    FROM dbo.Projects p
    WHERE p.status NOT IN ('archived')
    ${internalClause}
    ORDER BY p.name ASC
  `);

  let rows = result.recordset.map((r) => {
    const budgetHours = r.budget_hours != null ? Number(r.budget_hours) : null;
    const actualHours = Number(r.actual_hours ?? 0);
    const overBudget =
      budgetHours !== null && budgetHours > 0 && actualHours > budgetHours;

    return {
      id: String(r.id),
      name: r.name,
      description: r.description ?? null,
      isInternal: Boolean(r.is_internal),
      status: r.status,
      budgetHours,
      budgetAmount:
        r.budget_amount != null ? Number(r.budget_amount) : null,
      actualHours: Math.round(actualHours * 100) / 100,
      overBudget,
    };
  });

  if (input.filter === "over_budget") {
    rows = rows.filter((r) => r.overBudget);
  }

  return {
    count: rows.length,
    filter: input.filter,
    projects: rows,
  };
}
