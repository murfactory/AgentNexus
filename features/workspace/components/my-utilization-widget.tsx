"use client";
import { useEffect, useState } from "react";
import { Calendar } from "lucide-react";
import { isoWeekOf } from "@/features/resource-planner/lib/weeks";

interface BreakdownSegment {
  allocation_type: string;
  project_id: string | null;
  project_name: string | null;
  color: string | null;
  hours: number;
}

interface WeekBar {
  week_start: string;
  total_hours: number;
  breakdown: BreakdownSegment[];
}

const FULL_WEEK_HOURS = 40;

export function MyUtilizationWidget() {
  const [weeks, setWeeks] = useState<WeekBar[] | null>(null);

  useEffect(() => {
    fetch("/api/workspace/my-utilization")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setWeeks(d?.weeks ?? []))
      .catch(() => setWeeks([]));
  }, []);

  if (weeks === null) return null;
  const anyData = weeks.some((w) => w.total_hours > 0);
  if (!anyData) return null;

  return (
    <div className="premium-glass rounded-xl p-4">
      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-slate-300">
        <Calendar className="h-3 w-3" /> Meine Auslastung — nächste 4 Wochen
      </h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {weeks.map((w) => {
          const total = Number(w.total_hours);
          const overbooked = total > FULL_WEEK_HOURS;
          const iw = isoWeekOf(w.week_start);
          return (
            <div
              key={w.week_start}
              className={`rounded-lg border bg-slate-900/60 p-3 ${
                overbooked ? "border-red-500/40" : "border-white/5"
              }`}
            >
              <div className="mb-2 flex items-baseline justify-between">
                <span className="text-[10px] text-slate-500">KW {iw.week}</span>
                <span
                  className={`text-xs font-bold tabular-nums ${
                    overbooked ? "text-red-400" : total > 0 ? "text-white" : "text-slate-600"
                  }`}
                >
                  {total.toFixed(2).replace(/\.?0+$/, "")}h
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-slate-800">
                {w.breakdown.map((b, i) => (
                  <div
                    key={i}
                    title={`${b.project_name || b.allocation_type}: ${b.hours}h`}
                    style={{
                      width: `${(b.hours / FULL_WEEK_HOURS) * 100}%`,
                      background: b.color || "#64748b",
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
