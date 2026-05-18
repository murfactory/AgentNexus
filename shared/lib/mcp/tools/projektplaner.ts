// shared/lib/mcp/tools/projektplaner.ts
//
// Projektplaner MCP tool definitions (M4).
//
// Schema notes (verified against migrations 028, 032):
//   Projects: id UNIQUEIDENTIFIER PK (no slug — projectId is always a UUID)
//   ProjectPhases: id INT, project_id UNIQUEIDENTIFIER, phase_key, start_week, end_week
//   ProjectWeeklyStatus: id INT, project_id UNIQUEIDENTIFIER, report_date DATE, *_status, *_note, bullets
//   ProjectStatusSnapshots: id BIGINT, project_id UNIQUEIDENTIFIER, report_date DATE, ppt_blob_*
//   ProjectRisks: id INT, project_id UNIQUEIDENTIFIER, risk_text, impact, status, ...
//   ProjectDecisions: id INT, project_id UNIQUEIDENTIFIER, decision_text, status, due_date, ...
//   (Risks/Decisions are stored in DB — NOT Azure DevOps custom WITs per verified schema)
//
// projectId is always a UUID (UNIQUEIDENTIFIER). No slug field exists on Projects.

import { z } from "zod";
import type { McpToolDef } from "../types";
import { listProjects } from "../handlers/projektplaner/list-projects";
import { getStatus } from "../handlers/projektplaner/get-status";
import { listPhases } from "../handlers/projektplaner/list-phases";
import { listRisksDecisions } from "../handlers/projektplaner/list-risks-decisions";
import { createSnapshot } from "../handlers/projektplaner/create-snapshot";
import { exportPpt } from "../handlers/projektplaner/export-ppt";

export const PROJEKTPLANER_TOOLS: McpToolDef[] = [
  {
    name: "projektplaner_list_projects",
    description:
      "List all projects in the Projektplaner. Returns id (UUID), name, customer, status, manager, dates and budget. Optionally filter by status ('planned'|'active'|'paused'|'done'|'archived').",
    inputSchema: z
      .object({
        status: z
          .enum(["planned", "active", "paused", "done", "archived"])
          .optional(),
      })
      .strict(),
    handler: listProjects,
    mutationClass: "read",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_get_status",
    description:
      "Get the latest weekly status report for a project (traffic-light indicators for overall, schedule, budget, scope, resources) plus a list of recent snapshots.",
    inputSchema: z
      .object({
        projectId: z.string().uuid(),
      })
      .strict(),
    handler: getStatus,
    mutationClass: "read",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_list_phases",
    description:
      "List the timeline phases (mobilization, design, implementation, deployment, go-live) for a project, each with start/end week dates.",
    inputSchema: z
      .object({
        projectId: z.string().uuid(),
      })
      .strict(),
    handler: listPhases,
    mutationClass: "read",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_list_risks_decisions",
    description:
      "List open (and optionally all) risks and decisions for a project. Risks include impact level and mitigation; decisions include due date. Both come from the Projektplaner database (not Azure DevOps).",
    inputSchema: z
      .object({
        projectId: z.string().uuid(),
        includeClosedMitigated: z.boolean().optional(),
      })
      .strict(),
    handler: listRisksDecisions,
    mutationClass: "read",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_create_snapshot",
    description:
      "Save an immutable status snapshot for a project (equivalent to pressing 'Speichern' on the Status tab). The current ProjectWeeklyStatus row is frozen into ProjectStatusSnapshots. Requires an existing weekly status report for today's date — pass reportDate (ISO YYYY-MM-DD, must be a Monday) to target a specific week. The PPT will be queued for background rendering automatically.",
    inputSchema: z
      .object({
        projectId: z.string().uuid(),
        reportDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "ISO date YYYY-MM-DD")
          .optional(),
      })
      .strict(),
    handler: createSnapshot,
    mutationClass: "write",
    tile: "projektplaner",
  },
  {
    name: "projektplaner_export_ppt",
    description:
      "Trigger async PPT export for a project. If snapshotId is provided, uses that snapshot; otherwise uses the latest snapshot. Returns a jobId — poll mcp_get_job(jobId) for status. Result contains blobUrl when done. Note: App Service request timeout (~230 s) does not affect the async job since it runs fire-and-forget.",
    inputSchema: z
      .object({
        projectId: z.string().uuid(),
        snapshotId: z.number().int().positive().optional(),
      })
      .strict(),
    handler: exportPpt,
    mutationClass: "write",
    tile: "projektplaner",
  },
];
