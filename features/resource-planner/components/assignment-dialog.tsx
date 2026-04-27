"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Info, X } from "lucide-react";
import type {
  AllocationType,
  ProjectPickerEntry,
  WorkspaceUserLite,
} from "../types";
import { ABSENCE_ALLOCATION_TYPES } from "../types";
import { ABSENCE_LABELS } from "../lib/colors";
import {
  isoWeekOf,
  mondayIsoFromString,
  splitDateRangeByWeek,
  toMondayIso,
} from "../lib/weeks";

interface Props {
  initialUserId?: number;
  initialWeek?: string;
  forceSelfAbsence?: { selfUserId: number; selfName?: string };
  onClose: () => void;
  onSaved: () => void;
}

const TODAY_ISO = () => new Date().toISOString().slice(0, 10);
const HOURS_PER_WORKDAY = 8;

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

  // Project mode — week-based planning ("X Stunden pro Woche für N Wochen")
  const initialMonday = initialWeek
    ? toMondayIso(new Date(initialWeek))
    : toMondayIso(new Date());
  const [fromWeek, setFromWeek] = useState<string>(initialMonday);
  const [toWeek, setToWeek] = useState<string>(initialMonday);
  const [hoursPerWeek, setHoursPerWeek] = useState<number>(8);

  // Absence mode — day-level range, automatic per-week workday aggregation
  const [fromDate, setFromDate] = useState<string>(() => initialWeek ?? TODAY_ISO());
  const [toDate, setToDate] = useState<string>(() => initialWeek ?? TODAY_ISO());
  const [halfDay, setHalfDay] = useState<boolean>(false);

  const [note, setNote] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!forceSelfAbsence) {
      fetch("/api/resource-planner/users")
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
  const notTeamMember =
    mode === "project" && !!selectedProject && !selectedProject.is_team_member;

  // Absence preview — shows the user exactly which weekly rows will be written
  const absencePreview = useMemo(() => {
    if (mode !== "absence" || fromDate > toDate) return [];
    const buckets = splitDateRangeByWeek(fromDate, toDate);
    return buckets.map((b) => ({
      ...b,
      hours: (halfDay ? b.workdays * 0.5 : b.workdays) * HOURS_PER_WORKDAY,
      iso_week: isoWeekOf(b.week_start).week,
    }));
  }, [mode, fromDate, toDate, halfDay]);
  const absenceTotalHours = absencePreview.reduce((s, r) => s + r.hours, 0);

  // Project preview — compute normalized week count + total hours
  const projectPreview = useMemo(() => {
    if (mode !== "project") return null;
    const fromMon = mondayIsoFromString(fromWeek);
    const toMon = mondayIsoFromString(toWeek);
    if (fromMon > toMon) return null;
    const msWeek = 7 * 86_400_000;
    const count =
      Math.round(
        (new Date(`${toMon}T00:00:00Z`).getTime() -
          new Date(`${fromMon}T00:00:00Z`).getTime()) /
          msWeek,
      ) + 1;
    return { fromMon, toMon, count, totalHours: count * hoursPerWeek };
  }, [mode, fromWeek, toWeek, hoursPerWeek]);

  const submit = async (alsoAddAsTeamMember = false) => {
    setError(null);
    if (!userId) return setError("Mitarbeiter wählen");

    if (mode === "project") {
      if (!projectId) return setError("Projekt wählen");
      if (fromWeek > toWeek) return setError("Von-Woche muss ≤ Bis-Woche sein");
      if (
        hoursPerWeek < 0.25 ||
        hoursPerWeek > 60.0 ||
        hoursPerWeek * 4 !== Math.floor(hoursPerWeek * 4)
      ) {
        return setError("Stunden pro Woche zwischen 0.25 und 60.0 in 0.25er-Schritten");
      }
    } else {
      if (fromDate > toDate) return setError("Von-Datum muss ≤ Bis-Datum sein");
      if (absencePreview.length === 0)
        return setError("Zeitraum enthält keine Werktage (Mo–Fr)");
    }

    setSaving(true);
    try {
      if (mode === "project") {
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
            project_id: projectId,
            allocation_type: "project",
            from_week: fromWeek,
            to_week: toWeek,
            hours_per_week: hoursPerWeek,
            note: note || undefined,
          }),
        });
        if (!res.ok) {
          const body = await res
            .json()
            .catch(() => ({ error: "Speichern fehlgeschlagen" }));
          throw new Error(body.error || "Speichern fehlgeschlagen");
        }
      } else {
        const res = await fetch("/api/resource-planner/assignments/day-range", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: userId,
            allocation_type: absenceType,
            from_date: fromDate,
            to_date: toDate,
            half_day: halfDay,
            note: note || undefined,
          }),
        });
        if (!res.ok) {
          const body = await res
            .json()
            .catch(() => ({ error: "Speichern fehlgeschlagen" }));
          throw new Error(body.error || "Speichern fehlgeschlagen");
        }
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
        className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-white/10 bg-[#1a1d21] p-6"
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
                  mode === "project"
                    ? "bg-amber-500 font-bold text-black"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                Projekt (Wochen-Planung)
              </button>
              <button
                onClick={() => setMode("absence")}
                className={`flex-1 rounded px-3 py-2 text-xs ${
                  mode === "absence"
                    ? "bg-amber-500 font-bold text-black"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                Abwesenheit (Tag-genau)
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
                  {users.find((u) => u.id === userId)?.display_name || "Mitarbeiter"} ist kein
                  Team-Mitglied dieses Projekts.{" "}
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
            <label className="block text-xs text-slate-400">
              Stunden pro Woche
              <input
                type="number"
                min={0.25}
                max={60}
                step={0.25}
                value={hoursPerWeek}
                onChange={(e) => setHoursPerWeek(Number(e.target.value))}
                className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
              />
            </label>
            <div className="flex items-start gap-2 rounded border border-slate-700/50 bg-slate-900/40 px-3 py-2 text-[11px] text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>
                Projekte werden auf ganze Wochen geplant — jeder ausgewählte Tag wird auf den
                Montag seiner KW normalisiert.
                {projectPreview
                  ? ` Anlegung: ${projectPreview.count} Woche${
                      projectPreview.count === 1 ? "" : "n"
                    } à ${hoursPerWeek}h = ${projectPreview.totalHours}h gesamt.`
                  : ""}
              </span>
            </div>
          </>
        ) : (
          <>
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
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-slate-400">
                Von (Tag)
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setFromDate(v);
                    if (v > toDate) setToDate(v);
                  }}
                  className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
                />
              </label>
              <label className="block text-xs text-slate-400">
                Bis (Tag)
                <input
                  type="date"
                  value={toDate}
                  min={fromDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="mt-1 w-full rounded border border-white/10 bg-slate-900 px-2 py-1.5 text-white"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={halfDay}
                onChange={(e) => setHalfDay(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-white/10 bg-slate-900"
              />
              Halbtags (4h pro Werktag)
            </label>
            {absencePreview.length > 0 ? (
              <div className="rounded border border-slate-700/50 bg-slate-900/40 px-3 py-2 text-[11px] text-slate-300">
                <div className="mb-1 flex items-center gap-1.5 font-bold text-slate-200">
                  <Info className="h-3.5 w-3.5 text-slate-500" />
                  Vorschau — wird so angelegt:
                </div>
                <ul className="space-y-0.5 text-[11px] text-slate-400">
                  {absencePreview.map((r) => (
                    <li key={r.week_start} className="flex justify-between">
                      <span>
                        KW {r.iso_week} (ab {r.week_start})
                      </span>
                      <span className="tabular-nums text-slate-200">{r.hours}h</span>
                    </li>
                  ))}
                  <li className="mt-1 flex justify-between border-t border-slate-700/50 pt-1 font-bold text-slate-200">
                    <span>Gesamt</span>
                    <span className="tabular-nums">{absenceTotalHours}h</span>
                  </li>
                </ul>
                <div className="mt-1 text-[10px] text-slate-500">
                  Wochenendtage (Sa/So) werden automatisch übersprungen.
                </div>
              </div>
            ) : (
              <div className="rounded border border-amber-700/40 bg-amber-900/20 px-3 py-2 text-[11px] text-amber-300">
                Zeitraum enthält keine Werktage (nur Wochenende ausgewählt?).
              </div>
            )}
          </>
        )}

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
            disabled={saving || (mode === "absence" && absencePreview.length === 0)}
            className="rounded bg-amber-500 px-4 py-1.5 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-50"
          >
            {saving ? "Speichere…" : "Speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}
