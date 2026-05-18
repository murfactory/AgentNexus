import { z } from "zod";
import type { McpToolDef } from "../types";
import { listMyWorkItems } from "../handlers/devops/list-my-work-items";
import { getWorkItem } from "../handlers/devops/get-work-item";
import { createWorkItem } from "../handlers/devops/create-work-item";
import { updateWorkItem } from "../handlers/devops/update-work-item";
import { listQueries } from "../handlers/devops/list-queries";
import { cloneWorkItem } from "../handlers/devops/clone-work-item";

export const DEVOPS_TOOLS: McpToolDef[] = [
  {
    name: "devops_list_my_work_items",
    description: "List Azure DevOps work items assigned to the caller. Optionally filter by state (e.g. 'Active', 'Resolved', 'Closed').",
    inputSchema: z.object({
      state: z.string().optional(),
    }).strict(),
    handler: listMyWorkItems,
    mutationClass: "read",
    tile: "devops",
  },
  {
    name: "devops_get_work_item",
    description: "Get a single Azure DevOps work item by its integer ID, including full field details.",
    inputSchema: z.object({
      id: z.number().int().positive(),
    }).strict(),
    handler: getWorkItem,
    mutationClass: "read",
    tile: "devops",
  },
  {
    name: "devops_create_work_item",
    description: "Create a new Azure DevOps work item (Bug, Task, User Story, Feature, or Epic) in a project.",
    inputSchema: z.object({
      type: z.enum(["Bug", "Task", "User Story", "Feature", "Epic"]),
      title: z.string().min(1).max(255),
      description: z.string().optional(),
      parentId: z.number().int().positive().optional(),
      assignee: z.string().optional(),
      project: z.string().optional(),
    }).strict(),
    handler: createWorkItem,
    mutationClass: "write",
    tile: "devops",
  },
  {
    name: "devops_update_work_item",
    description: "Update an existing Azure DevOps work item — change its state or reassign it.",
    inputSchema: z.object({
      id: z.number().int().positive(),
      state: z.string().optional(),
      assignee: z.string().optional(),
    }).strict(),
    handler: updateWorkItem,
    mutationClass: "write",
    tile: "devops",
  },
  {
    name: "devops_list_queries",
    description: "List saved Azure DevOps queries accessible to the caller.",
    inputSchema: z.object({}).strict(),
    handler: listQueries,
    mutationClass: "read",
    tile: "devops",
  },
  {
    name: "devops_clone_work_item",
    description: "Clone an existing Azure DevOps work item, optionally into a different project, with optional field overrides.",
    inputSchema: z.object({
      id: z.number().int().positive(),
      targetProject: z.string().optional(),
      options: z.record(z.string(), z.unknown()).optional(),
    }).strict(),
    handler: cloneWorkItem,
    mutationClass: "write",
    tile: "devops",
  },
];
