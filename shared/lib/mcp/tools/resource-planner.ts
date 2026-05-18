// shared/lib/mcp/tools/resource-planner.ts
//
// Resource Planner MCP tool definitions (M3).
//
// Schema notes (verified against migrations 016, 027, 031, 032):
//   ResourceAllocations.id           → UNIQUEIDENTIFIER  → allocationId: z.string().uuid()
//   ResourceAllocations.user_id      → INT FK WorkspaceUsers(id)  (NOT user_email string)
//   ResourceAllocations.project_id   → UNIQUEIDENTIFIER FK Projects(id)  (NOT customer_id)
//   ResourceAllocations.week_start   → DATE (Monday)  — stored from ISO week conversion
//   ResourceAllocations.hours        → DECIMAL(5,2)   — quarter-hour raster (CK_Alloc_HoursQtr)
//   No RLS policy on ResourceAllocations → bare getPool() in all handlers.
//
// Plan deviation: plan's "customerSlug" field is replaced by "projectId" (UUID)
// because ResourceAllocations links to Projects, not Customers.
// The list tool is named "list_customers_for_user" per plan but returns projects
// (which carry customer_name via Projects → Customers join).

import { z } from "zod";
import type { McpToolDef } from "../types";
import { listCustomersForUser } from "../handlers/resource-planner/list-customers-for-user";
import { getWeek } from "../handlers/resource-planner/get-week";
import { allocate } from "../handlers/resource-planner/allocate";
import { updateAllocation } from "../handlers/resource-planner/update-allocation";
import { deleteAllocation } from "../handlers/resource-planner/delete-allocation";

const ISOWeek = z.string().regex(/^\d{4}-W\d{2}$/, "ISO week format YYYY-Www");

export const RESOURCE_PLANNER_TOOLS: McpToolDef[] = [
  {
    name: "resource_planner_list_customers_for_user",
    description:
      "Projects (with their customer name) a user can be allocated to — active or planned status. Defaults to the caller; setting userEmail to another user requires admin role.",
    inputSchema: z
      .object({
        userEmail: z.string().email().optional(),
      })
      .strict(),
    handler: listCustomersForUser,
    mutationClass: "read",
    tile: "resource-planner",
  },
  {
    name: "resource_planner_get_week",
    description:
      "Allocations for the given ISO week (e.g. '2026-W20'). Returns all allocation rows with project + customer info and a totalHours sum. Defaults to caller; setting userEmail requires admin role.",
    inputSchema: z
      .object({
        week: ISOWeek,
        userEmail: z.string().email().optional(),
      })
      .strict(),
    handler: getWeek,
    mutationClass: "read",
    tile: "resource-planner",
  },
  {
    name: "resource_planner_allocate",
    description:
      "Create a weekly allocation for a project or absence type. projectId (UUID) is required for allocationType='project'. Setting userEmail to another user requires admin role. hours must be in 0.25 increments (max 60).",
    inputSchema: z
      .object({
        week: ISOWeek,
        projectId: z.string().uuid().optional(),
        allocationType: z
          .enum(["project", "vacation", "sick", "holiday", "training", "internal"])
          .optional(),
        hours: z.number().positive().max(60),
        note: z.string().max(500).optional(),
        userEmail: z.string().email().optional(),
      })
      .strict(),
    handler: allocate,
    mutationClass: "write",
    tile: "resource-planner",
  },
  {
    name: "resource_planner_update_allocation",
    description:
      "Modify hours (and optionally note) on an existing allocation. Only the allocation owner or an admin may update.",
    inputSchema: z
      .object({
        allocationId: z.string().uuid(),
        hours: z.number().positive().max(60),
        note: z.string().max(500).nullable().optional(),
      })
      .strict(),
    handler: updateAllocation,
    mutationClass: "write",
    tile: "resource-planner",
  },
  {
    name: "resource_planner_delete_allocation",
    description:
      "Remove an allocation permanently. Destructive — cannot be undone. Only the allocation owner or an admin may delete.",
    inputSchema: z
      .object({
        allocationId: z.string().uuid(),
      })
      .strict(),
    handler: deleteAllocation,
    mutationClass: "write",
    tile: "resource-planner",
    destructive: true,
  },
];
