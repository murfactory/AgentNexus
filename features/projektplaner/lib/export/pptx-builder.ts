import PptxGenJS from "pptxgenjs";
import type {
  Project,
  ProjectPhase,
  ProjectMilestone,
  ProjectWeeklyStatus,
  ProjectDecision,
  ProjectRisk,
  TrafficLight,
} from "../../types";
import { renderTimelinePng, computeRange } from "./timeline-renderer";
import { renderAmpelDot } from "./ampel-renderer";
import { isoWeek } from "../weeks";

// ──────────────────────────────────────────────────────────────
// RSM Ebner Stolz brand
// ──────────────────────────────────────────────────────────────

const BRAND_BLUE = "0099CC";        // header bars, page titles
const BRAND_BLUE_DARK = "0077A3";    // hover/dark variant
const TEXT_DARK = "1A1A1A";          // body text
const TEXT_MUTED = "595959";          // page-header strapline
const BORDER_GREY = "D9D9D9";        // table cell borders
const FOOTER_GREY = "8C8C8C";

const TRAFFIC: Record<TrafficLight, string> = {
  green: "22C55E",
  yellow: "EAB308",
  red: "EF4444",
};

const FONT_FAMILY = "Calibri"; // RSM Office default

// 16:9 widescreen
const SLIDE_W = 13.333; // inches
const SLIDE_H = 7.5;

// ──────────────────────────────────────────────────────────────
// Public types
// ──────────────────────────────────────────────────────────────

export interface ExportActivity {
  id: number;
  area: string;
  title: string;
  state: string;
  assignee: string;
}

export interface BuilderInput {
  project: Project;
  customer_name: string | null;
  phases: ProjectPhase[];
  milestones: ProjectMilestone[];
  status: ProjectWeeklyStatus;
  decisionsOpen: ProjectDecision[];
  decisionsClosed: ProjectDecision[];
  risksOpen: ProjectRisk[];
  activities: ExportActivity[];
  budgetHoursTotal: number | null;
  budgetHoursUsed: number;
  budgetHoursRemaining: number | null;
  budgetAmountTotal: number | null;
  budgetAmountUsed: number;
  budgetAmountRemaining: number | null;
}

// ──────────────────────────────────────────────────────────────
// Layout helpers
// ──────────────────────────────────────────────────────────────

function strapline(slide: PptxGenJS.Slide, customerName: string | null): void {
  slide.addText(`${customerName ?? "Internal"} – Status report`, {
    x: 0.4, y: 0.3, w: 12.5, h: 0.35,
    fontFace: FONT_FAMILY, fontSize: 12, color: TEXT_MUTED,
  });
}

function pageTitle(slide: PptxGenJS.Slide, title: string): void {
  slide.addText(title, {
    x: 0.4, y: 0.65, w: 12.5, h: 0.6,
    fontFace: FONT_FAMILY, fontSize: 24, bold: true, color: BRAND_BLUE,
  });
}

function pageFooter(slide: PptxGenJS.Slide, slideNo: number): void {
  slide.addText(`RSM Ebner Stolz | ${slideNo}`, {
    x: 10.5, y: 7.1, w: 2.5, h: 0.3,
    fontFace: FONT_FAMILY, fontSize: 9, color: FOOTER_GREY, align: "right",
  });
}

function fmtHours(v: number | null): string {
  if (v == null) return "n/a";
  return v.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " Std";
}

function fmtEur(v: number | null): string {
  if (v == null) return "n/a";
  return v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " EUR";
}

function ampelColor(s: TrafficLight): string {
  return TRAFFIC[s] ?? "9CA3AF";
}

// ──────────────────────────────────────────────────────────────
// Slides
// ──────────────────────────────────────────────────────────────

