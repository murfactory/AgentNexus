import path from "node:path";
import fs from "node:fs";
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
import { PHASE_KEYS } from "../../types";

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

const FONT_FAMILY = "Arial"; // RSM Ebner Stolz template uses Arial throughout

// Single source of truth for type-scale across every slide. Headers/titles
// override colour and weight (see strapline / pageTitle), but everyone
// pulls their pt-size from these constants so the deck stays uniform.
const FS_STRAPLINE     = 10;  // top-of-page customer strapline
const FS_PAGE_TITLE    = 30;  // brand-blue page title (regular weight)
const FS_PAGE_FOOTER   = 9;   // bottom-right "RSM Ebner Stolz | n"
const FS_TABLE_HEADER  = 12;  // white-on-blue header bars in tables
const FS_TABLE_BODY    = 11;  // standard table body cells
const FS_TABLE_BODY_SM = 10;  // dense tables (decisions/risks: many cols)
const FS_KPI           = 18;  // big budget numbers
const FS_DISCLAIMER    = 7;   // last-slide legal copy

// PPT-specific German labels for the phase rows on the timeline slide.
// We keep PHASE_LABELS in types/ for the UI; the printable status report
// uses the wording the original RSM Ebner Stolz template ships with.
const PPT_PHASE_LABELS_DE: Record<typeof PHASE_KEYS[number], string> = {
  "mobilization": "Mobilisierung",
  "design": "Design",
  "implementation": "Implementierung",
  "deployment": "Vorbereitung",
  "go-live": "Betrieb",
};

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
    x: 0.4, y: 0.3, w: 12.5, h: 0.3,
    fontFace: FONT_FAMILY, fontSize: FS_STRAPLINE, color: TEXT_DARK,
  });
}

function pageTitle(slide: PptxGenJS.Slide, title: string): void {
  // Slim, elegant brand-blue title — Arial Regular at 30pt to match the
  // RSM Ebner Stolz template proportions (no bold; the original uses a
  // light weight which renders as thin strokes, not a chunky block).
  slide.addText(title, {
    x: 0.4, y: 0.6, w: 12.5, h: 0.7,
    fontFace: FONT_FAMILY, fontSize: FS_PAGE_TITLE, bold: false, color: BRAND_BLUE,
  });
}

