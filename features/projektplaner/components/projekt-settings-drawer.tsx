"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { Project, ProjectStatus } from "../types";

interface CustomerOpt {
  id: string;
  name: string;
}

interface UserOpt {
  id: number;
  display_name: string;
  email: string;
}

const STATUS_LABELS: Record<ProjectStatus, string> = {
  planned: "Geplant",
  active: "Aktiv",
  paused: "Pausiert",
  done: "Abgeschlossen",
  archived: "Archiv",
};
const STATUS_ORDER: ProjectStatus[] = ["planned", "active", "paused", "done", "archived"];

const COLOR_PRESETS = [
  "#3B82F6",
  "#8B5CF6",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#EC4899",
  "#06B6D4",
  "#84CC16",
];

export function ProjektSettingsDrawer({
  project,
  onClose,
  onSaved,
}: {
  project: Project;
  onClose: () => void;
  onSaved: () => void;
}) {
  const router = useRouter();

  const [name, setName] = useState<string>(project.name ?? "");
  const [customerId, setCustomerId] = useState<string | null>(project.customer_id);
  const [managerId, setManagerId] = useState<number | null>(project.manager_id);
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [startDate, setStartDate] = useState<string>(project.start_date ?? "");
  const [endDate, setEndDate] = useState<string>(project.end_date ?? "");
  const [color, setColor] = useState<string | null>(project.color);
  const [devopsProjectName, setDevopsProjectName] = useState<string>(
    project.devops_project_name ?? "",
  );
  const [devopsAreaPath, setDevopsAreaPath] = useState<string>(project.devops_area_path ?? "");
  const [budgetAmount, setBudgetAmount] = useState<string>(
    project.budget_amount != null ? String(project.budget_amount) : "",
  );
  const [budgetHours, setBudgetHours] = useState<string>(
    project.budget_hours != null ? String(project.budget_hours) : "",
  );

  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetch("/api/knowledge-base/customers")
      .then((r) => (r.ok ? r.json() : { customers: [] }))
      .then((j) =>
        setCustomers(
          (j.customers ?? []).map((c: { id: string; name: string }) => ({
            id: c.id,
            name: c.name,
          })),
        ),
      )
      .catch(() => setCustomers([]));
    fetch("/api/workspace/users-list")
      .then((r) => (r.ok ? r.json() : { users: [] }))
      .then((j) =>
        setUsers(
          (j.users ?? []).map((u: { id: number; display_name: string; email: string }) => ({
            id: u.id,
            display_name: u.display_name,
            email: u.email,
          })),
        ),
      )
      .catch(() => setUsers([]));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Name ist erforderlich");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projektplaner/projekte/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          customer_id: customerId,
          manager_id: managerId,
          status,
          start_date: startDate || null,
          end_date: endDate || null,
          color,
          devops_project_name: devopsProjectName || null,
          devops_area_path: devopsAreaPath || null,
          budget_amount: budgetAmount ? Number(budgetAmount) || null : null,
          budget_hours: budgetHours ? Number(budgetHours) || null : null,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setError(j.error ?? `Speichern fehlgeschlagen (HTTP ${res.status})`);
        setSaving(false);
        return;
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/projektplaner/projekte/${project.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setError(j.error ?? `Löschen fehlgeschlagen (HTTP ${res.status})`);
        setDeleting(false);
        return;
      }
      onSaved();
      router.push("/projektplaner/projekte");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Löschen fehlgeschlagen");
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40" onMouseDown={onClose}>
      <form
        onSubmit={save}
        onMouseDown={(e) => e.stopPropagation()}
        className="fixed right-0 top-0 bottom-0 w-[420px] bg-[#1a1d21] border-l border-[#2d3136] text-white shadow-2xl flex flex-col"
      >
        <div className="flex items-center justify-between border-b border-[#2d3136] px-5 py-3">
          <h2 className="text-base font-semibold">Einstellungen</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-white/60 hover:text-white"
            aria-label="Schließen"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
              required
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              Kunde
            </label>
            <select
              value={customerId ?? ""}
              onChange={(e) => setCustomerId(e.target.value || null)}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            >
              <option value="">— keiner —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              Manager
            </label>
            <select
              value={managerId ?? ""}
              onChange={(e) => setManagerId(e.target.value ? Number(e.target.value) : null)}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            >
              <option value="">— keiner —</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.display_name || u.email}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ProjectStatus)}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            >
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
                Startdatum
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
                Enddatum
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              Farbe
            </label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(color === hex ? null : hex)}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    color === hex
                      ? "border-white scale-110"
                      : "border-transparent hover:scale-105"
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                  aria-label={`Farbe ${hex}`}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              DevOps Project Name
            </label>
            <input
              type="text"
              value={devopsProjectName}
              onChange={(e) => setDevopsProjectName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              DevOps Area Path
            </label>
            <input
              type="text"
              value={devopsAreaPath}
              onChange={(e) => setDevopsAreaPath(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
                Budget (€)
              </label>
              <input
                type="number"
                value={budgetAmount}
                onChange={(e) => setBudgetAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
                Budget (Std.)
              </label>
              <input
                type="number"
                value={budgetHours}
                onChange={(e) => setBudgetHours(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#2d3136]">
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-2">
              Gefahrenzone
            </label>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className={`w-full px-3 py-2 text-sm rounded border ${
                confirmDelete
                  ? "bg-red-600 hover:bg-red-500 border-red-600 text-white"
                  : "border-red-500/50 text-red-300 hover:bg-red-500/10"
              }`}
            >
              {deleting
                ? "Lösche…"
                : confirmDelete
                ? "Wirklich löschen? — erneut klicken zum bestätigen"
                : "Projekt löschen"}
            </button>
            {confirmDelete && !deleting && (
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="mt-2 w-full px-3 py-1 text-xs text-white/60 hover:text-white"
              >
                Abbrechen
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#2d3136] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3 py-1.5 text-sm text-white/70 hover:text-white rounded"
          >
            Abbrechen
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="px-4 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900 disabled:text-white/50 text-white rounded font-medium"
          >
            {saving ? "Speichert…" : "Speichern"}
          </button>
        </div>
      </form>
    </div>
  );
}