async function buildSlide1Cover(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Project status - Overview");

  // Brand-blue accent bar to anchor the cover visually
  s.addShape("rect", {
    x: 0.4, y: 2.4, w: 0.15, h: 1.6,
    fill: { color: BRAND_BLUE }, line: { color: BRAND_BLUE },
  });

  s.addText(input.project.name, {
    x: 0.8, y: 2.4, w: 12.0, h: 0.9,
    fontFace: FONT_FAMILY, fontSize: 40, bold: true, color: TEXT_DARK,
    valign: "middle",
  });

  s.addText([
    { text: "Berichtswoche\n", options: { color: TEXT_MUTED, fontSize: 11 } },
    { text: `KW ${isoWeek(input.status.report_date)} · ${input.status.report_date}`, options: { color: TEXT_DARK, fontSize: 18, bold: true } },
  ], {
    x: 0.8, y: 3.35, w: 12.0, h: 0.7,
    fontFace: FONT_FAMILY,
    valign: "top",
  });

  // Customer line below — matches the title-page style of the original deck
  if (input.customer_name) {
    s.addText([
      { text: "Kunde\n", options: { color: TEXT_MUTED, fontSize: 11 } },
      { text: input.customer_name, options: { color: TEXT_DARK, fontSize: 18 } },
    ], {
      x: 0.8, y: 4.2, w: 12.0, h: 0.7,
      fontFace: FONT_FAMILY,
      valign: "top",
    });
  }

  pageFooter(s, 1);
}

async function buildSlide2Timeline(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Project status - Timeline");

  const { rangeStart, rangeWeeks } = computeRange(input.phases, input.milestones);
  const png = await renderTimelinePng({
    phases: input.phases,
    milestones: input.milestones,
    rangeStart,
    rangeWeeks,
  });
  s.addImage({
    data: `data:image/png;base64,${png.toString("base64")}`,
    x: 0.4, y: 1.5, w: 12.5, h: 5,
  });

  pageFooter(s, 2);
}

async function buildSlide3Status(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Project status - Overview");

  const dotPngs = await Promise.all([
    renderAmpelDot(input.status.overall_status, 64),
    renderAmpelDot(input.status.schedule_status, 64),
    renderAmpelDot(input.status.budget_status, 64),
    renderAmpelDot(input.status.scope_status, 64),
    renderAmpelDot(input.status.resources_status, 64),
  ]);

  const rows: PptxGenJS.TableRow[] = [
    [
      { text: "Area", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12 } },
      { text: "Notes", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12 } },
      { text: "Status", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12, align: "center" } },
    ],
  ];
  const labels = ["Overall", "Schedule", "Budget", "Scope", "Resources"];
  const notes = [
    input.status.overall_note ?? "",
    input.status.schedule_note ?? "",
    input.status.budget_note ?? "",
    input.status.scope_note ?? "",
    input.status.resources_note ?? "",
  ];
  for (let i = 0; i < 5; i++) {
    rows.push([
      { text: labels[i], options: { fontFace: FONT_FAMILY, fontSize: 12, color: TEXT_DARK, valign: "middle" } },
      { text: notes[i], options: { fontFace: FONT_FAMILY, fontSize: 11, color: TEXT_DARK, valign: "middle" } },
      { text: "", options: { valign: "middle" } }, // image overlaid below
    ]);
  }

  s.addTable(rows, {
    x: 0.4, y: 1.6, w: 12.5,
    rowH: [0.45, 0.55, 0.55, 0.55, 0.55, 0.55],
    border: { type: "solid", pt: 0.5, color: BORDER_GREY },
    colW: [2.2, 8.6, 1.7],
  });

  // Overlay ampel dots in the Status column (column 3, x ≈ 11.6 center for 1.7" wide col starting at 12.9 - 1.7 = 11.2 + half = 12.05 — let me compute from table x offset)
  // Table x=0.4, colW = [2.2, 8.6, 1.7] → status col starts at 0.4+2.2+8.6 = 11.2, width 1.7, center x = 11.2 + 0.85 = 12.05
  // Status col rows start after header (y=1.6 + 0.45 = 2.05), each row 0.55 high
  for (let i = 0; i < 5; i++) {
    const dotPng = dotPngs[i];
    const cy = 2.05 + i * 0.55 + 0.275 - 0.15; // center vertical
    s.addImage({
      data: `data:image/png;base64,${dotPng.toString("base64")}`,
      x: 12.05 - 0.15, y: cy, w: 0.3, h: 0.3,
    });
  }

  pageFooter(s, 3);
}

