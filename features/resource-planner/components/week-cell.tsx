"use client";
import type { ResourceAllocation, ProjectPickerEntry } from "../types";
import { allocationColor, allocationLabel } from "../lib/colors";

interface Props {
  allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  overbooked: boolean;
  capacityHours: number;
  onClick: () => void;
}

function fmtHours(h: number): string {
  if (Number.isInteger(h)) return `${h}h`;
  return `${h.toFixed(2).replace(/\.?0+$/, "")}h`;
}

export function WeekCell({ allocations, projects, overbooked, capacityHours, onClick }: Props) {
  const total = allocations.reduce((s, a) => s + Number(a.hours), 0);
  const cap = capacityHours > 0 ? capacityHours : 40;
  const ratio = cap > 0 ? total / cap : 0;
  const fillPct = Math.min(100, ratio * 100);

  const barColor =
    ratio > 1 ? "bg-rose-500" : ratio === 1 && total > 0 ? "bg-amber-500" : "bg-emerald-500";

  const hasEntries = allocations.length > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex h-28 w-full flex-col gap-1 px-2 pb-2.5 pt-1.5 text-left transition-colors hover:bg-white/5 ${
        overbooked ? "ring-1 ring-red-500/60" : ""
      }`}
      aria-label={`Allocations — ${total.toFixed(2)} / ${cap} h`}
    >
      <div className="flex h-4 items-center justify-between text-[10px]">
        {hasEntries ? (
          <>
            <span className="tabular-nums text-slate-400">
              {fmtHours(total)} / {fmtHours(cap)}
            </span>
            {overbooked ? (
              <span className="rounded bg-red-500/20 px-1 text-[9px] font-bold text-red-300">
                Überbucht
              </span>
            ) : ratio === 1 ? (
              <span className="text-[9px] text-amber-300">voll</span>
            ) : (
              <span className="text-[9px] text-slate-500">{fmtHours(Math.max(0, cap - total))} frei</span>
            )}
          </>
        ) : (
          <span className="text-[9px] italic text-slate-600">frei</span>
        )}
      </div>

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
          const widthPct = cap > 0 ? Math.min(100, (Number(a.hours) / cap) * 100) : 0;
          return (
            <div
              key={a.id}
              className="relative flex h-5 items-center overflow-hidden rounded-sm text-[10px] font-medium"
              title={`${label} — ${fmtHours(Number(a.hours))}${a.note ? ` (${a.note})` : ""}`}
            >
              <div
                className="absolute inset-y-0 left-0 rounded-sm"
                style={{ width: `${widthPct}%`, background: `${color}44` }}
              />
              <div
                className="relative z-10 flex w-full items-center gap-1 px-1.5"
                style={{ color }}
              >
                <span className="truncate">{label}</span>
                <span className="ml-auto tabular-nums">{fmtHours(Number(a.hours))}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Soll/Ist-Balken — 3 px am unteren Cell-Rand */}
      <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-white/5">
        <div
          className={`h-full ${barColor} transition-all`}
          style={{ width: `${fillPct}%` }}
          aria-hidden
        />
      </div>
    </button>
  );
}
