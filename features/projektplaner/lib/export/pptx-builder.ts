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
import { computeRange } from "./timeline-renderer";
import { renderAmpelDot } from "./ampel-renderer";
import { addWeeks, isoWeek, weekDiff } from "../weeks";
import { PHASE_KEYS, PHASE_LABELS, PHASE_COLORS } from "../../types";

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

// ──────────────────────────────────────────────────────────────
// Cover (Slide 1) — RSM Ebner Stolz brand cover.
// Dark navy background, blocky brand-blue mosaic in lower-right
// (algorithmic recreation), white headline + meta, RSM-textmark.
// ──────────────────────────────────────────────────────────────

const NAVY_BG = "001E40";        // dark navy
const NAVY_BLOCK = "0099CC";     // brand-blue blocks
const NAVY_BLOCK_DIM = "0080AC"; // slightly darker block for variation
const RSM_GREEN = "8DC73F";       // small green accent square in the logo

function buildCoverMosaic(s: PptxGenJS.Slide): void {
  // Fill entire slide with navy background
  s.addShape("rect", {
    x: 0, y: 0, w: SLIDE_W, h: SLIDE_H,
    fill: { color: NAVY_BG }, line: { color: NAVY_BG },
  });

  // Mosaic of pixel-style blocks in the lower-right corner that
  // approximates the original RSM cover design — randomised but
  // deterministic per slide so the output is stable.
  const tile = 0.3; // inches
  const cols = Math.ceil((SLIDE_W * 0.55) / tile);
  const rows = Math.ceil((SLIDE_H * 0.7) / tile);
  const startX = SLIDE_W - cols * tile;
  const startY = SLIDE_H - rows * tile;

  // Pseudo-random with a fixed seed so renders are reproducible
  let seed = 42;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Density gradient: more blocks toward bottom-right corner
      const cornerProx =
        (c / cols) * 0.6 + (r / rows) * 0.6;
      const fillProb = Math.max(0, cornerProx - 0.25);
      if (rand() > fillProb) continue;

      const variant = rand();
      const color = variant < 0.85 ? NAVY_BLOCK : NAVY_BLOCK_DIM;
      s.addShape("rect", {
        x: startX + c * tile,
        y: startY + r * tile,
        w: tile - 0.02,
        h: tile - 0.02,
        fill: { color },
        line: { color },
      });
    }
  }
}

async function buildSlide1Cover(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  buildCoverMosaic(s);

  // RSM Ebner Stolz textmark (top-right, matches the original logo block)
  s.addShape("rect", { x: 11.5, y: 0.35, w: 0.15, h: 0.18, fill: { color: "C0C0C0" }, line: { color: "C0C0C0" } });
  s.addShape("rect", { x: 11.7, y: 0.35, w: 0.18, h: 0.18, fill: { color: RSM_GREEN }, line: { color: RSM_GREEN } });
  s.addShape("rect", { x: 11.92, y: 0.35, w: 0.6, h: 0.18, fill: { color: BRAND_BLUE }, line: { color: BRAND_BLUE } });
  s.addText("RSM", {
    x: 11.5, y: 0.55, w: 1.5, h: 0.4,
    fontFace: FONT_FAMILY, fontSize: 26, bold: true, color: "FFFFFF",
  });
  s.addText("EBNER\nSTOLZ", {
    x: 12.05, y: 0.55, w: 1.0, h: 0.6,
    fontFace: FONT_FAMILY, fontSize: 11, bold: true, color: "FFFFFF",
    paraSpaceBefore: 0, paraSpaceAfter: 0,
  });

  // Headline
  s.addText("Weekly Status Report", {
    x: 0.7, y: 3.6, w: 8.5, h: 0.6,
    fontFace: FONT_FAMILY, fontSize: 28, color: "FFFFFF",
  });

  // Project name
  s.addText(input.project.name, {
    x: 0.7, y: 4.2, w: 8.5, h: 0.5,
    fontFace: FONT_FAMILY, fontSize: 18, color: "FFFFFF",
  });

  // Date / KW (smaller, below)
  s.addText(input.status.report_date, {
    x: 0.7, y: 4.95, w: 8.5, h: 0.3,
    fontFace: FONT_FAMILY, fontSize: 12, color: "FFFFFF",
  });
  s.addText(`KW ${isoWeek(input.status.report_date)}`, {
    x: 0.7, y: 5.25, w: 8.5, h: 0.3,
    fontFace: FONT_FAMILY, fontSize: 12, color: "FFFFFF",
  });
}