async function buildSlide4Bullets(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Weekly update");

  const completedItems: PptxGenJS.TextProps[] = (input.status.completed_bullets ?? []).map((t) => ({
    text: t,
    options: { bullet: { type: "bullet" }, paraSpaceAfter: 4 },
  }));
  const upcomingItems: PptxGenJS.TextProps[] = (input.status.upcoming_bullets ?? []).map((t) => ({
    text: t,
    options: { bullet: { type: "bullet" }, paraSpaceAfter: 4 },
  }));
  if (completedItems.length === 0) completedItems.push({ text: "—", options: { color: "9CA3AF" } });
  if (upcomingItems.length === 0) upcomingItems.push({ text: "—", options: { color: "9CA3AF" } });

  const rows: PptxGenJS.TableRow[] = [
    [
      { text: "Week", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12 } },
      { text: "Activities", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12 } },
    ],
    [
      { text: "Weekly activities", options: { fontFace: FONT_FAMILY, fontSize: 12, color: TEXT_DARK, valign: "middle", bold: true } },
      { text: completedItems, options: { fontFace: FONT_FAMILY, fontSize: 11, color: TEXT_DARK, valign: "top" } },
    ],
    [
      { text: "Upcoming activities", options: { fontFace: FONT_FAMILY, fontSize: 12, color: TEXT_DARK, valign: "middle", bold: true } },
      { text: upcomingItems, options: { fontFace: FONT_FAMILY, fontSize: 11, color: TEXT_DARK, valign: "top" } },
    ],
  ];

  s.addTable(rows, {
    x: 0.4, y: 1.6, w: 12.5,
    colW: [3.0, 9.5],
    border: { type: "solid", pt: 0.5, color: BORDER_GREY },
  });

  pageFooter(s, 4);
}

async function buildSlide5Activities(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Activity reporting");

  const rows: PptxGenJS.TableRow[] = [
    [
      { text: "Area", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12 } },
      { text: "Title", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12 } },
      { text: "State", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12 } },
      { text: "Assignee", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12 } },
    ],
  ];
  if (input.activities.length === 0) {
    rows.push([
      { text: "Keine offenen Tasks/Bugs/Stories im verknüpften DevOps-Bereich.", options: { fontFace: FONT_FAMILY, fontSize: 11, color: "9CA3AF", italic: true, colspan: 4 } },
    ]);
  } else {
    for (const a of input.activities) {
      rows.push([
        { text: a.area, options: { fontFace: FONT_FAMILY, fontSize: 11, color: TEXT_DARK } },
        { text: a.title, options: { fontFace: FONT_FAMILY, fontSize: 11, color: TEXT_DARK } },
        { text: a.state, options: { fontFace: FONT_FAMILY, fontSize: 11, color: TEXT_DARK } },
        { text: a.assignee, options: { fontFace: FONT_FAMILY, fontSize: 11, color: TEXT_DARK } },
      ]);
    }
  }

  s.addTable(rows, {
    x: 0.4, y: 1.6, w: 12.5,
    colW: [2.2, 6.5, 1.8, 2.0],
    rowH: 0.5,
    border: { type: "solid", pt: 0.5, color: BORDER_GREY },
  });

  pageFooter(s, 5);
}

