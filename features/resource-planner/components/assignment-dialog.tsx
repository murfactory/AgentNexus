"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import type {
  AllocationType,
  ProjectPickerEntry,
  WorkspaceUserLite,
} from "../types";
import { ABSENCE_ALLOCATION_TYPES } from "../types";
import { ABSENCE_LABELS } from "../lib/colors";
import { mondayIsoFromString, toMondayIso } from "../lib/weeks";

interface Props {
  initialUserId?: number;
  initialWeek?: string;
  forceSelfAbsence?: { selfUserId: number; selfName?: string };
  onClose: () => void;
  onSaved: () => void;
}

export function AssignmentDialog({
  initialUserId,
  initialWeek,
  forceSelfAbsence,
  onClose,
  onSaved,
}: Props) {
  const [users, setUsers] = useState<WorkspaceUserLite[]>([]);
  const [projects, setProjects] = useState<ProjectPickerEntry[]>([]);

  const [mode, setMode] = useState<"project" | "absence">(
    forceSelfAbsence ? "absence" : "project",
  );
  const [userId, setUserId] = useState<number | null>(
    forceSelfAbsence?.selfUserId ?? initialUserId ?? null,
  );
  const [projectId, setProjectId] = useState<string | null>(null);
  const [absenceType, setAbsenceType] = useState<AllocationType>("vacation");
  const initialIso = initialWeek ? toMondayIso(new Date(initialWeek)) : toMondayIso(new Date());
  const [fromWeek, setFromWeek] = useState<string>(initialIso);
  const [toWeek, setToWeek] = useState<string>(initialIso);
  const [days, setDays] = useState<number>(3);
  const [note, setNote] = useState<string>("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!forceSelfAbsence) {
      fetch("/api/workspace/users-list")
        .then((r) => (r.ok ? r.json() : { users: [] }))
        .then((d) => setUsers(d.users || []))
        .catch(() => setUsers([]));
    }
    fetch("/api/resource-planner/projects-picker")
      .then((r) => (r.ok ? r.json() : { projects: [] }))
      .then((d) => setProjects(d.projects || []))
      .catch(() => setProjects([]));
  }, [forceSelfAbsence]);

  const selectedProject = useMemo(
    () => (projectId ? projects.find((p) => p.id === projectId) : undefined),
    [projects, projectId],
  );
  const notTeamMember = mode === "project" && !!selectedProject && !selectedProject.is_team_member;

  const submit = async (alsoAddAsTeamMember = false) => {
    setError(null);
    if (!userId) return setError("Mitarbeiter wählen");
    if (mode === "project" && !projectId) return setError("Projekt wählen");
    if (fromWeek > toWeek) return setError("Von-Woche muss ≤ Bis-Woche sein");
    if (days < 0.5 || days > 5.0 || days * 2 !== Math.floor(days * 2)) {
      return setError("Tage zwischen 0.5 und 5.0 in 0.5er-Schritten");
    }
    setSaving(true);
    try {
      if (alsoAddAsTeamMember && projectId && userId) {
        await fetch("/api/resource-planner/team-members", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            project_id: projectId,
            user_id: userId,
            project_role: "consultant",
          }),
        });
      }
      const res = await fetch("/api/resource-planner/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId,
          project_id: mode === "project" ? projectId : null,
          allocation_type: mode === "project" ? "project" : absenceType,
          from_week: fromWeek,
          to_week: toWeek,
          days_per_week: days,
          note: note || undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: "Speichern fehlgeschlagen" }));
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg space-y-4 rounded-xl border border-white/10 bg-[#1a1d21] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-white">
            {forceSelfAbsence ? "Abwesenheit eintragen" : "Neue Zuweisung"}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {!forceSelfAbsence && (
          <>
            <div className="flex gap-2">
              <button
                onClick={() => setMode("project")}
                className={`flex-1 rounded px-3 py-2 text-xs ${
                  mode === "project" ? "bg-amber-500 font-bold text-black" : "bg-white/5 text-slate-300"
                }`}
              >
                Projekt
              </button>
              <button
                onClick={() => setMode("absence")}
                className={`flex-1 rounded px-3 py-2 text-xs ${
                  mode === "absence" ? "bg-amber-500 font-bold text-black" : "bg-white/5 text-slate-300"
                }`}
              >
                Abwesenheit
              </button>
            </div>

            <label className="block text-xs text-slate-400">
              Mitarbeiter
              <select
                value={userId ?? ""}
                onChange={(e) => setUserId(Number(e.target.value) || null)}
                className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
              >
                <option value="">—</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.display_name || u.email}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        {mode === "project" ? (
          <>
            <label className="block text-xs text-slate-400">
              Projekt
              <select
                value={projectId ?? ""}
                onChange={(e) => setProjectId(e.target.value || null)}
                className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
              >
                <option value="">—</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.customer_name ? ` — ${p.customer_name}` : ""}
                    {p.status === "planned" ? " (geplant)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {notTeamMember && (
              <div className="flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="flex-1">
                  {users.find((u) => u.id === userId)?.display_name || "Mitarbeiter"} ist kein Team-Mitglied
                  dieses Projekts.{" "}
                  <button
                    onClick={() => void submit(true)}
                    disabled={saving}
                    className="underline hover:text-amber-100 disabled:opacity-50"
                  >
                    Als Team-Member hinzufügen &amp; speichern
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <label className="block text-xs text-slate-400">
            Typ
            <select
              value={absenceType}
              onChange={(e) => setAbsenceType(e.target.value as AllocationType)}
              className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
            >
              {ABSENCE_ALLOCATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ABSENCE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-slate-400">
            Von (Woche)
            <input
              type="date"
              value={fromWeek}
              onChange={(e) => setFromWeek(mondayIsoFromString(e.target.value))}
              className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
            />
          </label>
          <label className="block text-xs text-slate-400">
            Bis (Woche)
            <input
              type="date"
              value={toWeek}
              onChange={(e) => setToWeek(mondayIsoFromString(e.target.value))}
              className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
            />
          </label>
        </div>
        <p className="text-[10px] text-slate-500">
          Beliebiger Wochentag wird auf den Montag der jeweiligen KW normalisiert.
        </p>

        <label className="block text-xs text-slate-400">
          Tage pro Woche
          <input
            type="number"
            min={0.5}
            max={5}
            step={0.5}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
          />
        </label>

        <label className="block text-xs text-slate-400">
          Notiz (optional)
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
          />
        </label>

        {error && <div className="text-xs text-red-400">{error}</div>}

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
          >
            Abbrechen
          </button>
          <button
            onClick={() => void submit(false)}
            disabled={saving}
            className="rounded bg-amber-500 px-4 py-1.5 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-50"
          >
            {saving ? "Speichere…" : "Speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}
