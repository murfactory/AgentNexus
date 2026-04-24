"use client";
import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import type { ProjectStatus } from "../types";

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
const ZOOM_OPTIONS = [4, 13, 26, 52] as const;

interface Props {
  statuses: ProjectStatus[];
  onStatuses: (s: ProjectStatus[]) => void;
  q: string;
  onQ: (v: string) => void;
  customerId: string | null;
  onCustomer: (v: string | null) => void;
  managerId: number | null;
  onManager: (v: number | null) => void;
  zoomWeeks: number;
  onZoom: (n: number) => void;
  onNew: () => void;
}

export function ProjektListFilters(props: Props) {
  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [qLocal, setQLocal] = useState(props.q);

  useEffect(() => { setQLocal(props.q); }, [props.q]);

  useEffect(() => {
    fetch("/api/knowledge-base/customers")
      .then(r => r.ok ? r.json() : { customers: [] })
      .then(j => setCustomers((j.customers ?? []).map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }))))
      .catch(() => setCustomers([]));
    fetch("/api/workspace/users-list")
      .then(r => r.ok ? r.json() : { users: [] })
      .then(j => setUsers((j.users ?? []).map((u: { id: number; display_name: string; email: string }) => ({ id: u.id, display_name: u.display_name, email: u.email }))))
      .catch(() => setUsers([]));
  }, []);

  function toggleStatus(s: ProjectStatus) {
    if (props.statuses.includes(s)) props.onStatuses(props.statuses.filter(x => x !== s));
    else props.onStatuses([...props.statuses, s]);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 bg-[#1a1d21] border-b border-[#2d3136] px-4 py-2 text-white">
      {/* Status chips */}
      <div className="flex flex-wrap gap-1">
        {STATUS_ORDER.map(s => {
          const active = props.statuses.includes(s);
          return (
            <button
              key={s}
              type="button"
              onClick={() => toggleStatus(s)}
              className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${active
                ? "bg-blue-600 border-blue-600 text-white"
                : "bg-transparent border-[#2d3136] text-white/60 hover:text-white hover:border-white/30"
              }`}
            >
              {STATUS_LABELS[s]}
            </button>
          );
        })}
      </div>

      {/* Zoom */}
      <div className="ml-2 flex overflow-hidden rounded border border-[#2d3136]">
        {ZOOM_OPTIONS.map(z => (
          <button
            key={z}
            type="button"
            onClick={() => props.onZoom(z)}
            className={`px-2 py-1 text-sm ${props.zoomWeeks === z ? "bg-blue-600 text-white" : "bg-transparent text-white/60 hover:text-white"}`}
          >
            {z} KW
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative ml-2">
        <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-white/40" />
        <input
          type="text"
          value={qLocal}
          onChange={e => setQLocal(e.target.value)}
          onBlur={() => props.onQ(qLocal)}
          onKeyDown={e => { if (e.key === "Enter") props.onQ(qLocal); }}
          placeholder="Projekt oder Kunde…"
          className="pl-7 pr-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500 w-48"
        />
      </div>

      {/* Customer */}
      <select
        value={props.customerId ?? ""}
        onChange={e => props.onCustomer(e.target.value || null)}
        className="px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
      >
        <option value="">Alle Kunden</option>
        {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>

      {/* Manager */}
      <select
        value={props.managerId ?? ""}
        onChange={e => props.onManager(e.target.value ? Number(e.target.value) : null)}
        className="px-2 py-1 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
      >
        <option value="">Alle Manager</option>
        {users.map(u => <option key={u.id} value={u.id}>{u.display_name || u.email}</option>)}
      </select>

      {/* New project */}
      <div className="ml-auto">
        <button
          type="button"
          onClick={props.onNew}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded font-medium"
        >
          <Plus size={14} /> Neues Projekt
        </button>
      </div>
    </div>
  );
}