function decisionsTable(pres: PptxGenJS, slide: PptxGenJS.Slide, items: ProjectDecision[], showClosedAt: boolean): void {
  const headers = showClosedAt
    ? ["Decision ID", "Decision", "Details", "Due date", "Date completed"]
    : ["Decision ID", "Decision", "Details", "Assigned to", "Due date"];
  const colW = showClosedAt ? [1.5, 3.5, 4.5, 1.5, 1.5] : [1.5, 3.0, 5.0, 1.5, 1.5];

  const rows: PptxGenJS.TableRow[] = [
    headers.map((h) => ({ text: h, options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 11 } })),
  ];
  if (items.length === 0) {
    rows.push([
      { text: "Keine Einträge.", options: { fontFace: FONT_FAMILY, fontSize: 11, color: "9CA3AF", italic: true, colspan: 5 } },
    ]);
  } else {
    for (const d of items) {
      const lastCell = showClosedAt ? (d.closed_at ?? "—") : (d.due_date ?? "—");
      rows.push([
        { text: String(d.ado_id ?? d.id), options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
        { text: d.decision_text ?? "", options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
        { text: d.details ?? "", options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
        showClosedAt
          ? { text: d.due_date ?? "—", options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } }
          : { text: d.assignee_name ?? "—", options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
        { text: lastCell, options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
      ]);
    }
  }

  slide.addTable(rows, {
    x: 0.4, y: 1.6, w: 12.5,
    colW,
    rowH: 0.5,
    border: { type: "solid", pt: 0.5, color: BORDER_GREY },
  });
}

async function buildSlide6OpenDecisions(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Decision Log – Open decisions");
  decisionsTable(pres, s, input.decisionsOpen, false);
  pageFooter(s, 6);
}

async function buildSlide7ClosedDecisions(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Decision Log – Completed decisions");
  decisionsTable(pres, s, input.decisionsClosed, true);
  pageFooter(s, 7);
}

async function buildSlide8Risks(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Risk / Issue log");

  const rows: PptxGenJS.TableRow[] = [
    [
      { text: "ADO ID", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 11 } },
      { text: "Risk", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 11 } },
      { text: "Details", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 11 } },
      { text: "Owner", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 11 } },
      { text: "Impact", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 11, align: "center" } },
    ],
  ];
  if (input.risksOpen.length === 0) {
    rows.push([
      { text: "Keine offenen Risks.", options: { fontFace: FONT_FAMILY, fontSize: 11, color: "9CA3AF", italic: true, colspan: 5 } },
    ]);
  } else {
    for (const r of input.risksOpen) {
      const impactColor = r.impact === "high" ? "EF4444" : r.impact === "medium" ? "EAB308" : "22C55E";
      rows.push([
        { text: String(r.ado_id ?? r.id), options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
        { text: r.risk_text ?? "", options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
        { text: r.details ?? "", options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
        { text: r.assignee_name ?? "—", options: { fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK } },
        { text: r.impact ?? "—", options: { fontFace: FONT_FAMILY, fontSize: 10, bold: true, color: impactColor, align: "center" } },
      ]);
    }
  }

  s.addTable(rows, {
    x: 0.4, y: 1.6, w: 12.5,
    colW: [1.0, 3.0, 5.0, 2.0, 1.5],
    rowH: 0.5,
    border: { type: "solid", pt: 0.5, color: BORDER_GREY },
  });

  pageFooter(s, 8);
}

async function buildSlide9Budget(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Project budget");

  const rows: PptxGenJS.TableRow[] = [
    [
      { text: "Total budget", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12, align: "center" } },
      { text: "Used to date", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12, align: "center" } },
      { text: "Remaining", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: 12, align: "center" } },
    ],
    [
      { text: fmtHours(input.budgetHoursTotal), options: { fontFace: FONT_FAMILY, fontSize: 18, color: TEXT_DARK, align: "center", valign: "middle" } },
      { text: fmtHours(input.budgetHoursUsed), options: { fontFace: FONT_FAMILY, fontSize: 18, color: TEXT_DARK, align: "center", valign: "middle" } },
      { text: fmtHours(input.budgetHoursRemaining), options: { fontFace: FONT_FAMILY, fontSize: 18, color: TEXT_DARK, align: "center", valign: "middle" } },
    ],
  ];
  s.addTable(rows, {
    x: 0.4, y: 1.6, w: 12.5,
    colW: [4.17, 4.17, 4.16],
    rowH: [0.5, 1.0],
    border: { type: "solid", pt: 0.5, color: BORDER_GREY },
  });

  // Optional EUR sub-line if total is set
  if (input.budgetAmountTotal != null) {
    s.addText(
      `In Euro: ${fmtEur(input.budgetAmountTotal)} · verbraucht ${fmtEur(input.budgetAmountUsed)} · verbleibend ${fmtEur(input.budgetAmountRemaining)}`,
      {
        x: 0.4, y: 3.4, w: 12.5, h: 0.4,
        fontFace: FONT_FAMILY, fontSize: 12, color: TEXT_MUTED, italic: true,
      },
    );
  }

  pageFooter(s, 9);
}

// ──────────────────────────────────────────────────────────────
// Public API — drop-in replacement for easy-template-x version
// ──────────────────────────────────────────────────────────────

export async function buildPptx(input: BuilderInput): Promise<Buffer> {
  const pres = new PptxGenJS();
  pres.defineLayout({ name: "16x9", width: SLIDE_W, height: SLIDE_H });
  pres.layout = "16x9";
  pres.author = "RSM Solution Nexus";
  pres.title = `Weekly Status — ${input.project.name}`;

  await buildSlide1Cover(pres, input);
  await buildSlide2Timeline(pres, input);
  await buildSlide3Status(pres, input);
  await buildSlide4Bullets(pres, input);
  await buildSlide5Activities(pres, input);
  await buildSlide6OpenDecisions(pres, input);
  await buildSlide7ClosedDecisions(pres, input);
  await buildSlide8Risks(pres, input);
  await buildSlide9Budget(pres, input);

  // pptxgenjs returns the bytes via its `write` API.
  const arr = (await pres.write({ outputType: "nodebuffer" })) as Buffer;
  return arr;
}
