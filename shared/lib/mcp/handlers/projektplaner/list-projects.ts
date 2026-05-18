// shared/lib/mcp/handlers/projektplaner/list-projects.ts
//
// Handler for projektplaner_list_projects.
// Delegates to the existing features/projektplaner/lib/db/projects-repo.ts helper.
//
// No RLS on Projects table — bare getPool() (handled inside listProjects).
// Caller only needs the projektplaner tile (enforced by dispatchTool).

import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import {
  listProjects as listProjectsRepo,
  type ListProjectsFilter,
} from "@/features/projektplaner/lib/db/projects-repo";

const InputSchema = z
  .object({
    status: z
      .enum(["planned", "active", "paused", "done", "archived"])
      .optional(),
  })
  .strict();

export async function listProjects(rawInput: unknown, _ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  const filter: ListProjectsFilter = {};
  if (input.status) {
    filter.statuses = [input.status];
  }

  const projects = await listProjectsRepo(filter);

  return {
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      customerName: p.customer_name ?? null,
      status: p.status,
      managerId: p.manager_id ?? null,
      managerName: p.manager_name ?? null,
      startDate: p.start_date ?? null,
      endDate: p.end_date ?? null,
      color: p.color ?? null,
      budgetAmount: p.budget_amount ?? null,
      budgetHours: p.budget_hours ?? null,
      devopsProjectName: p.devops_project_name ?? null,
    })),
    count: projects.length,
  };
}
