// shared/lib/mcp/handlers/resource-planner/list-customers-for-user.ts
//
// Handler for resource_planner_list_customers_for_user.
//
// DB schema (verified via migrations 016, 024, 027):
//   ResourceAllocations: id UNIQUEIDENTIFIER, user_id INT FK → WorkspaceUsers(id),
//                        project_id UNIQUEIDENTIFIER FK → Projects(id), allocation_type,
//                        week_start DATE, hours DECIMAL(5,2)
//   Projects: id UNIQUEIDENTIFIER, name, customer_id UNIQUEIDENTIFIER FK → Customers(id), status
//   Customers: id UNIQUEIDENTIFIER, slug, name
//   ProjectTeamMembers: project_id, user_id INT
//   WorkspaceUsers: id INT, email
//
// NOTE: "customers" in this context means plannable projects (with their customer name)
// because ResourceAllocations links to Projects, not directly to Customers.
// Returns active/planned projects the target user is a team member on OR has past allocations for.
// Mirrors the logic of features/resource-planner/lib/projects-source.ts → listPlannableProjects.
//
// RLS: ResourceAllocations has no RLS policy → bare getPool() throughout.
// Cross-user (userEmail ≠ caller): requires admin role.

import sql from "mssql";
import { z } from "zod";
import { getPool } from "@/shared/lib/db/sql-client";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listPlannableProjects } from "@/features/resource-planner/lib/projects-source";
import { requireAdmin } from "@/shared/lib/mcp/scope/require-admin";
import { McpError } from "@/shared/lib/mcp/scope/errors";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const InputSchema = z.object({
  userEmail: z.string().email().optional(),
}).strict();

export async function listCustomersForUser(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);
  const targetEmail = input.userEmail ?? ctx.userEmail;

  if (targetEmail !== ctx.userEmail) {
    requireAdmin(ctx);
  }

  // Resolve email → WorkspaceUsers.id (listPlannableProjects needs INT id)
  const targetUser =
    targetEmail === ctx.userEmail
      ? { id: ctx.userId }
      : await getUserByEmail(targetEmail);

  if (!targetUser) {
    throw new McpError("not_found", `User '${targetEmail}' not found in workspace.`);
  }

  const projects = await listPlannableProjects(targetUser.id);

  return {
    userEmail: targetEmail,
    projects: projects.map((p) => ({
      id: String(p.id),
      name: p.name,
      customerName: p.customer_name ?? null,
      color: p.color ?? null,
      status: p.status,
      isTeamMember: Boolean(p.is_team_member),
    })),
    count: projects.length,
  };
}
