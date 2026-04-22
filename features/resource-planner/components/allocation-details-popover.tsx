"use client";
import { Trash2, X } from "lucide-react";
import { useState } from "react";
import type { ResourceAllocation, ProjectPickerEntry } from "../types";
import { allocationColor, allocationLabel } from "../lib/colors";
import { isoWeekOf } from "../lib/weeks";

interface Props {
  week: string;
  allocations: ResourceAllocation[];
  projects: Map<string, ProjectPickerEntry>;
  onClose: () => void;
  onMutate: () => void;
  canEdit: boolean;
}

export function AllocationDetailsPopover({
  week,
  allocations,
  projects,
  onClose,
  onMutate,
  canEdit,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const patchDays = async (id: string, days: number) => {
    if (days < 0.5 || days > 5 || days * 2 !== Math.floor(days * 2)) {
      setErr("Tage zwischen 0.5 und 5.0 in 0.5er-Schritten");
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/resource-planner/allocations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days }),
    });
    if (!res.ok) setErr((await res.json().catch(() => ({})))?.error || "Fehler beim Speichern");
    setBusy(false);
    onMutate();
  };

  const del = async (id: string) => {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/resource-planner/allocations/${id}`, { method: "DELETE" });
    if (!res.ok) setErr((await res.json().catch(() => ({})))?.error || "Fehler beim Löschen");
    setBusy(false);
    onMutate();
  };

  const delGroup = async (gid: string) => {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/resource-planner/assignments/${gid}`, { method: "DELETE" });
    if (!res.ok) setErr((await res.json().catch(() => ({})))?.error || "Fehler beim Löschen");
    setBusy(false);
    onMutate();
  };

  const iw = isoWeekOf(week);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md space-y-3 rounded-xl border border-white/10 bg-[#1a1d21] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">
            KW {iw.week} · {week}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-2">
          {allocations.length === 0 && (
            <div className="text-xs text-slate-500">Keine Einträge in dieser Woche.</div>
          )}
          {allocations.map((a) => {
            const project = a.project_id ? projects.get(a.project_id) : null;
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
                className="flex items-center gap-2 rounded border border-white/5 bg-slate-900/50 p-2"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: color }}
                />
                <div className="flex-1 text-xs text-white">
                  <div>{label}</div>
                  {a.note && <div className="text-[10px] text-slate-500">{a.note}</div>}
                </div>
                {canEdit ? (
                  <input
                    type="number"
                    min={0.5}
                    max={5}
                    step={0.5}
                    defaultValue={Number(a.days)}
                    onBlur={(e) => void patchDays(a.id, Number(e.target.value))}
                    className="w-16 rounded border border-white/10 bg-slate-950 px-1 py-0.5 text-xs text-white"
                    disabled={busy}
                  />
                ) : (
                  <span className="tabular-nums text-xs text-slate-300">{Number(a.days)}</span>
                )}
                <span className="text-[10px] text-slate-500">d</span>
                {canEdit && (
                  <>
                    <button
                      onClick={() => void del(a.id)}
                      disabled={busy}
                      className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                      title="Nur diese Woche löschen"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    {a.assignment_group_id && (
                      <button
                        onClick={() => void delGroup(a.assignment_group_id!)}
                        disabled={busy}
                        className="text-[10px] text-slate-500 underline hover:text-red-400 disabled:opacity-50"
                        title="Ganze Zuweisung (alle Wochen) löschen"
                      >
                        Gruppe
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
        {err && <div className="text-xs text-red-400">{err}</div>}
      </div>
    </div>
  );
}
