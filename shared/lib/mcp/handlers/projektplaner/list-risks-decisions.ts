// shared/lib/mcp/handlers/projektplaner/list-risks-decisions.ts
//
// Handler for projektplaner_list_risks_decisions.
// Returns risks and decisions from ProjectRisks + ProjectDecisions tables.
//
// Schema note: Risks/Decisions are stored directly in the DB (migrations 028).
// The memory entry "Risks/Decisions from Azure DevOps custom WITs" refers to an
// OPTIONAL DevOps sync (ado_id field) — the authoritative source is the DB.
//
// By default returns only open risks and open decisions.
// Pass includeClosedMitigated: true to include status='closed'/'mitigated'.

import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import {
  listRisks,
  type RiskListFilter,
} from "@/features/projektplaner/lib/db/risks-repo";
import {
  listDecisions,
  type DecisionListFilter,
} from "@/features/projektplaner/lib/db/decisions-repo";
import { McpError } from "@/shared/lib/mcp/scope/errors";

const InputSchema = z
  .object({
    projectId: z.string().uuid(),
    includeClosedMitigated: z.boolean().optional(),
  })
  .strict();

export async function listRisksDecisions(rawInput: unknown, _ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  const project = await getProject(input.projectId);
  if (!project) {
    throw new McpError("not_found", `Project ${input.projectId} not found.`);
  }

  const riskFilter: RiskListFilter = input.includeClosedMitigated ? "all" : "open";
  const decisionFilter: DecisionListFilter = input.includeClosedMitigated
    ? "all"
    : "open";

  const [risks, decisions] = await Promise.all([
    listRisks(input.projectId, riskFilter),
    listDecisions(input.projectId, decisionFilter),
  ]);

  return {
    projectId: project.id,
    projectName: project.name,
    risks: risks.map((r) => ({
      id: r.id,
      text: r.risk_text,
      details: r.details ?? null,
      impact: r.impact,
      mitigation: r.mitigation ?? null,
      assigneeName: r.assignee_name ?? null,
      status: r.status,
      adoId: r.ado_id ?? null,
      createdAt: r.created_at,
    })),
    decisions: decisions.map((d) => ({
      id: d.id,
      text: d.decision_text,
      details: d.details ?? null,
      assigneeName: d.assignee_name ?? null,
      dueDate: d.due_date ?? null,
      status: d.status,
      closedAt: d.closed_at ?? null,
      adoId: d.ado_id ?? null,
      createdAt: d.created_at,
    })),
    risksCount: risks.length,
    decisionsCount: decisions.length,
  };
}
