"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Project, ProjectPhase, ProjectMilestone } from "../types";
import { currentMonday, addWeeks, weekDiff, isoWeek } from "../lib/weeks";
import { PhaseBar } from "./phase-bar";

interface Extra { phases: ProjectPhase[]; milestones: ProjectMilestone[]; overall: string | null; }

export function MultiProjektGantt({ projects, zoomWeeks, loading }: { projects: Project[]; zoomWeeks: number; loading: boolean }) {
  const [extras, setExtras] = useState<Record<string, Extra>>({});
  useEffect(() => {
    projects.forEach(async (p) => {
      const res = await fetch(`/api/projektplaner/projekte/${p.id}`);
      const j = await res.json();
      setExtras(prev => ({ ...prev, [p.id]: { phases: j.phases ?? [], milestones: j.milestones ?? [], overall: j.latestStatus?.overall_status ?? null } }));
    });
  }, [projects.map(p => p.id).join(",")]);

  const rangeStart = addWeeks(currentMonday(), -Math.floor(zoomWeeks / 2));
  const weekStarts: string[] = [];
  for (let i = 0; i < zoomWeeks; i++) weekStarts.push(addWeeks(rangeStart, i));
  const currentIdx = weekDiff(rangeStart, currentMonday());

  if (loading) return <div className="p-6 text-white/60">Lade Projekte…</div>;
  if (!projects.length) return <div className="p-6 text-white/60">Keine Projekte</div>;

  return (
    <div className="relative">
      <div className="flex">
        <div className="w-80 shrink-0 sticky left-0 bg-[#0B1120] border-r border-[#2d3136] z-10">
          <div className="h-10 border-b border-[#2d3136] flex items-center px-3 text-xs uppercase tracking-wide text-white/50">Projekt</div>
          {projects.map(p => (
            <Link key={p.id} href={`/projektplaner/projekte/${p.id}`} className="h-14 flex items-center px-3 border-b border-[#2d3136] hover:bg-[#1a1d21]">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-base truncate">{p.name}</div>
                <div className="text-sm text-white/50 truncate">{p.customer_name ?? "—"}{p.manager_name ? ` · ${p.manager_name}` : ""}</div>
              </div>
              {extras[p.id]?.overall && <StatusDot status={extras[p.id]!.overall!} />}
            </Link>
          ))}
        </div>
        <div className="flex-1 relative min-w-0">
          {/* Week header */}
          <div className="h-10 border-b border-[#2d3136] flex">
            {weekStarts.map(w => {
              const label = zoomWeeks >= 52 ? `${isoWeek(w)}` : `KW ${isoWeek(w)}`;
              const size = zoomWeeks >= 52 ? "text-[10px]" : "text-xs";
              return (
                <div
                  key={w}
                  className={`flex-1 min-w-0 text-center ${size} text-white/50 border-r border-[#2d3136] flex items-center justify-center whitespace-nowrap overflow-hidden`}
                  title={`KW ${isoWeek(w)}`}
                >
                  {label}
                </div>
              );
            })}
          </div>
          {/* Rows */}
          {projects.map(p => (
            <div key={p.id} className="h-14 relative border-b border-[#2d3136]">
              {extras[p.id]?.phases.map(ph => {
                const s = weekDiff(rangeStart, ph.start_week);
                const e = weekDiff(rangeStart, ph.end_week);
                if (e < 0 || s >= zoomWeeks) return null;
                const clipS = Math.max(0, s);
                const clipE = Math.min(zoomWeeks - 1, e);
                const leftPct = (clipS / zoomWeeks) * 100;
                const widthPct = ((clipE - clipS + 1) / zoomWeeks) * 100;
                return <div key={ph.id} className="absolute top-[18px] left-0 right-0"><PhaseBar phase={ph} leftPct={leftPct} widthPct={widthPct} compact /></div>;
              })}
              {extras[p.id]?.milestones.map(m => {
                const s = weekDiff(rangeStart, m.due_date);
                if (s < 0 || s >= zoomWeeks) return null;
                const leftPct = ((s + 0.5) / zoomWeeks) * 100;
                return <div key={m.id} className="absolute top-1 -translate-x-1/2" style={{ left: `${leftPct}%` }} title={`${m.name} (${m.due_date})`}>
                  <div className="w-2 h-2 rotate-45 bg-yellow-400" />
                </div>;
              })}
            </div>
          ))}
          {/* Current-week indicator */}
          {currentIdx >= 0 && currentIdx < zoomWeeks && (
            <div className="absolute top-0 bottom-0 w-px bg-red-500/70 pointer-events-none" style={{ left: `${((currentIdx + 0.5) / zoomWeeks) * 100}%` }} />
          )}
        </div>
      </div>
    </div>
  );
}
function StatusDot({ status }: { status: string }) {
  const c = status === "green" ? "bg-emerald-500" : status === "yellow" ? "bg-yellow-500" : "bg-red-500";
  return <span className={`w-2.5 h-2.5 rounded-full ${c}`} />;
}
