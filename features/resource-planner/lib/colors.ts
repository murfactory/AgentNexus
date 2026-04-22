import type { AllocationType } from "../types";

/**
 * Deterministic color from a project name so projects stay the same hue across
 * sessions even when Projects.color is NULL.
 */
export function hashColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = ((h << 5) - h + seed.charCodeAt(i)) | 0;
  }
  const hue = Math.abs(h) % 360;
  return `hsl(${hue}, 65%, 55%)`;
}

export const ABSENCE_COLORS: Record<AllocationType, string> = {
  project: "#38bdf8",
  vacation: "#f59e0b",
  sick: "#ef4444",
  holiday: "#64748b",
  training: "#06b6d4",
  internal: "#a855f7",
};

export const ABSENCE_LABELS: Record<AllocationType, string> = {
  project: "Projekt",
  vacation: "Urlaub",
  sick: "Krank",
  holiday: "Feiertag",
  training: "Training",
  internal: "Intern",
};

export function allocationColor(
  allocationType: AllocationType,
  projectColor: string | null,
  projectName: string | null,
  projectId: string | null,
): string {
  if (allocationType === "project") {
    if (projectColor) return projectColor;
    return hashColor(projectName || projectId || "project");
  }
  return ABSENCE_COLORS[allocationType] || "#64748b";
}

export function allocationLabel(
  allocationType: AllocationType,
  projectName: string | null,
): string {
  if (allocationType === "project") return projectName ?? "Unbekanntes Projekt";
  return ABSENCE_LABELS[allocationType] ?? allocationType;
}
