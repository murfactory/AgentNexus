"use client";
import { useState } from "react";
import { X, Save } from "lucide-react";
import type { WorkspaceUserLite, ResourcePlannerUserRole } from "../types";

interface Props {
  user: WorkspaceUserLite;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const ROLE_OPTIONS: { value: ResourcePlannerUserRole; label: string }[] = [
  { value: "consultant", label: "Berater" },
  { value: "dev", label: "Entwickler" },
  { value: "pm", label: "Project Manager" },
  { value: "po", label: "Product Owner" },
  { value: "tester", label: "Tester" },
];

export function UserDetailSheet({ user, canEdit, onClose, onSaved }: Props) {
  const [role, setRole] = useState<ResourcePlannerUserRole>(user.team_role);
  // Capacity-Input bleibt als String — sonst geht eine versehentlich getippte
  // "0" nicht weg (Number("") = 0).
  const [hoursInput, setHoursInput] = useState<string>(String(user.weekly_capacity_hours));
  const hours = Number(hoursInput);
  const hoursValid =
    hoursInput.trim() !== "" &&
    Number.isFinite(hours) &&
    hours >= 0 &&
    hours <= 168 &&
    hours * 4 === Math.floor(hours * 4);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = role !== user.team_role || hours !== user.weekly_capacity_hours;

  const submit = async () => {
    if (!hoursValid) {
      setError("Wochen-Kapazität: 0–168h in 0.25er-Schritten");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/resource-planner/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekly_capacity_hours: hours, team_role: role }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Speichern fehlgeschlagen");
      }
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <aside className="flex h-full w-full max-w-md flex-col gap-5 border-l border-white/10 bg-[#1a1d21] p-7">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {user.display_name || user.email}
            </h2>
            <p className="text-sm text-slate-500">{user.email}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Schließen">
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="block text-sm text-slate-300">
          Rolle
          <select
            value={role}
            disabled={!canEdit || saving}
            onChange={(e) => setRole(e.target.value as ResourcePlannerUserRole)}
            className="mt-1.5 w-full rounded border border-white/10 bg-slate-900 px-3 py-2.5 text-base text-white disabled:opacity-60"
          >
            {ROLE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm text-slate-300">
          Wochen-Kapazität (h)
          <input
            type="number"
            min={0}
            max={168}
            step={0.25}
            value={hoursInput}
            disabled={!canEdit || saving}
            onChange={(e) => setHoursInput(e.target.value)}
            className="mt-1.5 w-full rounded border border-white/10 bg-slate-900 px-3 py-2.5 text-base text-white disabled:opacity-60"
          />
          <span className="mt-1.5 block text-xs text-slate-500">
            Soll-Wert für Auslastungsbalken. Standard 40h, Teilzeit z. B. 32h oder 20h.
          </span>
        </label>

        {!canEdit && (
          <div className="rounded border border-amber-700/40 bg-amber-900/20 px-4 py-3 text-sm text-amber-300">
            Nur Admins und Manager können diese Werte ändern.
          </div>
        )}
        {error && <div className="text-sm text-red-400">{error}</div>}

        <div className="mt-auto flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-5 py-2.5 text-sm text-slate-400 hover:text-white"
          >
            Schließen
          </button>
          {canEdit && (
            <button
              onClick={() => void submit()}
              disabled={!dirty || saving || !hoursValid}
              className="flex items-center gap-1.5 rounded bg-amber-500 px-6 py-2.5 text-sm font-bold text-black hover:bg-amber-400 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Speichere…" : "Speichern"}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
