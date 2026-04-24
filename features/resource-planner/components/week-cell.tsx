"use client";
import type { ResourceAllocation, ProjectPickerEntry } from "../types";
import { allocationColor, allocationLabel } from "../lib/colors";

interface Props {
  allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  overbooked: boolean;
  onClick: () => void;
}

/**
 * Single cell = one Mitarbeiter × one Kalenderwoche.
 * Layout: reserved header row (total days + overbooking badge) + stacked bars below.
 * This keeps totals out of the way of the per-allocation labels so nothing overlaps.
 */
export function WeekCell({ allocations, projects, overbooked, onClick }: Props) {
  const total = allocations.reduce((s, a) => s + Number(a.days), 0);
  const freeDays = Math.max(0, 5 - total);
  const hasEntries = allocations.length > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-28 w-full flex-col gap-1 px-2 py-1.5 text-left transition-colors hover:bg-white/5 ${
        overbooked ? "ring-1 ring-red-500/60" : ""
      }`}
      aria-label={`Allocations — ${total.toFixed(1)} Tage`}
    >
      {/* Header row — reserved for total + overbook indicator, never overlaps bars */}
      <div className="flex h-4 items-center justify-between text-[10px]">
        {hasEntries ? (
          <>
            <span className="tabular-nums text-slate-400">{total.toFixed(1)} / 5d</span>
            {overbooked ? (
              <span className="rounded bg-red-500/20 px-1 text-[9px] font-bold text-red-300">
                Überbucht
              </span>
            ) : freeDays > 0 ? (
              <span className="text-[9px] text-slate-500">{freeDays.toFixed(1)}d frei</span>
            ) : (
              <span className="text-[9px] text-emerald-400">voll</span>
            )}
          </>
        ) : (
          <span className="text-[9px] italic text-slate-600">frei</span>
        )}
      </div>

      {/* Bars — equal-height rows, proportional widths via inner fill */}
      <div className="flex flex-1 flex-col gap-1 overflow-hidden">
        {allocations.map((a) => {
          const project = a.project_id ? projects.get(a.project_id) : null;
          const color = allocationColor(
            a.allocation_type,
            project?.color ?? null,
            project?.name ?? null,
            a.project_id,
          );
          const label = allocationLabel(a.allocation_type, project?.name ?? null);
          const widthPct = Math.min(100, (Number(a.days) / 5) * 100);
          return (
            <div
              key={a.id}
              className="relative flex h-5 items-center overflow-hidden rounded-sm text-[10px] font-medium"
              title={`${label} — ${Number(a.days)}d${a.note ? ` (${a.note})` : ""}`}
            >
              {/* Colored fill proportional to days */}
              <div
                className="absolute inset-y-0 left-0 rounded-sm"
                style={{ width: `${widthPct}%`, background: `${color}44` }}
              />
              {/* Label + days on top, full-width so labels don't get clipped on short bars */}
              <div
                className="relative z-10 flex w-full items-center gap-1 px-1.5"
                style={{ color }}
              >
                <span className="truncate">{label}</span>
                <span className="ml-auto tabular-nums">{Number(a.days)}d</span>
              </div>
            </div>
          );
        })}
      </div>
    </button>
  );
}
