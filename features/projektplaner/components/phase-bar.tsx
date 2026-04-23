import type { ProjectPhase } from "../types";
import { PHASE_COLORS, PHASE_LABELS } from "../types";

export function PhaseBar({ phase, leftPct, widthPct, compact = false }: {
  phase: ProjectPhase; leftPct: number; widthPct: number; compact?: boolean;
}) {
  return (
    <div
      className={`absolute rounded ${compact ? "h-5 text-[10px]" : "h-7 text-xs"} flex items-center px-2 text-white font-medium overflow-hidden`}
      style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: PHASE_COLORS[phase.phase_key] }}
      title={`${PHASE_LABELS[phase.phase_key]} (${phase.start_week} – ${phase.end_week})`}
    >
      {PHASE_LABELS[phase.phase_key]}
    </div>
  );
}
