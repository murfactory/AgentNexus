"use client";
import type { ResourceAllocation, ProjectPickerEntry } from "../types";
import { allocationColor, allocationLabel } from "../lib/colors";

interface Props {
  allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  overbooked: boolean;
  onClick: () => void;
}

export function WeekCell({ allocations, projects, overbooked, onClick }: Props) {
  const total = allocations.reduce((s, a) => s + Number(a.days), 0);
  const freeDays = Math.max(0, 5 - total);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex h-20 w-full flex-col gap-0.5 px-1.5 py-1.5 text-left transition-colors hover:bg-white/5 ${
        overbooked ? "ring-1 ring-red-500/50" : ""
      }`}
      aria-label={`Allocations — ${total.toFixed(1)} Tage`}
    >
      {allocations.map((a) => {
        const project = a.project_id ? projects.get(a.project_id) : null;
        const color = allocationColor(
          a.allocation_type,
          project?.color ?? null,
          project?.name ?? null,
          a.project_id,
        );
        const label = allocationLabel(a.allocation_type, project?.name ?? null);
        const heightPct = (Number(a.days) / 5) * 100;
        return (
          <div
            key={a.id}
            className="flex items-center gap-1 rounded-sm px-1 text-[10px] font-medium"
            style={{
              background: `${color}33`,
              color,
              height: `${Math.max(heightPct / 3, 16)}px`,
              lineHeight: "16px",
            }}
            title={`${label} — ${Number(a.days)}d${a.note ? ` (${a.note})` : ""}`}
          >
            <span className="truncate">{label}</span>
            <span className="ml-auto tabular-nums">{Number(a.days)}d</span>
          </div>
        );
      })}
      {allocations.length === 0 && (
        <span className="text-[9px] text-slate-600 italic">frei</span>
      )}
      {overbooked && (
        <span className="absolute right-1 top-1 rounded bg-red-500/20 px-1 text-[9px] font-bold text-red-300">
          {total.toFixed(1)}d
        </span>
      )}
      {!overbooked && total > 0 && freeDays > 0 && (
        <span className="mt-auto text-[9px] text-slate-600">{freeDays.toFixed(1)}d frei</span>
      )}
    </button>
  );
}
