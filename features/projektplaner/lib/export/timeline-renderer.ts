import sharp from "sharp";
import type { ProjectPhase, ProjectMilestone } from "../../types";
import { PHASE_COLORS, PHASE_LABELS, PHASE_KEYS } from "../../types";
import { addWeeks, weekDiff, isoWeek, currentMonday } from "../weeks";

export interface TimelineInput {
  phases: ProjectPhase[];
  milestones: ProjectMilestone[];
  rangeStart: string;       // earliest Monday to show
  rangeWeeks: number;       // how many weeks
}
export function computeRange(phases: ProjectPhase[], milestones: ProjectMilestone[]): { rangeStart: string; rangeWeeks: number } {
  const dates: string[] = [
    ...phases.flatMap(p => [p.start_week, p.end_week]),
    ...milestones.map(m => m.due_date),
    currentMonday(),
  ];
  if (!dates.length) return { rangeStart: currentMonday(), rangeWeeks: 12 };
  const min = dates.reduce((a, b) => (a < b ? a : b));
  const max = dates.reduce((a, b) => (a > b ? a : b));
  const rangeStart = addWeeks(min, -1);
  const rangeWeeks = Math.max(4, weekDiff(rangeStart, max) + 2);
  return { rangeStart, rangeWeeks };
}

export async function renderTimelinePng(input: TimelineInput): Promise<Buffer> {
  const W = 1536, H = 440; // 2x retina, resize to target later
  const MARGIN_L = 120, MARGIN_R = 20, MARGIN_T = 60, MARGIN_B = 20;
  const CHART_W = W - MARGIN_L - MARGIN_R;
  const LANE_H = (H - MARGIN_T - MARGIN_B) / 5;
  const cellW = CHART_W / input.rangeWeeks;

  const laneY = (i: number) => MARGIN_T + i * LANE_H;
  const xOfWeek = (mondayStr: string) => MARGIN_L + weekDiff(input.rangeStart, mondayStr) * cellW;

  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  // Force a sans-serif font that's reliably present in librsvg/sharp on
  // Linux containers — without this the renderer falls back to a font
  // missing Latin glyphs and renders □□□□ tofu boxes.
  parts.push(`<style>text { font-family: "DejaVu Sans", "Liberation Sans", "Arial", sans-serif; }</style>`);
  parts.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);

  // Week header
  for (let i = 0; i < input.rangeWeeks; i++) {
    const x = MARGIN_L + i * cellW;
    parts.push(`<line x1="${x}" y1="${MARGIN_T - 24}" x2="${x}" y2="${H - MARGIN_B}" stroke="#e5e7eb" stroke-width="1"/>`);
    parts.push(`<text x="${x + cellW / 2}" y="${MARGIN_T - 8}" font-size="11" fill="#6b7280" text-anchor="middle">KW ${isoWeek(addWeeks(input.rangeStart, i))}</text>`);
  }

  // Lane labels
  PHASE_KEYS.forEach((k, i) => {
    parts.push(`<text x="${MARGIN_L - 10}" y="${laneY(i) + LANE_H / 2 + 4}" font-size="12" fill="#374151" text-anchor="end" font-weight="600">${PHASE_LABELS[k]}</text>`);
    parts.push(`<line x1="${MARGIN_L}" y1="${laneY(i + 1)}" x2="${W - MARGIN_R}" y2="${laneY(i + 1)}" stroke="#f3f4f6"/>`);
  });

  // Phase bars
  for (const ph of input.phases) {
    const lane = PHASE_KEYS.indexOf(ph.phase_key);
    if (lane < 0) continue;
    const x = xOfWeek(ph.start_week);
    const w = (weekDiff(ph.start_week, ph.end_week) + 1) * cellW;
    const y = laneY(lane) + 8;
    const h = LANE_H - 16;
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" ry="6" fill="${PHASE_COLORS[ph.phase_key]}"/>`);
  }

  // Milestones as diamonds on the timeline
  for (const m of input.milestones) {
    const x = xOfWeek(m.due_date) + cellW / 2;
    const y = MARGIN_T - 36;
    parts.push(`<path d="M ${x} ${y - 8} L ${x + 8} ${y} L ${x} ${y + 8} L ${x - 8} ${y} Z" fill="#f59e0b"/>`);
    parts.push(`<text x="${x}" y="${y + 22}" font-size="10" fill="#374151" text-anchor="middle">${escapeXml(m.name)}</text>`);
  }

  // Current KW line
  const cwX = xOfWeek(currentMonday()) + cellW / 2;
  if (cwX > MARGIN_L && cwX < W - MARGIN_R) {
    parts.push(`<line x1="${cwX}" y1="${MARGIN_T - 40}" x2="${cwX}" y2="${H - MARGIN_B}" stroke="#ef4444" stroke-width="2" stroke-dasharray="4,4"/>`);
  }

  parts.push(`</svg>`);
  const svg = parts.join("");
  // resize to final 768×220 (template placeholder dimensions)
  return sharp(Buffer.from(svg)).resize(768, 220).png().toBuffer();
}
function escapeXml(s: string): string { return s.replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]!)); }
