// shared/lib/mcp/handlers/projektplaner/get-status.ts
//
// Handler for projektplaner_get_status.
// Returns the latest weekly status report + recent snapshot list for a project.
//
// Delegates to existing projektplaner lib helpers.

import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listStatusHistory } from "@/features/projektplaner/lib/db/weekly-status-repo";
import { listSnapshots } from "@/features/projektplaner/lib/db/snapshots-repo";
import { McpError } from "@/shared/lib/mcp/scope/errors";

const InputSchema = z.object({ projectId: z.string().uuid() }).strict();

export async function getStatus(rawInput: unknown, _ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  const project = await getProject(input.projectId);
  if (!project) {
    throw new McpError("not_found", `Project ${input.projectId} not found.`);
  }

  const [statusHistory, snapshots] = await Promise.all([
    listStatusHistory(input.projectId, 1),
    listSnapshots(input.projectId, { limit: 5 }),
  ]);

  const latestStatus = statusHistory[0] ?? null;

  return {
    projectId: project.id,
    projectName: project.name,
    latestStatus: latestStatus
      ? {
          reportDate: latestStatus.report_date,
          overallStatus: latestStatus.overall_status,
          overallNote: latestStatus.overall_note,
          scheduleStatus: latestStatus.schedule_status,
          scheduleNote: latestStatus.schedule_note,
          budgetStatus: latestStatus.budget_status,
          budgetNote: latestStatus.budget_note,
          scopeStatus: latestStatus.scope_status,
          scopeNote: latestStatus.scope_note,
          resourcesStatus: latestStatus.resources_status,
          resourcesNote: latestStatus.resources_note,
          completedBullets: latestStatus.completed_bullets,
          upcomingBullets: latestStatus.upcoming_bullets,
          createdAt: latestStatus.created_at,
        }
      : null,
    recentSnapshots: snapshots.map((s) => ({
      id: s.id,
      reportDate: s.report_date,
      overallStatus: s.overall_status,
      pptBlobStatus: s.ppt_blob_status,
      pptBlobPath: s.ppt_blob_path ?? null,
      createdAt: s.created_at,
    })),
  };
}
