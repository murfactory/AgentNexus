import type {
  Project,
  ProjectPhase,
  ProjectMilestone,
  ProjectWeeklyStatus,
  ProjectDecision,
  ProjectRisk,
} from "../../types";
import { buildPptx, type ExportActivity as BuilderActivity } from "./pptx-builder";
import { getProjectBudgetUsage } from "../db/budget-repo";

export type ExportActivity = BuilderActivity;

export interface ExportInput {
  project: Project;
  customer_name: string | null;
  phases: ProjectPhase[];
  milestones: ProjectMilestone[];
  status: ProjectWeeklyStatus;
  decisionsOpen: ProjectDecision[];
  decisionsClosed: ProjectDecision[];
  risksOpen: ProjectRisk[];
  activities: ExportActivity[];
}

/**
 * Generate a Weekly Status PPTX programmatically using pptxgenjs.
 *
 * Replaces the previous easy-template-x-based pipeline (which silently failed
 * to substitute tokens because that library is docx-only and doesn't recognise
 * pptx slide XMLs). All slide layout is now in code at `pptx-builder.ts` —
 * no .pptx template file needed.
 */
export async function generatePptx(input: ExportInput): Promise<Buffer> {
  const usage = await getProjectBudgetUsage(input.project.id);
  const totalHours = input.project.budget_hours;
  const totalEur = input.project.budget_amount;
  return buildPptx({
    project: input.project,
    customer_name: input.customer_name,
    phases: input.phases,
    milestones: input.milestones,
    status: input.status,
    decisionsOpen: input.decisionsOpen,
    decisionsClosed: input.decisionsClosed,
    risksOpen: input.risksOpen,
    activities: input.activities,
    budgetHoursTotal: totalHours,
    budgetHoursUsed: usage.hoursUsed,
    budgetHoursRemaining: totalHours != null ? totalHours - usage.hoursUsed : null,
    budgetAmountTotal: totalEur,
    budgetAmountUsed: usage.eurUsed,
    budgetAmountRemaining: totalEur != null ? totalEur - usage.eurUsed : null,
  });
}
