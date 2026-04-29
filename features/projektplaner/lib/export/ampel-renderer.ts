import sharp from "sharp";
import type { TrafficLight } from "../../types";

const COLORS: Record<TrafficLight, string> = {
  green: "#22c55e",
  yellow: "#eab308",
  red: "#ef4444",
};

/**
 * Render a small filled circle PNG for a traffic-light status. The PNG is
 * embedded into the weekly-status PPT template via easy-template-x's image
 * placeholder mechanism: e.g. `{overallStatusDot}` in a text frame is replaced
 * by this image at the frame's anchor position.
 *
 * Default 32x32 px @ 96 DPI ≈ 0.85 cm — fits nicely in a small status-table
 * cell. Caller can request a different size if the slide layout demands it.
 */
export async function renderAmpelDot(
  status: TrafficLight,
  size = 32,
): Promise<Buffer> {
  const fill = COLORS[status] ?? "#9ca3af";
  const r = size / 2 - 1;
  const cx = size / 2;
  const cy = size / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>` +
    `</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
