"use client";
import { useEffect, useState, useCallback } from "react";
import { Calendar, Plus, Trash2, Loader2 } from "lucide-react";
import { AssignmentDialog } from "@/features/resource-planner/components/assignment-dialog";
import { allocationColor, allocationLabel } from "@/features/resource-planner/lib/colors";
import { isoWeekOf, weekRangeIso, addWeeksIso } from "@/features/resource-planner/lib/weeks";
import type {
  ResourceAllocation,
  ProjectMilestone,
  ProjectPickerEntry,
} from "@/features/resource-planner/types";

interface MyWeekResponse {
  from: string;
  to: string;
  weeks: number;
  allocations: ResourceAllocation[];
  milestones: ProjectMilestone[];
}

export function MyWeekPanel() {
  const [weeks, setWeeks] = useState<4 | 12>(4);
  const [data, setData] = useState<MyWeekResponse | null>(null);
  const [projects, setProjects] = useState<ProjectPickerEntry[]>([]);
  const [selfId, setSelfId] = useState<number | null>(null);
  const [selfName, setSelfName] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [dlg, setDlg] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [myWeekRes, projectsRes, selfRes] = await Promise.all([
        fetch(`/api/workspace/my-week?weeks=${weeks}`),
        fetch("/api/resource-planner/projects-picker"),
        fetch("/api/workspace/me"),
      ]);
      if (myWeekRes.ok) setData(await myWeekRes.json());
      if (projectsRes.ok) setProjects((await projectsRes.json()).projects || []);
      if (selfRes.ok) {
        const me = await selfRes.json();
        if (me?.id) setSelfId(Number(me.id));
        if (me?.display_name) setSelfName(me.display_name);
      }
    } finally {
      setLoading(false);
    }
  }, [weeks]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (loading && !data) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Lade Meine Woche…
      </div>
    );
  }
  if (!data) return null;

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const weekList = weekRangeIso(data.from, addWeeksIso(data.from, weeks - 1));

  const del = async (id: string) => {
    const res = await fetch(`/api/resource-planner/allocations/${id}`, { method: "DELETE" });
    if (res.ok) reload();
  };

  return (
    <div className="animate-fade-in-up space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex overflow-hidden rounded-lg border border-white/10">
          <button
            onClick={() => setWeeks(4)}
            className={`px-3 py-1.5 text-xs ${
              weeks === 4 ? "bg-amber-500/20 text-amber-300" : "text-slate-400"
            }`}
          >
            4W
          </button>
          <button
            onClick={() => setWeeks(12)}
            className={`px-3 py-1.5 text-xs ${
              weeks === 12 ? "bg-amber-500/20 text-amber-300" : "text-slate-400"
            }`}
          >
            12W
          </button>
        </div>
        <div className="flex-1" />
        <button
          onClick={() => setDlg(true)}
          disabled={!selfId}
          className="flex items-center gap-1.5 rounded bg-amber-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" /> Abwesenheit eintragen
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_280px]">
        <div className="premium-glass overflow-hidden rounded-xl">
          <div
            className="grid"
            style={{ gridTemplateColumns: `repeat(${weekList.length}, minmax(0, 1fr))` }}
          >
            {weekList.map((w) => {
              const iw = isoWeekOf(w);
              const rows = data.allocations.filter((a) => a.week_start === w);
              const total = rows.reduce((s, r) => s + Number(r.hours), 0);
              return (
                <div key={w} className="min-h-[160px] border-l border-white/5 p-3 first:border-l-0">
                  <div className="mb-2 flex items-baseline justify-between">
                    <span className="text-[10px] font-bold text-slate-500">KW {iw.week}</span>
                    <span className="text-[10px] tabular-nums text-slate-500">{total.toFixed(2).replace(/\.?0+$/, "")}h</span>
                  </div>
                  <div className="space-y-1">
                    {rows.map((a) => {
                      const project = a.project_id ? projectMap.get(a.project_id) : null;
                      const color = allocationColor(
                        a.allocation_type,
                        project?.color ?? null,
                        project?.name ?? null,
                        a.project_id,
                      );
                      const label = allocationLabel(a.allocation_type, project?.name ?? null);
                      return (
                        <div
                          key={a.id}
                          className="flex items-center gap-1 rounded px-2 py-1 text-[10px]"
                          style={{ background: `${color}22`, color }}
                        >
                          <span className="flex-1 truncate" title={a.note ?? undefined}>
                            {label}
                          </span>
                          <span className="tabular-nums">{Number(a.hours)}h</span>
                          {a.allocation_type !== "project" && (
                            <button
                              onClick={() => void del(a.id)}
                              title="Eintrag löschen"
                              className="text-slate-400 hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {rows.length === 0 && (
                      <div className="text-[10px] italic text-slate-600">frei</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="premium-glass rounded-xl p-4">
          <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-slate-300">
            <Calendar className="h-3 w-3" /> Anstehende Milestones
          </h3>
          {data.milestones.length === 0 && (
            <div className="text-[11px] text-slate-500">Keine Milestones in diesem Zeitraum.</div>
          )}
          <ul className="space-y-2">
            {data.milestones.slice(0, 5).map((m) => (
              <li key={m.id} className="text-[11px] text-slate-300">
                <div className="text-white">{m.name}</div>
                <div className="text-slate-500">
                  {m.project_name} · {m.due_date}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {dlg && selfId && (
        <AssignmentDialog
          forceSelfAbsence={{ selfUserId: selfId, selfName }}
          onClose={() => setDlg(false)}
          onSaved={() => {
            setDlg(false);
            reload();
          }}
        />
      )}
    </div>
  );
}
