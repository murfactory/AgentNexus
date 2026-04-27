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
  capacityHours: number;
  onClose: () => void;
  onMutate: () => void;
  canEdit: boolean;
}

export function AllocationDetailsPopover({
  week,
  allocations,
  projects,
  capacityHours,
  onClose,
  onMutate,
  canEdit,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const patchHours = async (id: string, raw: string, originalHours: number) => {
    setErr(null);
    if (raw.trim() === "") {
      // Leeres Feld → restore original; gracefully ignore.
      return;
    }
    const hours = Number(raw);
    if (!Number.isFinite(hours) || hours < 0.25 || hours > 60 || hours * 4 !== Math.floor(hours * 4)) {
      setErr("Stunden zwischen 0.25 und 60 in 0.25er-Schritten");
      return;
    }
    if (hours === originalHours) return; // no change
    setBusy(true);
    const res = await fetch(`/api/resource-planner/allocations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hours }),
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

  const total = allocations.reduce((s, a) => s + Number(a.hours), 0);
  const iw = isoWeekOf(week);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-xl space-y-4 rounded-xl border border-white/10 bg-[#1a1d21] p-7">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            KW {iw.week} · {week}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Schließen">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-2.5">
          {allocations.length === 0 && (
            <div className="text-sm text-slate-500">Keine Einträge in dieser Woche.</div>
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
                className="flex items-center gap-3 rounded border border-white/5 bg-slate-900/50 p-3"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: color }}
                />
                <div className="min-w-0 flex-1 text-sm text-white">
                  <div className="truncate">{label}</div>
                  {a.note && <div className="text-xs text-slate-500">{a.note}</div>}
                </div>
                {canEdit ? (
                  <input
                    type="number"
                    min={0.25}
                    max={60}
                    step={0.25}
                    defaultValue={Number(a.hours)}
                    onBlur={(e) => void patchHours(a.id, e.target.value, Number(a.hours))}
                    className="w-24 rounded border border-white/10 bg-slate-950 px-2 py-1.5 text-sm text-white"
                    disabled={busy}
                  />
                ) : (
                  <span className="tabular-nums text-sm text-slate-300">{Number(a.hours)}</span>
                )}
                <span className="text-xs text-slate-500">h</span>
                {canEdit && (
                  <>
                    <button
                      onClick={() => void del(a.id)}
                      disabled={busy}
                      className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                      title="Nur diese Woche löschen"
                      aria-label="Nur diese Woche löschen"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    {a.assignment_group_id && (
                      <button
                        onClick={() => void delGroup(a.assignment_group_id!)}
                        disabled={busy}
                        className="text-xs text-slate-500 underline hover:text-red-400 disabled:opacity-50"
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
        {allocations.length > 0 && (
          <div className="flex justify-between border-t border-white/5 pt-3 text-sm text-slate-300">
            <span>Σ Woche</span>
            <span className="tabular-nums">
              {total.toFixed(2).replace(/\.?0+$/, "")}h / {capacityHours}h Soll
            </span>
          </div>
        )}
        {err && <div className="text-sm text-red-400">{err}</div>}
      </div>
    </div>
  );
}