function pageFooter(slide: PptxGenJS.Slide, slideNo: number): void {
  slide.addText(`RSM Ebner Stolz | ${slideNo}`, {
    x: 10.5, y: 7.1, w: 2.5, h: 0.3,
    fontFace: FONT_FAMILY, fontSize: FS_PAGE_FOOTER, color: FOOTER_GREY, align: "right",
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
const RSM_GREEN = "8DC73F";       // RSM brand green (Zeitplan section bar)

// Logo no-fly zone — top-right rectangle reserved for the RSM Ebner Stolz
// wordmark. The mosaic must not paint into this area, otherwise blue tiles
// bleed into the logo and ruin readability.
const LOGO_ZONE = { x: 10.9, y: 0.0, w: SLIDE_W - 10.9, h: 1.4 };

function buildCoverMosaic(s: PptxGenJS.Slide): void {
  // Fill entire slide with navy background
  s.addShape("rect", {
    x: 0, y: 0, w: SLIDE_W, h: SLIDE_H,
    fill: { color: NAVY_BG }, line: { color: NAVY_BG },
  });

  // Diagonal mosaic wedge in the lower-right — solid in the corner,
  // fades along a diagonal towards the upper-left. Deterministic seed
  // so the cover is stable across renders.
  const tile = 0.26; // inches per tile (slightly smaller for finer pattern)
  const cols = Math.ceil(SLIDE_W / tile);
  const rows = Math.ceil(SLIDE_H / tile);

  let seed = 42;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tileX = c * tile;
      const tileY = r * tile;
      // Skip the logo no-fly zone in the top-right corner
      if (
        tileX + tile > LOGO_ZONE.x &&
        tileY < LOGO_ZONE.y + LOGO_ZONE.h
      ) continue;

      const colNorm = c / cols; // 0 left -> 1 right
      const rowNorm = r / rows; // 0 top -> 1 bottom
      // Diagonal sum: 0 top-left .. 2 bottom-right.
      // Cells with sum below threshold stay navy; above threshold get a tile.
      const diag = colNorm + rowNorm;
      const edge = diag - 0.95; // start of the wedge
      if (edge < 0) continue;
      // Fade band: probability ramps from 0 → 1 over a 0.35 wide slice.
      const prob = Math.min(1, edge / 0.35);
      if (rand() > prob) continue;

      const variant = rand();
      const color =
        variant < 0.72 ? NAVY_BLOCK :
        variant < 0.92 ? NAVY_BLOCK_DIM :
        "00B5E2"; // brighter cyan accent
      s.addShape("rect", {
        x: tileX,
        y: tileY,
        w: tile - 0.02,
        h: tile - 0.02,
        fill: { color },
        line: { color },
      });
    }
  }
}

// Lazy-loaded base64 cache for the official RSM Ebner Stolz wordmark PNG.
// Asset lives at features/projektplaner/lib/export/assets/, bundled into
// the standalone build via outputFileTracingIncludes in next.config.ts.
let _logoBase64Cache: string | null = null;
function getLogoBase64(): string {
  if (_logoBase64Cache) return _logoBase64Cache;
  const p = path.join(
    process.cwd(),
    "features/projektplaner/lib/export/assets/rsm-es-logo-standard-white.png",
  );
  _logoBase64Cache = fs.readFileSync(p).toString("base64");
  return _logoBase64Cache;
}

function buildCoverLogo(s: PptxGenJS.Slide): void {
  // Embed the official RSM Ebner Stolz logo (white-on-transparent PNG)
  // in the top-right corner. The PNG sits crisply on the navy cover and
  // replaces the previous algorithmic recreation (color tabs + RSM
  // textbox + EBNER/STOLZ stack), which always rendered at the wrong
  // proportions and occasionally wrapped in PowerPoint.
  s.addImage({
    data: `data:image/png;base64,${getLogoBase64()}`,
    x: 10.85, y: 0.4, w: 2.4, h: 0.92,
  });
}

async function buildSlide1Cover(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  buildCoverMosaic(s);
  buildCoverLogo(s);

  // Headline (regular weight, large) — sits in the upper-left third
  s.addText("Weekly Status Report", {
    x: 0.7, y: 3.4, w: 8.5, h: 0.7,
    fontFace: FONT_FAMILY, fontSize: 36, color: "FFFFFF",
  });

  // Project name (medium)
  s.addText(input.project.name, {
    x: 0.7, y: 4.15, w: 8.5, h: 0.5,
    fontFace: FONT_FAMILY, fontSize: 22, color: "FFFFFF",
  });

  // Spacer + meta block (date + KW), both smaller
  s.addText(input.status.report_date, {
    x: 0.7, y: 4.95, w: 8.5, h: 0.3,
    fontFace: FONT_FAMILY, fontSize: 13, color: "FFFFFF",
  });
  s.addText(`KW ${isoWeek(input.status.report_date)}`, {
    x: 0.7, y: 5.25, w: 8.5, h: 0.3,
    fontFace: FONT_FAMILY, fontSize: 13, color: "FFFFFF",
  });
}

async function buildSlide2Timeline(pres: PptxGenJS, input: BuilderInput): Promise<void> {
  const s = pres.addSlide();
  strapline(s, input.customer_name);
  pageTitle(s, "Projektstatus – Zeitplan");

  const { rangeStart, rangeWeeks } = computeRange(input.phases, input.milestones);

  // ── Chart geometry (inches) ──────────────────────────────────
  const CHART_X = 0.6;
  const CHART_Y = 2.2;
  const CHART_W = 12.1;
  const LABEL_COL_W = 2.0;     // "Arbeitssegmente" left column
  const GRID_X = CHART_X + LABEL_COL_W;
  const GRID_W = CHART_W - LABEL_COL_W;

  const TOP_BAR_H = 0.35;      // cyan strip
  const SECTION_BAR_H = 0.4;   // green "Zeitplan" header
  const MONTH_BAR_H = 0.4;     // grey month-label row
  const LANE_H = 0.45;
  const N_LANES = PHASE_KEYS.length;

  // ── Group weeks into months for the header strip ─────────────
  type MonthSeg = { label: string; startCol: number; endCol: number };
  const months: MonthSeg[] = [];
  for (let i = 0; i < rangeWeeks; i++) {
    const d = new Date(addWeeks(rangeStart, i) + "T00:00:00Z");
    const label = d.toLocaleString("de-DE", { month: "long", timeZone: "UTC" });
    const last = months[months.length - 1];
    if (last && last.label === label) last.endCol = i;
    else months.push({ label, startCol: i, endCol: i });
  }
  const cellW = GRID_W / Math.max(1, rangeWeeks);
  const xOfWeek = (mondayStr: string) =>
    GRID_X + weekDiff(rangeStart, mondayStr) * cellW;

  // ── Cyan top strip ───────────────────────────────────────────
  s.addShape("rect", {
    x: CHART_X, y: CHART_Y, w: CHART_W, h: TOP_BAR_H,
    fill: { color: BRAND_BLUE }, line: { color: BRAND_BLUE },
  });

  // ── Green "Zeitplan" section bar ─────────────────────────────
  const sectionY = CHART_Y + TOP_BAR_H;
  s.addShape("rect", {
    x: CHART_X, y: sectionY, w: CHART_W, h: SECTION_BAR_H,
    fill: { color: RSM_GREEN }, line: { color: RSM_GREEN },
  });
  s.addText("Zeitplan", {
    x: CHART_X + 0.15, y: sectionY, w: 4, h: SECTION_BAR_H,
    fontFace: FONT_FAMILY, fontSize: 16, bold: true, color: "FFFFFF",
    valign: "middle",
  });

  // ── Grey month-header row ────────────────────────────────────
  const monthY = sectionY + SECTION_BAR_H;
  s.addShape("rect", {
    x: CHART_X, y: monthY, w: CHART_W, h: MONTH_BAR_H,
    fill: { color: "BFBFBF" }, line: { color: "BFBFBF" },
  });
  s.addText("Arbeitssegmente", {
    x: CHART_X + 0.1, y: monthY, w: LABEL_COL_W - 0.1, h: MONTH_BAR_H,
    fontFace: FONT_FAMILY, fontSize: 12, bold: true, color: "FFFFFF",
    valign: "middle",
  });
  for (const m of months) {
    const x = GRID_X + m.startCol * cellW;
    const w = (m.endCol - m.startCol + 1) * cellW;
    s.addText(m.label, {
      x, y: monthY, w, h: MONTH_BAR_H,
      fontFace: FONT_FAMILY, fontSize: 11, bold: true, color: "FFFFFF",
      align: "center", valign: "middle",
    });
  }

  // ── Lane labels + grid ───────────────────────────────────────
  const laneTop = (i: number) => monthY + MONTH_BAR_H + i * LANE_H;

  for (let i = 0; i < N_LANES; i++) {
    // Bottom border per lane
    s.addShape("line", {
      x: CHART_X, y: laneTop(i) + LANE_H, w: CHART_W, h: 0,
      line: { color: "BFBFBF", width: 0.5 },
    });
    // Label
    const k = PHASE_KEYS[i];
    s.addText(PPT_PHASE_LABELS_DE[k], {
      x: CHART_X + 0.2, y: laneTop(i), w: LABEL_COL_W - 0.2, h: LANE_H,
      fontFace: FONT_FAMILY, fontSize: 12, bold: true, color: TEXT_DARK,
      align: "left", valign: "middle",
    });
  }

  // Vertical separator between label column and grid
  s.addShape("line", {
    x: GRID_X, y: monthY, w: 0, h: MONTH_BAR_H + N_LANES * LANE_H,
    line: { color: "BFBFBF", width: 0.5 },
  });

  // Vertical month-divider lines
  for (const m of months) {
    if (m.startCol === 0) continue;
    const x = GRID_X + m.startCol * cellW;
    s.addShape("line", {
      x, y: monthY, w: 0, h: MONTH_BAR_H + N_LANES * LANE_H,
      line: { color: "BFBFBF", width: 0.5 },
    });
  }

  // ── Phase bars (single brand-blue, like the original) ────────
  for (const ph of input.phases) {
    const lane = PHASE_KEYS.indexOf(ph.phase_key);
    if (lane < 0) continue;
    const x = xOfWeek(ph.start_week);
    const w = (weekDiff(ph.start_week, ph.end_week) + 1) * cellW;
    const yTop = laneTop(lane) + LANE_H * 0.22;
    const h = LANE_H * 0.56;
    s.addShape("rect", {
      x, y: yTop, w, h,
      fill: { color: BRAND_BLUE }, line: { color: BRAND_BLUE },
    });
  }

  // ── Milestones ───────────────────────────────────────────────
  // Go-Live = yellow 5-point star, others = orange diamond.
  // Each milestone gets its name as a label above the marker.
  const markerY = monthY - 0.05; // sits on top of the month row
  for (const m of input.milestones) {
    const cx = xOfWeek(m.due_date) + cellW / 2;
    const isGoLive = m.type === "go-live";
    const markerW = 0.32;
    const markerH = 0.32;

    if (isGoLive) {
      s.addShape("star5", {
        x: cx - markerW / 2, y: markerY, w: markerW, h: markerH,
        fill: { color: "FFD600" }, line: { color: "C09700", width: 0.75 },
      });
    } else {
      s.addShape("diamond", {
        x: cx - markerW / 2, y: markerY + 0.03, w: markerW, h: markerH - 0.06,
        fill: { color: "F59E0B" }, line: { color: "F59E0B" },
      });
    }

    // Event name above the marker (rotated stays horizontal but small)
    s.addText(m.name, {
      x: cx - 1.2, y: markerY - 0.5, w: 2.4, h: 0.4,
      fontFace: FONT_FAMILY, fontSize: 9, color: TEXT_DARK,
      align: "center", valign: "bottom",
    });
  }

  // ── Today marker — big red up-arrow under the chart ──────────
  const todayDelta = weekDiff(rangeStart, todayMonday());
  if (todayDelta >= 0 && todayDelta <= rangeWeeks) {
    const cx = GRID_X + (todayDelta + 0.5) * cellW;
    const arrowW = 0.45;
    const arrowH = 0.95;
    const arrowY = monthY + MONTH_BAR_H + N_LANES * LANE_H + 0.2;
    s.addShape("upArrow", {
      x: cx - arrowW / 2, y: arrowY, w: arrowW, h: arrowH,
      fill: { color: "EF4444" }, line: { color: "EF4444" },
    });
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
      { text: "Area", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Notes", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Status", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER, align: "center" } },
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
      { text: labels[i], options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK, valign: "middle", bold: true } },
      { text: notes[i], options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK, valign: "middle" } },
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
      { text: "Week", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Activities", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
    ],
    [
      { text: "Weekly activities", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK, valign: "middle", bold: true } },
      { text: completedItems, options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK, valign: "top" } },
    ],
    [
      { text: "Upcoming activities", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK, valign: "middle", bold: true } },
      { text: upcomingItems, options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK, valign: "top" } },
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
      { text: "Area", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Title", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "State", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Assignee", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
    ],
  ];
  if (input.activities.length === 0) {
    rows.push([
      { text: "Keine offenen Tasks/Bugs/Stories im verknüpften DevOps-Bereich.", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: "9CA3AF", italic: true, colspan: 4 } },
    ]);
  } else {
    for (const a of input.activities) {
      rows.push([
        { text: a.area, options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK } },
        { text: a.title, options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK } },
        { text: a.state, options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK } },
        { text: a.assignee, options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY, color: TEXT_DARK } },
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
    headers.map((h) => ({ text: h, options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } })),
  ];
  if (items.length === 0) {
    rows.push([
      { text: "Keine Einträge.", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: "9CA3AF", italic: true, colspan: 5 } },
    ]);
  } else {
    for (const d of items) {
      const lastCell = showClosedAt ? (d.closed_at ?? "—") : (d.due_date ?? "—");
      rows.push([
        { text: String(d.ado_id ?? d.id), options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        { text: d.decision_text ?? "", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        { text: d.details ?? "", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        showClosedAt
          ? { text: d.due_date ?? "—", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } }
          : { text: d.assignee_name ?? "—", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        { text: lastCell, options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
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
      { text: "ADO ID", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Risk", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Details", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Owner", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER } },
      { text: "Impact", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER, align: "center" } },
    ],
  ];
  if (input.risksOpen.length === 0) {
    rows.push([
      { text: "Keine offenen Risks.", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: "9CA3AF", italic: true, colspan: 5 } },
    ]);
  } else {
    for (const r of input.risksOpen) {
      const impactColor = r.impact === "high" ? "EF4444" : r.impact === "medium" ? "EAB308" : "22C55E";
      rows.push([
        { text: String(r.ado_id ?? r.id), options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        { text: r.risk_text ?? "", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        { text: r.details ?? "", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        { text: r.assignee_name ?? "—", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, color: TEXT_DARK } },
        { text: r.impact ?? "—", options: { fontFace: FONT_FAMILY, fontSize: FS_TABLE_BODY_SM, bold: true, color: impactColor, align: "center" } },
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
      { text: "Total budget", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER, align: "center" } },
      { text: "Used to date", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER, align: "center" } },
      { text: "Remaining", options: { bold: true, color: "FFFFFF", fill: { color: BRAND_BLUE }, fontFace: FONT_FAMILY, fontSize: FS_TABLE_HEADER, align: "center" } },
    ],
    [
      { text: fmtHours(input.budgetHoursTotal), options: { fontFace: FONT_FAMILY, fontSize: FS_KPI, color: TEXT_DARK, align: "center", valign: "middle" } },
      { text: fmtHours(input.budgetHoursUsed), options: { fontFace: FONT_FAMILY, fontSize: FS_KPI, color: TEXT_DARK, align: "center", valign: "middle" } },
      { text: fmtHours(input.budgetHoursRemaining), options: { fontFace: FONT_FAMILY, fontSize: FS_KPI, color: TEXT_DARK, align: "center", valign: "middle" } },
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
// Disclaimer (Slide 10) — navy background, white legal copy block
// at the bottom, identical wording to the original RSM template.
// ──────────────────────────────────────────────────────────────

const DISCLAIMER_TEXT =
  "The RSM Ebner Stolz group companies are members of RSM network and trade as RSM. " +
  "RSM is the trading name used by the members of the RSM network. " +
  "Each member of the RSM network is an independent accounting and consulting firm " +
  "each of which practices in its own right. The RSM network is not itself a separate " +
  "legal entity of any description in any jurisdiction. The RSM network is administered " +
  "by RSM International Limited, a company registered in England and Wales (company " +
  "number 4040598) whose registered office is at 11 Old Jewry, London EC2R 8DU. The " +
  "brand and trademark RSM and other intellectual property rights used by members of " +
  "the network are owned by RSM International Association, an association governed by " +
  "article 60 et seqq of the Civil Code of Switzerland whose seat is in Zug. This email " +
  "is only intended for the person(s) to whom it is addressed and may contain " +
  "confidential information. Unless stated to the contrary, any opinions or comments " +
  "are personal to the writer and do not represent the official view of the company. " +
  "If you have received this email in error, please notify the company immediately by " +
  "reply email and then delete this message irretrievably from your system. Please do " +
  "not copy this email or use it for any purposes or disclose its contents to any other " +
  "person. Any person communicating with the company by email will be deemed to have " +
  "accepted the risks associated with sending information by email being interception, " +
  "amendment and loss as well as the consequences of incomplete or late delivery.";

async function buildSlide10Disclaimer(pres: PptxGenJS): Promise<void> {
  const s = pres.addSlide();
  // Full-bleed navy background
  s.addShape("rect", {
    x: 0, y: 0, w: SLIDE_W, h: SLIDE_H,
    fill: { color: NAVY_BG }, line: { color: NAVY_BG },
  });

  const year = new Date().getFullYear();

  s.addText(
    [
      { text: DISCLAIMER_TEXT, options: { breakLine: true } },
      { text: `© RSM International Association, ${year}`, options: {} },
    ],
    {
      x: 0.4, y: 5.6, w: SLIDE_W - 0.8, h: 1.7,
      fontFace: FONT_FAMILY, fontSize: FS_DISCLAIMER, color: "FFFFFF",
      valign: "top", paraSpaceAfter: 2,
    }
  );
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
  await buildSlide10Disclaimer(pres);

  // pptxgenjs returns the bytes via its `write` API.
  const arr = (await pres.write({ outputType: "nodebuffer" })) as Buffer;
  return arr;
}
