"use client";
import type { ResourceAllocation, ProjectPickerEntry } from "../types";
import { allocationColor, allocationLabel } from "../lib/colors";

interface Props {
  // Alle Allocations für diesen User in der einen Woche.
  allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  // Index 1=Mo .. 5=Fr.
  dayIndex: number;
  // Wochen-Soll (Capacity); per Day = capacity / 5.
  capacityHours: number;
  onClick: () => void;
}

function fmtHours(h: number): string {
  if (Number.isInteger(h)) return `${h}h`;
  return `${h.toFixed(2).replace(/\.?0+$/, "")}h`;
}

export function DayCell({ allocations, projects, dayIndex, capacityHours, onClick }: Props) {
  // Filter: nur Allocations, deren Werktag-Range den dayIndex enthält.
  const relevant = allocations.filter(
    (a) => Number(a.workday_start) <= dayIndex && Number(a.workday_end) >= dayIndex,
  );
  // Pro Allocation: hours / (workday_end - workday_start + 1) — uniform-spread über die Werktage der Allocation.
  const dayChips = relevant.map((a) => {
    const span = Math.max(1, Number(a.workday_end) - Number(a.workday_start) + 1);
    const perDay = Number(a.hours) / span;
    return { a, perDay };
  });

  const total = dayChips.reduce((s, c) => s + c.perDay, 0);
  const dayCap = capacityHours > 0 ? capacityHours / 5 : 8;
  const ratio = dayCap > 0 ? total / dayCap : 0;
  const fillPct = Math.min(100, ratio * 100);
  const barColor =
    ratio > 1 ? "bg-rose-500" : ratio === 1 && total > 0 ? "bg-amber-500" : "bg-emerald-500";

  const hasEntries = dayChips.length > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex h-28 w-full flex-col gap-1 px-2 pb-2.5 pt-1.5 text-left transition-colors hover:bg-white/5"
      aria-label={`Tag ${dayIndex} — ${total.toFixed(2)} / ${dayCap} h`}
    >
      <div className="flex h-4 items-center justify-between text-[10px]">
        {hasEntries ? (
          <>
            <span className="tabular-nums text-slate-400">
              {fmtHours(total)} / {fmtHours(dayCap)}
            </span>
            {ratio === 1 ? (
              <span className="text-[9px] text-amber-300">voll</span>
            ) : ratio > 1 ? (
              <span className="rounded bg-red-500/20 px-1 text-[9px] font-bold text-red-300">+</span>
            ) : null}
          </>
        ) : (
          <span className="text-[9px] italic text-slate-600">frei</span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 overflow-hidden">
        {dayChips.map(({ a, perDay }) => {
          const project = a.project_id ? projects.get(a.project_id) : null;
          const color = allocationColor(
            a.allocation_type,
            project?.color ?? null,
            project?.name ?? null,
            a.project_id,
          );
          const label = allocationLabel(a.allocation_type, project?.name ?? null);
          const widthPct = dayCap > 0 ? Math.min(100, (perDay / dayCap) * 100) : 0;
          return (
            <div
              key={a.id}
              className="relative flex h-5 items-center overflow-hidden rounded-sm text-[10px] font-medium"
              title={`${label} — ${fmtHours(perDay)} (Wochen-Total ${fmtHours(Number(a.hours))})`}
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
                <span className="ml-auto tabular-nums">{fmtHours(perDay)}</span>
              </div>
            </div>
          );
        })}
      </div>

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
