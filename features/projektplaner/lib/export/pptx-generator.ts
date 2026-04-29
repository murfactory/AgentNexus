import { promises as fs } from "fs";
import path from "path";
import { TemplateHandler, MimeType, type TemplateData } from "easy-template-x";
import type {
  Project,
  ProjectPhase,
  ProjectMilestone,
  ProjectWeeklyStatus,
  ProjectDecision,
  ProjectRisk,
} from "../../types";
import { renderTimelinePng, computeRange } from "./timeline-renderer";
import { renderAmpelDot } from "./ampel-renderer";
import { getProjectBudgetUsage } from "../db/budget-repo";
import { isoWeek } from "../weeks";

export interface ExportActivity {
  id: number;
  area: string;
  title: string;
  state: string;
  assignee: string;
}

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

const TEMPLATE_REL_PATH = "features/projektplaner/templates/weekly-status.pptx";

/**
 * Generate a filled-in Weekly Status PPTX from the master template.
 *
 * The master template sits at `features/projektplaner/templates/weekly-status.pptx`
 * and is driven by `easy-template-x` placeholder tokens (`{tokenName}`,
 * `{#loop}…{/loop}`, etc.) inserted by the PM inside PowerPoint. See
 * `features/projektplaner/templates/README.md` for the full placeholder
 * contract.
 *
 * `easy-template-x` is forgiving: any placeholder not present in the template
 * is silently ignored, so this function will return a valid file even if the
 * template has not yet been fully annotated.
 */
export async function generatePptx(input: ExportInput): Promise<Buffer> {
  const tplPath = path.join(process.cwd(), TEMPLATE_REL_PATH);

  let tpl: Buffer;
  try {
    tpl = await fs.readFile(tplPath);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Projektplaner PPTX template not found at ${tplPath}: ${msg}`,
    );
  }

  const { rangeStart, rangeWeeks } = computeRange(input.phases, input.milestones);
  const [
    timelinePng,
    overallDotPng,
    scheduleDotPng,
    budgetDotPng,
    scopeDotPng,
    resourcesDotPng,
    budgetUsage,
  ] = await Promise.all([
    renderTimelinePng({
      phases: input.phases,
      milestones: input.milestones,
      rangeStart,
      rangeWeeks,
    }),
    renderAmpelDot(input.status.overall_status),
    renderAmpelDot(input.status.schedule_status),
    renderAmpelDot(input.status.budget_status),
    renderAmpelDot(input.status.scope_status),
    renderAmpelDot(input.status.resources_status),
    getProjectBudgetUsage(input.project.id),
  ]);

  const budgetTotalEur = input.project.budget_amount;
  const budgetTotalHours = input.project.budget_hours;
  const eurFmt = (v: number | null) =>
    v == null ? "n/a" : v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " EUR";
  const hoursFmt = (v: number | null) =>
    v == null ? "n/a" : v.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " Std";

  const budgetAmountStr = eurFmt(budgetTotalEur);
  const budgetUsedStr = eurFmt(budgetUsage.eurUsed);
  const budgetRemainingStr =
    budgetTotalEur != null
      ? eurFmt(budgetTotalEur - budgetUsage.eurUsed)
      : "n/a";
  const budgetHoursTotalStr = hoursFmt(budgetTotalHours);
  const budgetHoursUsedStr = hoursFmt(budgetUsage.hoursUsed);
  const budgetHoursRemainingStr =
    budgetTotalHours != null
      ? hoursFmt(budgetTotalHours - budgetUsage.hoursUsed)
      : "n/a";

  const dotBinding = (buf: Buffer) => ({
    _type: "image" as const,
    source: buf,
    format: MimeType.Png,
    width: 32,
    height: 32,
  });

  const data = {
    projectName: input.project.name,
    clientName: input.customer_name ?? "Internal",
    reportDate: input.status.report_date,
    reportWeek: `KW ${isoWeek(input.status.report_date)}`,

    overallStatus: input.status.overall_status,
    overallStatusDot: dotBinding(overallDotPng),
    overallNote: input.status.overall_note ?? "",
    scheduleStatus: input.status.schedule_status,
    scheduleStatusDot: dotBinding(scheduleDotPng),
    scheduleNote: input.status.schedule_note ?? "",
    budgetStatus: input.status.budget_status,
    budgetStatusDot: dotBinding(budgetDotPng),
    budgetNote: input.status.budget_note ?? "",
    scopeStatus: input.status.scope_status,
    scopeStatusDot: dotBinding(scopeDotPng),
    scopeNote: input.status.scope_note ?? "",
    resourcesStatus: input.status.resources_status,
    resourcesStatusDot: dotBinding(resourcesDotPng),
    resourcesNote: input.status.resources_note ?? "",

    completed: input.status.completed_bullets.map((t) => ({ ".": t })),
    upcoming: input.status.upcoming_bullets.map((t) => ({ ".": t })),

    activities: input.activities,
    decisionsOpen: input.decisionsOpen,
    decisionsClosed: input.decisionsClosed,
    risksOpen: input.risksOpen,

    budgetAmount: budgetAmountStr,
    budgetUsed: budgetUsedStr,
    budgetRemaining: budgetRemainingStr,
    budgetHoursTotal: budgetHoursTotalStr,
    budgetHoursUsed: budgetHoursUsedStr,
    budgetHoursRemaining: budgetHoursRemainingStr,

    timelineImage: {
      _type: "image",
      source: timelinePng,
      format: MimeType.Png,
      width: 768,
      height: 220,
    },
  };

  const handler = new TemplateHandler();
  try {
    // Cast to `TemplateData` — easy-template-x's type uses a broad `string`
    // index signature which doesn't line up with our strongly-typed domain
    // interfaces (ExportActivity, ProjectDecision, …). The runtime shape is
    // correct; the cast only relaxes the compile-time check.
    const out = await handler.process(tpl, data as unknown as TemplateData);
    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`easy-template-x failed to process template: ${msg}`);
  }
}
