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
  splitDateRangeByWeekWithDays,
} from "../lib/weeks";

interface Props {
  initialUserId?: number;
  initialDate?: string;
  forceSelfAbsence?: { selfUserId: number; selfName?: string };
  onClose: () => void;
  onSaved: () => void;
}

const TODAY_ISO = () => new Date().toISOString().slice(0, 10);
const HOURS_PER_WORKDAY = 8;
const WORKDAYS_PER_WEEK = 5;

function fmtHours(h: number): string {
  if (Number.isInteger(h)) return `${h}h`;
  return `${h.toFixed(2).replace(/\.?0+$/, "")}h`;
}

const WORKDAY_LABEL = ["", "Mo", "Di", "Mi", "Do", "Fr"];

// Date-Inputs erzwingen das dunkle Farbschema inline — globales CSS reicht
// in einigen Browser/Tailwind-v4-Konstellationen nicht, weil ein
// :root-color-scheme die Element-Regel überstimmt. Inline-Style hat höchste
// Priorität und macht den Picker-Indicator zuverlässig hell.
const DARK_DATE_INPUT_STYLE: React.CSSProperties = { colorScheme: "dark" };

export function AssignmentDialog({
  initialUserId,
  initialDate,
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

  const initialIso = initialDate ?? TODAY_ISO();
  const [fromDate, setFromDate] = useState<string>(initialIso);
  const [toDate, setToDate] = useState<string>(initialIso);
  // Hours-Input bleibt als roher String — sonst rendert React bei leerem
  // Eingabefeld sofort wieder eine "0" (Number("") = 0), und der User kann
  // die Zahl nicht ersetzen.
  const [hoursPerWeekInput, setHoursPerWeekInput] = useState<string>("8");
  const hoursPerWeek = Number(hoursPerWeekInput);
  const hoursPerWeekValid =
    hoursPerWeekInput.trim() !== "" &&
    Number.isFinite(hoursPerWeek) &&
    hoursPerWeek >= 0.25 &&
    hoursPerWeek <= 60.0 &&
    hoursPerWeek * 4 === Math.floor(hoursPerWeek * 4);

  const [absFromDate, setAbsFromDate] = useState<string>(initialIso);
  const [absToDate, setAbsToDate] = useState<string>(initialIso);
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

  const projectPreview = useMemo(() => {
    if (mode !== "project" || fromDate > toDate || !hoursPerWeekValid) return [];
    const buckets = splitDateRangeByWeekWithDays(fromDate, toDate);
    return buckets.map((b) => {
      const raw = hoursPerWeek * (b.workdays / WORKDAYS_PER_WEEK);
      const rounded = Math.round(raw * 4) / 4;
      const clamped = rounded < 0.25 ? 0.25 : rounded > 60 ? 60 : rounded;
      return {
        ...b,
        hours: clamped,
        iso_week: isoWeekOf(b.week_start).week,
      };
    });
  }, [mode, fromDate, toDate, hoursPerWeek, hoursPerWeekValid]);
  const projectTotalHours = projectPreview.reduce((s, r) => s + r.hours, 0);

  const absencePreview = useMemo(() => {
    if (mode !== "absence" || absFromDate > absToDate) return [];
    const buckets = splitDateRangeByWeekWithDays(absFromDate, absToDate);
    return buckets.map((b) => ({
      ...b,
      hours: (halfDay ? b.workdays * 0.5 : b.workdays) * HOURS_PER_WORKDAY,
      iso_week: isoWeekOf(b.week_start).week,
    }));
  }, [mode, absFromDate, absToDate, halfDay]);
  const absenceTotalHours = absencePreview.reduce((s, r) => s + r.hours, 0);

  const submit = async (alsoAddAsTeamMember = false) => {
    setError(null);
    if (!userId) return setError("Mitarbeiter wählen");

    if (mode === "project") {
      if (!projectId) return setError("Projekt wählen");
      if (fromDate > toDate) return setError("Von-Datum muss ≤ Bis-Datum sein");
      if (!hoursPerWeekValid) {
        return setError("Stunden pro Woche zwischen 0.25 und 60.0 in 0.25er-Schritten");
      }
      if (projectPreview.length === 0)
        return setError("Zeitraum enthält keine Werktage (Mo–Fr)");
    } else {
      if (absFromDate > absToDate) return setError("Von-Datum muss ≤ Bis-Datum sein");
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
            from_date: fromDate,
            to_date: toDate,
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
            from_date: absFromDate,
            to_date: absToDate,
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

  // Tailwind-Klassen-Bündel für konsistent große Inputs/Selects/Buttons.
  // Bewusst etwas größer als der Rest der App — Resource Planner wird häufig
  // von älteren Manager-Usern benutzt.
  const fieldLabel = "block text-sm text-slate-300";
  const fieldInput =
    "mt-1.5 w-full rounded border border-white/10 bg-slate-900 px-3 py-2.5 text-base text-white";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-xl border border-white/10 bg-[#1a1d21] p-7">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            {forceSelfAbsence ? "Abwesenheit eintragen" : "Neue Zuweisung"}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Schließen">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!forceSelfAbsence && (
          <>
            <div className="flex gap-2">
              <button
                onClick={() => setMode("project")}
                className={`flex-1 rounded px-4 py-2.5 text-sm ${
                  mode === "project"
                    ? "bg-amber-500 font-bold text-black"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                Projekt (Wochen-Planung)
              </button>
              <button
                onClick={() => setMode("absence")}
                className={`flex-1 rounded px-4 py-2.5 text-sm ${
                  mode === "absence"
                    ? "bg-amber-500 font-bold text-black"
                    : "bg-white/5 text-slate-300"
                }`}
              >
                Abwesenheit (Tag-genau)
              </button>
            </div>

            <label className={fieldLabel}>
              Mitarbeiter
              <select
                value={userId ?? ""}
                onChange={(e) => setUserId(Number(e.target.value) || null)}
                className={fieldInput}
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
            <label className={fieldLabel}>
              Projekt
              <select
                value={projectId ?? ""}
                onChange={(e) => setProjectId(e.target.value || null)}
                className={fieldInput}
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
              <div className="flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200">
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

            <div className="grid grid-cols-2 gap-4">
              <label className={fieldLabel}>
                Von (Datum)
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setFromDate(v);
                    if (v > toDate) setToDate(v);
                  }}
                  style={DARK_DATE_INPUT_STYLE}
                  className={fieldInput}
                />
              </label>
              <label className={fieldLabel}>
                Bis (Datum)
                <input
                  type="date"
                  value={toDate}
                  min={fromDate}
                  onChange={(e) => setToDate(e.target.value)}
                  style={DARK_DATE_INPUT_STYLE}
                  className={fieldInput}
                />
              </label>
            </div>
            <label className={fieldLabel}>
              Stunden pro Woche
              <input
                type="number"
                min={0.25}
                max={60}
                step={0.25}
                value={hoursPerWeekInput}
                onChange={(e) => setHoursPerWeekInput(e.target.value)}
                className={fieldInput}
              />
            </label>
            {projectPreview.length > 0 ? (
              <div className="rounded border border-slate-700/50 bg-slate-900/40 px-4 py-3 text-sm text-slate-300">
                <div className="mb-2 flex items-center gap-2 font-bold text-slate-200">
                  <Info className="h-4 w-4 text-slate-500" />
                  Vorschau — wird so angelegt:
                </div>
                <ul className="space-y-1 text-sm text-slate-400">
                  {projectPreview.map((r) => (
                    <li key={r.week_start} className="flex justify-between gap-2">
                      <span>
                        KW {r.iso_week} ({WORKDAY_LABEL[r.workday_start]}–{WORKDAY_LABEL[r.workday_end]})
                      </span>
                      <span className="tabular-nums text-slate-200">{fmtHours(r.hours)}</span>
                    </li>
                  ))}
                  <li className="mt-1.5 flex justify-between border-t border-slate-700/50 pt-1.5 font-bold text-slate-200">
                    <span>Gesamt</span>
                    <span className="tabular-nums">{fmtHours(projectTotalHours)}</span>
                  </li>
                </ul>
                <div className="mt-2 text-xs text-slate-500">
                  Angeschnittene Wochen werden anteilig nach Werktagen skaliert (Mo–Fr).
                </div>
              </div>
            ) : (
              <div className="rounded border border-amber-700/40 bg-amber-900/20 px-4 py-3 text-sm text-amber-300">
                {hoursPerWeekValid
                  ? "Zeitraum enthält keine Werktage (nur Wochenende ausgewählt?)."
                  : "Stunden pro Woche zwischen 0.25 und 60.0 in 0.25er-Schritten eingeben."}
              </div>
            )}
          </>
        ) : (
          <>
            <label className={fieldLabel}>
              Typ
              <select
                value={absenceType}
                onChange={(e) => setAbsenceType(e.target.value as AllocationType)}
                className={fieldInput}
              >
                {ABSENCE_ALLOCATION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ABSENCE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-4">
              <label className={fieldLabel}>
                Von (Tag)
                <input
                  type="date"
                  value={absFromDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAbsFromDate(v);
                    if (v > absToDate) setAbsToDate(v);
                  }}
                  style={DARK_DATE_INPUT_STYLE}
                  className={fieldInput}
                />
              </label>
              <label className={fieldLabel}>
                Bis (Tag)
                <input
                  type="date"
                  value={absToDate}
                  min={absFromDate}
                  onChange={(e) => setAbsToDate(e.target.value)}
                  style={DARK_DATE_INPUT_STYLE}
                  className={fieldInput}
                />
              </label>
            </div>
            <label className="flex items-center gap-2.5 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={halfDay}
                onChange={(e) => setHalfDay(e.target.checked)}
                className="h-4 w-4 rounded border-white/10 bg-slate-900"
              />
              Halbtags (4h pro Werktag)
            </label>
            {absencePreview.length > 0 ? (
              <div className="rounded border border-slate-700/50 bg-slate-900/40 px-4 py-3 text-sm text-slate-300">
                <div className="mb-2 flex items-center gap-2 font-bold text-slate-200">
                  <Info className="h-4 w-4 text-slate-500" />
                  Vorschau — wird so angelegt:
                </div>
                <ul className="space-y-1 text-sm text-slate-400">
                  {absencePreview.map((r) => (
                    <li key={r.week_start} className="flex justify-between gap-2">
                      <span>
                        KW {r.iso_week} ({WORKDAY_LABEL[r.workday_start]}–{WORKDAY_LABEL[r.workday_end]})
                      </span>
                      <span className="tabular-nums text-slate-200">{fmtHours(r.hours)}</span>
                    </li>
                  ))}
                  <li className="mt-1.5 flex justify-between border-t border-slate-700/50 pt-1.5 font-bold text-slate-200">
                    <span>Gesamt</span>
                    <span className="tabular-nums">{fmtHours(absenceTotalHours)}</span>
                  </li>
                </ul>
                <div className="mt-2 text-xs text-slate-500">
                  Wochenendtage (Sa/So) werden automatisch übersprungen.
                </div>
              </div>
            ) : (
              <div className="rounded border border-amber-700/40 bg-amber-900/20 px-4 py-3 text-sm text-amber-300">
                Zeitraum enthält keine Werktage (nur Wochenende ausgewählt?).
              </div>
            )}
          </>
        )}

        <label className={fieldLabel}>
          Notiz (optional)
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            className={fieldInput}
          />
        </label>

        {error && <div className="text-sm text-red-400">{error}</div>}

        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-5 py-2.5 text-sm text-slate-400 hover:text-white"
          >
            Abbrechen
          </button>
          <button
            onClick={() => void submit(false)}
            disabled={
              saving ||
              (mode === "project" && (!hoursPerWeekValid || projectPreview.length === 0)) ||
              (mode === "absence" && absencePreview.length === 0)
            }
            className="rounded bg-amber-500 px-6 py-2.5 text-sm font-bold text-black hover:bg-amber-400 disabled:opacity-50"
          >
            {saving ? "Speichere…" : "Speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}
