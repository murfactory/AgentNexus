// shared/lib/mcp/handlers/projektplaner/list-phases.ts
//
// Handler for projektplaner_list_phases.
// Returns all ProjectPhases rows for a project, ordered by start_week.

import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listPhases as listPhasesRepo } from "@/features/projektplaner/lib/db/phases-repo";
import { McpError } from "@/shared/lib/mcp/scope/errors";

const InputSchema = z.object({ projectId: z.string().uuid() }).strict();

export async function listPhases(rawInput: unknown, _ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  const project = await getProject(input.projectId);
  if (!project) {
    throw new McpError("not_found", `Project ${input.projectId} not found.`);
  }

  const phases = await listPhasesRepo(input.projectId);

  return {
    projectId: project.id,
    projectName: project.name,
    phases: phases.map((ph) => ({
      id: ph.id,
      phaseKey: ph.phase_key,
      startWeek: ph.start_week,
      endWeek: ph.end_week,
    })),
    count: phases.length,
  };
}
