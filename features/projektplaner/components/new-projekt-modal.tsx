"use client";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { ProjectStatus } from "../types";
import { DevOpsProjectPicker } from "./devops-project-picker";

interface CustomerOpt { id: string; name: string }
interface UserOpt { id: number; display_name: string; email: string }

const STATUS_LABELS: Record<ProjectStatus, string> = {
  planned: "Geplant",
  active: "Aktiv",
  paused: "Pausiert",
  done: "Abgeschlossen",
  archived: "Archiv",
};
const STATUS_ORDER: ProjectStatus[] = ["planned", "active", "paused", "done", "archived"];

const COLOR_PRESETS = [
  "#3B82F6", "#8B5CF6", "#10B981", "#F59E0B",
  "#EF4444", "#EC4899", "#06B6D4", "#84CC16",
];

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

export function NewProjektModal({ onClose, onCreated }: Props) {
  const [name, setName] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [managerId, setManagerId] = useState<number | null>(null);
  const [status, setStatus] = useState<ProjectStatus>("planned");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [color, setColor] = useState<string | null>(null);
  const [devopsProjectName, setDevopsProjectName] = useState("");
  const [devopsAreaPath, setDevopsAreaPath] = useState("");
  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/knowledge-base/customers")
      .then(r => r.ok ? r.json() : { customers: [] })
      .then(j => setCustomers((j.customers ?? []).map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }))))
      .catch(() => setCustomers([]));
    fetch("/api/workspace/users-list")
      .then(r => r.ok ? r.json() : { users: [] })
      .then(j => setUsers((j.users ?? []).map((u: { id: number; display_name: string; email: string }) => ({ id: u.id, display_name: u.display_name, email: u.email }))))
      .catch(() => setUsers([]));
    // Resolve current user id → default manager
    fetch("/api/workspace/users/me")
      .then(r => r.ok ? r.json() : null)
      .then(j => {
        const me = j?.user ?? j;
        if (me?.id && typeof me.id === "number") setManagerId(me.id);
      })
      .catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Name ist erforderlich");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/projektplaner/projekte", {
        method: "POST",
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
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setError(j.error ?? `Fehler ${res.status}`);
        setSubmitting(false);
        return;
      }
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <form
        onSubmit={submit}
        onMouseDown={e => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg bg-[#1a1d21] border border-[#2d3136] text-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#2d3136] px-5 py-3">
          <h2 className="text-base font-semibold">Neues Projekt</h2>
          <button type="button" onClick={onClose} className="text-white/60 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {error && (
            <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Name *</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={200}
              required
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500"
              placeholder="Projektname"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Kunde</label>
              <select
                value={customerId ?? ""}
                onChange={e => setCustomerId(e.target.value || null)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              >
                <option value="">— keiner —</option>
                {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Manager</label>
              <select
                value={managerId ?? ""}
                onChange={e => setManagerId(e.target.value ? Number(e.target.value) : null)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              >
                <option value="">— keiner —</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.display_name || u.email}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Status</label>
            <select
              value={status}
              onChange={e => setStatus(e.target.value as ProjectStatus)}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            >
              {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Startdatum</label>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Enddatum</label>
              <input
                type="date"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Farbe</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map(hex => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(color === hex ? null : hex)}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${color === hex ? "border-white scale-110" : "border-transparent hover:scale-105"}`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                  aria-label={`Farbe ${hex}`}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              Azure DevOps Projekt <span className="text-white/30">(optional)</span>
            </label>
            <DevOpsProjectPicker value={devopsProjectName} onChange={setDevopsProjectName} />
          </div>

          {devopsProjectName && (
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
                DevOps Area Path <span className="text-white/30">(optional)</span>
              </label>
              <input
                type="text"
                value={devopsAreaPath}
                onChange={e => setDevopsAreaPath(e.target.value)}
                placeholder="leer = alle Items des Projekts"
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white placeholder:text-white/30 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#2d3136] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-3 py-1.5 text-sm text-white/70 hover:text-white rounded"
          >
            Abbrechen
          </button>
          <button
            type="submit"
            disabled={submitting || !name.trim()}
            className="px-4 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900 disabled:text-white/50 text-white rounded font-medium"
          >
            {submitting ? "Erstelle…" : "Erstellen"}
          </button>
        </div>
      </form>
    </div>
  );
}
