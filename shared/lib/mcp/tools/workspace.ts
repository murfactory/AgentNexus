import { z } from "zod";
import type { McpToolDef } from "../types";
import { listTodos } from "../handlers/workspace/list-todos";
import { createTodo } from "../handlers/workspace/create-todo";
import { updateTodo } from "../handlers/workspace/update-todo";
import { listNotes } from "../handlers/workspace/list-notes";
import { createNote } from "../handlers/workspace/create-note";
import { listProjects } from "../handlers/workspace/list-projects";
import { getTimeSummary } from "../handlers/workspace/get-time-summary";
import { logTime } from "../handlers/workspace/log-time";

export const WORKSPACE_TOOLS: McpToolDef[] = [
  {
    name: "workspace_list_todos",
    description: "List the caller's todos, plus shared todos. Filterable by status ('open'|'done'|'all'), project ID, and date range.",
    inputSchema: z.object({
      status: z.enum(["open", "done", "all"]).default("open"),
      projectId: z.string().uuid().optional(),
      range: z.object({
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
      }).optional(),
    }).strict(),
    handler: listTodos,
    mutationClass: "read",
    tile: "workspace",
  },
  {
    name: "workspace_create_todo",
    description: "Create a todo. Visibility 'personal' (default) is only visible to the caller; 'shared' is visible to others with the workspace tile (only the author can edit).",
    inputSchema: z.object({
      title: z.string().min(1).max(500),
      dueDate: z.string().datetime().optional(),
      visibility: z.enum(["personal", "shared"]).default("personal"),
      projectId: z.string().uuid().optional(),
    }).strict(),
    handler: createTodo,
    mutationClass: "write",
    tile: "workspace",
  },
  {
    name: "workspace_update_todo",
    description: "Update a todo (mark done/open, change due date). Only the author may update.",
    inputSchema: z.object({
      // todoId is the integer primary key of WorkspaceTodos (stored as number,
      // but callers may pass a string — coerce to int for safety).
      todoId: z.coerce.number().int().positive(),
      status: z.enum(["open", "done"]).optional(),
      dueDate: z.string().datetime().nullable().optional(),
    }).strict(),
    handler: updateTodo,
    mutationClass: "write",
    tile: "workspace",
  },
  {
    name: "workspace_list_notes",
    description: "List notes (own + shared).",
    inputSchema: z.object({
      visibility: z.enum(["personal", "shared", "all"]).default("all"),
    }).strict(),
    handler: listNotes,
    mutationClass: "read",
    tile: "workspace",
  },
  {
    name: "workspace_create_note",
    description: "Create a note.",
    inputSchema: z.object({
      title: z.string().min(1).max(500),
      content: z.string(),
      visibility: z.enum(["personal", "shared"]).default("personal"),
    }).strict(),
    handler: createNote,
    mutationClass: "write",
    tile: "workspace",
  },
  {
    name: "workspace_list_projects",
    description: "List projects visible to the caller. Filter 'over_budget' returns only projects where actual hours exceed budgeted hours.",
    inputSchema: z.object({
      filter: z.enum(["all", "over_budget", "internal", "external"]).default("all"),
    }).strict(),
    handler: listProjects,
    mutationClass: "read",
    tile: "workspace",
  },
  {
    name: "workspace_get_time_summary",
    description: "Time hours summary for the caller. Scope: by customer slug OR by project ID. Range: ISO date strings.",
    inputSchema: z.union([
      z.object({
        customerSlug: z.string(),
        range: z.object({ from: z.string().datetime(), to: z.string().datetime() }),
      }),
      z.object({
        projectId: z.string().uuid(),
        range: z.object({ from: z.string().datetime(), to: z.string().datetime() }),
      }),
    ]),
    handler: getTimeSummary,
    mutationClass: "read",
    tile: "workspace",
  },
  {
    name: "workspace_log_time",
    description: "Log a time entry against a work-package. Caller must be on the project team.",
    inputSchema: z.object({
      // workPackageId is the INT primary key of WorkspaceWorkPackages (not a UUID).
      workPackageId: z.coerce.number().int().positive(),
      description: z.string().min(1).max(1000),
      durationMinutes: z.number().int().positive().max(24 * 60),
      date: z.string().datetime().optional(),
    }).strict(),
    handler: logTime,
    mutationClass: "write",
    tile: "workspace",
  },
];