async function buildSlide2Timeline(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Project status - Timeline");

  const { rangeStart, rangeWeeks } = computeRange(input.phases, input.milestones);

  // Layout — all in inches, all native pptx shapes (no rasterised image).
  const CHART_X = 1.6;       // left edge after lane labels
  const CHART_Y = 2.0;       // top of week-header line
  const CHART_W = 11.4;      // width of chart area
  const CHART_H = 4.6;       // height of chart area (incl. lanes)
  const HEADER_H = 0.35;     // KW labels strip
  const LANE_H = (CHART_H - HEADER_H) / PHASE_KEYS.length;
  const cellW = CHART_W / Math.max(1, rangeWeeks);

  const xOfWeek = (mondayStr: string) =>
    CHART_X + weekDiff(rangeStart, mondayStr) * cellW;
  const laneTop = (i: number) => CHART_Y + HEADER_H + i * LANE_H;

  // Background tint for lane rows (subtle banding)
  for (let i = 0; i < PHASE_KEYS.length; i++) {
    if (i % 2 === 0) {
      s.addShape("rect", {
        x: CHART_X, y: laneTop(i), w: CHART_W, h: LANE_H,
        fill: { color: "F8FAFC" }, line: { color: "F8FAFC" },
      });
    }
  }

  // Week-header gridlines + KW labels
  for (let i = 0; i <= rangeWeeks; i++) {
    const x = CHART_X + i * cellW;
    s.addShape("line", {
      x, y: CHART_Y, w: 0, h: CHART_H,
      line: { color: "E5E7EB", width: 0.5 },
    });
    if (i < rangeWeeks) {
      s.addText(`KW ${isoWeek(addWeeks(rangeStart, i))}`, {
        x: x, y: CHART_Y, w: cellW, h: HEADER_H,
        fontFace: FONT_FAMILY, fontSize: 9, color: "6B7280",
        align: "center", valign: "middle",
      });
    }
  }

  // Lane labels (left of chart)
  PHASE_KEYS.forEach((k, i) => {
    s.addText(PHASE_LABELS[k], {
      x: 0.4, y: laneTop(i), w: CHART_X - 0.5, h: LANE_H,
      fontFace: FONT_FAMILY, fontSize: 11, bold: true, color: TEXT_DARK,
      align: "right", valign: "middle",
    });
    // Bottom border of each lane
    s.addShape("line", {
      x: CHART_X, y: laneTop(i) + LANE_H, w: CHART_W, h: 0,
      line: { color: "F3F4F6", width: 0.5 },
    });
  });

  // Phase bars
  for (const ph of input.phases) {
    const lane = PHASE_KEYS.indexOf(ph.phase_key);
    if (lane < 0) continue;
    const x = xOfWeek(ph.start_week);
    const w = (weekDiff(ph.start_week, ph.end_week) + 1) * cellW;
    const yTop = laneTop(lane) + LANE_H * 0.18;
    const h = LANE_H * 0.64;
    const color = (PHASE_COLORS[ph.phase_key] ?? "#3B82F6").replace("#", "");
    s.addShape("rect", {
      x, y: yTop, w, h,
      fill: { color },
      line: { color },
      rectRadius: 0.05,
    });
  }

  // Milestones — small diamonds on the week-header strip
  for (const m of input.milestones) {
    const x = xOfWeek(m.due_date) + cellW / 2 - 0.1;
    const y = CHART_Y - 0.18;
    s.addShape("diamond", {
      x, y, w: 0.2, h: 0.25,
      fill: { color: "F59E0B" }, line: { color: "F59E0B" },
    });
  }

  // Today marker — a vertical red dotted line at the current Monday
  // Position: weekDiff between rangeStart and now
  const todayMondayDelta = weekDiff(rangeStart, todayMonday());
  if (todayMondayDelta >= 0 && todayMondayDelta <= rangeWeeks) {
    const x = CHART_X + todayMondayDelta * cellW;
    s.addShape("line", {
      x, y: CHART_Y, w: 0, h: CHART_H,
      line: { color: "EF4444", width: 1.25, dashType: "dash" },
    });
  }

  // Phase legend strip below the chart
  const legendY = CHART_Y + CHART_H + 0.3;
  let legendX = CHART_X;
  for (const k of PHASE_KEYS) {
    const color = PHASE_COLORS[k].replace("#", "");
    s.addShape("rect", {
      x: legendX, y: legendY, w: 0.18, h: 0.18,
      fill: { color }, line: { color },
    });
    s.addText(PHASE_LABELS[k], {
      x: legendX + 0.22, y: legendY - 0.04, w: 1.7, h: 0.3,
      fontFace: FONT_FAMILY, fontSize: 10, color: TEXT_DARK,
      valign: "middle",
    });
    legendX += 1.95;
  }

  pageFooter(s, 2);
}

function todayMonday(): string {
  const now = new Date();
  // ISO week starts Monday
  const day = now.getUTCDay() || 7;
  if (day !== 1) now.setUTCDate(now.getUTCDate() - (day - 1));
  return now.toISOString().slice(0, 10);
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
